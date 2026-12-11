"""REST routes for Phase 1: users, questions, attempts, progress, dashboard, public profile."""
import asyncio
import logging
import re
import uuid
from datetime import date, datetime, timedelta, timezone

import jwt
from pydantic import BaseModel as _PModel, Field as _PField
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy import and_, exists, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from . import rag
from . import schemas as S
from .auth import COOKIE, current_user, optional_user, username_problem
from .db import (Attempt, ChatThread, FailureSignature, ListItem, Progress, ProviderKey, Question, ReadSession, User,
                 get_db, record_attempt, settings)

log = logging.getLogger(__name__)


def _rate_key(request: Request) -> str:
    """Per user when signed in, else per IP."""
    token = request.cookies.get(COOKIE)
    if token:
        try:
            return 'u:' + jwt.decode(token, settings.jwt_secret, algorithms=['HS256'])['sub']
        except jwt.PyJWTError:
            pass
    return 'ip:' + get_remote_address(request)


limiter = Limiter(key_func=_rate_key, default_limits=['300/minute'])
router = APIRouter()
ACTIVITY_DAYS = 16 * 7


# ---------------------------------------------------------------- users
def me_out(u: User) -> S.MeOut:
    prefs = {k: v for k, v in (u.prefs or {}).items() if k != 'pins'}
    return S.MeOut(id=str(u.id), email=u.email, name=u.name, username=u.username, avatar=u.avatar or {},
                   track=u.track, auth_provider=u.provider, joined=u.created_at, onboarded=bool(u.username), prefs=prefs,
                   email_verified=u.provider != 'email' or u.email_verified_at is not None)


@router.get('/users/available', response_model=S.Availability)
@limiter.limit('60/minute')
async def username_available(request: Request, u: str = Query(..., max_length=40),
                             me: User | None = Depends(optional_user), db: AsyncSession = Depends(get_db)):
    name = u.strip()
    if me and me.username and me.username.lower() == name.lower():
        return S.Availability(available=True, reason='current')
    problem = username_problem(name)
    if problem:
        return S.Availability(available=False, reason=problem)
    taken = await db.scalar(select(exists().where(User.username == name)))  # citext: case-insensitive
    return S.Availability(available=not taken, reason='taken' if taken else 'ok')


@router.get('/me', response_model=S.MeOut)
async def get_me(me: User = Depends(current_user)):
    return me_out(me)


