"""Phase 3: all of NeetCode 75, build.py draft and eval, adversarial hunting on passing code, fingerprint collapse.

Needs the Phase 1 setup (Postgres + `python build.py publish`). LLMs are scripted fakes; embeddings are fake.
"""
import base64
import json
import os
import shutil
import uuid

os.environ.setdefault('ENV', 'dev')
os.environ.setdefault('EMBEDDINGS', 'fake')
os.environ.setdefault('MASTER_KEY', base64.b64encode(b'k' * 32).decode())

from langchain_core.language_models.fake_chat_models import FakeListChatModel
from sqlalchemy import delete, select

import build
from app import agent, harness as H
from app.db import Attempt, FailureSignature, Progress, Question, Session, User
from build import CONTENT, parse_pack, verify
from tests.test_phase2 import drive, of


async def make_user(name):
    async with Session() as db:
        await db.execute(delete(User).where(User.provider == 'dev', User.provider_sub == name))
        u = User(provider='dev', provider_sub=name, username=f'{name}_p3', email=f'{name}@dev.local')
        db.add(u)
        await db.commit()
        return u


async def question(slug):
    async with Session() as db:
        return await db.scalar(select(Question).where(Question.slug == slug))


async def run(slug, code, user, answers=()):
    q = await question(slug)
    graph = await agent.get_graph()
    run_id = str(uuid.uuid4())
    cfg = {'configurable': {'thread_id': run_id}}
    ev = await drive(graph, {'run_id': run_id, 'user_id': str(user.id), 'question_id': q.id, 'slug': slug,
                             'code': code}, cfg, agent.Ctx(), answers=answers)
    return ev, q


# ---------------------------------------------------------------- content
def test_every_nc75_pack_exists_and_original_notes_only():
    catalog = json.loads((CONTENT / 'catalog.json').read_text())
    nc75 = [c['slug'] for c in catalog if c['lists'].get('nc75')]
    assert len(nc75) == 75
    for slug in nc75:
        p = parse_pack(CONTENT / f'{slug}.md')
        assert sum(k.startswith('bug') for k in p['blocks']) == 3
        assert 'leetcode.com' not in json.dumps(p['sections']).lower()  # links live in questions.lc_url only


def test_verify_rejects_a_hint_seed_that_leaks_the_reference(tmp_path):
    src = (CONTENT / 'counting-bits.md').read_text()
    leaky = src.replace(src[src.index('- L4: '):].splitlines()[0], '- L4: ans[i] = ans[i >> 1] + (i & 1) for every i.')
    (tmp_path / 'counting-bits.md').write_text(leaky)
    _, problems, _ = verify(tmp_path / 'counting-bits.md')
    assert any('hint seed overlaps the reference' in p for p in problems)


def test_trace_with_infinity_is_valid_json():
    pack = parse_pack(CONTENT / 'binary-tree-maximum-path-sum.md')
    out = H.run_json(json.dumps({'kind': 'trace', 'code': pack['blocks']['bug1'],
                                 'schema': pack['meta']['schema'], 'input': {'root': [0, -1]}}))
    json.dumps(json.loads(out), allow_nan=False)  # raises on inf/nan
    assert '-inf' in out


# ---------------------------------------------------------------- agent: adversary + fingerprints
async def test_hunting_catches_code_that_passes_every_shipped_test():
    slug = 'maximum-subarray'
    q = await question(slug)
    sums = {sum(t['input']['nums']) for t in q.pack['tests']}
    bad = next(x for x in range(-3, 30) if x not in sums)  # a total no shipped test has
    ref = q.pack['reference']
    code = ref.replace('        return best', f'        return best + (1 if sum(nums) == {bad} else 0)')
    assert H.run_tests(code, q.pack['schema'], q.pack['tests'])['verdict'] == 'accepted'
    ev, _ = await run(slug, code, await make_user('sneaky'))
    ce = of(ev, 'ce')[0]
    assert sum(ce['input']['nums']) == bad
    assert any(e.get('note', '').startswith('every test passed') for e in of(ev, 'step'))
    assert of(ev, 'result')[0]['verdict'] == 'wrong_answer'  # not accepted


async def test_correct_code_is_still_accepted_after_hunting():
    slug = 'climbing-stairs'
    ref = parse_pack(CONTENT / f'{slug}.md')['blocks']['reference']
    ev, _ = await run(slug, ref, await make_user('honest'))
    assert of(ev, 'result')[0]['verdict'] == 'accepted' and not of(ev, 'ce')
    hunt = [e for e in of(ev, 'step') if e['id'] == 'hunt_shrink' and e['status'] == 'done']
    assert hunt and hunt[0]['found'] is False


async def test_fingerprint_names_the_mistake_without_an_llm_or_invariant():
    slug = 'climbing-stairs'  # no curated invariants in this pack
    bug = parse_pack(CONTENT / f'{slug}.md')['blocks']['bug2']  # three-step
    u = await make_user('printer')
    ev, q = await run(slug, bug, u)
    val = [e for e in of(ev, 'step') if e['id'] == 'validate' and e.get('valid')][0]
    assert val['source'] == 'fingerprint' and val['mistake_tag'] == 'three-step'
    assert not of(ev, 'abstain') and of(ev, 'hint')[0]['level'] == 1
    async with Session() as db:
        a = await db.scalar(select(Attempt).where(Attempt.user_id == u.id))
        assert a.verdict == 'wrong_answer'


async def test_a_crash_that_matches_a_planted_bug_gets_its_tag():
    slug = 'valid-parentheses'
    blocks = parse_pack(CONTENT / f'{slug}.md')['blocks']
    name = next(k for k in blocks if k.startswith('bug') and 'pop-empty-stack' in blocks[k].splitlines()[0])
    ev, _ = await run(slug, blocks[name], await make_user('crash2'))
    assert of(ev, 'ce')[0].get('error')
    val = [e for e in of(ev, 'step') if e['id'] == 'validate' and e.get('valid')][0]
    assert val['mistake_tag'] == 'pop-empty-stack'


