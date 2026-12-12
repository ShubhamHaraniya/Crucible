"""Phase 2: the agent graph, BYOK keys, RAG, hint guard and ladder.

The "browser" here is app.harness.run_json, exactly what the Pyodide worker calls. The LLM is a scripted fake,
which also exercises the JSON-mode fallback (fake models have no tool calling).
"""
import base64
import json
import os
import uuid

os.environ.setdefault('ENV', 'dev')
os.environ.setdefault('EMBEDDINGS', 'fake')
os.environ.setdefault('MASTER_KEY', base64.b64encode(b'k' * 32).decode())

from httpx import ASGITransport, AsyncClient
from langchain_core.language_models.fake_chat_models import FakeListChatModel
from langgraph.types import Command
from sqlalchemy import delete, select

from app import agent, harness as H, rag
from app.db import Attempt, FailureSignature, Progress, ProviderKey, Question, Session, User
from app.main import app
from build import CONTENT, parse_pack

SLUG = 'longest-substring-without-repeating-characters'
PACK = parse_pack(CONTENT / f'{SLUG}.md')
BUGGY = PACK['blocks']['bug1']   # left = last[c] + 1 without max
FIXED = PACK['blocks']['reference']


async def make_user(name):
    async with Session() as db:
        await db.execute(delete(User).where(User.provider == 'dev', User.provider_sub == name))
        u = User(provider='dev', provider_sub=name, username=f'{name}_p2', email=f'{name}@dev.local')
        db.add(u)
        await db.commit()
        return u


async def qid(slug=SLUG):
    async with Session() as db:
        return (await db.scalar(select(Question).where(Question.slug == slug))).id


async def drive(graph, payload, config, ctx, answers=(), ask_hint=True):
    """Run until the graph waits for the user. Browser interrupts are executed by the harness.
    `ask_hint`: after a failing submission, press "Get a hint" (Phase 3: AI only when asked).
    `answers` are the user's actions for the hint interrupts that follow."""
    events, answers = [], list(answers)
    nxt = payload
    while True:
        waiting = None
        async for mode, chunk in graph.astream(nxt, config, context=ctx, stream_mode=['custom', 'updates']):
            if mode == 'custom':
                events.append(chunk)
            elif '__interrupt__' in chunk:
                waiting = chunk['__interrupt__'][0].value
        if waiting is None:
            return events
        if 'exec' in waiting:
            nxt = Command(resume=json.loads(H.run_json(json.dumps(waiting['exec']))))
        else:
            events.append({'type': 'await', **waiting['await']})
            if waiting['await'].get('stage') == 'result':
                if ask_hint and waiting['await'].get('can_hint'):
                    nxt = Command(resume={'action': 'hint'})
                    continue
                return events
            if not answers:
                return events
            nxt = Command(resume={'action': answers.pop(0)})


def of(events, kind):
    return [e for e in events if e.get('type') == kind]


# ---------------------------------------------------------------- graph, no key: curated path
async def test_graph_without_key_validates_curated_invariant_and_climbs_ladder():
    u = await make_user('nokey')
    graph = await agent.get_graph()
    run_id = str(uuid.uuid4())
    payload = {'run_id': run_id, 'user_id': str(u.id), 'question_id': await qid(), 'slug': SLUG, 'code': BUGGY}
    cfg = {'configurable': {'thread_id': run_id}}
    ev = await drive(graph, payload, cfg, agent.Ctx(), answers=['next', 'reveal'])

    ce = of(ev, 'ce')[0]
    assert ce['input'] == {'s': 'abba'} and ce['expected'] == 2 and ce['got'] == 3
    val = [e for e in of(ev, 'step') if e['id'] == 'validate' and e['status'] == 'done'][0]
    assert val['valid'] and val['mistake_tag'] == 'window-left-moves-back'
    hints = of(ev, 'hint')
    assert [h['level'] for h in hints] == [1, 2, 5]
    assert hints[0]['source'] == 'template' and 'sliding-window' in hints[0]['text'].lower().replace(' ', '-')
    assert 'max(left, last[c] + 1)' in hints[-1]['text'] and hints[-1]['source'] == 'reference'

    async with Session() as db:
        a = await db.scalar(select(Attempt).where(Attempt.user_id == u.id))
        assert a.verdict == 'wrong_answer' and a.ce['input'] == {'s': 'abba'} and len(a.hints) == 3
        assert a.trace['steps'] and a.hint_level == 5
        p = await db.get(Progress, (u.id, await qid()))
        assert p.assisted and p.hints_used == 3
        sig = await db.scalar(select(FailureSignature).where(FailureSignature.user_id == u.id))
        assert sig.mistake_tag == 'window-left-moves-back' and sig.facets['source'] == 'curated'


