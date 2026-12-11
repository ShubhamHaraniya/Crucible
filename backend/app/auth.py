"""Sign-in (Google, GitHub, email + password; dev login locally), JWT session cookie, username rules, key encryption."""
import asyncio
import base64
import hashlib
import hmac
import logging
import os
import re
import smtplib
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from urllib.parse import unquote, urlsplit

import jwt
from authlib.integrations.starlette_client import OAuth, OAuthError
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .db import User, get_db, settings

log = logging.getLogger(__name__)
COOKIE = 'crucible_session'
SESSION_DAYS = 30

# ---------------------------------------------------------------- username rules
USERNAME_RE = re.compile(r'^[A-Za-z0-9_]{3,20}$')
RESERVED = {
    'admin', 'administrator', 'api', 'root', 'support', 'help', 'crucible', 'neetcode', 'leetcode',
    'settings', 'login', 'logout', 'signin', 'signup', 'auth', 'u', 'user', 'users', 'me', 'run', 'runs',
    'dashboard', 'problems', 'notes', 'hints', 'onboarding', 'system', 'null', 'undefined', 'anonymous',
}


def username_problem(name: str) -> str | None:
    """None when the format is fine; otherwise 'format' or 'reserved'. The DB unique index decides 'taken'."""
    if not USERNAME_RE.fullmatch(name):
        return 'format'
    if name.lower() in RESERVED:
        return 'reserved'
    return None


# ---------------------------------------------------------------- session cookie
def issue_session(resp: Response, user_id: uuid.UUID) -> None:
    exp = datetime.now(timezone.utc) + timedelta(days=SESSION_DAYS)
    token = jwt.encode({'sub': str(user_id), 'exp': exp}, settings.jwt_secret, algorithm='HS256')
    resp.set_cookie(COOKIE, token, max_age=SESSION_DAYS * 86400, httponly=True, samesite='lax',
                    secure=not settings.is_dev, path='/')


async def optional_user(request: Request, db: AsyncSession = Depends(get_db)) -> User | None:
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    try:
        sub = jwt.decode(token, settings.jwt_secret, algorithms=['HS256'])['sub']
        return await db.get(User, uuid.UUID(sub))
    except (jwt.PyJWTError, ValueError, KeyError):
        return None


async def current_user(user: User | None = Depends(optional_user)) -> User:
    if user is None:
        raise HTTPException(401, 'Sign in first')
    return user


# ---------------------------------------------------------------- BYOK encryption (AES-256-GCM)
def _master() -> AESGCM:
    key = base64.b64decode(settings.master_key) if settings.master_key else b''
    if len(key) != 32:
        raise RuntimeError('MASTER_KEY must be 32 bytes, base64-encoded')
    return AESGCM(key)


def encrypt_secret(plain: str, user_id: uuid.UUID) -> tuple[bytes, bytes]:
    nonce = os.urandom(12)
    return _master().encrypt(nonce, plain.encode(), str(user_id).encode()), nonce


def decrypt_secret(ciphertext: bytes, nonce: bytes, user_id: uuid.UUID) -> str:
    return _master().decrypt(nonce, ciphertext, str(user_id).encode()).decode()


# ---------------------------------------------------------------- OAuth
oauth = OAuth()
oauth.register(
    'google', client_id=settings.google_id, client_secret=settings.google_secret,
    server_metadata_url='https://accounts.google.com/.well-known/openid-configuration',
    client_kwargs={'scope': 'openid email profile'},
)
oauth.register(
    'github', client_id=settings.github_id, client_secret=settings.github_secret,
    authorize_url='https://github.com/login/oauth/authorize',
    access_token_url='https://github.com/login/oauth/access_token',
    api_base_url='https://api.github.com/', client_kwargs={'scope': 'read:user user:email'},
)
PROVIDERS = {'google', 'github'}

router = APIRouter(prefix='/auth', tags=['auth'])


async def upsert_user(db: AsyncSession, provider: str, sub: str, email: str | None, name: str | None) -> User:
    user = await db.scalar(select(User).where(User.provider == provider, User.provider_sub == sub))
    if user is None:
        user = User(provider=provider, provider_sub=sub, email=email, name=name)
        db.add(user)
    else:
        user.email, user.name = email or user.email, name or user.name
    await db.commit()
    return user