async def test_public_profile_shows_pattern_progress_blind_spots_and_hints():
    from httpx import ASGITransport, AsyncClient
    from app.main import app
    c = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    prof = (await c.get('/api/u/printer_p3')).json()  # made by the fingerprint test above
    assert prof['blind_spots'][0] == {'mistake_tag': 'three-step', 'family': 'wrong-model', 'count': 1, 'pattern': '1-D DP', 'questions': []}
    assert prof['stats']['hints_used'] >= 1
    assert sum(v['total'] for v in prof['stats']['by_pattern_nc75'].values()) == 75
    assert 'slip' not in json.dumps(prof['blind_spots'])


INVERTED_CODE = '''class Solution:
    def containsDuplicate(self, nums: List[int]) -> bool:
        return len(set(nums)) == len(nums)'''


async def test_inverted_condition_is_named_without_a_model():
    ev, _ = await run('contains-duplicate', INVERTED_CODE, await make_user('flipper'), answers=['next', 'next'])
    val = [e for e in of(ev, 'step') if e['id'] == 'validate' and e.get('valid')][0]
    assert val['mistake_tag'] == 'inverted-result' and val['source'] == 'executed'
    hints = of(ev, 'hint')
    assert 'opposite answer on every test' in hints[0]['text']
    ce = of(ev, 'ce')[0]
    assert json.dumps(ce['expected']) in hints[1]['text'] and 'returns ' + json.dumps(ce['got']) in hints[1]['text']
    assert 'Line 3' in hints[2]['text']  # the return line, taken from the trace


async def test_inverted_condition_reaches_the_model_as_a_fact():
    fast = FakeListChatModel(responses=[json.dumps({'text': 'Your return gives the opposite answer. Which way should '
                                                            'the comparison on line 3 point?'})])
    reasoning = FakeListChatModel(responses=['unused'])
    q = await question('contains-duplicate')
    graph = await agent.get_graph()
    run_id = str(uuid.uuid4())
    cfg = {'configurable': {'thread_id': run_id}}
    ev = await drive(graph, {'run_id': run_id, 'user_id': str((await make_user('flipper2')).id), 'question_id': q.id,
                             'slug': q.slug, 'code': INVERTED_CODE}, cfg, agent.Ctx(reasoning=reasoning, fast=fast))
    h = of(ev, 'hint')[0]
    assert h['source'] == 'llm' and 'line 3' in h['text']
    assert (await graph.aget_state(cfg)).values['llm_calls'] == 1  # no diagnose call: the fact was executed


def test_inverted_check_is_only_for_all_flipped_booleans():
    state = {'tests': {'results': [{'i': 0, 'ok': False, 'got': True}]}}
    pack = {'schema': {'returns': 'int'}, 'tests': [{'output': 1}]}
    assert agent.inverted_result(state, pack) is None  # only for True/False answers, and only when all are flipped


# ---------------------------------------------------------------- AI on demand: complexity, custom cases, chat
class Recording(FakeListChatModel):
    """A scripted model that also remembers what it was sent."""
    seen: list = []

    async def astream(self, messages, *a, **k):
        type(self).seen = messages
        async for c in super().astream(messages, *a, **k):
            yield c


async def _client(name):
    from httpx import ASGITransport, AsyncClient
    from app.main import app
    c = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    await c.post('/api/auth/dev-login', json={'name': name})
    await c.patch('/api/me', json={'username': f'{name}_c'})
    return c


async def _sse(c, path, body, headers=None):
    events, ev = [], None
    async with c.stream('POST', path, json=body, headers=headers or {}) as r:
        assert r.status_code == 200, await r.aread()
        async for line in r.aiter_lines():
            if line.startswith('event:'):
                ev = line[6:].strip()
            elif line.startswith('data:'):
                events.append((ev, json.loads(line[5:])))
    return events


async def test_complexity_on_demand_uses_the_packs_best_bounds():
    slug = 'contains-duplicate'
    slow = '''class Solution:
    def containsDuplicate(self, nums: List[int]) -> bool:
        for i in range(len(nums)):
            for j in range(i + 1, len(nums)):
                if nums[i] == nums[j]:
                    return True
        return False'''
    model = FakeListChatModel(responses=[json.dumps({
        'your_time': 'O(n^2)', 'your_space': 'O(1)', 'optimal': False,
        'explanation': 'The loops on lines 3 and 4 compare every pair.',
        'improve': 'Remember what you have already seen so each value is checked once.'})])
    q = await question(slug)
    graph = await agent.get_graph()
    run_id = str(uuid.uuid4())
    cfg = {'configurable': {'thread_id': run_id}}
    ev = await drive(graph, {'run_id': run_id, 'user_id': str((await make_user('bigO')).id), 'question_id': q.id,
                             'slug': slug, 'code': slow}, cfg, agent.Ctx(reasoning=model, fast=model))
    assert of(ev, 'result')[0]['verdict'] == 'accepted' and of(ev, 'await')[0]['can_complexity']
    assert not of(ev, 'hint')  # accepted: nothing to hint
    from langgraph.types import Command
    out = []
    async for mode, chunk in graph.astream(Command(resume={'action': 'complexity'}), cfg,
                                           context=agent.Ctx(reasoning=model, fast=model), stream_mode=['custom']):
        out.append(chunk[1] if isinstance(chunk, tuple) else chunk)
    cx = [e for e in out if e.get('type') == 'complexity'][0]
    assert cx['your_time'] == 'O(n^2)' and cx['best_time'] == 'O(n)' and cx['optimal'] is False
    assert (await graph.aget_state(cfg)).next == ('offer',)  # back to the user's choice


async def test_custom_case_expected_output():
    c = await _client('custom')
    r = await c.post('/api/questions/two-sum/expected', json={'input': {'nums': [3, 2, 4], 'target': 6}})
    assert r.status_code == 200 and sorted(r.json()['output']) == [1, 2]
    r = await c.post('/api/questions/two-sum/expected', json={'input': {'nums': [3, 2, 4]}})
    assert r.status_code == 422 and r.json()['detail']['reason'] == 'shape'
    r = await c.post('/api/questions/two-sum/expected', json={'input': {'nums': [1, 2], 'target': 99}})
    assert r.status_code == 422 and r.json()['detail']['reason'] == 'constraints'  # no valid pair: breaks the rules
    r = await c.post('/api/questions/implement-trie-prefix-tree/expected',
                     json={'input': {'ops': ['Trie', 'insert', 'search'], 'args': [[], ['ab'], ['ab']]}})
    assert r.json()['output'] == [None, None, True]