async def test_graph_accepts_correct_code():
    u = await make_user('solver')
    graph = await agent.get_graph()
    run_id = str(uuid.uuid4())
    ev = await drive(graph, {'run_id': run_id, 'user_id': str(u.id), 'question_id': await qid(), 'slug': SLUG,
                             'code': FIXED}, {'configurable': {'thread_id': run_id}}, agent.Ctx())
    assert of(ev, 'result')[0]['verdict'] == 'accepted' and not of(ev, 'hint')
    async with Session() as db:
        assert (await db.get(Progress, (u.id, await qid()))).status == 'solved'


async def test_graph_crash_is_its_own_diagnosis():
    u = await make_user('crasher')
    slug = 'best-time-to-buy-and-sell-stock'
    bug = parse_pack(CONTENT / f'{slug}.md')['blocks']['bug3']  # prices[1] on a 1-day list
    graph = await agent.get_graph()
    run_id = str(uuid.uuid4())
    ev = await drive(graph, {'run_id': run_id, 'user_id': str(u.id), 'question_id': await qid(slug), 'slug': slug,
                             'code': bug}, {'configurable': {'thread_id': run_id}}, agent.Ctx())
    assert of(ev, 'ce')[0]['input'] == {'prices': [0]} and 'IndexError' in of(ev, 'ce')[0]['error']
    assert of(ev, 'hint')[0]['level'] == 1


# ---------------------------------------------------------------- graph with a (fake) model
async def test_graph_with_llm_proposes_validates_and_guard_forces_a_rewrite():
    u = await make_user('withkey')
    proposal = {'choice': 'window_left_moves_back', 'rule': 'left never moves backward',
                'mistake_tag': 'window-left-moves-back', 'line': 7,
                'slip': 'On a repeat, left jumps to last[c] + 1 even when that is behind the current left.'}
    reasoning = FakeListChatModel(responses=[json.dumps(proposal)])
    fast = FakeListChatModel(responses=[
        json.dumps({'text': 'Your left pointer becomes 9 on line 4, look there.'}),  # 9 and line 4 are not facts
        json.dumps({'text': 'Watch what left does when right reaches index 3 on "abba". Can a window edge go back?'}),
    ])
    graph = await agent.get_graph()
    run_id = str(uuid.uuid4())
    cfg = {'configurable': {'thread_id': run_id}}
    ev = await drive(graph, {'run_id': run_id, 'user_id': str(u.id), 'question_id': await qid(), 'slug': SLUG,
                             'code': BUGGY}, cfg, agent.Ctx(reasoning=reasoning, fast=fast))
    rejected = [e for e in of(ev, 'step') if e['id'] == 'hint' and e['status'] == 'rejected']
    assert rejected and any('number 9' in p for p in rejected[0]['problems'])
    assert any('line 4' in p for p in rejected[0]['problems'])
    hint = of(ev, 'hint')[0]
    assert hint['source'] == 'llm' and 'index 3' in hint['text']
    state = await graph.aget_state(cfg)
    assert state.values['llm_calls'] == 3 and state.values['invariant']['line'] == 7
    assert state.values['invariant']['source'] == 'llm'


