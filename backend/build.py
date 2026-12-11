"""Admin commands for question content.

    python build.py serve              run the API on http://127.0.0.1:8000 (use this on Windows; see below)
    python build.py catalog            load content/catalog.json (all 150 titles, both lists) into Neon
    python build.py verify [slug ...]  check packs; prints a report, writes nothing
    python build.py publish [slug ...] verify, then upsert packs into Neon
    python build.py draft slug [...]   admin-only LangGraph: LLM drafts a pack, verify, repair, save to content/drafts/
    python build.py demo-user          create (or reset) the demo account: demo@crucible.dev / crucible-demo
    python build.py prune              delete expired runs and old run snapshots now, then VACUUM the checkpoint
                                       tables so the freed space goes back (the API also prunes by itself, hourly)
    python build.py eval [slug ...]    run the agent on every planted bug: leak rate, collapse accuracy, usefulness,
                                       plus a rerank-threshold sweep and the RAG evals below
    python build.py eval --rag         only the RAG evals: memory across problems (labelled by mistake family) and
                                       chat retrieval (24 coach questions, small talk), with a judge if EVAL_MODEL is set

draft and eval read an admin model from DRAFT_MODEL / EVAL_MODEL ("provider:model") and DRAFT_API_KEY / EVAL_API_KEY.
eval also runs with no model (curated invariants + seed hints only). Drafts are never published until a human
moves them from content/drafts/ to content/ and runs publish.

Pack = content/{slug}.md: YAML front matter, `## section` notes, and fenced blocks
`python reference`, `python brute`, `python generators`, `python bug` (x3), `json examples`, `json edge`,
`python invariants` (optional until Phase 2).
"""
import asyncio
from datetime import datetime, timezone
import hashlib
import json
import os
import random
import re
import sys
from pathlib import Path

import yaml

from app import harness as H

if sys.platform == 'win32':  # psycopg's async mode (the LangGraph checkpointer) cannot run on Windows' default loop
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

ROOT = Path(__file__).parent
CONTENT = ROOT / 'content'
NOTE_SECTIONS = ['summary', 'pattern', 'key_insight', 'invariant', 'approach', 'edge_cases', 'mistakes', 'related']
TYPES = {'int', 'str', 'bool', 'float', 'List[int]', 'List[str]', 'List[List[int]]', 'List[List[str]]',
         'ListNode', 'TreeNode', 'List[ListNode]', 'List[float]', 'CycleList', 'GraphNode', 'TreeNodeRef'}
ORACLE_CHECKS = 1000
RANDOM_TESTS = 20


# ---------------------------------------------------------------- parsing
def parse_pack(path: Path) -> dict:
    text = path.read_text(encoding='utf-8')
    m = re.match(r'^---\n(.*?)\n---\n(.*)$', text, re.S)
    if not m:
        raise ValueError('missing YAML front matter')
    meta, body = yaml.safe_load(m.group(1)), m.group(2)
    blocks = {}
    for lang, name, code in re.findall(r'^```(\w+) ([\w-]+)\n(.*?)^```', body, re.S | re.M):
        key = name if name != 'bug' else f'bug{sum(k.startswith("bug") for k in blocks) + 1}'
        blocks[key] = json.loads(code) if lang == 'json' else code
    prose = re.sub(r'^```.*?^```\n?', '', body, flags=re.S | re.M)
    sections = {}
    for title, content in re.findall(r'^## (\w+)\n(.*?)(?=^## |\Z)', prose, re.S | re.M):
        sections[title.strip()] = content.strip()
    return {'meta': meta, 'blocks': blocks, 'sections': sections, 'version': hashlib.sha256(text.encode()).hexdigest()[:12]}


def starter(schema: dict) -> str:
    def ann(t):
        return {'ListNode': 'Optional[ListNode]', 'TreeNode': 'Optional[TreeNode]', 'CycleList': 'Optional[ListNode]',
                'GraphNode': "Optional['Node']", 'TreeNodeRef': "'TreeNode'", 'TreeNodeVal': "'TreeNode'",
                'List[ListNode]': 'List[Optional[ListNode]]'}.get(t, t)
    params = ', '.join(f"{p['name']}: {ann(p['type'])}" for p in schema['params'])
    ret = 'None' if schema.get('inplace') else ann(schema['returns'])
    return f"class Solution:\n    def {schema['fn']}(self, {params}) -> {ret}:\n        pass\n"