def test_leak_rule_ignores_own_code_and_cuts_before_the_block():
    ref = 'def f(a):\n    seen = set()\n    for x in a:\n        if x in seen:\n            return True\n        seen.add(x)\n    return False'
    assert H.overlaps('    seen = set()\n    for x in a:\n        if x in seen:', ref)
    assert not H.overlaps('    seen = set()\n    for x in a:\n        if x in seen:', ref, allow=ref)  # already theirs
    text = 'Idea first.\n\nHere:\n```python\nseen = set()\nfor x in a:\n    if x in seen:\n        return True\n```'
    at = H.leak_at(text, ref)
    assert at > 0 and H.safe_prefix(text, at) == 'Idea first.\n\nHere:'  # the open code block goes, the prose stays
    assert H.safe_prefix('Plain words then seen = set() for x in a: if x', 16) == ''  # first line leaks: nothing kept


async def test_chat_streams_with_context_and_stops_a_leak(monkeypatch):
    c = await _client('chatter')
    body = {'mode': 'problem', 'slug': 'two-sum', 'provider': 'groq', 'reasoning_model': 'm',
            'messages': [{'role': 'user', 'content': 'why does my code fail?'}],
            'code': 'class Solution:\n    def twoSum(self, nums, target):\n        return [0, 0]',
            'last_run': {'verdict': 'wrong_answer', 'passed': 0, 'total': 28,
                         'ce': {'input': {'nums': [1, 2], 'target': 3}, 'expected': [0, 1], 'got': [0, 0]}}}
    assert (await c.post('/api/chat', json=body)).status_code == 400  # no key: no AI

    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Recording(responses=['You return the same index twice.']))
    ev = await _sse(c, '/api/chat', body, {'X-LLM-Key': 'gsk_test'})
    assert ''.join(d['t'] for e, d in ev if e == 'token') == 'You return the same index twice.' and ev[-1][0] == 'end'
    system = Recording.seen[0].content
    assert 'return [0, 0]' in system and 'Smallest failing input' in system and 'Never write a complete' in system
    assert (await question('two-sum')).pack['reference'] not in system  # the tutor never sees the answer

    ref = (await question('two-sum')).pack['reference']
    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Recording(responses=['Sure: ' + ref]))
    ev = await _sse(c, '/api/chat', body, {'X-LLM-Key': 'gsk_test'})
    streamed = ''.join(d.get('t', '') for e, d in ev if e == 'token')
    red = [d for e, d in ev if e == 'redacted']
    assert red and red[0]['held'] and len(streamed) < len(ref)  # stopped streaming soon after the first new shared run
    assert [e for e, _ in ev][-2:] == ['held', 'end']  # the rest waits on the server for a yes
    kept = red[0]['text']  # the client keeps the part before the leak and asks before showing the rest
    assert kept.startswith('Sure:') and not H.overlaps(kept, ref, allow=body['code']) and 'solution' in red[0]['message']

    # quoting their own code or the signature back is not a leak (contains-duplicate: one inverted operator)
    dup = {**body, 'slug': 'contains-duplicate', 'code': 'class Solution:\n    def containsDuplicate(self, nums: List[int]) -> bool:\n'
           '        return len(set(nums)) == len(nums)', 'last_run': {'verdict': 'wrong_answer', 'passed': 0, 'total': 20}}
    reply = ('Look at line 3:\n```python\n    def containsDuplicate(self, nums: List[int]) -> bool:\n'
             '        return len(set(nums)) == len(nums)\n```\nThat is True when every number is distinct.')
    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Recording(responses=[reply]))
    ev = await _sse(c, '/api/chat', dup, {'X-LLM-Key': 'gsk_test'})
    assert ev[-1][0] == 'end' and ''.join(d['t'] for e, d in ev if e == 'token') == reply
    assert 'right now' in Recording.seen[0].content and 'LaTeX' in Recording.seen[0].content
    assert Recording.seen[0].content.rstrip().endswith('"Want the full 2-week version?".')  # length rules come last

    # once they have solved it, the tutor may show full solutions: no leak guard
    me = (await c.get('/api/me')).json()
    q = await question('two-sum')
    async with Session() as db:
        db.add(Progress(user_id=uuid.UUID(me['id']), question_id=q.id, status='solved'))
        await db.commit()
    try:
        monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Recording(responses=['Another way: ' + ref]))
        ev = await _sse(c, '/api/chat', body, {'X-LLM-Key': 'gsk_test'})
        assert ev[-1][0] == 'end' and 'already solved' in Recording.seen[0].content
    finally:
        async with Session() as db:
            await db.execute(delete(Progress).where(Progress.user_id == uuid.UUID(me['id']), Progress.question_id == q.id))
            await db.commit()

    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Recording(responses=['Do **Graphs** next.']))
    coach = {**body, 'mode': 'coach', 'slug': None, 'messages': [{'role': 'user', 'content': 'plan my week'}]}
    ev = await _sse(c, '/api/chat', coach, {'X-LLM-Key': 'gsk_test'})
    assert ev[-1][0] == 'end'
    system = Recording.seen[0].content
    assert 'Unsolved published problems by pattern' in system and '/problems/' in system and 'NeetCode 75:' in system