async def test_a_proposed_rule_that_does_not_load_is_rejected_not_crashed():
    """The model's predicate can fail before any function exists (an undefined name at module level). It is rejected
    with its error instead of crashing the check, and the curated invariants loaded beside it still decide."""
    u = await make_user('badrule')
    broken = {'choice': 'new', 'rule': 'r', 'mistake_tag': 'window-left-moves-back', 'line': 7, 'slip': 's',
              'predicate': 'limit = lo + 1\ndef proposed(steps, inp, result):\n    return True\n'}
    schema = parse_pack(CONTENT / f'{SLUG}.md')['meta']['schema']
    res = H.validate(BUGGY, schema, '', [], {'s': 'abba'}, proposed=broken['predicate'])
    assert res['results']['proposed']['valid'] is False and 'NameError' in res['results']['proposed']['error']

    reasoning = FakeListChatModel(responses=[json.dumps(broken)])
    fast = FakeListChatModel(responses=[json.dumps({'text': 'On "abba", where is left when right reaches index 3?'})])
    graph = await agent.get_graph()
    run_id = str(uuid.uuid4())
    cfg = {'configurable': {'thread_id': run_id}}
    ev = await drive(graph, {'run_id': run_id, 'user_id': str(u.id), 'question_id': await qid(), 'slug': SLUG,
                             'code': BUGGY}, cfg, agent.Ctx(reasoning=reasoning, fast=fast))
    done = [e for e in of(ev, 'step') if e['id'] == 'validate' and e['status'] == 'done']
    assert done and done[0]['valid'] and done[0]['mistake_tag'] == 'window-left-moves-back'
    assert (await graph.aget_state(cfg)).values['invariant']['source'] != 'llm'  # the curated rule decided
    assert of(ev, 'hint')


async def test_code_that_does_not_compile_is_reported_without_a_hunt():
    """A syntax error has no failing test to shrink or trace. The run must save it and offer help without ever asking
    the browser to shrink a missing input (that sent Command(resume=None), which LangGraph 1.3.2 crashes on)."""
    u = await make_user('nocompile')
    code = 'from collection import Counter\n\nclass Solution:\n    def lengthOfLongestSubstring(self, s):\n        return x = 1\n'
    graph = await agent.get_graph()
    run_id = str(uuid.uuid4())
    cfg = {'configurable': {'thread_id': run_id}}
    ev = await drive(graph, {'run_id': run_id, 'user_id': str(u.id), 'question_id': await qid(), 'slug': SLUG,
                             'code': code}, cfg, agent.Ctx())
    assert [e for e in of(ev, 'result') if e.get('attempt_id')][0]['verdict'] == 'runtime_error'
    assert not [e for e in of(ev, 'step') if e['id'] == 'hunt_shrink']  # no search, no shrink
    assert not of(ev, 'ce')
    assert of(ev, 'hint')  # "Get a hint" still answers, without a counterexample


async def test_llm_budget_caps_calls_then_falls_back_to_seed():
    u = await make_user('budget')
    bad = json.dumps({'text': 'Use 12345 and line 99.'})
    proposal = json.dumps({'choice': 'window_left_moves_back', 'rule': 'r', 'mistake_tag': 'window-left-moves-back',
                           'line': 7, 'slip': 's'})
    graph = await agent.get_graph()
    run_id = str(uuid.uuid4())
    cfg = {'configurable': {'thread_id': run_id}}
    ev = await drive(graph, {'run_id': run_id, 'user_id': str(u.id), 'question_id': await qid(), 'slug': SLUG,
                             'code': BUGGY}, cfg,
                     agent.Ctx(reasoning=FakeListChatModel(responses=[proposal]), fast=FakeListChatModel(responses=[bad])))
    state = await graph.aget_state(cfg)
    assert state.values['llm_calls'] <= agent.FIRST_PASS_BUDGET
    assert of(ev, 'hint')[0]['source'] == 'template'