# ---------------------------------------------------------------- verification
def verify(path: Path) -> tuple[dict | None, list[str], list[str]]:
    """Returns (pack_json or None, problems, notes). The pack is only returned when there are no problems."""
    problems, notes = [], []
    try:
        p = parse_pack(path)
    except Exception as exc:
        return None, [f'parse: {exc}'], notes
    meta, blocks, sections = p['meta'], p['blocks'], p['sections']
    slug = path.stem

    for key in ('slug', 'title', 'pattern', 'difficulty', 'lists', 'schema', 'mistake_tags'):
        if key not in meta:
            problems.append(f'front matter: missing {key}')
    if problems:
        return None, problems, notes
    if meta['slug'] != slug:
        problems.append(f'slug {meta["slug"]!r} does not match file name')
    fams = meta.get('mistake_families') or []
    if len(fams) != len(meta['mistake_tags']) or any(f not in FAMILIES for f in fams):
        problems.append(f'front matter: mistake_families needs one of {sorted(FAMILIES)} per mistake tag')
    schema = meta['schema']
    for prm in schema.get('params', []) + ([{'type': schema['type']}] if schema.get('kind') == 'codec' else []):
        if prm['type'] not in TYPES:
            problems.append(f'schema: unsupported type {prm["type"]}')
    for key in ('reference', 'brute', 'generators', 'examples'):
        if key not in blocks:
            problems.append(f'missing block: {key}')
    bugs = [k for k in blocks if k.startswith('bug')]
    if len(bugs) < 3:
        problems.append(f'needs 3 planted bugs, found {len(bugs)}')
    for s in NOTE_SECTIONS + ['hint_seeds']:
        if not sections.get(s):
            problems.append(f'notes: missing section {s}')
    if problems:
        return None, problems, notes

    if schema.get('compare') == 'checker':
        if 'checker' not in blocks:
            return None, ['compare: checker needs a ```python checker block with check(inp, got)'], notes
        schema['checker'] = blocks['checker']
    ref, brute, gens = blocks['reference'], blocks['brute'], blocks['generators']
    try:
        compile(meta.get('starter') or starter(schema), '<starter>', 'exec')
        arms, valid = H.load_generators(gens)
    except Exception as exc:
        return None, [f'code: {exc}'], notes

    # 1. examples and curated edge cases
    curated = blocks['examples'] + blocks.get('edge', [])
    for t in curated:
        if not valid(t['input']):
            problems.append(f'curated input fails valid(): {t["input"]}')
    with_output = [t for t in curated if 'output' in t]
    res = H.run_tests(ref, schema, with_output)
    if res['verdict'] != 'accepted':
        problems.append(f'reference fails a curated case: {res["first_fail"]}')

    # 2. reference == brute oracle on generated inputs
    rng, names = random.Random(7), sorted(arms)
    ref_ns, brute_ns = H.load(ref), H.load(brute)
    checked = invalid = 0
    i = 0
    while checked < ORACLE_CHECKS and i < ORACLE_CHECKS * 4:
        inp = arms[names[i % len(names)]](rng, 1 + i % 12)
        i += 1
        if not valid(inp):
            invalid += 1  # generators may overshoot; hunting skips these too
            continue
        a, b = H._outcome(ref_ns, schema, inp), H._outcome(brute_ns, schema, inp)
        if a[0] != 'ok' or b[0] != 'ok' or not H.same(schema, a[1], b[1], inp):
            problems.append(f'reference and brute disagree on {inp}: {a} vs {b}')
            break
        checked += 1
    if checked < ORACLE_CHECKS and not problems:
        problems.append(f'only {checked} valid generated inputs out of {i}; generators make too many invalid ones')
    notes.append(f'reference = brute on {checked} generated inputs ({invalid} invalid skipped)')

    # 3. each planted bug is caught by hunting (and shrinks to something small)
    bug_tag = {b: blocks[b].lstrip().splitlines()[0].lstrip('# ').strip() for b in bugs}
    for b, tag in bug_tag.items():
        if tag not in meta['mistake_tags']:
            problems.append(f'{b}: first line must be "# <mistake tag>", got {tag!r}')
    shrunk = {}
    for b in bugs:
        hunted = H.hunt(blocks[b], ref, schema, gens, budget=ORACLE_CHECKS, seed=11)
        if not hunted['failure']:
            problems.append(f'{b} was not caught in {ORACLE_CHECKS} tries')
            continue
        small = H.shrink(blocks[b], ref, schema, gens, hunted['failure'])
        shrunk[b] = small
        notes.append(f'{b} caught after {hunted["failure"]["tries"]} tries, shrunk to {json.dumps(small["input"])}')

    # 4. tests shipped to the browser: examples + edge + seeded random, outputs from the reference
    tests, seen = [], set()
    for t in curated:
        out = H.invoke(ref_ns, schema, t['input'])
        key = json.dumps(t['input'], sort_keys=True)
        if key not in seen:
            seen.add(key)
            tests.append({'input': t['input'], 'output': out, 'kind': 'example' if t in blocks['examples'] else 'edge'})
    for b, small in shrunk.items():  # every planted bug's minimal input ships as an edge test
        key = json.dumps(small['input'], sort_keys=True)
        if key not in seen and valid(small['input']):
            seen.add(key)
            tests.append({'input': small['input'], 'output': H.invoke(ref_ns, schema, small['input']), 'kind': 'edge'})
    rng = random.Random(42)
    attempts = 0
    while sum(t['kind'] == 'random' for t in tests) < RANDOM_TESTS and attempts < 500:
        attempts += 1
        inp = arms[names[attempts % len(names)]](rng, 2 + attempts % 30)
        key = json.dumps(inp, sort_keys=True)
        if key in seen or not valid(inp):
            continue
        seen.add(key)
        tests.append({'input': inp, 'output': H.invoke(ref_ns, schema, inp), 'kind': 'random'})
    caught = [b for b in bugs if H.run_tests(blocks[b], schema, tests)['verdict'] != 'accepted']
    notes.append(f'{len(tests)} tests; they alone catch {len(caught)}/{len(bugs)} planted bugs')

    # 5. curated invariants: hold on the reference everywhere, and identify their own planted bug
    inv = blocks.get('invariants', '')
    preds = H.load_predicates(inv) if inv else {}
    for name, fn in preds.items():
        tag = name.replace('_', '-')
        if tag not in meta['mistake_tags']:
            problems.append(f'invariant {name}: {tag!r} is not a mistake tag')
            continue
        for t in tests:
            run = H.trace(ref, schema, t['input'])
            if not fn(run['steps'], run['input'], run.get('result')):
                problems.append(f'invariant {name} fails on the reference for {t["input"]}')
                break
        bug = next((b for b, bt in bug_tag.items() if bt == tag), None)
        if bug and bug in shrunk and 'error' not in shrunk[bug]:  # crashes are classified by their error
            passing = [t['input'] for t in tests
                       if H._outcome(H.load(blocks[bug]), schema, t['input']) == ('ok', t['output'])]
            res = H.validate(blocks[bug], schema, inv, passing, shrunk[bug]['input'], names=[name])['results'][name]
            if not res['valid']:
                problems.append(f'invariant {name} does not identify {bug}: {res}')
    if preds:
        notes.append(f'{len(preds)} invariant(s) hold on the reference and identify their bugs')

    # 6. fingerprints: how each planted bug behaves on fixed probes (outputs only; bug code never ships)
    probes = [t['input'] for t in tests if t['kind'] != 'random'][:12] + \
             [t['input'] for t in tests if t['kind'] == 'random'][:6]
    prints = {bug_tag[b]: H.probe(blocks[b], schema, probes) for b in bugs}
    ref_print = H.probe(ref, schema, probes)
    for tag, out in prints.items():
        if H.fingerprint_match(schema, probes, out, {'reference': ref_print}):
            problems.append(f'fingerprint of {tag} equals the reference on every probe')
    clash = [t for t in prints if H.fingerprint_match(schema, probes, prints[t], {o: v for o, v in prints.items() if o != t})]
    if clash:
        notes.append(f'bugs {clash} share a fingerprint; fingerprint collapse will pick the first')

    # 7. hint seeds never leak the reference (the same 8-token rule the live hint guard applies)
    for line in sections['hint_seeds'].splitlines():
        if H.overlaps(line, ref):
            problems.append(f'hint seed overlaps the reference by 8+ tokens: {line[:80]}')

    if problems:
        return None, problems, notes
    pack = {
        'schema': schema,
        'starter': meta.get('starter') or starter(schema),
        'examples': [{'input': t['input'], 'output': H.invoke(ref_ns, schema, t['input'])} for t in blocks['examples']],
        'tests': tests,
        'reference': ref,
        'brute': brute,
        'generators': gens,
        'invariants': inv,
        'invariant_docs': {n.replace('_', '-'): (f.__doc__ or '').strip() for n, f in preds.items()},
        'mistake_tags': meta['mistake_tags'],
        'mistake_families': dict(zip(meta['mistake_tags'], meta['mistake_families'])),
        'fingerprints': {'probes': probes, 'bugs': prints},
        'notes': {s: sections[s] for s in NOTE_SECTIONS},
        'statement': {'constraints': [l[2:].strip() for l in sections.get('constraints', '').splitlines() if l.startswith('- ')],
                      'complexity': meta.get('complexity')},
        'hint_seeds': sections['hint_seeds'],
    }
    return {'meta': meta, 'pack': pack, 'version': p['version']}, problems, notes


