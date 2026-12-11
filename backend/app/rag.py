"""RAG (Plan v2 section 04).

Two corpora: curated notes (note_chunks, shared) and personal memory (failure_signatures, per user).
Queries are built from executed facts (failing input, broken invariant, mistake tag, line), never from
raw code, so comments in the user's code cannot steer retrieval.

Ingestion  I1 notes Markdown -> I2 split by section -> I3 tags -> I4 embed + index -> I5 memory writer
Retrieval  R1 three queries -> R2 filtered hybrid SQL -> R3 RRF -> R4 cross-encoder rerank -> R5 packer
"""
import hashlib
import math
import os
import re
from datetime import datetime, timezone

from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from .db import FailureSignature, NoteChunk, Question

EMBED_MODEL = 'BAAI/bge-small-en-v1.5'        # 384-d
RERANK_MODEL = 'Xenova/ms-marco-MiniLM-L-6-v2'
RERANK_MIN = float(os.getenv('RERANK_MIN', '0.2'))  # probability after sigmoid; tuned in Phase 3 evals
TOKEN_BUDGET = 1200
RRF_K = 60
SECTIONS = ['summary', 'pattern', 'key_insight', 'invariant', 'approach', 'edge_cases', 'mistakes', 'related']
CHAT_MIN = float(os.getenv('CHAT_MIN', '0.3'))          # chat: a note or past mistake must score this to be used
PERSONAL_MIN = float(os.getenv('PERSONAL_MIN', '0.35'))  # hints: "you did this before" without a shared family
FAMILY_MIN = float(os.getenv('FAMILY_MIN', '0.55'))      # cosine needed to give a new (model-found) mistake a family

# Mistake families: every curated mistake tag belongs to one (front matter `mistake_families`), so the same habit is
# recognised across problems and patterns: stopping one short on Binary Search and on Contains Duplicate.
FAMILIES = {
    'off-by-one': 'A bound or count is off by one: a loop stops one short, a length or slice end is one too long or short.',
    'edge-input': 'Breaks on empty, single, null or zero input: a missing null check or special case.',
    'wrong-comparison': 'A comparison or condition is wrong: inverted, strict instead of non-strict, touching treated as overlapping, or comparing the wrong values.',
    'greedy-choice': 'Takes a greedy or local choice where every option has to be considered (search or DP).',
    'partial-check': 'Checks only part of the input: only neighbours, one direction, one start point, only the root or only the first item.',
    'ordering': 'Gets order wrong: assumes sorted input, loses positions by sorting, ignores time order, or walks in the wrong order.',
    'duplicates': 'Handles repeats wrongly: reports the same result twice, drops repeated items, or counts distinct values instead of all.',
    'reuse': 'Uses the same element, index or cell twice, or never reuses one that may be reused.',
    'state-update': 'Updates running state wrongly: a pointer moves back, a window never shrinks or resets too far, a value is overwritten before it is read, or state is not restored.',
    'initial-value': 'Starts from the wrong value or base case: best starts at 0, edges start at 0, base cases shifted.',
    'wrong-output': 'Returns the wrong thing: values instead of positions, counts instead of items, the input instead of a copy, a placeholder, or nothing.',
    'wrong-model': 'Solves a different problem: a shortcut formula, a set instead of counts, substring instead of subsequence, or a different rule.',
    'incomplete-work': 'Stops part-way: no recursion, only one level, forgets the leftover part, a missing second pass or a missing end marker.',
    'graph-structure': 'Misreads graph or tree structure: misses cycles or connectivity, misuses visited, treats edges as one-way, or loses the shape.',
    'encoding': 'Encodes or parses wrongly: separators inside data, missing length or end markers, single-digit parsing, missing bit padding.',
    'arithmetic': 'Arithmetic slips: integer division, signs and negatives, carries, division by zero, or the wrong bit operation.',
    'too-slow': 'Correct answers but too slow for the input size: a nested loop or repeated work where one pass is enough.',
}
GENERIC_FAMILY = {'inverted-result': 'wrong-comparison', 'too-slow': 'too-slow'}  # tags the agent assigns itself
BROAD = {'wrong-model'}  # too wide to count as "the same habit" without the reranker agreeing
STOP = set('the and for with from that this then than into when what which only each every one two its are was'
           ' not but has have had any all you your their them they there also can just'.split())


