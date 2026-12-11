"""FastAPI app. Every route lives under /api so the SPA can proxy it and keep cookies first-party."""
import asyncio
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from starlette.middleware.sessions import SessionMiddleware

from . import agent, api, auth, rag
from .db import engine, settings

log = logging.getLogger('crucible')


async def _warm_up():
    """Pay the one-time costs at startup instead of during someone's first run: the embedding and rerank models
    (a few seconds to load), the checkpointer's connection pool, and the first database connection."""
    try:
        if os.getenv('EMBEDDINGS') != 'fake':
            await asyncio.to_thread(rag.models._load)
        await agent.get_graph()
        async def ping():
            async with engine.connect() as conn:
                await conn.exec_driver_sql('select 1')
        await asyncio.gather(*(ping() for _ in range(16)))  # open several at once: a page reads in parallel
        await agent.prune_runs()  # the database is awake now anyway
    except Exception as exc:  # never block startup; the first request will retry and report
        log.warning('warm-up skipped: %s', exc)


@asynccontextmanager
async def lifespan(app: FastAPI):
    if not settings.is_dev:
        missing = [k for k, v in {'JWT_SECRET': os.getenv('JWT_SECRET'), 'MASTER_KEY': settings.master_key,
                                  'DATABASE_URL': os.getenv('DATABASE_URL')}.items() if not v]
        if missing:
            raise RuntimeError(f'Set {", ".join(missing)} before starting in production')
        if not settings.frontend_url.startswith('https://') or 'localhost' in settings.frontend_url:
            raise RuntimeError('FRONTEND_URL must be the deployed https:// address of the app in production')
        if len(os.getenv('JWT_SECRET', '')) < 32:
            raise RuntimeError('JWT_SECRET must be at least 32 random characters in production')
    warm = asyncio.create_task(_warm_up())
    yield
    warm.cancel()
    await agent.close_graph()  # the LangGraph checkpointer opens lazily on the first run
    await engine.dispose()


app = FastAPI(title='Crucible API', version='0.1.0', lifespan=lifespan,
              docs_url='/api/docs' if settings.is_dev else None,
              openapi_url='/api/openapi.json' if settings.is_dev else None)
app.state.limiter = api.limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)
# Short-lived cookie that carries OAuth state between /login and /callback.
app.add_middleware(SessionMiddleware, secret_key=settings.jwt_secret, session_cookie='crucible_oauth',
                   max_age=600, same_site='lax', https_only=not settings.is_dev)
app.add_middleware(CORSMiddleware, allow_origins=[settings.frontend_url], allow_credentials=True,
                   allow_methods=['*'], allow_headers=['*'])



@app.middleware('http')
async def security_headers(request, call_next):
    """API responses: never sniffed, framed or cached (they carry personal data). The SPA's own headers, including
    the content security policy, are set by the host serving it (ui/vercel.json)."""
    resp = await call_next(request)
    h = resp.headers
    h.setdefault('X-Content-Type-Options', 'nosniff')
    h.setdefault('X-Frame-Options', 'DENY')
    h.setdefault('Referrer-Policy', 'strict-origin-when-cross-origin')
    if request.url.path.startswith('/api/') and request.url.path != '/api/health':
        h.setdefault('Cache-Control', 'no-store')
    if not settings.is_dev:
        h.setdefault('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    return resp


app.include_router(auth.router, prefix='/api')
app.include_router(api.router, prefix='/api')


@app.get('/api/health')
async def health():
    return {'ok': True}