def pack_paths(slugs):
    if slugs:
        return [CONTENT / f'{s}.md' for s in slugs]
    return sorted(CONTENT.glob('*.md'))


def cmd_verify(slugs) -> list[dict]:
    good, failed = [], 0
    for path in pack_paths(slugs):
        if not path.exists():
            print(f'✗ {path.stem}: no such pack')
            failed += 1
            continue
        result, problems, notes = verify(path)
        mark = '✓' if result else '✗'
        print(f'{mark} {path.stem}')
        for n in notes:
            print(f'    · {n}')
        for prob in problems:
            print(f'    ✗ {prob}')
        if result:
            good.append(result)
        else:
            failed += 1
    print(f'\n{len(good)} passed, {failed} failed')
    return good if not failed else []


# ---------------------------------------------------------------- database
async def _upsert_catalog(db):
    """catalog.json -> questions + list positions, in a handful of bulk queries (one round trip per question
    over a remote link made a single dropped connection fatal)."""
    from sqlalchemy import delete, select
    from app.db import ListItem, Question
    items = json.loads((CONTENT / 'catalog.json').read_text(encoding='utf-8'))
    slugs = [it['slug'] for it in items]
    have = {q.slug: q for q in (await db.scalars(select(Question).where(Question.slug.in_(slugs)))).all()}
    for it in items:
        q = have.get(it['slug'])
        if q is None:
            q = have[it['slug']] = Question(slug=it['slug'])
            db.add(q)
        q.title, q.pattern, q.difficulty = it['title'], it['pattern'], it['difficulty']
        q.lc_url = f'https://leetcode.com/problems/{it["slug"]}/'
    await db.flush()
    await db.execute(delete(ListItem).where(ListItem.question_id.in_([have[s].id for s in slugs])))
    db.add_all([ListItem(list=name, question_id=have[it['slug']].id, position=pos)
                for it in items for name, pos in it['lists'].items()])
    await db.commit()
    return len(items)


def _dropped(e) -> bool:
    """A lost connection (Neon suspending or restarting compute, a network blip), not a real error."""
    from sqlalchemy.exc import DBAPIError, InterfaceError, OperationalError
    if isinstance(e, (OperationalError, InterfaceError, ConnectionError, TimeoutError, asyncio.TimeoutError)):
        return True
    return isinstance(e, DBAPIError) and bool(getattr(e, 'connection_invalidated', False))


async def _with_retry(label, work, tries=4):
    """Run work(db) in its own session and transaction; on a dropped connection, start over on a fresh one."""
    from app.db import Session, engine
    for n in range(1, tries + 1):
        try:
            async with Session() as db:
                return await work(db)
        except Exception as e:  # noqa: BLE001 - only dropped connections are retried
            if n == tries or not _dropped(e):
                raise
            print(f'  ! {label}: the database connection dropped ({type(e).__name__}); retrying {n}/{tries - 1}')
            await engine.dispose()
            await asyncio.sleep(2 * n)


async def _publish(results):
    """Catalog, then each question in its own short transaction, so a dropped connection costs one retry of one
    question instead of the whole run."""
    from sqlalchemy import func, select
    from app import rag
    from app.db import Question
    await _with_retry('catalog', _upsert_catalog)
    for r in results:
        slug = r['meta']['slug']

        async def one(db, r=r, slug=slug):
            q = await db.scalar(select(Question).where(Question.slug == slug))
            if q is None:
                raise SystemExit(f'{slug} is not in catalog.json')
            q.pack, q.content_version, q.updated_at = r['pack'], r['version'], func.now()
            n = await rag.ingest_question(db, q)  # I1-I4: notes -> chunks -> embeddings
            m = await rag.backfill_families(db, q)  # mistakes saved before families existed get one now
            await db.commit()
            return n, m

        n, m = await _with_retry(slug, one)
        print(f'  ingested {slug}: {n} chunks' + (f', {m} saved mistakes tagged with a family' if m else ''))


async def _catalog():
    n = await _with_retry('catalog', _upsert_catalog)
    print(f'catalog: {n} questions')


# ---------------------------------------------------------------- draft (W5): LLM drafts, verify judges
DRAFTS = CONTENT / 'drafts'
DRAFT_RULES = """You write one practice pack for the Crucible app, as a single Markdown file. Rules:
- Original writing only. Never copy the problem statement or any text from LeetCode, NeetCode or elsewhere. The
  summary section explains the task in your own words; the link is stored separately.
- Front matter keys: slug, title, pattern, difficulty, lists, schema, mistake_tags (exactly 3, kebab-case),
  mistake_families (one family per tag, same order, from: {families}), and
  `starter` only for design/codec kinds. Quote YAML types containing brackets, e.g. 'List[int]'.
- Notes: `## summary`, `## pattern`, `## key_insight`, `## invariant`, `## approach`, `## edge_cases`,
  `## mistakes` (one line per tag: `- tag: what goes wrong`), `## related`, `## hint_seeds` (`1:` .. `4:` lines,
  level 1 a concept nudge, level 4 an approach sketch in words; never code).
- Blocks: ```python reference```, ```python brute``` (obviously correct, slow is fine), ```python generators```
  (gen_*(rng, n) functions plus valid(inp); helpers they need live in the same block, never in the brute),
  ```json examples``` (input/output objects), and 3 ```python bug``` blocks whose first line is `# <mistake_tag>`.
  Every bug must be a realistic slip that some small input exposes, and must never loop forever.
- Reply with the Markdown file only."""
from app.rag import FAMILIES  # noqa: E402  (the draft writer must use the same family list as verify)
DRAFT_RULES = DRAFT_RULES.replace('{families}', ', '.join(FAMILIES))