@router.patch('/me', response_model=S.MeOut)
async def patch_me(body: S.MePatch, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    if body.username is not None:
        name = body.username.strip()
        problem = username_problem(name)
        if problem:
            raise HTTPException(422, {'field': 'username', 'reason': problem})
        me.username = name
    if body.avatar is not None:
        if len(str(body.avatar)) > 2000:
            raise HTTPException(422, {'field': 'avatar', 'reason': 'too_large'})
        me.avatar = body.avatar
    if body.track is not None:
        me.track = body.track
    if body.prefs is not None:
        patch = body.prefs.model_dump(exclude_none=True)
        if 'weak' in patch:
            patch['weak'] = [p for p in patch['weak'] if isinstance(p, str)][:18]
        if 'plan' in patch:
            patch['plan']['days'] = [[str(x)[:100] for x in day[:6]] for day in patch['plan']['days']]
        me.prefs = {**(me.prefs or {}), **patch}
    db.add(me)
    try:
        await db.commit()
    except IntegrityError:  # the DB constraint is the final judge
        await db.rollback()
        raise HTTPException(409, {'field': 'username', 'reason': 'taken'})
    await db.refresh(me)
    return me_out(me)


class DeleteMe(_PModel):
    confirm: str = _PField(max_length=254)  # the username (or the email before onboarding), typed again


@router.delete('/me', status_code=204)
@limiter.limit('5/minute')
async def delete_me(request: Request, body: DeleteMe, me: User = Depends(current_user),
                    db: AsyncSession = Depends(get_db)):
    """Deletes the account and everything tied to it (attempts, progress, memory, chats, saved keys cascade)."""
    expected = (me.username or me.email or '').lower()
    if not expected or body.confirm.strip().lower() != expected:
        raise HTTPException(422, {'reason': 'confirm', 'message': 'Type your username exactly to confirm.'})
    await db.delete(me)
    await db.commit()
    from fastapi.responses import Response
    resp = Response(status_code=204)
    resp.delete_cookie(COOKIE, path='/')
    return resp


@router.get('/me/export')
@limiter.limit('5/minute')
async def export_me(request: Request, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Everything Crucible keeps about you, as one JSON file. Saved API keys appear as provider + last 4 only."""
    from fastapi.responses import JSONResponse
    slugs = dict((await db.execute(select(Question.id, Question.slug))).all())
    iso = lambda d: d.isoformat() if d else None  # noqa: E731
    attempts = (await db.scalars(select(Attempt).where(Attempt.user_id == me.id).order_by(Attempt.created_at))).all()
    progress = (await db.scalars(select(Progress).where(Progress.user_id == me.id))).all()
    chats = (await db.scalars(select(ChatThread).where(ChatThread.user_id == me.id).order_by(ChatThread.created_at))).all()
    memory = (await db.scalars(select(FailureSignature).where(FailureSignature.user_id == me.id))).all()
    keys = (await db.scalars(select(ProviderKey).where(ProviderKey.user_id == me.id))).all()
    data = {
        'exported_at': datetime.now(timezone.utc).isoformat(),
        'account': {'username': me.username, 'email': me.email, 'name': me.name, 'sign_in': me.provider,
                    'joined': iso(me.created_at), 'track': me.track, 'avatar': me.avatar,
                    'preferences': {k: v for k, v in (me.prefs or {}).items()}},
        'progress': [{'problem': slugs.get(p.question_id), 'status': p.status, 'solved_at': iso(p.solved_at),
                      'assisted': p.assisted, 'attempts': p.attempts_count, 'hints_used': p.hints_used} for p in progress],
        'attempts': [{'problem': slugs.get(a.question_id), 'at': iso(a.created_at), 'verdict': a.verdict,
                      'passed': a.passed, 'total': a.total, 'code': a.code, 'smallest_failing_input': a.ce,
                      'hints': a.hints} for a in attempts],
        'mistake_memory': [{'problem': slugs.get(m.question_id), 'mistake': m.mistake_tag, 'slip': m.slip,
                            'at': iso(m.created_at)} for m in memory],
        'chats': [{'mode': c.mode, 'problem': slugs.get(c.question_id), 'title': c.title, 'messages': c.messages,
                   'started': iso(c.created_at)} for c in chats],
        'saved_api_keys': [{'provider': k.provider, 'last4': k.last4, 'reasoning_model': k.reasoning_model,
                            'fast_model': k.fast_model} for k in keys],
    }
    name = f"crucible-{me.username or 'account'}-{datetime.now(timezone.utc):%Y-%m-%d}.json"
    return JSONResponse(data, headers={'Content-Disposition': f'attachment; filename="{name}"'})


# ---------------------------------------------------------------- questions
async def _question(db: AsyncSession, slug: str) -> Question:
    q = await db.scalar(select(Question).where(Question.slug == slug))
    if q is None:
        raise HTTPException(404, 'Unknown question')
    return q


@router.get('/questions', response_model=list[S.QuestionRow])
async def list_questions(list_: S.ListName = Query('nc150', alias='list'),
                         me: User | None = Depends(optional_user), db: AsyncSession = Depends(get_db)):
    nc75 = select(ListItem.question_id).where(ListItem.list == 'nc75').scalar_subquery()
    cols = [Question.slug, Question.title, Question.pattern, Question.difficulty, Question.lc_url,
            ListItem.position, Question.id.in_(nc75).label('in_nc75'), (Question.pack.isnot(None)).label('published')]
    stmt = select(*cols).join(ListItem, ListItem.question_id == Question.id).where(ListItem.list == list_)
    if me:
        stmt = stmt.add_columns(Progress.status, Progress.attempts_count, Progress.hints_used, Progress.last_attempt_at)
        stmt = stmt.outerjoin(Progress, and_(Progress.question_id == Question.id, Progress.user_id == me.id))
    rows = (await db.execute(stmt.order_by(ListItem.position))).all()
    out = []
    for r in rows:
        row = S.QuestionRow(slug=r.slug, title=r.title, pattern=r.pattern, difficulty=r.difficulty, lc_url=r.lc_url,
                            position=r.position, in_nc75=r.in_nc75, published=r.published)
        if me and r.status:
            row.status, row.attempts, row.hints_used, row.last_attempt_at = (
                r.status, r.attempts_count, r.hints_used, r.last_attempt_at)
        out.append(row)
    return out


@router.get('/questions/{slug}', response_model=S.QuestionDetail, response_model_by_alias=True)
async def get_question(slug: str, db: AsyncSession = Depends(get_db)):
    q = await _question(db, slug)
    if not q.pack:
        raise HTTPException(404, 'This question is not published yet')
    p = q.pack
    lists = (await db.scalars(select(ListItem.list).where(ListItem.question_id == q.id))).all()
    return S.QuestionDetail(slug=q.slug, title=q.title, pattern=q.pattern, difficulty=q.difficulty, lc_url=q.lc_url,
                            lists=sorted(lists), summary=p['notes'].get('summary', ''), schema=p['schema'],
                            examples=p['examples'], tests=p['tests'], starter=p['starter'],
                            constraints=(p.get('statement') or {}).get('constraints', []),
                            content_version=q.content_version)


_ref_cache: dict[int, tuple[str, dict, object]] = {}


@router.post('/questions/{slug}/expected')
@limiter.limit('60/minute')
async def expected_output(request: Request, slug: str, body: dict, me: User = Depends(current_user),
                          db: AsyncSession = Depends(get_db)):
    """The expected answer for a custom test case: the input must satisfy the problem's constraints, then our
    reference solution runs on it here. (User code never runs on the server; this is our own code.)"""
    import asyncio
    import json as _json
    from . import harness as H
    q = await _question(db, slug)
    if not q.pack:
        raise HTTPException(404, 'This question is not published yet')
    inp = body.get('input')
    sch = q.pack['schema']
    names = [x['name'] for x in sch.get('params', [])] or ([sch['param']] if sch.get('kind') == 'codec' else ['ops', 'args'])
    if not isinstance(inp, dict) or sorted(inp) != sorted(names):
        raise HTTPException(422, {'reason': 'shape', 'message': f'Give every parameter: {", ".join(names)}.'})
    if len(_json.dumps(inp)) > 4000:
        raise HTTPException(422, {'reason': 'size', 'message': 'Custom cases are limited to small inputs.'})
    cached = _ref_cache.get(q.id)
    if not cached or cached[0] != q.content_version:
        gens = H.load_generators(q.pack['generators'])
        cached = (q.content_version, H.load(q.pack['reference']), gens[1] if isinstance(gens, tuple) else None)
        _ref_cache[q.id] = cached
    _, ref_ns, valid = cached
    try:
        if valid and not valid(inp):
            raise HTTPException(422, {'reason': 'constraints', 'message': 'This input breaks the problem constraints.'})
        out = await asyncio.wait_for(asyncio.to_thread(H.invoke, ref_ns, q.pack['schema'], inp), timeout=3)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, {'reason': 'input', 'message': f'Could not run this input: {str(exc)[:120]}'})
    return {'output': out}


@router.get('/questions/{slug}/notes')
async def get_notes(slug: str, db: AsyncSession = Depends(get_db)):
    q = await _question(db, slug)
    if not q.pack:
        raise HTTPException(404, 'This question is not published yet')
    return {'slug': q.slug, 'title': q.title, 'pattern': q.pattern, 'lc_url': q.lc_url, 'sections': q.pack['notes']}


@router.get('/questions/{slug}/oracle', response_model=S.Oracle)
async def get_oracle(slug: str, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Reference + generators for hunting in the browser, released only after a failed attempt."""
    q = await _question(db, slug)
    if not q.pack:
        raise HTTPException(404, 'This question is not published yet')
    failed = await db.scalar(select(exists().where(
        Attempt.user_id == me.id, Attempt.question_id == q.id, Attempt.verdict != 'accepted')))
    if not failed:
        raise HTTPException(403, 'Available after a failed attempt')
    return S.Oracle(reference=q.pack['reference'], generators=q.pack['generators'])


# ---------------------------------------------------------------- attempts
def attempt_out(a: Attempt, slug: str) -> S.AttemptOut:
    return S.AttemptOut(id=str(a.id), slug=slug, verdict=a.verdict, passed=a.passed, total=a.total,
                        runtime_ms=a.runtime_ms, hint_level=a.hint_level, ce=a.ce, code=a.code, created_at=a.created_at)


@router.post('/attempts', response_model=S.AttemptOut, status_code=201)
@limiter.limit('30/minute')
async def create_attempt(request: Request, body: S.AttemptIn, me: User = Depends(current_user),
                         db: AsyncSession = Depends(get_db)):
    q = await _question(db, body.slug)
    if not q.pack:
        raise HTTPException(404, 'This question is not published yet')
    if body.passed > body.total:
        raise HTTPException(422, 'passed cannot exceed total')
    a = await record_attempt(db, user_id=me.id, question=q, code=body.code, verdict=body.verdict, passed=body.passed,
                             total=body.total, runtime_ms=body.runtime_ms, ce=body.ce, trace=body.trace)
    await db.commit()
    await db.refresh(a)
    return attempt_out(a, q.slug)


@router.get('/questions/{slug}/attempts', response_model=list[S.AttemptOut])
async def list_attempts(slug: str, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    q = await _question(db, slug)
    rows = (await db.scalars(select(Attempt).where(Attempt.user_id == me.id, Attempt.question_id == q.id)
                             .order_by(Attempt.created_at.desc()).limit(20))).all()
    return [attempt_out(a, q.slug) for a in rows]


@router.get('/attempts/{attempt_id}/trace')
async def get_trace(attempt_id: uuid.UUID, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    a = await db.scalar(select(Attempt).where(Attempt.id == attempt_id, Attempt.user_id == me.id))
    if a is None:
        raise HTTPException(404)
    return {'trace': a.trace}


# ---------------------------------------------------------------- stats
def streaks(days: set[date], today: date) -> tuple[int, int]:
    """(current, best). The current streak still counts if the last active day was yesterday."""
    best = run = 0
    prev = None
    for d in sorted(days):
        run = run + 1 if prev and (d - prev).days == 1 else 1
        best, prev = max(best, run), d
    cur, d = 0, today if today in days else today - timedelta(days=1)
    while d in days:
        cur, d = cur + 1, d - timedelta(days=1)
    return cur, best


async def par(*jobs):
    """Run independent reads at the same time, each on its own pooled connection. The database is remote, so every
    query is a network round trip: five reads one after another cost five round trips, in parallel about one."""
    async def one(job):
        async with ReadSession() as s:
            return await job(s)
    return await asyncio.gather(*(one(j) for j in jobs))


async def compute_stats(db: AsyncSession, user_id) -> S.Stats:
    today = datetime.now(timezone.utc).date()
    since = today - timedelta(days=400)
    day = func.date(func.timezone('UTC', Attempt.created_at))

    async def solved_q(s):
        return set((await s.scalars(select(Progress.question_id).where(
            Progress.user_id == user_id, Progress.status == 'solved'))).all())

    async def items_q(s):
        return (await s.execute(select(ListItem.list, Question.id, Question.difficulty, Question.pattern)
                                .join(Question, Question.id == ListItem.question_id))).all()

    async def help_q(s):
        return (await s.execute(select(func.coalesce(func.sum(Progress.hints_used), 0),
                                       func.count().filter(Progress.assisted))
                                .where(Progress.user_id == user_id))).one()

    async def days_q(s):
        return dict((await s.execute(select(day, func.count()).where(
            Attempt.user_id == user_id, Attempt.created_at >= since).group_by(day))).all())

    solved_ids, items, (hints_used, assisted), per_day = await par(solved_q, items_q, help_q, days_q)

    def bucket(rows):
        return S.ListStats(solved=sum(1 for r in rows if r.id in solved_ids), total=len(rows))

    nc150 = [r for r in items if r.list == 'nc150']
    by_diff = {d: bucket([r for r in nc150 if r.difficulty == d]) for d in ('Easy', 'Medium', 'Hard')}
    patterns = list(dict.fromkeys(r.pattern for r in nc150))
    by_pat = {p: bucket([r for r in nc150 if r.pattern == p]) for p in patterns}
    nc75 = [r for r in items if r.list == 'nc75']
    by_pat75 = {p: bucket([r for r in nc75 if r.pattern == p]) for p in dict.fromkeys(r.pattern for r in nc75)}
    by_diff75 = {d: bucket([r for r in nc75 if r.difficulty == d]) for d in ('Easy', 'Medium', 'Hard')}
    cur, best = streaks(set(per_day), today)
    start = today - timedelta(days=ACTIVITY_DAYS - 1)
    activity = [per_day.get(start + timedelta(days=i), 0) for i in range(ACTIVITY_DAYS)]
    return S.Stats(nc75=bucket(nc75), nc150=bucket(nc150), by_difficulty=by_diff, by_difficulty_nc75=by_diff75,
                   by_pattern=by_pat, by_pattern_nc75=by_pat75, streak=cur, best_streak=best,
                   active_days=sum(1 for v in activity if v), activity=activity,
                   hints_used=int(hints_used), assisted=int(assisted))


@router.get('/dashboard', response_model=S.Dashboard)
async def dashboard(me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    async def recent(s):
        return (await s.execute(select(Attempt, Question.slug).join(Question, Question.id == Attempt.question_id)
                                .where(Attempt.user_id == me.id).order_by(Attempt.created_at.desc()).limit(8))).all()
    stats, rows = await asyncio.gather(compute_stats(db, me.id), par(recent))
    rows = rows[0]
    return S.Dashboard(**stats.model_dump(), recent=[attempt_out(a, slug) for a, slug in rows])


@router.get('/u/{username}', response_model=S.PublicProfile)
async def public_profile(username: str, db: AsyncSession = Depends(get_db)):
    u = await db.scalar(select(User).where(User.username == username))
    if u is None:
        raise HTTPException(404, 'No such user')
    stats = await compute_stats(db, u.id)
    rows = (await db.execute(select(Question.slug, Question.title, Question.difficulty, Progress.solved_at)
                             .join(Progress, Progress.question_id == Question.id)
                             .where(Progress.user_id == u.id, Progress.status == 'solved')
                             .order_by(Progress.solved_at.desc()).limit(6))).all()
    recent = [{'slug': r.slug, 'title': r.title, 'difficulty': r.difficulty, 'solved_at': r.solved_at} for r in rows]
    spots = [{'mistake_tag': s_['mistake_tag'], 'family': s_['family'], 'count': s_['count'], 'pattern': s_['pattern']}
             for s_ in (await group_blind_spots(db, u.id))[:3]]
    solved_rows = (await db.execute(select(Question.title, Question.difficulty, Progress.solved_at)
                                    .join(Progress, Progress.question_id == Question.id)
                                    .where(Progress.user_id == u.id, Progress.status == 'solved', Progress.solved_at.is_not(None))
                                    .order_by(Progress.solved_at))).all()
    hs = await habit_stats(db, u.id)
    return S.PublicProfile(username=u.username, avatar=u.avatar or {}, track=u.track, joined=u.created_at,
                           stats=stats, recent_solved=recent, blind_spots=spots,
                           milestones=milestones_of(solved_rows, stats),
                           habits_beaten=[h['family'] for h in hs['habits'] if h['beaten'] and h['family']])


# ================================================================ Phase 2: BYOK, runs, hints, blind spots
import json as _json
from typing import Any

from fastapi import Header
from langgraph.types import Command
from pydantic import BaseModel as _Model
from sse_starlette.sse import EventSourceResponse

from . import agent
from .auth import decrypt_secret, encrypt_secret
from .db import FailureSignature, ProviderKey

from typing import Literal as _Literal
from pydantic import Field as _Field
Provider = _Literal['google_genai', 'groq', 'anthropic', 'openai']


BUSY = ('Your AI provider is busy right now (too many requests on their side, not a problem with your key). '
        'Crucible retried and tried your other model too. Wait a minute and try again, or pick another model in '
        'Settings → AI key.')


def _llm_error(exc, key: str | None) -> str:
    """What the learner sees when the model call fails: plain words for a busy provider, else the scrubbed error."""
    return BUSY if agent.busy(exc) else _scrub(exc, key)


def _scrub(text: str, key: str | None) -> str:
    """Keys never reach logs or error messages."""
    text = str(text)
    if key:
        text = text.replace(key, '***')
    # sk- (OpenAI, Anthropic), gsk_ (Groq), AQ. (Gemini auth keys, the default since mid-2026), AIza (older Gemini keys)
    return re.sub(r'(sk|gsk|AIza|AQ\.)[-_.A-Za-z0-9]{8,}', '***', text)[:300]


class KeyIn(_Model):
    key: str = _Field(min_length=8, max_length=300)
    reasoning_model: str = _Field(max_length=80)
    fast_model: str = _Field(max_length=80)


class KeyProbe(_Model):
    key: str | None = _Field(default=None, max_length=300)
    model: str | None = _Field(default=None, max_length=80)


async def _saved_key(db, me, provider):
    row = await db.scalar(select(ProviderKey).where(ProviderKey.user_id == me.id, ProviderKey.provider == provider))
    return row, (decrypt_secret(row.ciphertext, row.nonce, me.id) if row else None)


async def _test_call(provider, model, key) -> str | None:
    """A tiny call. A busy model (503 / 429) still proves the key: the provider checks the key before load, so a busy
    answer means the key was accepted. That passes, with a note."""
    try:
        await agent.Resilient([agent.make_model(provider, model, key)]).ainvoke('Reply with the single word OK.')
    except Exception as exc:
        if agent.busy(exc):
            return 'Key accepted. This model is busy right now, so the first replies may be slow or need a retry.'
        raise HTTPException(400, {'reason': 'key_test_failed', 'message': _scrub(exc, key)})
    return None


@router.get('/keys')
async def list_keys(me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.scalars(select(ProviderKey).where(ProviderKey.user_id == me.id))).all()
    return [{'provider': r.provider, 'last4': r.last4, 'reasoning_model': r.reasoning_model,
             'fast_model': r.fast_model} for r in rows]


@router.post('/keys/{provider}/models')
@limiter.limit('20/minute')
async def provider_models(request: Request, provider: Provider, body: KeyProbe, me: User = Depends(current_user),
                          db: AsyncSession = Depends(get_db)):
    key = body.key or (await _saved_key(db, me, provider))[1]
    if not key:
        raise HTTPException(400, {'reason': 'no_key'})
    try:
        return {'models': await agent.list_models(provider, key)}
    except Exception as exc:
        raise HTTPException(400, {'reason': 'list_failed', 'message': _scrub(exc, key)})


@router.post('/keys/{provider}/test')
@limiter.limit('10/minute')
async def test_key(request: Request, provider: Provider, body: KeyProbe, me: User = Depends(current_user)):
    """Session mode: check a key without storing it."""
    if not body.key or not body.model:
        raise HTTPException(422, {'reason': 'key_and_model_required'})
    note = await _test_call(provider, body.model, body.key)
    return {'ok': True, 'note': note}


@router.put('/keys/{provider}')
@limiter.limit('10/minute')
async def save_key(request: Request, provider: Provider, body: KeyIn, me: User = Depends(current_user),
                   db: AsyncSession = Depends(get_db)):
    """Saved mode: validate with a tiny call, then store AES-256-GCM encrypted. Only the last 4 characters come back."""
    note = await _test_call(provider, body.fast_model, body.key)
    ct, nonce = encrypt_secret(body.key, me.id)
    row = (await _saved_key(db, me, provider))[0] or ProviderKey(user_id=me.id, provider=provider)
    row.ciphertext, row.nonce, row.last4 = ct, nonce, body.key[-4:]
    row.reasoning_model, row.fast_model = body.reasoning_model, body.fast_model
    db.add(row)
    await db.commit()
    return {'provider': provider, 'last4': row.last4, 'reasoning_model': row.reasoning_model, 'fast_model': row.fast_model,
            'note': note}


@router.delete('/keys/{provider}', status_code=204)
async def delete_key(provider: Provider, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row = (await _saved_key(db, me, provider))[0]
    if row:
        await db.delete(row)
        await db.commit()


# ---------------------------------------------------------------- runs (SSE)
class ModelChoice(_Model):
    provider: Provider | None = None
    reasoning_model: str | None = _Field(default=None, max_length=80)
    fast_model: str | None = _Field(default=None, max_length=80)


class RunIn(ModelChoice):
    slug: str
    code: str = _Field(max_length=20_000)


class ResumeIn(ModelChoice):
    value: Any


async def _context(db, me, choice: ModelChoice, session_key: str | None) -> agent.Ctx:
    """Session mode: the key arrives in X-LLM-Key on every request and is never stored or checkpointed.
    Saved mode: decrypted for this request only. No key at all: curated checks and curated hints."""
    if not choice.provider:
        return agent.Ctx()
    row, saved = await _saved_key(db, me, choice.provider)
    key = session_key or saved
    if not key:
        return agent.Ctx()
    reasoning = choice.reasoning_model or (row.reasoning_model if row else None)
    fast = choice.fast_model or (row.fast_model if row else None) or reasoning
    if not reasoning:
        raise HTTPException(422, {'reason': 'model_required'})
    return agent.make_ctx(choice.provider, reasoning, fast, key)


def _pg_dropped(exc) -> bool:
    """The checkpointer's connection was closed under it (Neon idle timeout, network blip): safe to try again."""
    try:
        from psycopg import InterfaceError, OperationalError
        if isinstance(exc, (OperationalError, InterfaceError)):
            return True
    except ImportError:
        pass
    text = str(exc).lower()
    return 'server closed the connection' in text or 'consuming input failed' in text or 'connection is closed' in text


async def _pg_retry(fn):
    """One more try on a fresh connection when the first one turns out to be dead."""
    try:
        return await fn()
    except Exception as exc:
        if not _pg_dropped(exc):
            raise
        return await fn()


def _sse(graph, payload, config, ctx, run_id, key):
    async def gen():
        for attempt in (1, 2):
            sent = False
            try:
                paused = False
                async for mode, chunk in graph.astream(payload, config, context=ctx, stream_mode=['custom', 'updates'],
                                                       durability='exit'):  # one checkpoint write per segment, not per step
                    if mode == 'custom':
                        sent = True
                        yield {'event': chunk['type'], 'data': _json.dumps(chunk, default=str)}
                    elif '__interrupt__' in chunk:
                        paused = sent = True
                        for it in chunk['__interrupt__']:
                            yield {'event': 'interrupt', 'data': _json.dumps({'run_id': run_id, **it.value}, default=str)}
                if not paused:
                    _owners.pop(run_id, None)  # finished: never resumed again, so its checkpoints can go
                yield {'event': 'end', 'data': _json.dumps({'run_id': run_id, 'paused': paused})}
                if not paused:
                    await agent.forget_run(run_id)
                agent.maybe_prune()
                return
            except Exception as exc:
                if attempt == 1 and not sent and _pg_dropped(exc):
                    continue  # a dead pooled connection before anything ran: the pool hands out a fresh one
                msg = ('Lost the connection to the database for a moment. Run again.' if _pg_dropped(exc)
                       else _llm_error(exc, key))
                yield {'event': 'error', 'data': _json.dumps({'run_id': run_id, 'message': msg})}
                return
    return EventSourceResponse(gen(), ping=15)


_owners = agent.owners  # run id -> user id for runs started here; cleared when runs are deleted


@router.post('/runs')
@limiter.limit('20/minute')
async def start_run(request: Request, body: RunIn, me: User = Depends(current_user), db: AsyncSession = Depends(get_db),
                    x_llm_key: str | None = Header(default=None)):
    q = await _question(db, body.slug)
    if not q.pack:
        raise HTTPException(404, 'This question is not published yet')
    ctx = await _context(db, me, body, x_llm_key)
    run_id = str(uuid.uuid4())
    graph = await agent.get_graph()
    payload = {'run_id': run_id, 'user_id': str(me.id), 'question_id': q.id, 'slug': q.slug, 'code': body.code}
    if len(_owners) > 2000:
        _owners.clear()
    _owners[run_id] = str(me.id)
    return _sse(graph, payload, {'configurable': {'thread_id': run_id}}, ctx, run_id, x_llm_key)


@router.post('/runs/{run_id}/resume')
@limiter.limit('120/minute')
async def resume_run(request: Request, run_id: uuid.UUID, body: ResumeIn, me: User = Depends(current_user),
                     db: AsyncSession = Depends(get_db), x_llm_key: str | None = Header(default=None)):
    graph = await agent.get_graph()
    config = {'configurable': {'thread_id': str(run_id)}}
    if _owners.get(str(run_id)) != str(me.id):
        state = await _pg_retry(lambda: graph.aget_state(config))
        if not state.values or state.values.get('user_id') != str(me.id):
            raise HTTPException(404, 'No such run')
        if not state.next:
            raise HTTPException(409, 'This run has finished')
        _owners[str(run_id)] = str(me.id)
    ctx = await _context(db, me, body, x_llm_key)
    return _sse(graph, Command(resume=body.value), config, ctx, str(run_id), x_llm_key)


# ---------------------------------------------------------------- hint history, blind spots
@router.get('/hints')
async def hint_history(me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(
        select(Attempt, Question.slug, Question.title, Question.pattern).join(Question, Question.id == Attempt.question_id)
        .where(Attempt.user_id == me.id, func.jsonb_array_length(Attempt.hints) > 0)
        .order_by(Attempt.created_at.desc()).limit(50))).all()
    return [{'attempt_id': str(a.id), 'slug': slug, 'title': title, 'pattern': pattern, 'verdict': a.verdict,
             'ce': a.ce, 'hints': a.hints, 'hint_level': a.hint_level, 'created_at': a.created_at}
            for a, slug, title, pattern in rows]


@router.get('/blind-spots')
async def blind_spots(me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Mistakes grouped by tag: how often, where, and when last seen. Top 3 feed the profile."""
    return await group_blind_spots(db, me.id)


async def group_blind_spots(db, user_id):
    rows = (await db.execute(
        select(FailureSignature.mistake_tag, FailureSignature.slip, FailureSignature.created_at, FailureSignature.facets,
               Question.title, Question.slug, Question.pattern)
        .join(Question, Question.id == FailureSignature.question_id)
        .where(FailureSignature.user_id == user_id).order_by(FailureSignature.created_at.desc()))).all()
    spots: dict[str, dict] = {}
    for r in rows:
        s = spots.setdefault(r.mistake_tag, {'mistake_tag': r.mistake_tag, 'family': (r.facets or {}).get('family'),
                                             'count': 0, 'last_seen': r.created_at, 'latest_slip': r.slip,
                                             'pattern': r.pattern, 'questions': []})
        s['count'] += 1
        if r.slug not in [q['slug'] for q in s['questions']]:
            s['questions'].append({'slug': r.slug, 'title': r.title})
    return sorted(spots.values(), key=lambda s: (-s['count'], -s['last_seen'].timestamp()))


# ---------------------------------------------------------------- live chat (problem tutor, study coach)
class ChatMsg(_Model):
    role: str = _Field(pattern='^(user|assistant)$')
    content: str = _Field(max_length=6000)


class ChatIn(ModelChoice):
    mode: str = _Field(pattern='^(problem|coach)$')
    slug: str | None = None
    messages: list[ChatMsg] = _Field(min_length=1, max_length=40)
    code: str | None = _Field(default=None, max_length=20_000)
    last_run: dict | None = None


FORMAT = """Format with Markdown: short paragraphs, lists, **bold**, `code`, fenced code blocks, > quotes, and tables
when comparing (keep each cell to a short phrase; never put HTML such as <br> in a reply). Do not use LaTeX: write math
as plain text, for example O(n²), n(n−1)/2, 10¹⁰, i ≤ j. Write multiplication as × or ·, never *, outside code.
Call the learner by name without an @. Use at most two emoji in a reply.

## Pictures of an algorithm
The app draws an animated, step-by-step picture of pointers moving over an array from a fenced block with the
language `steps` that holds JSON only, for example:
```steps
{"title": "Two Sum II on a sorted array, target 9", "array": [2, 7, 11, 15],
 "steps": [{"pointers": {"L": 0, "R": 3}, "vars": {"sum": 17}, "note": "17 > 9, so move R left"},
           {"pointers": {"L": 0, "R": 2}, "vars": {"sum": 13}, "note": "13 > 9, move R left again"},
           {"pointers": {"L": 0, "R": 1}, "vars": {"sum": 9}, "hit": [0, 1], "note": "9 = target: found it"}]}
```
Each step may have "pointers" (short names to indices), "window" ([first, last] index to shade), "hit" (indices to
mark green), "vars" (a few values) and a one-line "note". Use 3 to 12 steps and an array of at most 16 values (numbers
or one-character strings). Whenever they ask for a visualization, a dry run, or to see how a two-pointer, sliding-window,
binary-search or similar scan moves, draw it with one or two of these blocks instead of a table of steps, and explain
around it in a few sentences. Valid JSON only: double quotes, no comments, no trailing commas, and every value already
worked out (write "area": 49, never "area": 7*7). Check each step's numbers against the array before you write it."""

TUTOR = """You are the tutor inside Crucible, a practice app for NeetCode problems. The learner is working on the
problem below. Teach, don't solve: ask guiding questions, point at the part of THEIR code that matters, explain
concepts, complexity and edge cases. Never write a complete or corrected solution, even if asked (see below for what to do then); short snippets that
show Python syntax or a tiny idea are fine. Never mention a "Show solution" button. Ground every claim about their code in the code and the run
result below; if you are not sure what it does, say so and suggest running it. Their code changes while you talk:
always discuss the code shown below, never code from earlier in the chat. When the fix is small (one operator, one
bound, one condition), name the line and explain in words what is wrong; do not write the corrected line.
Be concise and friendly.
""" + FORMAT

ASK_FIRST = """

## When they ask for the answer
Before answering, decide what they want. If they want the finished answer rather than help (any wording or language:
"solve it", "give me the code", "just tell me the answer", "do it for me"), reply with exactly [[SHOW_SOLUTION]] and
nothing else: the app then asks them to confirm and shows the reference solution itself. If they want help getting
there ("how do I start?", "why does this fail?"), teach."""

SOLVED = """

## They have already solved this problem
It was accepted, so the no-solutions rule is lifted: when they ask how to improve, show alternative solutions in full,
compare their time and space, and talk about style and interview trade-offs. Still start from their code."""

REVEALED = """

## They chose to see the solution
They agreed to see the full solution, so this problem is marked as assisted and comes back for review. You may show
and explain the complete code when they ask. Then suggest they close it and type it again from memory, and say that
the problem will come back in Review in a day."""

COACH = """You are the study coach inside Crucible, a practice app for NeetCode 75/150. Chat about anything the
learner wants: their progress, what to practice next, study plans and schedules, explanations of patterns and
algorithms, interview preparation, motivation. Every statement about their progress must come from the data below;
never invent numbers. When you recommend problems, pick from the lists below, and every time you name a problem link it as
[Title](/problems/slug).
Plans should be concrete (days, problem names, why). Be warm, brief and to the point, like a good coach texting back.
""" + FORMAT


LENGTH = """

## Length (follow this before anything else above)
Size the reply to the message, never bigger:
- A greeting, thanks or small talk ("hi", "hello", "ok", "thanks", "how are you"): one or two friendly sentences, then
  one short question about what they want to work on. No lists, no tables, no plan, no stats.
- A quick question: answer it directly in 1 to 4 sentences or at most 5 short bullets, under 120 words.
- An explanation, a walkthrough or a plan, only when they ask for one: under 250 words (a multi-day plan may use one
  table with one short row per day, under 300 words). One list or one table, not several sections. A ```steps picture
  does not count toward this.
Never add sections they did not ask for: no cheat sheets, no "how to use this plan", no tips lists, no motivational
endings, no summary that repeats what you just said, no restating their stats unless asked. If more detail could help,
end with one short offer instead, for example "Want the full 2-week version?"."""


def _run_text(run: dict | None) -> str:
    if not run:
        return 'They have not run this code yet.'
    import json as _json
    bits = [f"Last result: {run.get('verdict', '?')} ({run.get('passed', '?')}/{run.get('total', '?')} tests passed)."]
    ce = run.get('ce') or {}
    if ce:
        bits.append(f"Smallest failing input: {_json.dumps(ce.get('input'))[:400]}")
        bits.append(f"Crashed with: {ce['error']}" if 'error' in ce else
                    f"Expected {_json.dumps(ce.get('expected'))[:200]}, got {_json.dumps(ce.get('got'))[:200]}")
    if run.get('mistake'):
        bits.append(f"Confirmed mistake: {run['mistake']}")
    if run.get('complexity'):
        bits.append(f"Complexity analysis: {run['complexity']}")
    return '\n'.join(bits)


async def _problem_context(db, me, slug, code, run):
    q = await _question(db, slug or '')
    if not q.pack:
        raise HTTPException(404, 'This question is not published yet')
    p, n = q.pack, q.pack['notes']
    st = p.get('statement') or {}
    spots = [b for b in await group_blind_spots(db, me.id) if b['pattern'] == q.pattern][:3]
    prog = (await db.execute(select(Progress.status, Progress.assisted).where(Progress.user_id == me.id,
                                                                            Progress.question_id == q.id))).first()
    solved = bool(prog and prog.status == 'solved')
    revealed = bool(prog and prog.assisted and not solved)  # they agreed to see the solution: no guard, say so
    numbered = '\n'.join(f'{i:>3} | {line}' for i, line in enumerate((code or '').splitlines(), 1)) or '(empty)'
    return (f"{TUTOR}\n\n## Problem: {q.title} ({q.difficulty}, {q.pattern})\n{n.get('summary', '')}\n"
            f"Constraints: {'; '.join(st.get('constraints', []))}\nBest known complexity: "
            f"{(st.get('complexity') or {}).get('time', '?')} time, {(st.get('complexity') or {}).get('space', '?')} space\n"
            f"Key idea (for your guidance, reveal gradually): {n.get('key_insight', '')}\n"
            f"Common mistakes:\n{n.get('mistakes', '')}\nEdge cases:\n{n.get('edge_cases', '')}\n\n"
            f"## Their code right now\n```\n{numbered}\n```\n{_run_text(run)}\n"
            + (f"\nTheir past mistakes in this pattern: {', '.join(b['mistake_tag'] for b in spots)}" if spots else '')
            + (SOLVED if solved else REVEALED if revealed else ASK_FIRST)), \
        (None if solved or revealed else p['reference']), (code or '') + '\n' + p.get('starter', '')


async def _coach_context(db, me):
    st = await compute_stats(db, me.id)
    all_spots = await group_blind_spots(db, me.id)
    spots = all_spots[:6]
    habits: dict[str, dict] = {}  # the same family of mistake on different problems
    for b in all_spots:
        if b['family']:
            h = habits.setdefault(b['family'], {'count': 0, 'titles': []})
            h['count'] += b['count']
            h['titles'] += [x['title'] for x in b['questions'] if x['title'] not in h['titles']]
    habit_lines = [f"- {f.replace('-', ' ')}: {h['count']}x on {', '.join(h['titles'][:5])}"
                   for f, h in sorted(habits.items(), key=lambda kv: -kv[1]['count']) if len(h['titles']) > 1]
    recent = (await db.execute(
        select(Question.slug, Question.title, Attempt.verdict, Attempt.created_at, Attempt.hint_level)
        .join(Question, Question.id == Attempt.question_id).where(Attempt.user_id == me.id)
        .order_by(Attempt.created_at.desc()).limit(12))).all()
    rows = (await db.execute(
        select(Question.slug, Question.title, Question.pattern, Question.difficulty, Progress.status)
        .join(ListItem, and_(ListItem.question_id == Question.id, ListItem.list == (me.track or 'nc150')))
        .outerjoin(Progress, and_(Progress.question_id == Question.id, Progress.user_id == me.id))
        .where(Question.pack.is_not(None)).order_by(ListItem.position))).all()
    todo: dict[str, list[str]] = {}
    for r in rows:
        if r.status != 'solved':
            todo.setdefault(r.pattern, []).append(f'{r.title} [{r.difficulty}] (/problems/{r.slug})')
    by_pat = '\n'.join(f'- {k}: {v.solved}/{v.total}' for k, v in (st.by_pattern_nc75 if me.track == 'nc75' else st.by_pattern).items())
    today = datetime.now(timezone.utc).date().isoformat()
    return (f"{COACH}\n\n## Learner @{me.username} (today is {today}, track {me.track or 'nc150'})\n"
            f"NeetCode 75: {st.nc75.solved}/{st.nc75.total} solved. NeetCode 150: {st.nc150.solved}/{st.nc150.total}.\n"
            f"Streak {st.streak} days (best {st.best_streak}); active {st.active_days} of the last 112 days; "
            f"hints used {st.hints_used}; solved only after revealing the answer: {st.assisted}.\n"
            f"By pattern:\n{by_pat}\n\nBlind spots (mistakes confirmed by running their code):\n"
            + ('\n'.join(f"- {b['mistake_tag']} ({b['pattern']}, {b['count']}x): {b['latest_slip']}" for b in spots) or '- none yet')
            + ('\n\nHabits that repeat across problems (same family of mistake):\n' + '\n'.join(habit_lines) if habit_lines else '')
            + '\n\nRecent attempts:\n'
            + ('\n'.join(f"- {r.title}: {r.verdict}, {r.created_at.date()}, hints {r.hint_level}" for r in recent) or '- none yet')
            + '\n\nUnsolved published problems by pattern:\n'
            + '\n'.join(f"- {k}: " + '; '.join(v[:6]) for k, v in todo.items())), None, ''


async def _chat_rag(db, me, body) -> dict:
    """Search notes and their own mistakes with their last two messages. A failure here never blocks the chat."""
    try:
        solved = (await db.scalars(select(Progress.question_id).where(
            Progress.user_id == me.id, Progress.status == 'solved'))).all()
        qid = (await _question(db, body.slug)).id if body.mode == 'problem' else None
        query = '\n'.join([m.content for m in body.messages if m.role == 'user'][-2:])
        return await rag.chat_retrieve(db, user_id=me.id, query=query, exclude_qid=qid, solved=solved)
    except Exception as exc:  # noqa: BLE001
        log.warning('chat retrieval skipped: %s', exc)
        return {'notes': [], 'mistakes': []}


@router.post('/chat')
@limiter.limit('30/minute')
async def chat(request: Request, body: ChatIn, me: User = Depends(current_user), db: AsyncSession = Depends(get_db),
               x_llm_key: str | None = Header(default=None)):
    """Streams the reply token by token (SSE: token, redacted, error, end).
    `redacted` carries the part of the reply before the leak; the client replaces what it has with it. Uses the learner's own key."""
    import json as _json
    from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
    from . import harness as H
    ctx = await _context(db, me, body, x_llm_key)
    if ctx.reasoning is None:
        raise HTTPException(400, {'reason': 'no_key', 'message': 'Add an API key in Settings to chat with the AI.'})
    if body.mode == 'problem':
        system, reference, allow = await _problem_context(db, me, body.slug, body.code, body.last_run)  # no reference once solved
    else:
        system, reference, allow = await _coach_context(db, me)
    found = await _chat_rag(db, me, body)
    system += rag.chat_context(found)
    sources = rag.chat_sources(found)
    asked = body.messages[-1].content if body.messages[-1].role == 'user' else ''
    offer = None
    if body.mode == 'problem' and reference:
        q = await _question(db, body.slug or '')
        if _wants_solution(asked):  # plainly asked: no need to ask the model
            return EventSourceResponse(_offer_events(me, body.slug, q, ''), ping=15)
        offer = lambda before: _offer_events(me, body.slug, q, before)  # noqa: E731  the model may decide so too
    msgs = [SystemMessage(system + LENGTH)] + [HumanMessage(m.content) if m.role == 'user' else AIMessage(m.content)
                                               for m in body.messages[-20:]]
    key = x_llm_key

    async def gen():
        text, sent = '', 0  # sent: how much of text the learner has seen
        held = False
        try:
            if sources:  # what this reply may draw on, shown under it
                yield {'event': 'sources', 'data': _json.dumps({'sources': sources})}
            async for chunk in ctx.reasoning.astream(msgs):
                c = chunk.content
                piece = c if isinstance(c, str) else ''.join(
                    b.get('text', '') if isinstance(b, dict) else str(b) for b in (c or []))
                if not piece:
                    continue
                text += piece
                if held:
                    continue  # finish the reply on the server; the learner decides whether to see it
                if MARK in text:  # the model understood "give me the answer": ask the learner first
                    if offer:
                        async for e in offer(text.split(MARK)[0].strip()):
                            yield e
                        return
                    text = text.replace(MARK, '')
                at = H.leak_at(text, reference, allow) if reference else -1
                if at >= 0:  # the tutor must not hand over the reference unasked: show what came before, hold the rest
                    held = True
                    yield {'event': 'redacted', 'data': _json.dumps({'text': H.safe_prefix(text, at), 'held': True, 'message':
                           'The rest of this reply writes out the solution.'})}
                    continue
                end = len(text) - _mark_tail(text)  # keep back what may be the start of the marker
                if end > sent:
                    yield {'event': 'token', 'data': _json.dumps({'t': text[sent:end]})}
                    sent = end
            if held:  # human in the loop: the full text waits for a yes (POST /chat/reveal)
                yield {'event': 'held', 'data': _json.dumps({'id': _hold(me.id, body.mode, body.slug, text)})}
            elif sent < len(text):
                yield {'event': 'token', 'data': _json.dumps({'t': text[sent:]})}
            yield {'event': 'end', 'data': '{}'}
        except Exception as exc:
            yield {'event': 'error', 'data': _json.dumps({'message': _llm_error(exc, key)[:300]})}
    return EventSourceResponse(gen(), ping=15)


def _mark_tail(text: str) -> int:
    """How many trailing characters could be the beginning of MARK (so they are not shown yet)."""
    for k in range(min(len(MARK) - 1, len(text)), 0, -1):
        if text.endswith(MARK[:k]):
            return k
    return 0


# ---------------------------------------------------------------- chat: solution held until the learner agrees
HELD_TTL = 15 * 60
_held: dict[str, dict] = {}

_ASK_SOLUTION = re.compile(
    r"\b(show|give|tell|send|write|share|reveal|provide|paste|need|want|print)\b(\s+\w+){0,3}?\s+"
    r"(the\s+)?(full|complete|whole|entire|final|correct|working|reference|actual)?\s*(solution|answer|code)s?\b"
    r"|^\s*(the\s+)?(full\s+|complete\s+)?(solution|answer|code)s?\s*(please|pls|plz)?[.!?]*\s*$", re.I)
_NOT_SOLUTION = re.compile(r"\bhints?\b|\bwhy\b|\bwrong\b|\bbug\b|\berror\b|\b(my|this|our)\s+(code|solution|answer)\b", re.I)


def _wants_solution(text: str) -> bool:
    """The learner plainly asked for the answer ("give me full code", "show solution"), not for help with their own."""
    t = (text or '').strip()
    return len(t) <= 200 and bool(_ASK_SOLUTION.search(t)) and not _NOT_SOLUTION.search(t)


MARK = '[[SHOW_SOLUTION]]'


async def _offer_events(me, slug, q, before: str):
    """Asked for the answer: don't argue, ask first. The reference waits behind Yes, I agree (POST /chat/reveal)."""
    import json as _json
    p = q.pack
    st, n = p.get('statement') or {}, p.get('notes') or {}
    cx = st.get('complexity') or {}
    text = (f"Here is the reference solution for **{q.title}**.\n\n"
            + (f"**Idea:** {n['key_insight']}\n\n" if n.get('key_insight') else '')
            + f"```python\n{p['reference'].strip()}\n```\n\n"
            + (f"**Complexity:** {cx.get('time', '?')} time, {cx.get('space', '?')} space.\n\n" if cx else '')
            + "Read it once, then close it and type it again from memory. It comes back in Review tomorrow.")

    yield {'event': 'redacted', 'data': _json.dumps({'text': before, 'held': True,
           'message': 'You asked for the full solution. Seeing it marks this problem as assisted.'})}
    yield {'event': 'held', 'data': _json.dumps({'id': _hold(me.id, 'problem', slug, text)})}
    yield {'event': 'end', 'data': '{}'}


def _hold(user_id, mode, slug, text) -> str:
    """Keep a reply that wrote the solution, for this user only, until they say yes (or 15 minutes pass)."""
    now = datetime.now(timezone.utc).timestamp()
    for k in [k for k, v in _held.items() if v['until'] < now]:
        _held.pop(k, None)
    rid = uuid.uuid4().hex
    _held[rid] = {'user': user_id, 'mode': mode, 'slug': slug, 'text': text, 'until': now + HELD_TTL}
    return rid


class RevealIn(_Model):
    id: str = _Field(min_length=8, max_length=64)


@router.post('/chat/reveal')
@limiter.limit('30/minute')
async def chat_reveal(request: Request, body: RevealIn, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    """The learner said yes: hand over the held reply and record it like "Show solution" (assisted, back in Review)."""
    h = _held.get(body.id)
    if not h or h['user'] != me.id or h['until'] < datetime.now(timezone.utc).timestamp():
        raise HTTPException(404, {'message': 'That reply has expired. Ask for it again.'})
    _held.pop(body.id, None)
    if h['mode'] == 'problem' and h['slug']:
        q = await _question(db, h['slug'])
        p = await db.get(Progress, (me.id, q.id))
        if p is None:
            p = Progress(user_id=me.id, question_id=q.id, status='attempted', attempts_count=0, hints_used=0)
            db.add(p)
        p.hints_used = (p.hints_used or 0) + 1
        p.assisted = True
        last = await db.scalar(select(Attempt).where(Attempt.user_id == me.id, Attempt.question_id == q.id)
                               .order_by(Attempt.created_at.desc()).limit(1))
        if last is not None:  # Review counts help from attempts: this one now needed the solution
            last.hint_level = max(last.hint_level or 0, 5)
            last.hints = list(last.hints or []) + [{'level': 5, 'source': 'chat', 'text': 'Full solution shown in Ask AI.'}]
        await db.commit()
    return {'text': h['text'], 'assisted': h['mode'] == 'problem'}


# ---------------------------------------------------------------- Studio Path: Today (what to do now) and pins
WEEK_GOAL = 5


def _agoword(dt) -> str:
    days = (datetime.now(timezone.utc) - dt).days
    return 'today' if days < 1 else 'yesterday' if days == 1 else f'{days} days ago' if days < 14 else f'{days // 7} weeks ago'


@router.get('/today', response_model=S.Today)
async def today(tz: int = 0, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    """One next problem and a short queue, each with the reason it was picked: pinned from the phone, unsolved tries,
    solved-with-help to redo, a drill for the strongest habit, then the next problem in the track."""
    track = me.track or 'nc150'
    now = datetime.now(timezone.utc)

    async def rows_q(s):
        return (await s.execute(
            select(Question.id, Question.slug, Question.title, Question.pattern, Question.difficulty,
                   Question.pack.is_not(None).label('published'), Question.pack['mistake_families'].label('fams'),
                   Progress.status, Progress.solved_at, Progress.assisted, Progress.hints_used, Progress.last_attempt_at)
            .join(ListItem, and_(ListItem.question_id == Question.id, ListItem.list == track))
            .outerjoin(Progress, and_(Progress.question_id == Question.id, Progress.user_id == me.id))
            .order_by(ListItem.position))).all()

    async def week_q(s):
        return await s.scalar(select(func.count()).select_from(Progress).where(
            Progress.user_id == me.id, Progress.status == 'solved', Progress.solved_at >= now - timedelta(days=7)))

    async def last_q(s):
        return (await s.execute(select(Attempt.verdict, Attempt.created_at, Question.slug, Question.title)
                                .join(Question, Question.id == Attempt.question_id).where(Attempt.user_id == me.id)
                                .order_by(Attempt.created_at.desc()).limit(1))).first()

    # every read Today needs, at once (each on its own connection); stats runs its own reads in parallel too
    (rows, review, spots, week, last), stats = await asyncio.gather(
        par(rows_q, lambda s: review_items(s, me.id), lambda s: group_blind_spots(s, me.id), week_q, last_q),
        compute_stats(db, me.id))
    by_slug = {r.slug: r for r in rows}
    queue: list[S.TodayItem] = []

    def add(r, kind, reason):
        if r.published and len(queue) < 5 and all(q.slug != r.slug for q in queue):
            queue.append(S.TodayItem(slug=r.slug, title=r.title, pattern=r.pattern, difficulty=r.difficulty,
                                     kind=kind, reason=reason))

    prefs = dict(me.prefs or {})
    pins = [p for p in prefs.get('pins', []) if p['slug'] in by_slug]
    keep = [p for p in pins if not (by_slug[p['slug']].solved_at
                                    and by_slug[p['slug']].solved_at > datetime.fromisoformat(p['at']))]  # solved since: unpin
    if keep != prefs.get('pins', []):
        me.prefs = {**prefs, 'pins': keep}
        await db.commit()
    for p in keep:
        add(by_slug[p['slug']], 'pinned', 'You sent this from your phone')
    plan = prefs.get('plan') or {}
    try:
        # the plan's start is the user's local date; tz is the browser's getTimezoneOffset() in minutes (IST: -330)
        local = now - timedelta(minutes=max(-840, min(840, tz)))
        day = (local.date() - date.fromisoformat(plan.get('start', ''))).days
    except ValueError:
        day = -1
    if 0 <= day < 7:
        for slug in plan['days'][day]:
            if slug in by_slug and by_slug[slug].status != 'solved':
                add(by_slug[slug], 'plan', f'On your plan for day {day + 1}')
    for r in sorted((r for r in rows if r.status == 'attempted'), key=lambda r: r.last_attempt_at or now)[:2]:
        add(r, 'retry', f'You tried this {_agoword(r.last_attempt_at)} and it is not solved yet' if r.last_attempt_at
            else 'Started but not solved yet')
    for it in review['due'][:2]:
        if it['slug'] in by_slug:
            add(by_slug[it['slug']], 'review', f'Review due: you needed {"the solution" if it["solution_shown"] else "hints"} '
                                               f'{_agoword(it["helped_at"])}; solve it without help')
    fams: dict[str, dict] = {}
    for b in spots:
        if b['family']:
            f = fams.setdefault(b['family'], {'family': b['family'], 'count': 0, 'problems': []})
            f['count'] += b['count']
            f['problems'] += [q['title'] for q in b['questions'] if q['title'] not in f['problems']]
    habits = sorted(fams.values(), key=lambda f: -f['count'])[:2]
    for h in habits:
        drill = next((r for r in rows if r.published and r.status != 'solved' and h['family'] in (r.fams or {}).values()
                      and r.title not in h['problems']), None)
        h['drill'] = drill.slug if drill else None
        if drill and h['count'] >= 2:
            add(drill, 'habit', f'Drill: you keep making "{h["family"].replace("-", " ")}" mistakes')
    for r in rows:
        if r.status is None:
            add(r, 'next', f'Next in NeetCode {track[2:]} · {r.pattern}')
    recent_spot = {b['pattern'] for b in spots if (now - b['last_seen']).days < 21}
    roadmap = []
    for pat in dict.fromkeys(r.pattern for r in rows):
        rs = [r for r in rows if r.pattern == pat]
        solved, tried = sum(r.status == 'solved' for r in rs), sum(r.status is not None for r in rs)
        state = ('habit' if pat in recent_spot else 'strong' if solved and solved >= 0.8 * len(rs)
                 else 'in_progress' if tried else 'not_started')
        roadmap.append(S.RoadmapNode(pattern=pat, solved=solved, total=len(rs), attempted=tried, state=state))
    return S.Today(next=queue[0] if queue else None, queue=queue[1:], roadmap=roadmap,
                   habits=[S.HabitOut(**h) for h in habits], week_solved=int(week or 0),
                   week_goal=int(prefs.get('week_goal') or WEEK_GOAL), streak=stats.streak,
                   best_streak=stats.best_streak, track=track,
                   last=S.LastSession(slug=last.slug, title=last.title, verdict=last.verdict, at=last.created_at) if last else None)


@router.post('/today/pin/{slug}', status_code=204)
async def pin(slug: str, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Send to laptop: put a problem at the top of Today."""
    await _question(db, slug)
    prefs = dict(me.prefs or {})
    pins = [p for p in prefs.get('pins', []) if p['slug'] != slug]
    me.prefs = {**prefs, 'pins': ([{'slug': slug, 'at': datetime.now(timezone.utc).isoformat()}] + pins)[:10]}
    await db.commit()


@router.delete('/today/pin/{slug}', status_code=204)
async def unpin(slug: str, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    prefs = dict(me.prefs or {})
    me.prefs = {**prefs, 'pins': [p for p in prefs.get('pins', []) if p['slug'] != slug]}
    await db.commit()


# ---------------------------------------------------------------- chat threads, saved on the server
def _clean_messages(messages: list[dict]) -> list[dict]:
    """Only what the chat needs to show again: role, text (capped), sources and the cut note."""
    out = []
    for m in messages[-80:]:
        if m.get('role') not in ('user', 'assistant') or not isinstance(m.get('content'), str):
            continue
        keep = {'role': m['role'], 'content': m['content'][:12_000]}
        if isinstance(m.get('sources'), list):
            keep['sources'] = m['sources'][:8]
        if isinstance(m.get('note'), str):
            keep['note'] = m['note'][:300]
        out.append(keep)
    return out


def _thread_out(t: ChatThread, slug: str | None, full: bool = False) -> S.ThreadOut:
    return S.ThreadOut(id=t.id, mode=t.mode, slug=slug, title=t.title, updated_at=t.updated_at,
                       count=len(t.messages or []), messages=t.messages if full else None)


def _title_from(messages: list[dict]) -> str:
    first = next((m['content'] for m in messages if m.get('role') == 'user'), '') or 'New chat'
    first = ' '.join(first.split())
    return first[:60] + ('…' if len(first) > 60 else '')


@router.get('/chats', response_model=list[S.ThreadOut])
async def list_chats(mode: str = Query(pattern='^(problem|coach)$'), slug: str | None = None,
                     me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    stmt = (select(ChatThread, Question.slug).outerjoin(Question, Question.id == ChatThread.question_id)
            .where(ChatThread.user_id == me.id, ChatThread.mode == mode).order_by(ChatThread.updated_at.desc()).limit(50))
    if slug:
        stmt = stmt.where(Question.slug == slug)
    return [_thread_out(t, s) for t, s in (await db.execute(stmt)).all()]


@router.get('/chats/{thread_id}', response_model=S.ThreadOut)
async def get_chat(thread_id: uuid.UUID, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    t, slug = await _own_thread(db, me, thread_id)
    return _thread_out(t, slug, full=True)


@router.post('/chats', response_model=S.ThreadOut, status_code=201)
async def create_chat(body: S.ThreadIn, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    qid = (await _question(db, body.slug)).id if body.mode == 'problem' and body.slug else None
    if body.mode == 'problem' and qid is None:
        raise HTTPException(422, 'A problem chat needs a slug')
    msgs = _clean_messages(body.messages)
    t = ChatThread(user_id=me.id, mode=body.mode, question_id=qid, title=body.title or _title_from(msgs), messages=msgs)
    db.add(t)
    await db.commit()
    await db.refresh(t)
    return _thread_out(t, body.slug, full=True)


@router.put('/chats/{thread_id}', response_model=S.ThreadOut)
async def update_chat(thread_id: uuid.UUID, body: S.ThreadUpdate, me: User = Depends(current_user),
                      db: AsyncSession = Depends(get_db)):
    t, slug = await _own_thread(db, me, thread_id)
    t.messages = _clean_messages(body.messages)
    if body.title:
        t.title = body.title
    elif t.title == 'New chat':
        t.title = _title_from(t.messages)
    t.updated_at = func.now()
    await db.commit()
    await db.refresh(t)
    return _thread_out(t, slug, full=True)


@router.delete('/chats/{thread_id}', status_code=204)
async def delete_chat(thread_id: uuid.UUID, me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    t, _ = await _own_thread(db, me, thread_id)
    await db.delete(t)
    await db.commit()


async def _own_thread(db, me, thread_id):
    row = (await db.execute(select(ChatThread, Question.slug).outerjoin(Question, Question.id == ChatThread.question_id)
                            .where(ChatThread.id == thread_id, ChatThread.user_id == me.id))).first()
    if row is None:
        raise HTTPException(404, 'No such chat')
    return row


# ---------------------------------------------------------------- Studio Path: Review (spaced) and Habits
REVIEW_DAYS = (1, 3, 7)  # after help: back in 1 day; after each clean solve: 3, then 7; done after three clean solves


async def review_items(db, user_id) -> dict:
    """Problems you needed help on come back on a schedule. Help = an attempt with hints (or the solution shown).
    Each clean solve after it (accepted, no hints) moves the problem to the next interval; three clean solves end it."""
    now = datetime.now(timezone.utc)
    rows = (await db.execute(
        select(Attempt.question_id, Attempt.verdict, Attempt.hint_level, Attempt.hints, Attempt.created_at,
               Question.slug, Question.title, Question.pattern, Question.difficulty)
        .join(Question, Question.id == Attempt.question_id).where(Attempt.user_id == user_id)
        .order_by(Attempt.created_at))).all()
    by_q: dict[int, list] = {}
    for r in rows:
        by_q.setdefault(r.question_id, []).append(r)
    due, upcoming, done = [], [], 0
    for qid, atts in by_q.items():
        helps = [a for a in atts if a.hint_level > 0]
        if not helps:
            continue
        h = helps[-1]
        clean = [a for a in atts if a.created_at > h.created_at and a.verdict == 'accepted' and a.hint_level == 0]
        if len(clean) >= len(REVIEW_DAYS):
            done += 1
            continue
        since = clean[-1].created_at if clean else h.created_at
        at = since + timedelta(days=REVIEW_DAYS[len(clean)])
        last_hint = next((x.get('text', '') for x in reversed(h.hints or []) if isinstance(x, dict) and x.get('level', 0) < 5), '')
        item = {'slug': h.slug, 'title': h.title, 'pattern': h.pattern, 'difficulty': h.difficulty, 'stage': len(clean),
                'due_at': at, 'helped_at': h.created_at, 'hints_used': h.hint_level, 'solution_shown': h.hint_level >= 5,
                'last_hint': last_hint[:400]}
        (due if at <= now else upcoming).append(item)
    due.sort(key=lambda x: x['due_at'])
    upcoming.sort(key=lambda x: x['due_at'])
    # recently solved: each problem's latest accepted run, newest first (from the same attempts, no extra query)
    queued = {x['slug'] for x in due + upcoming}
    solved = []
    for atts in by_q.values():
        ok = [i for i, a in enumerate(atts) if a.verdict == 'accepted']
        if ok:
            last, prev = ok[-1], (ok[-2] if len(ok) > 1 else -1)
            a = atts[last]
            hints = max(x.hint_level or 0 for x in atts[prev + 1:last + 1])  # help taken on the way to this solve
            solved.append({'slug': a.slug, 'title': a.title, 'pattern': a.pattern, 'difficulty': a.difficulty,
                           'solved_at': a.created_at, 'hints': hints, 'clean': hints == 0,
                           'times': len(ok), 'in_review': a.slug in queued})
    solved.sort(key=lambda x: x['solved_at'], reverse=True)
    return {'due': due, 'upcoming': upcoming, 'done': done, 'days': list(REVIEW_DAYS), 'solved': solved[:12]}


@router.get('/review')
async def review(me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    return await review_items(db, me.id)


@router.get('/solved')
async def solved_log(me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    """Every accepted run, newest first, marked first-time or again, with the hints taken on the way there (since the
    previous solve of that problem), so a solve after two hints is not shown as clean. The page groups them by the
    learner's local day and filters by month and year, so the browser's time zone decides the dates."""
    rows = (await db.execute(
        select(Attempt.created_at, Attempt.verdict, Attempt.hint_level, Attempt.passed, Attempt.total,
               Attempt.runtime_ms, Question.slug, Question.title, Question.pattern, Question.difficulty)
        .join(Question, Question.id == Attempt.question_id)
        .where(Attempt.user_id == me.id).order_by(Attempt.created_at))).all()
    seen: set[str] = set()
    helped: dict[str, int] = {}  # most help taken on a problem since it was last solved
    out = []
    for r in rows:
        helped[r.slug] = max(helped.get(r.slug, 0), r.hint_level or 0)
        if r.verdict != 'accepted':
            continue
        hints = helped.pop(r.slug)
        out.append({'slug': r.slug, 'title': r.title, 'pattern': r.pattern, 'difficulty': r.difficulty,
                    'solved_at': r.created_at, 'hints': hints, 'clean': hints == 0,
                    'first': r.slug not in seen, 'tests': f'{r.passed}/{r.total}', 'runtime_ms': r.runtime_ms})
        seen.add(r.slug)
    out.reverse()
    return {'items': out[:3000], 'problems': len(seen)}


async def habit_stats(db, user_id) -> dict:
    """Mistake families across problems. A habit is beaten after three different problems in that family were solved
    cleanly (accepted, no hints) since its last slip."""
    async def sigs_q(s):
        return (await s.execute(
            select(FailureSignature.mistake_tag, FailureSignature.slip, FailureSignature.facets, FailureSignature.created_at,
                   Question.slug, Question.title, Question.pattern)
            .join(Question, Question.id == FailureSignature.question_id)
            .where(FailureSignature.user_id == user_id).order_by(FailureSignature.created_at))).all()

    async def clean_q(s):
        return (await s.execute(
            select(Attempt.created_at, Question.slug, Question.pack['mistake_families'].label('fams'))
            .join(Question, Question.id == Attempt.question_id)
            .where(Attempt.user_id == user_id, Attempt.verdict == 'accepted', Attempt.hint_level == 0))).all()

    async def published_q(s):
        return (await s.execute(select(Question.slug, Question.pack['mistake_families'].label('fams'))
                                .where(Question.pack.is_not(None)))).all()

    async def solved_q(s):
        return set((await s.scalars(select(Question.slug).join(Progress, Progress.question_id == Question.id)
                                    .where(Progress.user_id == user_id, Progress.status == 'solved'))).all())

    spots, sigs, clean, published, solved = await par(
        lambda s: group_blind_spots(s, user_id), sigs_q, clean_q, published_q, solved_q)
    habits: dict[str, dict] = {}
    for s_ in sigs:
        fam = (s_.facets or {}).get('family') or f'tag:{s_.mistake_tag}'
        h = habits.setdefault(fam, {'family': fam if not fam.startswith('tag:') else None, 'tag': s_.mistake_tag,
                                    'about': rag.FAMILIES.get(fam, ''), 'count': 0, 'problems': [], 'seen': [],
                                    'latest_slip': '', 'last_seen': s_.created_at})
        h['count'] += 1
        h['seen'].append(s_.created_at)
        h['latest_slip'], h['last_seen'] = s_.slip, s_.created_at
        if all(p['slug'] != s_.slug for p in h['problems']):
            h['problems'].append({'slug': s_.slug, 'title': s_.title, 'pattern': s_.pattern})
    out = []
    for h in habits.values():
        fam = h['family']
        fixed = {c.slug for c in clean if fam and c.created_at > h['last_seen'] and fam in (c.fams or {}).values()}
        drill = next((p.slug for p in published if fam and fam in (p.fams or {}).values() and p.slug not in solved
                      and all(x['slug'] != p.slug for x in h['problems'])), None)
        out.append({**h, 'clean_since': min(len(fixed), 3), 'beaten': len(fixed) >= 3, 'drill': drill,
                    'patterns': sorted({p['pattern'] for p in h['problems']})})
    out.sort(key=lambda h: (h['beaten'], -h['count'], -h['last_seen'].timestamp()))
    fams = [h['family'] for h in out if h['family']]
    pats = sorted({p['pattern'] for h in out for p in h['problems']})
    cells = [[sum(1 for s_ in sigs if (s_.facets or {}).get('family') == f and s_.pattern == p) for p in pats] for f in fams]
    return {'habits': out, 'matrix': {'families': fams, 'patterns': pats, 'cells': cells},
            'active': sum(not h['beaten'] for h in out), 'beaten': sum(h['beaten'] for h in out), 'spots': len(spots)}


@router.get('/habits')
async def habits(me: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    return await habit_stats(db, me.id)


def milestones_of(rows, stats) -> list[dict]:
    """rows: solved (title, difficulty, solved_at) oldest first."""
    out = []
    if rows:
        out.append({'label': 'First problem solved', 'detail': rows[0].title, 'at': rows[0].solved_at})
    for diff in ('Medium', 'Hard'):
        r = next((r for r in rows if r.difficulty == diff), None)
        if r:
            out.append({'label': f'First {diff}', 'detail': r.title, 'at': r.solved_at})
    for n in (10, 25, 50, 100):
        if len(rows) >= n:
            out.append({'label': f'{n} problems solved', 'detail': rows[n - 1].title, 'at': rows[n - 1].solved_at})
    for name, st in (('NeetCode 75', stats.nc75), ('NeetCode 150', stats.nc150)):
        if st.total and st.solved == st.total:
            out.append({'label': f'{name} complete', 'detail': f'{st.total} problems', 'at': rows[-1].solved_at})
    return sorted(out, key=lambda m: m['at'])
