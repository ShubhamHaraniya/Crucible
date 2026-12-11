"""Phase 1 end to end: needs a Postgres with the migration applied and packs published.

    DATABASE_URL=postgresql://postgres@localhost:5432/crucible_test alembic upgrade head
    DATABASE_URL=... python build.py publish
    DATABASE_URL=... pytest
"""
import base64
import json
import os
import uuid

os.environ.setdefault('ENV', 'dev')
os.environ.setdefault('MASTER_KEY', base64.b64encode(b'k' * 32).decode())

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete

from app import harness as H
from app.auth import decrypt_secret, encrypt_secret
from app.db import Session, User
from app.main import app
from build import CONTENT, parse_pack

SLUG = 'longest-substring-without-repeating-characters'


@pytest.fixture(scope='session', autouse=True)
async def clean_users():
    async with Session() as db:
        await db.execute(delete(User).where(User.provider == 'dev'))
        await db.commit()
    yield


async def client(name: str) -> AsyncClient:
    c = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    r = await c.post('/api/auth/dev-login', json={'name': name})
    assert r.status_code == 204
    return c


# ---------------------------------------------------------------- harness
def test_harness_hunts_and_shrinks_to_abba():
    pack = parse_pack(CONTENT / f'{SLUG}.md')
    schema = pack['meta']['schema']
    bug = pack['blocks']['bug1']
    req = {'kind': 'hunt', 'code': bug, 'reference': pack['blocks']['reference'],
           'schema': schema, 'generators': pack['blocks']['generators'], 'seed': 3}
    res = json.loads(H.run_json(json.dumps(req)))
    assert res['failure']['input'] == {'s': 'abba'}
    assert res['failure']['expected'] == 2 and res['failure']['got'] == 3


def test_harness_trace_shows_left_moving_back():
    pack = parse_pack(CONTENT / f'{SLUG}.md')
    t = H.trace(pack['blocks']['bug1'], pack['meta']['schema'], {'s': 'abba'})
    lefts = [s['locals']['left'] for s in t['steps'] if 'left' in s['locals']]
    assert 2 in lefts and lefts[-1] == 1  # left went from 2 back to 1
    assert t['result'] == 3


def test_harness_reports_user_line_on_error():
    code = 'class Solution:\n    def lengthOfLongestSubstring(self, s):\n        return s[10]\n'
    res = H.run_tests(code, {'fn': 'lengthOfLongestSubstring', 'params': [{'name': 's', 'type': 'str'}],
                             'returns': 'int'}, [{'input': {'s': 'ab'}, 'output': 2}])
    assert res['verdict'] == 'runtime_error' and '(line 3)' in res['first_fail']['error']


def test_key_encryption_roundtrip():
    uid = uuid.uuid4()
    ct, nonce = encrypt_secret('gsk_secret_1234', uid)
    assert decrypt_secret(ct, nonce, uid) == 'gsk_secret_1234'
    with pytest.raises(Exception):
        decrypt_secret(ct, nonce, uuid.uuid4())  # bound to its owner


# ---------------------------------------------------------------- API
async def test_onboarding_and_username_rules():
    a = await client('alice_test')
    me = (await a.get('/api/me')).json()
    assert me['onboarded'] is False and me['username'] is None

    checks = {'ab': 'format', 'has space': 'format', 'admin': 'reserved', 'Alice_T': 'ok'}
    for name, reason in checks.items():
        r = (await a.get('/api/users/available', params={'u': name})).json()
        assert r['reason'] == reason, name

    r = await a.patch('/api/me', json={'username': 'Alice_T', 'avatar': {'preset': 3}})
    assert r.status_code == 200 and r.json()['onboarded'] is True
    assert (await a.get('/api/users/available', params={'u': 'alice_t'})).json()['reason'] == 'current'

    b = await client('bob_test')
    assert (await b.get('/api/users/available', params={'u': 'ALICE_T'})).json()['reason'] == 'taken'
    r = await b.patch('/api/me', json={'username': 'alice_t'})  # citext: Raj = raj
    assert r.status_code == 409
    assert (await b.patch('/api/me', json={'username': 'x'})).status_code == 422