def landing(user: User) -> RedirectResponse:
    # First login (no username yet) goes to onboarding.
    path = '/dashboard' if user.username else '/onboarding'
    resp = RedirectResponse(f'{settings.frontend_url}{path}', status_code=302)
    issue_session(resp, user.id)
    return resp


def _configured(provider: str) -> bool:
    return bool(getattr(settings, f'{provider}_id') and getattr(settings, f'{provider}_secret'))


@router.get('/providers')
async def providers():
    """Which sign-in buttons to show: a Google/GitHub button without its OAuth app only leads to an error page."""
    return {'google': _configured('google'), 'github': _configured('github'), 'dev': settings.is_dev, 'mail': mail_ready()}


@router.get('/{provider}/login')
async def login(provider: str, request: Request):
    if provider not in PROVIDERS:
        raise HTTPException(404)
    if not _configured(provider):
        return RedirectResponse(f'{settings.frontend_url}/signin?error=oauth_off', status_code=302)
    # Through the /api proxy (Vercel rewrite, Vite proxy) so the cookie is first-party.
    redirect_uri = f'{settings.frontend_url}/api/auth/{provider}/callback'
    return await oauth.create_client(provider).authorize_redirect(request, redirect_uri)


@router.get('/{provider}/callback')
async def callback(provider: str, request: Request, db: AsyncSession = Depends(get_db)):
    if provider not in PROVIDERS:
        raise HTTPException(404)
    client = oauth.create_client(provider)
    try:
        token = await client.authorize_access_token(request)
    except OAuthError:
        return RedirectResponse(f'{settings.frontend_url}/signin?error=oauth', status_code=302)
    if provider == 'google':
        info = token.get('userinfo') or await client.userinfo(token=token)
        sub, email, name = info['sub'], info.get('email'), info.get('name')
    else:
        me = (await client.get('user', token=token)).json()
        sub, name, email = str(me['id']), me.get('name') or me.get('login'), me.get('email')
        if not email:
            emails = (await client.get('user/emails', token=token)).json()
            email = next((e['email'] for e in emails if e.get('primary') and e.get('verified')), None)
    user = await upsert_user(db, provider, sub, email, name)
    return landing(user)


class DevLogin(BaseModel):
    name: str = 'dev'


@router.post('/dev-login')
async def dev_login(body: DevLogin, db: AsyncSession = Depends(get_db)):
    """Local development only: sign in without OAuth credentials."""
    if not settings.is_dev:
        raise HTTPException(404)
    user = await upsert_user(db, 'dev', body.name.lower(), f'{body.name.lower()}@dev.local', body.name)
    resp = Response(status_code=204)
    issue_session(resp, user.id)
    return resp


# ---------------------------------------------------------------- email + password
EMAIL_RE = re.compile(r'^[^@\s]+@[^@\s]+\.[^@\s]+$')
SCRYPT = (2 ** 14, 8, 1)  # n, r, p: ~16 MB, a few tens of ms


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    n, r, p = SCRYPT
    digest = hashlib.scrypt(password.encode(), salt=salt, n=n, r=r, p=p, dklen=32)
    return f'scrypt${n}${r}${p}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}'


def check_password(password: str, stored: str | None) -> bool:
    try:
        _, n, r, p, salt, digest = (stored or '').split('$')
        got = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(got, base64.b64decode(digest))
    except ValueError:
        return False


_failures: dict[str, deque] = defaultdict(deque)  # per email: recent failed sign-ins (one process)
MAX_FAILS, WINDOW = 10, 15 * 60


def _throttled(key: str) -> bool:
    q, now = _failures[key], time.monotonic()
    while q and now - q[0] > WINDOW:
        q.popleft()
    return len(q) >= MAX_FAILS


class EmailAuth(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=200)


def _email(body: EmailAuth) -> str:
    email = body.email.strip().lower()
    if not EMAIL_RE.fullmatch(email):
        raise HTTPException(422, {'reason': 'email', 'message': 'Enter a valid email address.'})
    return email


async def create_email_user(db: AsyncSession, email: str, password: str, **extra) -> User:
    user = User(provider='email', provider_sub=email, email=email, password_hash=hash_password(password), **extra)
    db.add(user)
    await db.commit()
    return user