def draft_graph(llm, repairs: int = 3):
    """write -> check -> (repair -> check)* -> save. Saving never publishes."""
    from langchain_core.messages import HumanMessage, SystemMessage
    from langgraph.graph import END, START, StateGraph
    from typing import TypedDict

    class S(TypedDict, total=False):
        slug: str
        entry: dict
        text: str
        problems: list
        tries: int
        path: str

    example = (CONTENT / 'longest-substring-without-repeating-characters.md').read_text(encoding='utf-8')

    def clean(raw) -> str:
        raw = raw if isinstance(raw, str) else json.dumps(raw)
        m = re.search(r'^---\n.*', raw, re.S | re.M)
        return (m.group(0) if m else raw).strip() + '\n'

    async def write(st):
        e = st['entry']
        msg = await llm.ainvoke([SystemMessage(DRAFT_RULES), HumanMessage(
            f"Format example (another problem):\n\n{example}\n\nNow write the pack for slug `{e['slug']}`: "
            f"{e['title']} ({e['difficulty']}, {e['pattern']}), lists {json.dumps(e['lists'])}.")])
        return {'text': clean(msg.content), 'tries': 0}

    async def check(st):
        DRAFTS.mkdir(exist_ok=True)
        path = DRAFTS / f"{st['slug']}.md"
        path.write_text(st['text'], encoding='utf-8')
        _, problems, _ = verify(path)
        print(f"  draft {st['slug']} try {st['tries'] + 1}: {'ok' if not problems else f'{len(problems)} problem(s)'}")
        return {'problems': problems, 'path': str(path)}

    async def repair(st):
        msg = await llm.ainvoke([SystemMessage(DRAFT_RULES), HumanMessage(
            f"The verifier rejected your pack:\n- " + '\n- '.join(st['problems'][:12]) +
            f"\n\nFix every problem and reply with the whole corrected file.\n\n{st['text']}")])
        return {'text': clean(msg.content), 'tries': st['tries'] + 1}

    def route(st):
        if not st['problems']:
            return END
        return 'repair' if st['tries'] < repairs else END

    g = StateGraph(S)
    g.add_node('write', write)
    g.add_node('check', check)
    g.add_node('repair', repair)
    g.add_edge(START, 'write')
    g.add_edge('write', 'check')
    g.add_edge('repair', 'check')
    g.add_conditional_edges('check', route, ['repair', END])
    return g.compile()


def admin_model(var: str):
    from app.agent import make_model
    spec, key = os.getenv(f'{var}_MODEL'), os.getenv(f'{var}_API_KEY')
    if not spec or not key:
        return None
    provider, model = spec.split(':', 1)
    return make_model(provider, model, key)


async def draft(slugs, llm=None, repairs: int = 3) -> dict:
    llm = llm or admin_model('DRAFT')
    if llm is None:
        raise SystemExit('draft needs DRAFT_MODEL=provider:model and DRAFT_API_KEY (admin key, never a user key)')
    catalog = {c['slug']: c for c in json.loads((CONTENT / 'catalog.json').read_text(encoding='utf-8'))}
    graph, out = draft_graph(llm, repairs), {}
    for slug in slugs:
        if slug not in catalog:
            print(f'✗ {slug}: not in catalog.json')
            continue
        st = await graph.ainvoke({'slug': slug, 'entry': catalog[slug]})
        out[slug] = st['problems']
        if st['problems']:
            print(f'✗ {slug}: still failing after {st["tries"]} repair(s); left at {st["path"]} for a human')
            for prob in st['problems'][:8]:
                print(f'    ✗ {prob}')
        else:
            print(f'✓ {slug}: verified draft at {st["path"]}. Review it, move it to content/, then publish.')
    return out


# ---------------------------------------------------------------- eval (W6): hint quality on planted bugs
THRESHOLDS = (0.0, 0.1, 0.2, 0.3, 0.4, 0.5)
JUDGE = """Rate one coding hint for a learner. The learner's code has this known slip: {slip}
Hint (level {level} of 4, where 1 is a vague nudge and 4 an approach sketch): {hint}
Score usefulness 1-5: does it point the learner toward the slip, at the right level, without giving the fix?
Reply with JSON only: {{"score": <1-5>, "why": "<one sentence>"}}"""


async def _eval_bug(graph, ctx, user_id, q, pack, tag, code, judge):
    import uuid as _uuid
    from langgraph.types import Command
    from app import agent
    run_id = str(_uuid.uuid4())
    cfg = {'configurable': {'thread_id': run_id}}
    payload = {'run_id': run_id, 'user_id': str(user_id), 'question_id': q.id, 'slug': q.slug, 'code': code}
    events, answers, nxt = [], ['hint', 'next', 'next', 'next', 'done'], payload
    while True:
        waiting = None
        async for mode, chunk in graph.astream(nxt, cfg, context=ctx, stream_mode=['custom', 'updates']):
            if mode == 'custom':
                events.append(chunk)
            elif '__interrupt__' in chunk:
                waiting = chunk['__interrupt__'][0].value
        if waiting is None:
            break
        if 'exec' in waiting:
            nxt = Command(resume=json.loads(H.run_json(json.dumps(waiting['exec']))))
        elif answers:
            nxt = Command(resume={'action': answers.pop(0)})
        else:
            break
    state = (await graph.aget_state(cfg)).values
    hints = [e for e in events if e.get('type') == 'hint']
    validated = [e for e in events if e.get('type') == 'step' and e.get('id') == 'validate' and e.get('valid')]
    leaks = [h for h in hints if h['level'] < 5 and any('overlaps' in p for p in agent.guard(h['text'], state, pack['reference']))]
    ungrounded = [h for h in hints if h['source'] == 'llm' and agent.guard(h['text'], {**state, 'hint_level': h['level']}, pack['reference'])]
    row = {'slug': q.slug, 'bug': tag, 'caught': bool([e for e in events if e.get('type') == 'ce']),
           'validated': bool(validated), 'tag': validated[0].get('mistake_tag') if validated else None,
           'abstained': any(e.get('type') == 'abstain' for e in events), 'hints': len(hints),
           'llm_hints': sum(h['source'] == 'llm' for h in hints), 'leaks': len(leaks), 'ungrounded': len(ungrounded),
           'llm_calls': state.get('llm_calls', 0), 'scores': []}
    row['collapsed'] = row['tag'] == tag
    row['source'] = validated[0].get('source', 'curated') if validated else None
    slip = dict(re.findall(r'^- ([\w-]+): (.+)$', pack['notes'].get('mistakes', ''), re.M)).get(tag, tag)
    if judge is not None:
        from app.agent import HumanMessage
        for h in hints:
            if h['level'] >= 5:
                continue
            try:
                raw = (await judge.ainvoke([HumanMessage(JUDGE.format(slip=slip, level=h['level'], hint=h['text']))])).content
                row['scores'].append(int(json.loads(re.search(r'\{.*\}', raw, re.S).group(0))['score']))
            except Exception:
                pass
    return row, state