# ---------------------------------------------------------------- models (local CPU, never the user's key)
class _Models:
    """fastembed runs on our server: Groq and Claude offer no embeddings, so vectors cannot depend on the user's key.
    EMBEDDINGS=fake swaps in a deterministic hashing model for tests and offline development."""

    def __init__(self):
        self._embed = self._rerank = None

    def _load(self):
        if self._embed is None:
            from fastembed import TextEmbedding
            from fastembed.rerank.cross_encoder import TextCrossEncoder
            self._embed = TextEmbedding(EMBED_MODEL)
            self._rerank = TextCrossEncoder(RERANK_MODEL)

    def docs(self, texts):
        if os.getenv('EMBEDDINGS') == 'fake':
            return [_hash_vec(t) for t in texts]
        self._load()
        return [list(map(float, v)) for v in self._embed.passage_embed(texts)]

    def query(self, q):
        if os.getenv('EMBEDDINGS') == 'fake':
            return _hash_vec(q)
        self._load()
        return list(map(float, next(iter(self._embed.query_embed(q)))))

    def rerank(self, q, docs):
        if not docs:
            return []
        if os.getenv('EMBEDDINGS') == 'fake':
            qw = set(_words(q))
            return [len(qw & set(_words(d))) / (len(qw) or 1) for d in docs]
        self._load()
        return [1 / (1 + math.exp(-s)) for s in self._rerank.rerank(q, docs)]


models = _Models()


def _words(t):
    return [w for w in re.findall(r'[a-z0-9]+', t.lower().replace('-', ' ')) if len(w) > 2]


def _hash_vec(t, dim=384):
    v = [0.0] * dim
    for w in _words(t):
        h = int(hashlib.md5(w.encode()).hexdigest(), 16)
        v[h % dim] += 1.0 if (h >> 9) & 1 else -1.0
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    return [x / n for x in v]


def _vec(v):
    return '[' + ','.join(f'{x:.6f}' for x in v) + ']'


# ---------------------------------------------------------------- ingestion (I1-I4)
def chunk_pack(title, pack):
    """I2 + I3: one chunk per section; the mistakes section splits into one chunk per mistake tag."""
    out = []
    for section in SECTIONS:
        body = (pack.get('notes') or {}).get(section, '').strip()
        if not body:
            continue
        if section == 'mistakes':
            for m in re.finditer(r'^- ([\w-]+): (.+)$', body, re.M):
                out.append(('mistakes', f'{title} — mistake {m.group(1)}: {m.group(2)}', [m.group(1)]))
        else:
            out.append((section, f'{title} — {section.replace("_", " ")}: {body}', []))
    return out


async def ingest_question(db: AsyncSession, q: Question) -> int:
    """I4: embed every chunk into pgvector (HNSW) with a generated tsvector beside it. Runs on publish."""
    await db.execute(delete(NoteChunk).where(NoteChunk.question_id == q.id))
    if not q.pack:
        return 0
    chunks = chunk_pack(q.title, q.pack)
    vecs = models.docs([c[1] for c in chunks])
    for (section, body, tags), vec in zip(chunks, vecs):
        db.add(NoteChunk(question_id=q.id, section=section, text=body, mistake_tags=tags, embedding=vec))
    return len(chunks)


def signature_text(tag, slip, facets):
    """The failure signature, as text: mistake tag, slip, pattern, invariant and family."""
    fam = facets.get('family')
    return (f'{tag}: {slip}. Pattern: {facets.get("pattern", "")}. Rule: {facets.get("invariant", "")}'
            + (f'. Family: {_label(fam)}' if fam else ''))


_family_vecs: dict[str, list[float]] = {}


def nearest_family(text_: str):
    """For a mistake with no curated family (one the user's model diagnosed): the closest family by meaning, if close."""
    if not text_.strip():
        return None
    if not _family_vecs:
        _family_vecs.update(zip(FAMILIES, models.docs([f'{k.replace("-", " ")}: {v}' for k, v in FAMILIES.items()])))
    q = models.query(text_)
    best, score = max(((k, sum(a * b for a, b in zip(q, v))) for k, v in _family_vecs.items()), key=lambda x: x[1])
    return best if score >= FAMILY_MIN else None


def family_of(pack: dict | None, tag: str | None, slip: str = '') -> str | None:
    return ((pack or {}).get('mistake_families') or {}).get(tag) or GENERIC_FAMILY.get(tag) or nearest_family(slip)