def test_guard_rules():
    state = {'ce': {'input': {'s': 'abba'}, 'expected': 2, 'got': 3}, 'invariant': {'line': 7}, 'hint_level': 2,
             'trace': {'steps': [{'line': 7, 'locals': {'left': 2, 'right': 3}}]}}
    assert agent.guard('On "abba", what is left when right is 3? Look at line 7.', state, FIXED) == []
    assert agent.guard('Check line 8.', state, FIXED)
    assert agent.guard('Try 42.', state, FIXED)
    leak = 'left = max(left, last[c] + 1)'
    assert any('overlaps' in p for p in agent.guard(f'Write {leak} instead.', state, FIXED))


# ---------------------------------------------------------------- RAG
async def test_retrieval_uses_facts_and_personal_memory():
    u = await make_user('memory')
    async with Session() as db:
        q = await db.get(Question, await qid())
        other = await db.get(Question, await qid('valid-anagram'))
        await rag.write_memory(db, user_id=u.id, question=other, attempt_id=None, tag='window-left-moves-back',
                               slip='left moved backward', facets={'pattern': 'Sliding Window', 'invariant': 'monotone left'})
        await db.commit()
        r = await rag.retrieve(db, user_id=u.id, question=q, level=1,
                               facts={'mistake_tag': 'window-left-moves-back', 'slip': 'left jumps back to last c plus 1',
                                      'invariant': 'The window left edge never moves backward'})
    assert r['context'] and r['context'][0]['tags'] == ['window-left-moves-back']
    assert all(c['section'] != 'approach' for c in r['context'])  # low levels never see the approach
    assert r['personal'] and 'Valid Anagram' in r['personal']['text']


# ---------------------------------------------------------------- HTTP: SSE runs, resume, ownership, keys
async def sse(client, url, body, headers=None):
    events = []
    async with client.stream('POST', url, json=body, headers=headers or {}) as r:
        assert r.status_code == 200, await r.aread()
        ev = None
        async for line in r.aiter_lines():
            if line.startswith('event:'):
                ev = line.split(':', 1)[1].strip()
            elif line.startswith('data:'):
                events.append((ev, json.loads(line.split(':', 1)[1])))
    return events


async def login(name):
    c = AsyncClient(transport=ASGITransport(app=app), base_url='http://test', timeout=60)
    await c.post('/api/auth/dev-login', json={'name': name})
    await c.patch('/api/me', json={'username': f'{name}_h'})
    return c


async def _until_await(c, events):
    hints = []
    for _ in range(12):
        intr = [d for e, d in events if e == 'interrupt']
        hints += [d for e, d in events if e == 'hint']
        assert intr, events
        waiting = intr[-1]
        if 'await' in waiting:
            return waiting, hints
        result = json.loads(H.run_json(json.dumps(waiting['exec'])))
        events = await sse(c, f"/api/runs/{waiting['run_id']}/resume", {'value': result})
    raise AssertionError('never reached an await')


async def test_http_run_streams_interrupts_and_resumes():
    c = await login('sse_user')
    waiting, hints = await _until_await(c, await sse(c, '/api/runs', {'slug': SLUG, 'code': BUGGY}))
    # judged and saved, no AI yet: the user chooses
    assert waiting['await']['stage'] == 'result' and waiting['await']['can_hint'] and not hints
    assert (await c.get(f'/api/questions/{SLUG}/attempts')).json()[0]['verdict'] == 'wrong_answer'
    events = await sse(c, f"/api/runs/{waiting['run_id']}/resume", {'value': {'action': 'hint'}})
    waiting, hints = await _until_await(c, events)
    assert hints and hints[0]['level'] == 1 and waiting['await']['can_next']

    other = await login('sse_other')
    r = await other.post(f"/api/runs/{waiting['run_id']}/resume", json={'value': {'action': 'done'}})
    assert r.status_code == 404  # not your run

    end = await sse(c, f"/api/runs/{waiting['run_id']}/resume", {'value': {'action': 'done'}})
    assert end[-1] == ('end', {'run_id': waiting['run_id'], 'paused': False})
    r = await c.post(f"/api/runs/{waiting['run_id']}/resume", json={'value': {'action': 'done'}})
    assert r.status_code == 404  # finished runs are deleted at once

    hist = (await c.get('/api/hints')).json()
    assert hist[0]['slug'] == SLUG and hist[0]['hints'][0]['level'] == 1
    spots = (await c.get('/api/blind-spots')).json()
    assert spots[0]['mistake_tag'] == 'window-left-moves-back' and spots[0]['count'] == 1