async def test_chat_holds_the_solution_until_the_learner_agrees(monkeypatch):
    c = await _client('consent')
    body = {'mode': 'problem', 'slug': 'two-sum', 'provider': 'groq', 'reasoning_model': 'm',
            'messages': [{'role': 'user', 'content': 'walk me through it'}], 'code': 'class Solution:\n    pass'}
    ref = (await question('two-sum')).pack['reference']
    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Recording(responses=['Here it is:\n' + ref]))
    ev = await _sse(c, '/api/chat', body, {'X-LLM-Key': 'gsk_test'})
    rid = [d for e, d in ev if e == 'held'][0]['id']
    assert ref not in ''.join(d.get('t', '') for e, d in ev if e == 'token')  # nothing of the answer streamed
    other = await _client('peeker')
    assert (await other.post('/api/chat/reveal', json={'id': rid})).status_code == 404  # only the asker can open it
    r = await c.post('/api/chat/reveal', json={'id': rid})
    assert r.status_code == 200 and r.json()['text'] == 'Here it is:\n' + ref and r.json()['assisted']
    assert (await c.post('/api/chat/reveal', json={'id': rid})).status_code == 404  # once
    me = (await c.get('/api/me')).json()
    q = await question('two-sum')
    async with Session() as db:
        p = await db.get(Progress, (uuid.UUID(me['id']), q.id))
        assert p.assisted and p.hints_used == 1  # recorded like "Show solution"
    # having agreed, the tutor may talk about the solution: no guard, and the prompt says why
    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Recording(responses=['Again: ' + ref]))
    ev = await _sse(c, '/api/chat', body, {'X-LLM-Key': 'gsk_test'})
    assert ev[-1][0] == 'end' and not any(e == 'redacted' for e, _ in ev) and 'chose to see the solution' in Recording.seen[0].content
    async with Session() as db:
        await db.execute(delete(Progress).where(Progress.user_id == uuid.UUID(me['id']), Progress.question_id == q.id))
        await db.commit()


async def test_asking_for_the_answer_goes_straight_to_the_consent_card(monkeypatch):
    c = await _client('asker')
    me = (await c.get('/api/me')).json()
    async with Session() as db:  # start clean even if an earlier run stopped halfway
        await db.execute(delete(Progress).where(Progress.user_id == uuid.UUID(me['id'])))
        await db.commit()
    ref = (await question('two-sum')).pack['reference']
    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Recording(responses=['I will not write the solution.']))
    body = {'mode': 'problem', 'slug': 'two-sum', 'provider': 'groq', 'reasoning_model': 'm',
            'messages': [{'role': 'user', 'content': 'Give me full code'}], 'code': 'class Solution:\n    pass'}
    ev = await _sse(c, '/api/chat', body, {'X-LLM-Key': 'gsk_test'})
    assert [e for e, _ in ev] == ['redacted', 'held', 'end'] and ev[0][1]['held'] and ev[0][1]['text'] == ''
    r = await c.post('/api/chat/reveal', json={'id': ev[1][1]['id']})
    assert r.status_code == 200 and ref.strip() in r.json()['text'] and r.json()['assisted']
    # a question about their own code still goes to the tutor, and [ in ordinary text is not lost
    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Recording(responses=['Look at nums[0] first.']))
    body['messages'] = [{'role': 'user', 'content': 'why is my code wrong?'}]
    ev = await _sse(c, '/api/chat', body, {'X-LLM-Key': 'gsk_test'})
    assert not any(e == 'held' for e, _ in ev) and ''.join(d.get('t', '') for e, d in ev if e == 'token') == 'Look at nums[0] first.'
    # other wording: the model understands it wants the answer and says so with the marker, which is never shown
    async with Session() as db:  # hide the solution again
        await db.execute(delete(Progress).where(Progress.user_id == uuid.UUID(me['id'])))
        await db.commit()
    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Recording(responses=['[[SHOW_SOLUTION]]']))
    body['messages'] = [{'role': 'user', 'content': 'i want you to solve this problem'}]
    ev = await _sse(c, '/api/chat', body, {'X-LLM-Key': 'gsk_test'})
    assert [e for e, _ in ev] == ['redacted', 'held', 'end'] and 'SHOW_SOLUTION' in Recording.seen[0].content
    assert ref.strip() in (await c.post('/api/chat/reveal', json={'id': ev[1][1]['id']})).json()['text']
    async with Session() as db:
        await db.execute(delete(Progress).where(Progress.user_id == uuid.UUID(me['id'])))
        await db.commit()


async def test_checkpointer_retries_a_dropped_connection():
    from psycopg import OperationalError
    calls = []

    class Base:
        async def aget_tuple(self, config):
            calls.append(config)
            if len(calls) == 1:
                raise OperationalError('consuming input failed: server closed the connection unexpectedly')
            return 'ok'
    assert await agent._retrying(Base)().aget_tuple({'x': 1}) == 'ok' and len(calls) == 2


# ---------------------------------------------------------------- email sign-up and the demo account
async def test_email_signup_login_and_throttle():
    from httpx import ASGITransport, AsyncClient
    from app import auth
    from app.main import app
    async with Session() as db:
        await db.execute(delete(User).where(User.provider == 'email', User.provider_sub.like('%@p3.test')))
        await db.commit()
    c = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    body = {'email': 'Ada@P3.test', 'password': 'correct horse'}
    assert (await c.post('/api/auth/email/signup', json={**body, 'password': 'short'})).status_code == 422
    assert (await c.post('/api/auth/email/signup', json={**body, 'email': 'nope'})).status_code == 422
    r = await c.post('/api/auth/email/signup', json=body)
    assert r.status_code == 201 and auth.COOKIE in r.cookies
    me = (await c.get('/api/me')).json()
    assert me['auth_provider'] == 'email' and me['email'] == 'ada@p3.test' and not me['onboarded']
    assert (await c.post('/api/auth/email/signup', json=body)).status_code == 409  # emails are case-insensitive
    async with Session() as db:  # never stored in plain text
        u = await db.scalar(select(User).where(User.provider_sub == 'ada@p3.test'))
        assert u.password_hash.startswith('scrypt$') and 'correct horse' not in u.password_hash

    fresh = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    assert (await fresh.post('/api/auth/email/login', json={**body, 'password': 'wrong one'})).status_code == 401
    assert (await fresh.post('/api/auth/email/login', json={'email': 'ghost@p3.test', 'password': 'whatever1'})).status_code == 401
    assert (await fresh.post('/api/auth/email/login', json=body)).status_code == 204
    assert (await fresh.get('/api/me')).status_code == 200
    for _ in range(auth.MAX_FAILS):
        await fresh.post('/api/auth/email/login', json={**body, 'password': 'wrong one'})
    assert (await fresh.post('/api/auth/email/login', json=body)).status_code == 429  # even the right password
    auth._failures.clear()