async def backfill_families(db: AsyncSession, q: Question) -> int:
    """Mistakes saved before families existed: tag them from the pack, so blind spots and memory can group them."""
    n = 0
    for tag, fam in ((q.pack or {}).get('mistake_families') or {}).items():
        r = await db.execute(text("UPDATE failure_signatures SET facets = facets || jsonb_build_object('family', CAST(:f AS text)) "
                                  "WHERE question_id = :qid AND mistake_tag = :tag AND NOT (facets ? 'family')"),
                             {'f': fam, 'qid': q.id, 'tag': tag})
        n += r.rowcount or 0
    return n


async def write_memory(db: AsyncSession, *, user_id, question: Question, attempt_id, tag, slip, facets) -> None:
    """I5: after each validated failure, store its signature (and its family) for personal memory."""
    facets = {**facets, 'family': facets.get('family') or family_of(question.pack, tag, slip)}
    vec = models.docs([signature_text(tag, slip, facets)])[0]
    db.add(FailureSignature(user_id=user_id, question_id=question.id, attempt_id=attempt_id, mistake_tag=tag,
                            slip=slip, facets=facets, embedding=vec))


# ---------------------------------------------------------------- retrieval (R1-R5)
HYBRID_SQL = text('''
WITH scope AS (
    SELECT c.id, c.question_id, c.section, c.text, c.mistake_tags, c.embedding, c.tsv
    FROM note_chunks c JOIN questions q ON q.id = c.question_id
    WHERE (c.question_id = :qid OR q.pattern = :pattern)
      AND (c.question_id = :qid OR c.section NOT IN ('approach', 'summary'))
),
vec AS (
    SELECT id, row_number() OVER (ORDER BY embedding <=> CAST(:qvec AS vector)) AS r
    FROM scope ORDER BY embedding <=> CAST(:qvec AS vector) LIMIT 20
),
kw AS (
    SELECT id, row_number() OVER (ORDER BY ts_rank_cd(tsv, to_tsquery('english', :tsq)) DESC) AS r
    FROM scope WHERE :tsq <> '' AND tsv @@ to_tsquery('english', :tsq) LIMIT 20
)
SELECT s.id, s.question_id, s.section, s.text, s.mistake_tags,
       COALESCE(1.0 / (:k + vec.r), 0) + COALESCE(1.0 / (:k + kw.r), 0)
         + CASE WHEN s.question_id = :qid THEN 0.002 ELSE 0 END AS rrf
FROM scope s LEFT JOIN vec ON vec.id = s.id LEFT JOIN kw ON kw.id = s.id
WHERE vec.id IS NOT NULL OR kw.id IS NOT NULL
ORDER BY rrf DESC LIMIT 12
''')

PERSONAL_SQL = text('''
SELECT f.mistake_tag, f.slip, f.facets, f.created_at, q.title, q.slug, q.pattern
FROM failure_signatures f JOIN questions q ON q.id = f.question_id
WHERE f.user_id = :uid AND f.question_id <> :qid
ORDER BY f.embedding <=> CAST(:qvec AS vector) LIMIT 8
''')

# Chat: every problem's notes, except the current problem (already in the prompt). For problems the learner has not
# solved, the approach and key insight stay hidden, so the coach cannot spoil a problem they have not done yet.
CHAT_SQL = text('''
WITH scope AS (
    SELECT c.id, c.question_id, c.section, c.text, c.embedding, c.tsv, q.slug, q.title
    FROM note_chunks c JOIN questions q ON q.id = c.question_id
    WHERE c.question_id <> :qid
      AND (c.question_id = ANY(CAST(:solved AS int[])) OR c.section NOT IN ('approach', 'key_insight'))
),
vec AS (
    SELECT id, row_number() OVER (ORDER BY embedding <=> CAST(:qvec AS vector)) AS r
    FROM scope ORDER BY embedding <=> CAST(:qvec AS vector) LIMIT 20
),
kw AS (
    SELECT id, row_number() OVER (ORDER BY ts_rank_cd(tsv, to_tsquery('english', :tsq)) DESC) AS r
    FROM scope WHERE :tsq <> '' AND tsv @@ to_tsquery('english', :tsq) LIMIT 20
)
SELECT s.id, s.question_id, s.section, s.text, s.slug, s.title,
       COALESCE(1.0 / (:k + vec.r), 0) + COALESCE(1.0 / (:k + kw.r), 0) AS rrf
FROM scope s LEFT JOIN vec ON vec.id = s.id LEFT JOIN kw ON kw.id = s.id
WHERE vec.id IS NOT NULL OR kw.id IS NOT NULL
ORDER BY rrf DESC LIMIT 12
''')