async def test_keys_saved_encrypted_and_scrubbed(monkeypatch):
    class OK:
        async def ainvoke(self, _):
            return 'OK'

    class Boom:
        async def ainvoke(self, _):
            raise RuntimeError('401 invalid key gsk_abcdefghijklmnop1234')

    c = await login('keys_user')
    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: OK())
    r = await c.put('/api/keys/groq', json={'key': 'gsk_secretvalue_9f3a', 'reasoning_model': 'm1', 'fast_model': 'm2'})
    assert r.status_code == 200 and r.json()['last4'] == '9f3a'
    assert (await c.get('/api/keys')).json() == [{'provider': 'groq', 'last4': '9f3a', 'reasoning_model': 'm1',
                                                  'fast_model': 'm2'}]
    async with Session() as db:
        row = await db.scalar(select(ProviderKey).where(ProviderKey.last4 == '9f3a'))
        assert b'gsk_secretvalue' not in row.ciphertext

    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Boom())
    r = await c.post('/api/keys/groq/test', json={'key': 'gsk_abcdefghijklmnop1234', 'model': 'm'})
    assert r.status_code == 400 and 'abcdefghijklmnop' not in r.text
    assert (await c.delete('/api/keys/groq')).status_code == 204
    assert (await c.get('/api/keys')).json() == []


async def _snapshots(run_id):
    await agent.get_graph()
    async with agent._pool.connection() as conn:
        cur = await conn.execute('SELECT count(*) AS n FROM checkpoints WHERE thread_id = %s', (run_id,))
        return (await cur.fetchone())['n']


async def test_run_history_is_pruned_and_a_pruned_run_still_resumes():
    c = await login('prune_user')
    waiting, _ = await _until_await(c, await sse(c, '/api/runs', {'slug': SLUG, 'code': BUGGY}))
    rid = waiting['run_id']
    assert await _snapshots(rid) >= 1
    await agent.prune_runs(ttl_hours=1000, quiet_min=0)  # keep the run, drop its older snapshots
    assert await _snapshots(rid) == 1
    waiting, hints = await _until_await(c, await sse(c, f'/api/runs/{rid}/resume', {'value': {'action': 'hint'}}))
    assert hints and hints[0]['level'] == 1  # resumed from the one snapshot left
    async with agent._pool.connection() as conn:  # make only this run look 3 days old (other runs are left alone)
        await conn.execute("""UPDATE checkpoints SET checkpoint = jsonb_set(checkpoint, '{ts}',
            to_jsonb((now() - interval '3 days')::text)) WHERE thread_id = %s""", (rid,))
    await agent.prune_runs()  # expired after RUN_TTL_HOURS (48): deleted whole
    assert await _snapshots(rid) == 0
    r = await c.post(f'/api/runs/{rid}/resume', json={'value': {'action': 'hint'}})
    assert r.status_code == 404

    waiting, _ = await _until_await(c, await sse(c, '/api/runs', {'slug': SLUG, 'code': BUGGY}))
    end = await sse(c, f"/api/runs/{waiting['run_id']}/resume", {'value': {'action': 'done'}})
    assert end[-1][0] == 'end' and await _snapshots(waiting['run_id']) == 0  # finished: deleted at once