async def test_demo_user_has_real_history():
    from httpx import ASGITransport, AsyncClient
    from app.main import app
    await build.demo_user()
    c = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    r = await c.post('/api/auth/email/login', json={'email': build.DEMO['email'], 'password': build.DEMO['password']})
    assert r.status_code == 204
    me = (await c.get('/api/me')).json()
    assert me['username'] == build.DEMO['username'] and me['onboarded']
    dash = (await c.get('/api/dashboard')).json()
    assert dash['nc75']['solved'] == len(build.DEMO_SOLVED) and dash['streak'] >= 1
    assert len((await c.get('/api/blind-spots')).json()) == len(build.DEMO_SLIPS)
    hints = (await c.get('/api/hints')).json()
    assert len(hints) == len(build.DEMO_SLIPS) and all(h['ce'] for h in hints)
    await build.demo_user()  # re-running resets (a new account, so sign in again) instead of failing
    assert (await c.get('/api/dashboard')).status_code == 401
    await c.post('/api/auth/email/login', json={'email': build.DEMO['email'], 'password': build.DEMO['password']})
    assert (await c.get('/api/dashboard')).json()['nc75']['solved'] == len(build.DEMO_SOLVED)


# ---------------------------------------------------------------- build.py draft
async def test_draft_writes_verifies_repairs_and_never_publishes():
    good = (CONTENT / 'two-sum.md').read_text()
    broken = good.replace('```python brute', '```python brut', 1)  # missing block -> verify rejects
    llm = FakeListChatModel(responses=[f'Here you go:\n\n{broken}', good])
    shutil.rmtree(build.DRAFTS, ignore_errors=True)
    try:
        out = await build.draft(['two-sum'], llm=llm, repairs=2)
        assert out == {'two-sum': []}
        assert (build.DRAFTS / 'two-sum.md').read_text() == good.strip() + '\n'
        assert not any(p.name == 'drafts' for p in build.pack_paths([]))  # drafts are not packs
    finally:
        shutil.rmtree(build.DRAFTS, ignore_errors=True)


async def test_draft_gives_up_after_the_repair_budget():
    bad = (CONTENT / 'two-sum.md').read_text().replace('```python brute', '```python brut', 1)
    shutil.rmtree(build.DRAFTS, ignore_errors=True)
    try:
        out = await build.draft(['two-sum'], llm=FakeListChatModel(responses=[bad]), repairs=1)
        assert any('brute' in p for p in out['two-sum'])
        assert (build.DRAFTS / 'two-sum.md').exists()  # left for a human
    finally:
        shutil.rmtree(build.DRAFTS, ignore_errors=True)


# ---------------------------------------------------------------- build.py eval
async def test_eval_reports_zero_leaks_and_collapse(tmp_path):
    summary = await build.evaluate(['two-sum', 'climbing-stairs'], ctx=agent.Ctx(), report=tmp_path / 'r.json')
    assert summary['bugs'] == 6 and summary['caught'] == 1.0
    assert summary['leak_rate'] == 0
    assert summary['collapse_accuracy'] == 1.0
    assert summary['collapse_held_out'] <= summary['collapse_accuracy']
    assert set(summary['rerank_sweep']) == {str(t) for t in build.THRESHOLDS}
    rows = json.loads((tmp_path / 'r.json').read_text())['rows']
    assert {r['bug'] for r in rows if r['slug'] == 'two-sum'} == {'same-index-twice', 'returns-values', 'sorted-loses-indices'}
    async with Session() as db:
        assert not (await db.scalars(select(User).where(User.provider == 'eval'))).all()


# ---------------------------------------------------------------- mistake families, memory across problems, chat RAG
async def test_every_pack_has_a_family_per_mistake():
    from app.rag import FAMILIES
    async with Session() as db:
        packs = (await db.scalars(select(Question.pack).where(Question.pack.is_not(None)))).all()
    assert len(packs) >= 75
    for p in packs:
        assert set(p['mistake_families']) == set(p['mistake_tags']) and set(p['mistake_families'].values()) <= set(FAMILIES)


async def test_memory_matches_the_same_habit_on_another_pattern():
    from app import rag
    c = await _client('habit')
    uid = uuid.UUID((await c.get('/api/me')).json()['id'])
    dup, miss, lvl = await question('contains-duplicate'), await question('missing-number'), await question('binary-tree-level-order-traversal')
    async with Session() as db:
        await db.execute(delete(FailureSignature).where(FailureSignature.user_id == uid))
        await rag.write_memory(db, user_id=uid, question=dup, attempt_id=None, tag='sorted-scan-skips-last',
                               slip='looping to len(nums) - 1 and never comparing the last pair', facets={'pattern': dup.pattern})
        await rag.write_memory(db, user_id=uid, question=lvl, attempt_id=None, tag='right-before-left',
                               slip='queueing the right child first', facets={'pattern': lvl.pattern})
        await db.commit()
        sig = await db.scalar(select(FailureSignature).where(FailureSignature.user_id == uid, FailureSignature.question_id == dup.id))
        assert sig.facets['family'] == 'off-by-one'  # written with its family
        # Missing Number (Bit Manipulation): never returning n is the same off-by-one habit as Contains Duplicate
        facts = {'mistake_tag': 'misses-last', 'slip': 'never returning n when n itself is missing',
                 'invariant': 'every value 0..n is checked', 'family': rag.family_of(miss.pack, 'misses-last')}
        r = await rag.retrieve(db, user_id=uid, question=miss, facts=facts, level=2)
    assert r['personal']['slug'] == 'contains-duplicate' and r['personal']['why'] == 'family'
    assert 'off by one' in r['personal']['text'] and 'Level Order' not in r['personal']['text']