MINE_SQL = text('''
SELECT f.mistake_tag, f.slip, f.facets, f.created_at, q.title, q.slug, q.pattern
FROM failure_signatures f JOIN questions q ON q.id = f.question_id
WHERE f.user_id = :uid
ORDER BY f.embedding <=> CAST(:qvec AS vector) LIMIT 10
''')


def build_queries(question: Question, facts: dict) -> dict:
    """R1: three queries, all from executed facts."""
    tag, slip = facts.get('mistake_tag') or '', facts.get('slip') or ''
    inv = facts.get('invariant') or ''
    return {
        'mistake': f'{tag.replace("-", " ")} {slip}'.strip(),
        'concept': f'{question.pattern} {inv}'.strip(),
        'personal': signature_text(tag, slip, {'pattern': question.pattern, 'invariant': inv,
                                               'family': facts.get('family')}),
    }


def _tsquery(q):
    words = [w for w in dict.fromkeys(_words(q)) if w not in STOP][:12]
    return ' | '.join(words)


async def _hybrid(db, question, q):
    rows = (await db.execute(HYBRID_SQL, {'qid': question.id, 'pattern': question.pattern, 'k': RRF_K,
                                          'qvec': _vec(models.query(q)), 'tsq': _tsquery(q)})).mappings().all()
    return [dict(r) for r in rows]


def _label(family):
    return (family or '').replace('-', ' ')


async def recall(db: AsyncSession, *, user_id, question: Question, tag, family, query) -> dict | None:
    """Personal memory for a hint: the same habit on other problems. A past mistake counts when it has the same tag,
    or the same family (not a broad one), or the reranker says it is the same slip. Newest strong match first."""
    rows = (await db.execute(PERSONAL_SQL, {'uid': user_id, 'qid': question.id,
                                            'qvec': _vec(models.query(query))})).mappings().all()
    if not rows:
        return None
    scores = models.rerank(query, [signature_text(r['mistake_tag'], r['slip'], {**(r['facets'] or {}),
                                                                               'pattern': r['pattern']}) for r in rows])
    hits = []
    for r, sc in zip(rows, scores):
        fam = (r['facets'] or {}).get('family')
        why = ('tag' if r['mistake_tag'] == tag else 'family' if family and fam == family and family not in BROAD
               else 'meaning' if sc >= PERSONAL_MIN else None)
        if why:
            hits.append({'why': why, 'score': round(sc, 3), 'family': fam, 'mistake_tag': r['mistake_tag'],
                         'title': r['title'], 'slug': r['slug'], 'created_at': r['created_at']})
    if not hits:
        return None
    hits.sort(key=lambda h: (('tag', 'family', 'meaning').index(h['why']), -h['created_at'].timestamp()))
    best, others = hits[0], {h['slug'] for h in hits[1:]} - {hits[0]['slug']}
    kind = ('this same mistake' if best['why'] == 'tag' else f'this kind of mistake ({_label(best["family"])})'
            if best['why'] == 'family' else 'a very similar mistake')
    more = f', and on {len(others)} other problem{"s" if len(others) > 1 else ""}' if others else ''
    return {'mistake_tag': best['mistake_tag'], 'family': best['family'], 'why': best['why'], 'title': best['title'],
            'slug': best['slug'], 'when': _age(best['created_at']), 'matches': len(hits),
            'text': f'You made {kind} on {best["title"]}, {_age(best["created_at"])}{more}.'}