@router.post('/email/signup', status_code=201)
async def email_signup(body: EmailAuth, db: AsyncSession = Depends(get_db)):
    email = _email(body)
    if len(body.password) < 8:
        raise HTTPException(422, {'reason': 'password', 'message': 'Use at least 8 characters.'})
    if await db.scalar(select(User).where(User.provider == 'email', User.provider_sub == email)):
        raise HTTPException(409, {'reason': 'exists', 'message': 'That email already has an account. Sign in instead.'})
    user = await create_email_user(db, email, body.password)
    asyncio.create_task(send_verify(user))  # the confirm-your-email link; sign-up doesn't wait for the mail server
    resp = Response(status_code=201)
    issue_session(resp, user.id)
    return resp


class EmailCheck(BaseModel):
    email: str = Field(max_length=254)


_checks: dict[str, deque] = defaultdict(deque)  # per client: recent account checks (one process)


@router.post('/email/check')
async def email_check(body: EmailCheck, request: Request, db: AsyncSession = Depends(get_db)):
    """Email-first sign-in: does this address have an account (ask for the password) or not (offer to create one)?
    Throttled per client, 30 a quarter hour, so it cannot be used to sweep addresses."""
    ip = request.client.host if request.client else 'unknown'
    q, now = _checks[ip], time.monotonic()
    while q and now - q[0] > WINDOW:
        q.popleft()
    if len(q) >= 30:
        raise HTTPException(429, {'reason': 'throttled', 'message': 'Too many attempts. Wait 15 minutes.'})
    q.append(now)
    email = _email(EmailAuth(email=body.email, password=''))
    found = await db.scalar(select(User.id).where(User.provider == 'email', User.provider_sub == email))
    return {'exists': found is not None}


@router.post('/email/login')
async def email_login(body: EmailAuth, db: AsyncSession = Depends(get_db)):
    email = _email(body)
    if _throttled(email):
        raise HTTPException(429, {'reason': 'throttled', 'message': 'Too many attempts. Wait 15 minutes.'})
    user = await db.scalar(select(User).where(User.provider == 'email', User.provider_sub == email))
    if user is None or not check_password(body.password, user.password_hash):
        _failures[email].append(time.monotonic())
        raise HTTPException(401, {'reason': 'credentials', 'message': 'Wrong email or password.'})
    _failures.pop(email, None)
    resp = Response(status_code=204)
    issue_session(resp, user.id)
    return resp


# ---------------------------------------------------------------- email: password reset and verification links
# Mail goes through any SMTP server: SMTP_URL = smtp://user:pass@host:587 (STARTTLS) or smtps://user:pass@host:465,
# MAIL_FROM = "Crucible <no-reply@your-domain>". Without them nothing is sent; in dev the link is logged and also
# returned to the page, so the flows can be tried locally.
SMTP_URL, MAIL_FROM = os.getenv('SMTP_URL', ''), os.getenv('MAIL_FROM', '')


def mail_ready() -> bool:
    return bool(SMTP_URL and MAIL_FROM)


def _smtp_send(to: str, subject: str, text: str) -> None:
    u = urlsplit(SMTP_URL)
    ssl = u.scheme == 'smtps'
    with (smtplib.SMTP_SSL if ssl else smtplib.SMTP)(u.hostname, u.port or (465 if ssl else 587), timeout=20) as s:
        if not ssl:
            s.starttls()
        if u.username:
            s.login(unquote(u.username), unquote(u.password or ''))
        msg = EmailMessage()
        msg['From'], msg['To'], msg['Subject'] = MAIL_FROM, to, subject
        msg.set_content(text)
        s.send_message(msg)


async def send_mail(to: str, subject: str, text: str) -> bool:
    if not mail_ready():
        if settings.is_dev:
            log.warning('mail not sent (no SMTP_URL) to %s: %s\n%s', to, subject, text)
        return False
    try:
        await asyncio.to_thread(_smtp_send, to, subject, text)
        return True
    except Exception as exc:  # never fail the request over mail; the user can ask again
        log.warning('mail to %s failed: %s', to, str(exc)[:200])
        return False


def _fingerprint(user: User, purpose: str) -> str:
    """Ties a link to the account's current state: a reset link dies once the password changes (so it works once),
    a verify link dies if the address changes."""
    basis = user.password_hash if purpose == 'reset' else user.email
    return hashlib.sha256(f'{purpose}:{basis}'.encode()).hexdigest()[:20]