async def test_backfill_gives_old_mistakes_a_family():
    from app import rag
    c = await _client('oldmem')
    uid = uuid.UUID((await c.get('/api/me')).json()['id'])
    q = await question('two-sum')
    async with Session() as db:
        db.add(FailureSignature(user_id=uid, question_id=q.id, mistake_tag='returns-values', slip='x', facets={},
                                embedding=rag.models.docs(['x'])[0]))
        await db.commit()
        assert await rag.backfill_families(db, q) >= 1
        await db.commit()
        sig = await db.scalar(select(FailureSignature).where(FailureSignature.user_id == uid))
    assert sig.facets['family'] == 'wrong-output'


async def test_chat_retrieval_keeps_spoilers_hidden_and_skips_small_talk():
    from app import rag
    c = await _client('ragchat')
    uid = uuid.UUID((await c.get('/api/me')).json()['id'])
    cur, solved = await question('longest-substring-without-repeating-characters'), await question('minimum-window-substring')
    async with Session() as db:
        assert await rag.chat_retrieve(db, user_id=uid, query='hi!') == {'notes': [], 'mistakes': []}
        found = await rag.chat_retrieve(db, user_id=uid, query='sliding window left edge shrink when the window holds a repeat',
                                        exclude_qid=cur.id, solved=[solved.id])
        hidden = await rag.chat_retrieve(db, user_id=uid, query='minimum window substring approach key insight',
                                         solved=[])
    assert found['notes'] and all(n['slug'] != cur.slug for n in found['notes'])  # the current problem is already in the prompt
    assert all(n['section'] not in ('approach', 'key_insight') or n['slug'] == solved.slug for n in found['notes'])
    assert all(n['section'] not in ('approach', 'key_insight') for n in hidden['notes'])  # unsolved: no spoilers
    assert '## Retrieved for this message' in rag.chat_context(found) and rag.chat_sources(found)[0]['kind'] == 'note'


async def test_chat_sends_sources_before_the_reply(monkeypatch):
    c = await _client('ragsse')
    body = {'mode': 'coach', 'provider': 'groq', 'reasoning_model': 'm',
            'messages': [{'role': 'user', 'content': 'explain the sliding window pattern and when the left edge moves'}]}
    monkeypatch.setattr(agent, 'make_model', lambda p, m, k: Recording(responses=['Here is how it works.']))
    ev = await _sse(c, '/api/chat', body, {'X-LLM-Key': 'gsk_test'})
    assert ev[0][0] == 'sources' and ev[0][1]['sources'] and ev[-1][0] == 'end'
    assert '## Retrieved for this message' in Recording.seen[0].content
    body['messages'] = [{'role': 'user', 'content': 'thanks!'}]
    ev = await _sse(c, '/api/chat', body, {'X-LLM-Key': 'gsk_test'})
    assert ev[0][0] == 'token' and '## Retrieved' not in Recording.seen[0].content  # small talk retrieves nothing


# ---------------------------------------------------------------- Studio Path: Today, pins, chat threads
async def test_today_ranks_pins_retries_and_next_with_reasons():
    c = await _client('todayer')
    await c.patch('/api/me', json={'track': 'nc75'})
    uid = uuid.UUID((await c.get('/api/me')).json()['id'])
    async with Session() as db:  # a clean slate on every run
        await db.execute(delete(Attempt).where(Attempt.user_id == uid))
        await db.execute(delete(Progress).where(Progress.user_id == uid))
        (await db.get(User, uid)).prefs = {}
        await db.commit()
    t = (await c.get('/api/today')).json()
    assert t['next']['kind'] == 'next' and t['track'] == 'nc75' and len(t['roadmap']) >= 10
    assert all(n['state'] in ('not_started', 'in_progress', 'strong', 'habit') for n in t['roadmap'])
    q = await question('contains-duplicate')
    r = await c.post('/api/attempts', json={'slug': 'contains-duplicate', 'code': 'x', 'verdict': 'wrong_answer',
                                             'passed': 0, 'total': 3})
    assert r.status_code == 201
    assert (await c.post('/api/today/pin/two-sum')).status_code == 204
    t = (await c.get('/api/today')).json()
    assert t['next']['slug'] == 'two-sum' and t['next']['kind'] == 'pinned'
    assert any(i['slug'] == q.slug and i['kind'] == 'retry' for i in t['queue'])
    assert t['last']['slug'] == 'contains-duplicate'
    assert (await c.delete('/api/today/pin/two-sum')).status_code == 204
    assert (await c.get('/api/today')).json()['next']['kind'] != 'pinned'
    assert (await c.post('/api/today/pin/not-a-problem')).status_code == 404


async def test_chat_threads_are_saved_per_user():
    a, b = await _client('threader'), await _client('snooper')
    r = await a.post('/api/chats', json={'mode': 'coach', 'messages': [{'role': 'user', 'content': 'Plan my week please'},
                                                                         {'role': 'assistant', 'content': 'Sure', 'sources': [{'kind': 'note'}],
                                                                          'junk': 'dropped'}]})
    assert r.status_code == 201
    t = r.json()
    assert t['title'] == 'Plan my week please' and t['count'] == 2 and 'junk' not in t['messages'][1]
    assert (await b.get(f"/api/chats/{t['id']}")).status_code == 404  # never another user's
    msgs = t['messages'] + [{'role': 'user', 'content': 'and next week?'}]
    assert (await a.put(f"/api/chats/{t['id']}", json={'messages': msgs})).json()['count'] == 3
    assert [x['id'] for x in (await a.get('/api/chats?mode=coach')).json()][0] == t['id']
    p = (await a.post('/api/chats', json={'mode': 'problem', 'slug': 'two-sum', 'messages': []})).json()
    assert p['slug'] == 'two-sum' and p['title'] == 'New chat'
    assert [x['id'] for x in (await a.get('/api/chats?mode=problem&slug=two-sum')).json()] == [p['id']]
    assert (await a.post('/api/chats', json={'mode': 'problem', 'messages': []})).status_code == 422
    assert (await a.delete(f"/api/chats/{t['id']}")).status_code == 204
    assert (await a.get(f"/api/chats/{t['id']}")).status_code == 404