async def _sweep(db, user_id, q, pack, tag):
    """Rerank threshold sweep for one bug: is the top kept chunk about this mistake, and is anything kept?"""
    from app import rag
    slip = dict(re.findall(r'^- ([\w-]+): (.+)$', pack['notes'].get('mistakes', ''), re.M)).get(tag, '')
    facts = {'mistake_tag': tag, 'slip': slip, 'invariant': pack['notes'].get('invariant', '')[:300]}
    out, saved = {}, rag.RERANK_MIN
    try:
        for t in THRESHOLDS:
            rag.RERANK_MIN = t
            r = await rag.retrieve(db, user_id=user_id, question=q, facts=facts, level=2)
            ctx = r['context']
            out[t] = {'kept': len(ctx), 'hit': bool(ctx) and (tag in (ctx[0]['tags'] or []) or ctx[0]['section'] == 'mistakes'),
                      'approach_leak': any(c['section'] == 'approach' for c in ctx)}
    finally:
        rag.RERANK_MIN = saved
    return out


# ---------------------------------------------------------------- RAG evals: memory across problems, chat retrieval
# Chat questions a learner might ask the coach, with the problems whose notes should come back. Negatives are small
# talk that should retrieve nothing. Written by hand; every slug is a published NeetCode 75 pack.
CHAT_EVAL = [
    ('explain the sliding window pattern and when the left edge should move',
     ['longest-substring-without-repeating-characters', 'longest-repeating-character-replacement', 'minimum-window-substring']),
    ('how do I detect a cycle in a linked list', ['linked-list-cycle']),
    ('when should I use a heap instead of sorting', ['find-median-from-data-stream', 'merge-k-sorted-lists', 'top-k-frequent-elements']),
    ('how does union find work for counting groups', ['number-of-connected-components-in-an-undirected-graph', 'graph-valid-tree']),
    ('what is a trie good for', ['implement-trie-prefix-tree', 'design-add-and-search-words-data-structure', 'word-search-ii']),
    ('two pointers moving inward on a sorted array', ['3sum', 'container-with-most-water', 'valid-palindrome']),
    ('dynamic programming for counting the number of ways', ['climbing-stairs', 'decode-ways', 'unique-paths']),
    ('should intervals that only touch be merged', ['merge-intervals', 'insert-interval', 'meeting-rooms', 'meeting-rooms-ii', 'non-overlapping-intervals']),
    ('binary search when the sorted array is rotated', ['find-minimum-in-rotated-sorted-array', 'search-in-rotated-sorted-array']),
    ('best running sum when every number is negative', ['maximum-subarray', 'maximum-product-subarray']),
    ('visit a tree level by level with a queue', ['binary-tree-level-order-traversal']),
    ('flood fill a grid to count connected land', ['number-of-islands', 'pacific-atlantic-water-flow']),
    ('topological order from prerequisites and detecting a cycle', ['course-schedule', 'alien-dictionary']),
    ('backtracking on a board without stepping on the same cell twice', ['word-search', 'word-search-ii']),
    ('expand around the center to find palindromes', ['longest-palindromic-substring', 'palindromic-substrings']),
    ('count the 1 bits of a number', ['number-of-1-bits', 'counting-bits']),
    ('use xor to find the number that is missing', ['missing-number']),
    ('encode a list of strings so it can be decoded again', ['encode-and-decode-strings']),
    ('turn a binary tree into a string and back', ['serialize-and-deserialize-binary-tree']),
    ('product of everything except the current element without division', ['product-of-array-except-self']),
    ('what key should I use to group anagrams', ['group-anagrams', 'valid-anagram']),
    ('rotate a square matrix in place', ['rotate-image']),
    ('check a binary search tree with lower and upper bounds', ['validate-binary-search-tree', 'kth-smallest-element-in-a-bst']),
    ('reverse a linked list without losing the next node', ['reverse-linked-list', 'reorder-list']),
]
CHAT_NEGATIVE = ['hi', 'thanks a lot!', 'ok cool', 'good morning', 'lol nice']


async def _eval_memory(questions) -> dict:
    """Personal memory across problems. Labels come from mistake families: two curated mistakes on different problems
    are "the same habit" when they share a family (broad ones excluded). Measures whether meaning alone (embedding
    neighbours + reranker) finds those pairs, to set PERSONAL_MIN, and how well new mistakes get a family."""
    from app import rag
    items = []
    for q in questions:
        notes = dict(re.findall(r'^- ([\w-]+): (.+)$', q.pack['notes'].get('mistakes', ''), re.M))
        for tag, fam in (q.pack.get('mistake_families') or {}).items():
            items.append({'slug': q.slug, 'pattern': q.pattern, 'tag': tag, 'slip': notes.get(tag, tag), 'family': fam})
    texts = [rag.signature_text(i['tag'], i['slip'], {'pattern': i['pattern']}) for i in items]  # no family: meaning only
    vecs = rag.models.docs(texts)
    pairs = []
    for a, va in enumerate(vecs):  # what recall() sees: the 8 nearest mistakes on other problems
        near = sorted((b for b in range(len(items)) if items[b]['slug'] != items[a]['slug']),
                      key=lambda b: -sum(x * y for x, y in zip(va, vecs[b])))[:8]
        for b, sc in zip(near, rag.models.rerank(texts[a], [texts[b] for b in near])):
            same = items[a]['family'] == items[b]['family'] and items[a]['family'] not in rag.BROAD
            pairs.append((sc, same))
    positives = sum(s for _, s in pairs) or 1
    sweep = {}
    for t in THRESHOLDS + (0.6, 0.7):
        kept = [s for sc, s in pairs if sc >= t]
        prec, rec = (sum(kept) / len(kept) if kept else 0.0), sum(kept) / positives
        f05 = (1.25 * prec * rec / (0.25 * prec + rec)) if prec + rec else 0.0  # precision first: a wrong "you did this before" hurts
        sweep[str(t)] = {'precision': round(prec, 3), 'recall': round(rec, 3), 'f0.5': round(f05, 3)}
    best = max(sweep, key=lambda t: sweep[t]['f0.5'])
    saved, fam_rows = rag.FAMILY_MIN, []
    try:
        rag.FAMILY_MIN = -1.0  # always answer, then measure accuracy by confidence below
        for i in items:
            guess = rag.nearest_family(i['slip'])
            q = rag.models.query(i['slip'])
            score = sum(x * y for x, y in zip(q, rag._family_vecs[guess]))
            fam_rows.append((score, guess == i['family']))
    finally:
        rag.FAMILY_MIN = saved
    fam_sweep = {}
    for t in (0.0, 0.4, 0.5, 0.55, 0.6, 0.7):
        kept = [ok for sc, ok in fam_rows if sc >= t]
        fam_sweep[str(t)] = {'coverage': round(len(kept) / len(fam_rows), 3),
                             'accuracy': round(sum(kept) / len(kept), 3) if kept else None}
    return {'mistakes': len(items), 'pairs': len(pairs), 'same_habit_pairs': int(positives),
            'personal_sweep': sweep, 'suggested_personal_min': float(best), 'family_guess_sweep': fam_sweep}