def link_token(user: User, purpose: str, minutes: int) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=minutes)
    return jwt.encode({'sub': str(user.id), 'p': purpose, 'fp': _fingerprint(user, purpose), 'exp': exp},
                      settings.jwt_secret, algorithm='HS256')


async def read_link(db: AsyncSession, token: str, purpose: str) -> User:
    try:
        data = jwt.decode(token, settings.jwt_secret, algorithms=['HS256'])
        user = await db.get(User, uuid.UUID(data['sub'])) if data.get('p') == purpose else None
    except (jwt.PyJWTError, ValueError, KeyError):
        user = None
    if user is None or not hmac.compare_digest(data.get('fp', ''), _fingerprint(user, purpose)):
        raise HTTPException(400, {'reason': 'link', 'message': 'This link has expired or was already used. Ask for a new one.'})
    return user


async def send_verify(user: User) -> dict:
    link = f"{settings.frontend_url}/verify?token={link_token(user, 'verify', 60 * 24 * 3)}"
    sent = await send_mail(user.email, 'Confirm your email for Crucible',
                           f'Open this link to confirm your email address:\n\n{link}\n\nIt works for 3 days.')
    return {'sent': sent, **({'dev_link': link} if settings.is_dev and not sent else {})}


_mail_asks: dict[str, deque] = defaultdict(deque)  # per email or client: recent mail requests (one process)


def _mail_throttle(*keys: str) -> None:
    now = time.monotonic()
    for k in keys:
        q = _mail_asks[k]
        while q and now - q[0] > WINDOW:
            q.popleft()
        if len(q) >= 5:
            raise HTTPException(429, {'reason': 'throttled', 'message': 'Too many emails asked for. Wait 15 minutes.'})
    for k in keys:
        _mail_asks[k].append(now)


class Forgot(BaseModel):
    email: str = Field(max_length=254)


@router.post('/email/forgot')
async def email_forgot(body: Forgot, request: Request, db: AsyncSession = Depends(get_db)):
    """Always the same answer, so it can't be used to find out which addresses have accounts."""
    email = _email(EmailAuth(email=body.email, password=''))
    _mail_throttle(email, request.client.host if request.client else 'unknown')
    user = await db.scalar(select(User).where(User.provider == 'email', User.provider_sub == email))
    out = {'ok': True, 'mail': mail_ready()}
    if user:
        link = f"{settings.frontend_url}/reset?token={link_token(user, 'reset', 30)}"
        sent = await send_mail(email, 'Reset your Crucible password',
                               f'Open this link to choose a new password:\n\n{link}\n\nIt works for 30 minutes, once. '
                               'If you did not ask for this, ignore this email.')
        if settings.is_dev and not sent:
            out['dev_link'] = link
    return out


class Reset(BaseModel):
    token: str = Field(max_length=1000)
    password: str = Field(max_length=200)


@router.post('/email/reset')
async def email_reset(body: Reset, db: AsyncSession = Depends(get_db)):
    if len(body.password) < 8:
        raise HTTPException(422, {'reason': 'password', 'message': 'Use at least 8 characters.'})
    user = await read_link(db, body.token, 'reset')
    user.password_hash = hash_password(body.password)
    user.email_verified_at = user.email_verified_at or datetime.now(timezone.utc)  # the link proved the address
    db.add(user)
    await db.commit()
    _failures.pop(user.email or '', None)
    resp = Response(status_code=204)
    issue_session(resp, user.id)
    return resp


class Token(BaseModel):
    token: str = Field(max_length=1000)


@router.post('/email/verify')
async def email_verify(body: Token, db: AsyncSession = Depends(get_db)):
    user = await read_link(db, body.token, 'verify')
    if user.email_verified_at is None:
        user.email_verified_at = datetime.now(timezone.utc)
        db.add(user)
        await db.commit()
    return {'ok': True}


@router.post('/email/verify/send')
async def email_verify_send(request: Request, me: User = Depends(current_user)):
    if me.provider != 'email' or me.email_verified_at is not None:
        return {'sent': False, 'verified': True}
    _mail_throttle(me.email or '', request.client.host if request.client else 'unknown')
    return await send_verify(me)


@router.post('/logout')
async def logout():
    resp = Response(status_code=204)
    resp.delete_cookie(COOKIE, path='/')
    return resp