# ---------------------------------------------------------------- Studio Path steps 4–6: review, habits, prefs, sign-in
async def _fresh(name):
    c = await _client(name)
    uid = uuid.UUID((await c.get('/api/me')).json()['id'])
    async with Session() as db:
        for model in (Attempt, Progress, FailureSignature):
            await db.execute(delete(model).where(model.user_id == uid))
        (await db.get(User, uid)).prefs = {}
        await db.commit()
    return c, uid


async def _attempt(uid, slug, verdict, hint_level, days_ago, hints=()):
    from datetime import datetime, timedelta, timezone
    async with Session() as db:
        q = await db.scalar(select(Question).where(Question.slug == slug))
        db.add(Attempt(user_id=uid, question_id=q.id, code='x', verdict=verdict, passed=0, total=1, hint_level=hint_level,
                       hints=list(hints), created_at=datetime.now(timezone.utc) - timedelta(days=days_ago)))
        await db.commit()


async def test_review_schedule_1_3_7_then_done():
    c, uid = await _fresh('reviewer')
    await _attempt(uid, 'two-sum', 'wrong_answer', 2, 5, [{'level': 1, 'text': 'look'}, {'level': 2, 'text': 'which index?'}])
    r = (await c.get('/api/review')).json()
    assert [x['slug'] for x in r['due']] == ['two-sum'] and r['due'][0]['stage'] == 0 and r['due'][0]['last_hint'] == 'which index?'
    t = (await c.get('/api/today')).json()
    assert any(i['kind'] == 'review' and i['slug'] == 'two-sum' for i in [t['next'], *t['queue']])
    await _attempt(uid, 'two-sum', 'accepted', 0, 1)  # one clean solve: next review 3 days later, not due yet
    r = (await c.get('/api/review')).json()
    assert not r['due'] and r['upcoming'][0]['stage'] == 1
    await _attempt(uid, 'two-sum', 'accepted', 0, 0)
    await _attempt(uid, 'two-sum', 'accepted', 0, 0)
    assert (await c.get('/api/review')).json()['done'] == 1


async def test_review_lists_recently_solved_newest_first():
    c, uid = await _fresh('recent-solver')
    await _attempt(uid, 'two-sum', 'accepted', 0, 3)
    await _attempt(uid, 'valid-anagram', 'wrong_answer', 1, 2, [{'level': 1, 'text': 'count letters'}])
    await _attempt(uid, 'valid-anagram', 'accepted', 0, 1)
    await _attempt(uid, 'two-sum', 'accepted', 0, 0)  # solved again today: moves to the top
    s = (await c.get('/api/review')).json()['solved']
    assert [x['slug'] for x in s] == ['two-sum', 'valid-anagram']
    assert s[0]['clean'] and s[0]['times'] == 2
    assert not s[1]['clean'] and s[1]['hints'] == 1 and s[1]['in_review']


async def test_solved_log_marks_first_and_again():
    c, uid = await _fresh('solved-log')
    await _attempt(uid, 'two-sum', 'accepted', 0, 40)
    await _attempt(uid, 'valid-anagram', 'wrong_answer', 2, 4, [{'level': 1, 'text': 'a'}, {'level': 2, 'text': 'b'}])
    await _attempt(uid, 'valid-anagram', 'accepted', 0, 3)  # accepted runs carry no hints: the help came before
    await _attempt(uid, 'two-sum', 'wrong_answer', 0, 1)
    await _attempt(uid, 'two-sum', 'accepted', 0, 0)
    r = (await c.get('/api/solved')).json()
    assert r['problems'] == 2 and [x['slug'] for x in r['items']] == ['two-sum', 'valid-anagram', 'two-sum']
    assert not r['items'][0]['first'] and r['items'][0]['clean'] and r['items'][2]['first']
    assert r['items'][1]['hints'] == 2 and not r['items'][1]['clean']
    rv = {x['slug']: x for x in (await c.get('/api/review')).json()['solved']}
    assert rv['valid-anagram']['hints'] == 2 and rv['two-sum']['clean']


async def test_habits_group_by_family_and_get_beaten():
    from app import rag
    c, uid = await _fresh('habitual')
    dup = await question('contains-duplicate')
    async with Session() as db:
        await rag.write_memory(db, user_id=uid, question=dup, attempt_id=None, tag='sorted-scan-skips-last',
                               slip='never compares the last pair', facets={'pattern': dup.pattern})
        await db.commit()
    h = (await c.get('/api/habits')).json()
    assert h['active'] == 1 and h['habits'][0]['family'] == 'off-by-one' and h['habits'][0]['drill']
    assert h['matrix']['families'] == ['off-by-one'] and h['matrix']['cells'] == [[1]] and h['habits'][0]['about']
    # three different off-by-one problems solved cleanly afterwards: beaten
    for slug in ('missing-number', 'container-with-most-water', 'counting-bits'):
        await _attempt(uid, slug, 'accepted', 0, -1)  # created "tomorrow": after the slip
    h = (await c.get('/api/habits')).json()
    assert h['beaten'] == 1 and h['habits'][0]['beaten'] and h['habits'][0]['clean_since'] == 3


async def test_prefs_and_plan_drive_today():
    from datetime import date
    c, uid = await _fresh('planner')
    r = await c.patch('/api/me', json={'track': 'nc75', 'prefs': {'week_goal': 7, 'interview': 'month', 'hours': 5,
                      'weak': ['Trees'], 'plan': {'start': date.today().isoformat(), 'days': [['invert-binary-tree'], [], [], [], [], [], []]}}})
    assert r.status_code == 200 and r.json()['prefs']['week_goal'] == 7 and 'pins' not in r.json()['prefs']
    from datetime import datetime, timezone
    tz = -round((datetime.now().astimezone().utcoffset()).total_seconds() / 60)  # this machine's local day, as a browser sends it
    t = (await c.get(f'/api/today?tz={tz}')).json()
    assert t['next']['slug'] == 'invert-binary-tree' and t['next']['kind'] == 'plan' and t['week_goal'] == 7
    assert (await c.patch('/api/me', json={'prefs': {'interview': 'soon'}})).status_code == 422
    assert (await c.patch('/api/me', json={'prefs': {'plan': {'start': 'x', 'days': [[]] * 7}}})).status_code == 422