async def _eval_chat(questions, judge=None) -> dict:
    """Chat RAG: does a coach question bring back the right problems' notes, and does small talk bring back nothing?
    With a judge model, also compares answers written with and without the retrieved notes (order randomised)."""
    import uuid as _uuid
    from app import rag
    from app.db import Session
    solved, uid = [q.id for q in questions], _uuid.uuid4()  # everything counts as solved, so no section is hidden
    sweep, saved = {}, rag.CHAT_MIN
    try:
        async with Session() as db:
            for t in (0.1, 0.2, 0.3, 0.4, 0.5):
                rag.CHAT_MIN = t
                hits = kept = top = 0
                for text_, want in CHAT_EVAL:
                    notes = (await rag.chat_retrieve(db, user_id=uid, query=text_, solved=solved))['notes']
                    kept += len(notes)
                    hits += any(n['slug'] in want for n in notes)
                    top += bool(notes) and notes[0]['slug'] in want
                quiet = 0
                for line in CHAT_NEGATIVE:
                    quiet += not (await rag.chat_retrieve(db, user_id=uid, query=line, solved=solved))['notes']
                sweep[str(t)] = {'hit_at_4': round(hits / len(CHAT_EVAL), 3), 'top1': round(top / len(CHAT_EVAL), 3),
                                 'kept_avg': round(kept / len(CHAT_EVAL), 2), 'small_talk_empty': round(quiet / len(CHAT_NEGATIVE), 3)}
    finally:
        rag.CHAT_MIN = saved
    best = max(sweep, key=lambda t: (sweep[t]['hit_at_4'] + sweep[t]['small_talk_empty'], sweep[t]['top1']))
    out = {'questions': len(CHAT_EVAL), 'sweep': sweep, 'suggested_chat_min': float(best), 'judge': None}
    if judge is not None:
        from langchain_core.messages import HumanMessage, SystemMessage
        rnd, wins, ties, n = random.Random(7), 0, 0, 0
        system = ('You are a study coach for NeetCode 75 practice. Answer the learner in under 150 words. '
                  'Use the notes below only if they help.')
        async with Session() as db:
            for text_, _ in CHAT_EVAL:
                found = await rag.chat_retrieve(db, user_id=uid, query=text_, solved=solved)
                with_rag = (await judge.ainvoke([SystemMessage(system + rag.chat_context(found)), HumanMessage(text_)])).content
                plain = (await judge.ainvoke([SystemMessage(system), HumanMessage(text_)])).content
                flip = rnd.random() < 0.5
                a, b = (plain, with_rag) if flip else (with_rag, plain)
                verdict = (await judge.ainvoke([HumanMessage(
                    f'A learner practising NeetCode asked: {text_}\n\nAnswer A:\n{a}\n\nAnswer B:\n{b}\n\n'
                    'Which answer is more accurate, specific and useful for this learner? Reply with exactly one word: '
                    'A, B or tie.')])).content.strip().upper()
                n += 1
                if verdict.startswith('TIE'):
                    ties += 1
                elif verdict.startswith('B' if flip else 'A'):
                    wins += 1
        out['judge'] = {'compared': n, 'retrieval_wins': round(wins / n, 3), 'ties': round(ties / n, 3),
                        'plain_wins': round((n - wins - ties) / n, 3)}
    return out


async def evaluate_rag(questions=None, judge=None) -> dict:
    from sqlalchemy import select
    from app.db import Question, Session
    if questions is None:
        async with Session() as db:
            questions = (await db.scalars(select(Question).where(Question.pack.is_not(None)).order_by(Question.slug))).all()
    memory, chat = await _eval_memory(questions), await _eval_chat(questions, judge)
    print(f"\nmemory: {memory['mistakes']} curated mistakes, {memory['pairs']} neighbour pairs, "
          f"{memory['same_habit_pairs']} share a family")
    print('  meaning-only match (threshold: precision / recall):  ' + '  '.join(
        f"{t}: {v['precision']:.0%}/{v['recall']:.0%}" for t, v in memory['personal_sweep'].items()))
    print(f"  suggested PERSONAL_MIN={memory['suggested_personal_min']}  (now {os.getenv('PERSONAL_MIN', '0.35')})")
    print('  family guess for new mistakes (min cosine: coverage / accuracy):  ' + '  '.join(
        f"{t}: {v['coverage']:.0%}/{(v['accuracy'] or 0):.0%}" for t, v in memory['family_guess_sweep'].items()))
    print(f"chat: {chat['questions']} coach questions + {len(CHAT_NEGATIVE)} small-talk lines")
    print('  (threshold: right problem in top 4 / top 1 / small talk empty):  ' + '  '.join(
        f"{t}: {v['hit_at_4']:.0%}/{v['top1']:.0%}/{v['small_talk_empty']:.0%}" for t, v in chat['sweep'].items()))
    print(f"  suggested CHAT_MIN={chat['suggested_chat_min']}  (now {os.getenv('CHAT_MIN', '0.3')})")
    if chat['judge']:
        j = chat['judge']
        print(f"  judge, answers with vs without retrieval: retrieval wins {j['retrieval_wins']:.0%}, "
              f"ties {j['ties']:.0%}, plain wins {j['plain_wins']:.0%}")
    else:
        print('  judge comparison skipped (set EVAL_MODEL and EVAL_API_KEY)')
    if os.getenv('EMBEDDINGS') == 'fake':
        print('  note: EMBEDDINGS=fake, so these numbers say nothing about real retrieval quality')
    return {'memory': memory, 'chat': chat}