async def chat_retrieve(db: AsyncSession, *, user_id, query: str, exclude_qid: int | None = None,
                        solved=()) -> dict:
    """Chat RAG: notes from every problem (spoiler rule above) plus the learner's own past mistakes, reranked against
    their message. Only what clears CHAT_MIN is used, so small talk retrieves nothing."""
    q = query.strip()[-600:]
    if len(_words(q)) < 2:
        return {'notes': [], 'mistakes': []}
    qvec = _vec(models.query(q))
    rows = [dict(r) for r in (await db.execute(CHAT_SQL, {'qid': exclude_qid or -1, 'solved': list(solved), 'k': RRF_K,
                                                          'qvec': qvec, 'tsq': _tsquery(q)})).mappings().all()]
    for r, sc in zip(rows, models.rerank(q, [r['text'] for r in rows])):
        r['score'] = round(sc, 3)
    notes, used = [], 0
    for r in sorted(rows, key=lambda r: -r['score']):
        if r['score'] < CHAT_MIN or len(notes) == 4 or used + len(r['text']) // 4 > 900:
            break
        notes.append({'slug': r['slug'], 'title': r['title'], 'section': r['section'], 'text': r['text'],
                      'score': r['score']})
        used += len(r['text']) // 4
    mine = (await db.execute(MINE_SQL, {'uid': user_id, 'qvec': qvec})).mappings().all()
    texts = [f'{m["title"]}: {m["mistake_tag"].replace("-", " ")}, {_label((m["facets"] or {}).get("family"))}. '
             f'{m["slip"]}' for m in mine]
    mistakes = [{'slug': m['slug'], 'title': m['title'], 'mistake_tag': m['mistake_tag'],
                 'family': (m['facets'] or {}).get('family'), 'slip': m['slip'], 'when': _age(m['created_at']),
                 'score': round(sc, 3)}
                for m, sc in sorted(zip(mine, models.rerank(q, texts)), key=lambda x: -x[1]) if sc >= CHAT_MIN][:3]
    return {'notes': notes, 'mistakes': mistakes}


def chat_context(found: dict) -> str:
    """The retrieved block for the chat prompt. Empty when nothing cleared the bar."""
    lines = [f"- [notes · {n['title']} (/problems/{n['slug']}) · {n['section'].replace('_', ' ')}] {n['text']}"
             for n in found['notes']]
    lines += [f"- [their mistake · {m['title']} (/problems/{m['slug']}) · {m['when']} · {_label(m['family']) or m['mistake_tag']}]"
              f" {m['slip']}" for m in found['mistakes']]
    if not lines:
        return ''
    return ('\n\n## Retrieved for this message\nFrom Crucible\'s curated notes and their own mistake history. Use what '
            'is relevant and ignore the rest; when you use one, name the problem and link it. Never invent other '
            'notes or past mistakes.\n' + '\n'.join(lines))


def chat_sources(found: dict) -> list[dict]:
    """What the UI shows under a reply."""
    return ([{'kind': 'note', 'slug': n['slug'], 'title': n['title'], 'section': n['section']} for n in found['notes']]
            + [{'kind': 'mistake', 'slug': m['slug'], 'title': m['title'], 'when': m['when'],
                'family': m['family'] or m['mistake_tag']} for m in found['mistakes']])


def _age(dt):
    days = (datetime.now(timezone.utc) - dt).days
    if days < 1:
        return 'today'
    if days < 14:
        return f'{days} day{"s" if days > 1 else ""} ago'
    return f'{days // 7} weeks ago'


async def retrieve(db: AsyncSession, *, user_id, question: Question, facts: dict, level: int) -> dict:
    queries = build_queries(question, facts)
    # R2 + R3: hybrid search per query, fused by RRF across queries too
    fused = {}
    for name in ('mistake', 'concept'):
        if not queries[name]:
            continue
        for rank, row in enumerate(await _hybrid(db, question, queries[name])):
            entry = fused.setdefault(row['id'], {**row, 'rrf': 0.0})
            entry['rrf'] += 1.0 / (RRF_K + rank + 1)
    candidates = sorted(fused.values(), key=lambda r: -r['rrf'])[:12]
    # R4: cross-encoder keeps the top 4 above the threshold
    rerank_q = f'{queries["mistake"]} {queries["concept"]}'
    scores = models.rerank(rerank_q, [c['text'] for c in candidates])
    for c, s in zip(candidates, scores):
        c['score'] = round(s, 3)
    kept = [c for c in sorted(candidates, key=lambda c: -c['score']) if c['score'] >= RERANK_MIN][:4]
    # R5: hint-level policy + token budget (about 4 characters a token)
    if level < 4:
        kept = [c for c in kept if c['section'] != 'approach']
    packed, used = [], 0
    for c in kept:
        cost = len(c['text']) // 4
        if used + cost > TOKEN_BUDGET:
            break
        packed.append({'section': c['section'], 'text': c['text'], 'score': c['score'], 'tags': c['mistake_tags']})
        used += cost
    personal = await recall(db, user_id=user_id, question=question, tag=facts.get('mistake_tag'),
                            family=facts.get('family'), query=queries['personal']) if facts.get('mistake_tag') else None
    return {'queries': queries, 'context': packed, 'personal': personal, 'tokens': used}