async def test_email_check_and_profile_milestones():
    from httpx import ASGITransport, AsyncClient
    from app.main import app
    anon = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    assert (await anon.post('/api/auth/email/check', json={'email': 'demo@crucible.dev'})).json() == {'exists': True}
    assert (await anon.post('/api/auth/email/check', json={'email': 'nobody-here@p3.test'})).json() == {'exists': False}
    assert (await anon.post('/api/auth/email/check', json={'email': 'nope'})).status_code == 422
    prof = (await anon.get('/api/u/demo_coder')).json()
    assert prof['milestones'][0]['label'] == 'First problem solved' and isinstance(prof['habits_beaten'], list)


def test_visualize_tracks_identity_stack_and_output():
    from app import harness as h
    code = '''class Solution:
    def twoSum(self, nums, target):
        seen = {}
        both = [nums, nums]
        for i, x in enumerate(nums):
            print("at", i)
            if target - x in seen:
                return [seen[target - x], i]
            seen[x] = i
'''
    schema = {'fn': 'twoSum', 'params': [{'name': 'nums', 'type': 'List[int]'}, {'name': 'target', 'type': 'int'}],
              'returns': 'List[int]', 'compare': 'unordered'}
    r = h.visualize(code, schema, {'nums': [2, 7], 'target': 9})
    assert r['result'] == [0, 1] and r['stdout'] == 'at 0\nat 1\n' and not r['truncated']
    step = next(s for s in r['steps'] if any(n == 'both' for n, _ in s['stack'][-1]['vars']))
    vars_ = dict(step['stack'][-1]['vars'])
    both = step['heap'][vars_['both']['r']]
    assert both['items'][0]['r'] == both['items'][1]['r'] == vars_['nums']['r']  # one list, three arrows
    assert all(k.startswith('o') for k in step['heap'])  # ids keep their order in the browser
    assert r['steps'][-1]['event'] == 'return' and step['heap'][vars_['seen']['r']]['k'] == 'dict'
    rec = h.visualize('class Solution:\n    def f(self, n):\n        return 0 if n == 0 else 1 + self.f(n - 1)\n',
                      {'fn': 'f', 'params': [{'name': 'n', 'type': 'int'}], 'returns': 'int'}, {'n': 3})
    assert rec['result'] == 3 and max(len(s['stack']) for s in rec['steps']) == 4


# ---------------------------------------------------------------- accounts: verify, reset, export, delete, providers
async def test_verify_reset_export_and_delete_account():
    from urllib.parse import parse_qs, urlsplit
    from httpx import ASGITransport, AsyncClient
    from app import auth
    from app.main import app
    token = lambda link: parse_qs(urlsplit(link).query)['token'][0]  # noqa: E731
    async with Session() as db:
        await db.execute(delete(User).where(User.provider == 'email', User.provider_sub.like('%@acct.test')))
        await db.commit()
    auth._mail_asks.clear()
    c = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    assert (await c.get('/api/auth/providers')).json() == {'google': False, 'github': False, 'dev': True, 'mail': False}
    body = {'email': 'grace@acct.test', 'password': 'first password'}
    assert (await c.post('/api/auth/email/signup', json=body)).status_code == 201
    assert (await c.get('/api/me')).json()['email_verified'] is False
    sent = (await c.post('/api/auth/email/verify/send')).json()  # no SMTP in tests: dev mode hands back the link
    assert sent['sent'] is False and '/verify?token=' in sent['dev_link']
    assert (await c.post('/api/auth/email/verify', json={'token': 'junk'})).status_code == 400
    assert (await c.post('/api/auth/email/verify', json={'token': token(sent['dev_link'])})).json() == {'ok': True}
    assert (await c.get('/api/me')).json()['email_verified'] is True

    other = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    ghost = (await other.post('/api/auth/email/forgot', json={'email': 'nobody@acct.test'})).json()
    assert ghost == {'ok': True, 'mail': False}  # same answer as a real account, minus the dev link
    link = (await other.post('/api/auth/email/forgot', json={'email': 'Grace@acct.test'})).json()['dev_link']
    assert (await other.post('/api/auth/email/reset', json={'token': token(link), 'password': 'short'})).status_code == 422
    r = await other.post('/api/auth/email/reset', json={'token': token(link), 'password': 'second password'})
    assert r.status_code == 204 and (await other.get('/api/me')).status_code == 200  # signed in by the reset
    again = await other.post('/api/auth/email/reset', json={'token': token(link), 'password': 'third password'})
    assert again.status_code == 400  # one use: the password changed, so the link died
    fresh = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    assert (await fresh.post('/api/auth/email/login', json=body)).status_code == 401
    assert (await fresh.post('/api/auth/email/login', json={**body, 'password': 'second password'})).status_code == 204
    for _ in range(5):
        await fresh.post('/api/auth/email/forgot', json={'email': 'grace@acct.test'})
    assert (await fresh.post('/api/auth/email/forgot', json={'email': 'grace@acct.test'})).status_code == 429
    auth._mail_asks.clear()

    await c.patch('/api/me', json={'username': 'grace_acct'})
    r = await c.get('/api/me/export')
    assert r.status_code == 200 and 'attachment' in r.headers['content-disposition']
    data = r.json()
    assert data['account']['username'] == 'grace_acct' and {'attempts', 'progress', 'chats', 'saved_api_keys'} <= data.keys()
    assert 'password' not in r.text and 'ciphertext' not in r.text
    assert (await c.request('DELETE', '/api/me', json={'confirm': 'someone_else'})).status_code == 422
    assert (await c.request('DELETE', '/api/me', json={'confirm': 'Grace_Acct'})).status_code == 204
    assert (await c.get('/api/me')).status_code == 401
    async with Session() as db:
        assert await db.scalar(select(User).where(User.provider_sub == 'grace@acct.test')) is None


async def test_security_headers():
    from httpx import ASGITransport, AsyncClient
    from app.main import app
    c = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    r = await c.get('/api/questions')
    assert r.headers['x-content-type-options'] == 'nosniff' and r.headers['cache-control'] == 'no-store'
    assert r.headers['x-frame-options'] == 'DENY'