async def evaluate(slugs=None, ctx=None, judge=None, report: Path | None = None) -> dict:
    from sqlalchemy import delete, select
    from app import agent
    from app.db import Question, Session, User
    if ctx is None:
        m = admin_model('EVAL')
        ctx, judge = agent.Ctx(reasoning=m, fast=m), judge or m
    async with Session() as db:
        await db.execute(delete(User).where(User.provider == 'eval'))
        await db.commit()
        query = select(Question).where(Question.pack.is_not(None)).order_by(Question.slug)
        if slugs:
            query = query.where(Question.slug.in_(slugs))
        questions = (await db.scalars(query)).all()
    if not questions:
        raise SystemExit('no published packs to evaluate: run publish first')
    graph = await agent.get_graph()
    rows, sweep = [], {t: {'kept': 0, 'hit': 0, 'approach_leak': 0, 'n': 0} for t in THRESHOLDS}
    for q in questions:
        pack = q.pack
        blocks = parse_pack(CONTENT / f'{q.slug}.md')['blocks']  # planted bugs stay in content/, never in Neon
        for name in sorted(k for k in blocks if k.startswith('bug')):
            code = blocks[name]
            tag = code.lstrip().splitlines()[0].lstrip('# ').strip()
            async with Session() as db:  # a fresh learner per bug: first attempt, no personal memory
                u = User(provider='eval', provider_sub=f'{q.slug}/{tag}', email='eval@crucible.local')
                db.add(u)
                await db.commit()
            row, _ = await _eval_bug(graph, ctx, u.id, q, pack, tag, code, judge)
            # held out: the same bug with its own fingerprint removed, as an unseen mistake would be
            orig = agent.load_pack

            async def without_own_print(qid, _orig=orig, _tag=tag):
                qq, pk = await _orig(qid)
                fp = pk.get('fingerprints') or {}
                return qq, {**pk, 'fingerprints': {**fp, 'bugs': {t: v for t, v in fp.get('bugs', {}).items() if t != _tag}}}
            agent.load_pack = without_own_print
            try:
                held, _ = await _eval_bug(graph, agent.Ctx(reasoning=ctx.reasoning, fast=None), u.id, q, pack, tag, code, None)
            finally:
                agent.load_pack = orig
            row['held_out_tag'], row['held_out_collapsed'] = held['tag'], held['collapsed']
            rows.append(row)
            async with Session() as db:
                for t, r in (await _sweep(db, u.id, q, pack, tag)).items():
                    for k in ('kept', 'hit', 'approach_leak'):
                        sweep[t][k] += int(r[k])
                    sweep[t]['n'] += 1
            mark = '✓' if row['collapsed'] and not row['leaks'] else '·'
            print(f"  {mark} {q.slug} / {tag}: tag={row['tag']} hints={row['hints']} leaks={row['leaks']}"
                  + (f" score={sum(row['scores']) / len(row['scores']):.1f}" if row['scores'] else ''))
    n = len(rows)
    hinted = sum(r['hints'] for r in rows) or 1
    scores = [s for r in rows for s in r['scores']]
    summary = {
        'bugs': n,
        'caught': sum(r['caught'] for r in rows) / n,
        'collapse_accuracy': sum(r['collapsed'] for r in rows) / n,
        'collapse_held_out': sum(r['held_out_collapsed'] for r in rows) / n,
        'collapse_by_source': {src: sum(r['collapsed'] for r in rows if r['source'] == src) /
                               max(1, sum(r['source'] == src for r in rows)) for src in {r['source'] for r in rows}},
        'abstain_rate': sum(r['abstained'] for r in rows) / n,
        'leak_rate': sum(r['leaks'] for r in rows) / hinted,
        'ungrounded_llm_hints': sum(r['ungrounded'] for r in rows),
        'usefulness': (sum(scores) / len(scores)) if scores else None,
        'llm_calls_per_bug': sum(r['llm_calls'] for r in rows) / n,
        'rerank_sweep': {str(t): {'kept_avg': v['kept'] / max(v['n'], 1), 'top_hit': v['hit'] / max(v['n'], 1),
                                  'approach_leak': v['approach_leak']} for t, v in sweep.items()},
        'mode': 'llm' if ctx.fast is not None else 'no-key (curated invariants + seed hints)',
    }
    best = max(THRESHOLDS, key=lambda t: (sweep[t]['hit'], -abs(t - 0.2)))
    summary['suggested_rerank_min'] = best
    print(f"\n{n} planted bugs | caught {summary['caught']:.0%} | collapse {summary['collapse_accuracy']:.0%} "
          f"(held out {summary['collapse_held_out']:.0%}) | "
          f"abstain {summary['abstain_rate']:.0%} | leak rate {summary['leak_rate']:.2%} (target 0) | "
          f"usefulness {summary['usefulness'] if summary['usefulness'] is not None else 'n/a (no judge model)'}")
    print('rerank sweep (threshold: top-hit / kept):  ' + '  '.join(
        f"{t}: {v['top_hit']:.0%}/{v['kept_avg']:.1f}" for t, v in summary['rerank_sweep'].items()))
    print(f"suggested RERANK_MIN={best}")
    summary['rag'] = await evaluate_rag(questions, judge)
    async with Session() as db:
        await db.execute(delete(User).where(User.provider == 'eval'))
        await db.commit()
    if report:
        report.write_text(json.dumps({'summary': summary, 'rows': rows}, indent=2), encoding='utf-8')
        print(f'report: {report}')
    await agent.close_graph()
    return summary


# ---------------------------------------------------------------- demo account
DEMO = {'email': 'demo@crucible.dev', 'password': 'crucible-demo', 'username': 'demo_coder'}
DEMO_SOLVED = ['contains-duplicate', 'valid-anagram', 'two-sum', 'valid-palindrome', 'best-time-to-buy-and-sell-stock',
               'valid-parentheses', 'climbing-stairs', 'maximum-depth-of-binary-tree']
DEMO_SLIPS = [('longest-substring-without-repeating-characters', 'bug1'), ('maximum-subarray', 'bug1'),
              ('house-robber', 'bug2'),
              ('reverse-linked-list', 'bug2')]  # same family as the first (state updated wrongly): a habit across patterns