async def test_questions_list_and_detail():
    c = AsyncClient(transport=ASGITransport(app=app), base_url='http://test')
    rows = (await c.get('/api/questions', params={'list': 'nc75'})).json()
    assert len(rows) == 75 and rows[0]['slug'] == 'contains-duplicate'
    assert sum(r['published'] for r in rows) == 75  # all of NeetCode 75 (Phase 3)
    all150 = (await c.get('/api/questions')).json()
    assert len(all150) == 150 and all150[-1]['position'] == 150

    d = (await c.get(f'/api/questions/{SLUG}')).json()
    assert d['schema']['fn'] == 'lengthOfLongestSubstring' and len(d['tests']) >= 20
    assert 'reference' not in d and 'class Solution' in d['starter']
    assert (await c.get('/api/questions/two-sum-ii-input-array-is-sorted')).status_code == 404  # not published

    notes = (await c.get(f'/api/questions/{SLUG}/notes')).json()
    assert 'max(left' in notes['sections']['approach']
    assert (await c.get('/api/me')).status_code == 401


async def test_attempts_progress_dashboard_profile():
    c = await client('carol_test')
    await c.patch('/api/me', json={'username': 'carol_t'})
    assert (await c.get(f'/api/questions/{SLUG}/oracle')).status_code == 403  # no failure yet

    bad = {'slug': SLUG, 'code': 'buggy', 'verdict': 'wrong_answer', 'passed': 4, 'total': 6,
           'ce': {'input': {'s': 'abba'}, 'expected': 2, 'got': 3}}
    assert (await c.post('/api/attempts', json=bad)).status_code == 201
    oracle = (await c.get(f'/api/questions/{SLUG}/oracle')).json()
    assert 'max(left' in oracle['reference'] and 'def gen_' in oracle['generators']

    good = {'slug': SLUG, 'code': 'fixed', 'verdict': 'accepted', 'passed': 6, 'total': 6, 'runtime_ms': 48}
    assert (await c.post('/api/attempts', json=good)).status_code == 201
    assert (await c.post('/api/attempts', json={**good, 'passed': 9})).status_code == 422

    hist = (await c.get(f'/api/questions/{SLUG}/attempts')).json()
    assert [h['verdict'] for h in hist] == ['accepted', 'wrong_answer']

    rows = (await c.get('/api/questions', params={'list': 'nc75'})).json()
    row = next(r for r in rows if r['slug'] == SLUG)
    assert row['status'] == 'solved' and row['attempts'] == 2

    dash = (await c.get('/api/dashboard')).json()
    assert dash['nc150'] == {'solved': 1, 'total': 150} and dash['nc75']['solved'] == 1
    assert dash['by_pattern']['Sliding Window']['solved'] == 1
    assert dash['streak'] == 1 and dash['activity'][-1] == 2 and len(dash['activity']) == 112

    prof = (await c.get('/api/u/CAROL_T')).json()
    assert prof['username'] == 'carol_t' and prof['recent_solved'][0]['slug'] == SLUG
    assert 'code' not in json.dumps(prof)


def test_streak_math():
    from datetime import date, timedelta
    from app.api import streaks
    today = date(2026, 12, 10)
    days = {today - timedelta(days=i) for i in (1, 2, 3, 7, 8)}
    assert streaks(days, today) == (3, 3)  # yesterday still counts
    assert streaks(days | {today}, today) == (4, 4)
    assert streaks({today - timedelta(days=2)}, today) == (0, 1)


async def test_trace_endpoint_is_private():
    c = await client('dave_test')
    await c.patch('/api/me', json={'username': 'dave_t'})
    a = (await c.post('/api/attempts', json={'slug': SLUG, 'code': 'x', 'verdict': 'wrong_answer', 'passed': 0,
                                             'total': 1, 'trace': {'steps': [{'line': 7}]}})).json()
    assert (await c.get(f"/api/attempts/{a['id']}/trace")).json()['trace']['steps'][0]['line'] == 7
    other = await client('erin_test')
    assert (await other.get(f"/api/attempts/{a['id']}/trace")).status_code == 404
    assert (await other.get('/api/attempts/not-a-uuid/trace')).status_code == 422