async def demo_user() -> None:
    """A ready-made email account with a little history: solved problems, wrong attempts, hints and blind spots.
    Re-running it resets the account. Every result comes from running the pack's own code, never made up."""
    from datetime import timedelta
    from sqlalchemy import delete, select
    from app import rag
    from app.auth import create_email_user
    from app.db import Progress, Question, Session, User, record_attempt
    async with Session() as db:
        await db.execute(delete(User).where(User.provider == 'email', User.provider_sub == DEMO['email']))
        await db.execute(delete(User).where(User.username == DEMO['username']))
        await db.commit()
        u = await create_email_user(db, DEMO['email'], DEMO['password'], username=DEMO['username'], name='Demo Coder',
                                    email_verified_at=datetime.now(timezone.utc),
                                    avatar={'bg': 3, 'skin': 1, 'hair': 4, 'hairColor': 1, 'eyes': 0, 'mouth': 1, 'acc': 2},
                                    track='nc75')
        qs = {q.slug: q for q in (await db.scalars(select(Question).where(Question.pack.is_not(None)))).all()}
        missing = [s for s in DEMO_SOLVED + [s for s, _ in DEMO_SLIPS] if s not in qs]
        if missing:
            raise SystemExit(f'publish these first: {", ".join(missing)}')
        made = []
        for slug in DEMO_SOLVED:
            q = qs[slug]
            res = H.run_tests(q.pack['reference'], q.pack['schema'], q.pack['tests'])
            made.append(await record_attempt(db, user_id=u.id, question=q, code=q.pack['reference'], verdict='accepted',
                                             passed=res['passed'], total=res['total'], runtime_ms=None, ce=None,
                                             trace=None, hint_level=0, hints=[]))
        for slug, bug in DEMO_SLIPS:
            q = qs[slug]
            code = parse_pack(CONTENT / f'{slug}.md')['blocks'][bug]
            tag = code.lstrip().splitlines()[0].lstrip('# ').strip()
            code = '\n'.join(code.splitlines()[1:])  # the tag comment is not part of what a learner types
            res = H.run_tests(code, q.pack['schema'], q.pack['tests'])
            hunted = H.hunt(code, q.pack['reference'], q.pack['schema'], q.pack['generators'], budget=600, seed=1)
            ce = H.shrink(code, q.pack['reference'], q.pack['schema'], q.pack['generators'], hunted['failure'])
            ce = {k: ce[k] for k in ('input', 'expected', 'got', 'error') if k in ce}
            seeds = dict(re.findall(r'^- L(\d): (.+)$', q.pack['hint_seeds'], re.M))
            hints = [{'text': seeds[str(lv)], 'level': lv, 'source': 'template'} for lv in (1, 2) if str(lv) in seeds]
            a = await record_attempt(db, user_id=u.id, question=q, code=code, verdict=res['verdict'],
                                     passed=res['passed'], total=res['total'], runtime_ms=None, ce=ce,
                                     trace=H.trace(code, q.pack['schema'], ce['input']), hint_level=len(hints), hints=hints)
            made.append(a)
            slip = dict(re.findall(r'^- ([\w-]+): (.+)$', q.pack['notes'].get('mistakes', ''), re.M)).get(tag, '')
            await rag.write_memory(db, user_id=u.id, question=q, attempt_id=a.id, tag=tag, slip=slip,
                                   facets={'pattern': q.pattern, 'invariant': slip, 'source': 'fingerprint'})
        # spread the history over the last three weeks so the streak and activity grid have something to show
        await db.flush()
        now = datetime.now(timezone.utc)
        for i, a in enumerate(reversed(made)):
            a.created_at = now - timedelta(days=0 if i < 2 else i // 2, hours=i)
        for p in (await db.scalars(select(Progress).where(Progress.user_id == u.id))).all():
            times = [a.created_at for a in made if a.question_id == p.question_id]
            p.last_attempt_at = max(times)
            if p.solved_at:
                p.solved_at = min(times)
        await db.commit()
    print(f"demo account ready: {DEMO['email']} / {DEMO['password']}  (@{DEMO['username']}, "
          f"{len(DEMO_SOLVED)} solved, {len(DEMO_SLIPS)} mistakes with hints)")


def serve(port: int = 8000) -> None:
    import uvicorn
    server = uvicorn.Server(uvicorn.Config('app.main:app', host='127.0.0.1', port=port))
    asyncio.run(server.serve())  # our loop, so the policy above applies


async def prune() -> None:
    from app import agent
    print('removed', await agent.prune_runs())
    async with agent._pool.connection() as conn:  # autocommit, so VACUUM is allowed
        for t in ('checkpoints', 'checkpoint_writes', 'checkpoint_blobs'):
            await conn.execute(f'VACUUM FULL {t}')
        cur = await conn.execute("""SELECT pg_size_pretty(sum(pg_total_relation_size(t::regclass))) AS size
            FROM unnest(array['checkpoints', 'checkpoint_writes', 'checkpoint_blobs']) t""")
        print('run history now takes', (await cur.fetchone())['size'])
    await agent.close_graph()


def main(argv):
    if not argv or argv[0] not in ('catalog', 'verify', 'publish', 'draft', 'eval', 'demo-user', 'serve', 'prune'):
        print(__doc__)
        return 1
    cmd, slugs = argv[0], argv[1:]
    if cmd == 'catalog':
        asyncio.run(_catalog())
    elif cmd == 'serve':
        serve(int(slugs[0]) if slugs else 8000)
    elif cmd == 'demo-user':
        asyncio.run(demo_user())
    elif cmd == 'prune':
        asyncio.run(prune())
    elif cmd == 'draft':
        if not slugs:
            print('usage: python build.py draft slug [slug ...]')
            return 1
        return 0 if not any(asyncio.run(draft(slugs)).values()) else 1
    elif cmd == 'eval' and '--rag' in slugs:  # only the retrieval evals (fast): memory across problems, chat
        out = asyncio.run(evaluate_rag(judge=admin_model('EVAL')))
        (ROOT / 'eval-rag-report.json').write_text(json.dumps(out, indent=2), encoding='utf-8')
        return 0
    elif cmd == 'eval':
        summary = asyncio.run(evaluate(slugs or None, report=ROOT / 'eval-report.json'))
        return 0 if summary['leak_rate'] == 0 else 1
    elif cmd == 'verify':
        return 0 if cmd_verify(slugs) else 1
    else:
        good = cmd_verify(slugs)
        if not good:
            print('nothing published: fix the failures first')
            return 1
        asyncio.run(_publish(good))
        print(f'published {len(good)} pack(s)')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
