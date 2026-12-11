"""Settings, async engine and every table (Plan v2 schema)."""
import os
import uuid
from datetime import datetime
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pgvector.sqlalchemy import Vector
from sqlalchemy import (Boolean, Computed, DateTime, ForeignKey, Index, Integer, LargeBinary, String, Text,
                        UniqueConstraint, func)
from sqlalchemy.dialects.postgresql import ARRAY, CITEXT, JSONB, TSVECTOR, UUID
from sqlalchemy import event
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


# ---------------------------------------------------------------- settings
def _load_dotenv(path=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '.env')):
    """backend/.env, if present. Real environment variables win; inside the file a later line wins (tools such as
    `neon init` append their values). Lines are KEY=VALUE; # starts a comment."""
    if not os.path.exists(path):
        return
    found = {}
    with open(path, encoding='utf-8-sig') as f:  # tolerate a BOM (PowerShell's Set-Content)
        for line in f:
            line = line.strip()
            if line.startswith('export '):
                line = line[7:]
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, value = line.split('=', 1)
            value = value.strip().strip('"').strip("'")
            if value:  # an empty KEY= never hides a default
                found[key.strip()] = value
    for key, value in found.items():
        os.environ.setdefault(key, value)


_load_dotenv()

class Settings:
    env = os.getenv('ENV', 'dev')
    database_url = os.getenv('DATABASE_URL', 'postgresql://postgres@localhost:5432/crucible')
    # Neon's tools name the direct (unpooled) URL DATABASE_URL_UNPOOLED; either name works
    database_url_direct = os.getenv('DATABASE_URL_DIRECT') or os.getenv('DATABASE_URL_UNPOOLED', '')
    jwt_secret = os.getenv('JWT_SECRET', 'dev-only-secret-never-use-in-production')
    master_key = os.getenv('MASTER_KEY', '')  # base64, 32 bytes (AES-256-GCM)
    frontend_url = os.getenv('FRONTEND_URL', 'http://localhost:5173')
    google_id = os.getenv('GOOGLE_CLIENT_ID', '')
    google_secret = os.getenv('GOOGLE_CLIENT_SECRET', '')
    github_id = os.getenv('GITHUB_CLIENT_ID', '')
    github_secret = os.getenv('GITHUB_CLIENT_SECRET', '')

    @property
    def is_dev(self) -> bool:
        return self.env == 'dev'


settings = Settings()


def asyncpg_url(url: str) -> tuple[str, dict]:
    """Neon hands out libpq URLs (sslmode=require&channel_binding=require).
    asyncpg rejects those params, so strip them and pass ssl via connect_args."""
    parts = urlsplit(url)
    scheme = 'postgresql+asyncpg'
    query = dict(parse_qsl(parts.query))
    ssl = query.pop('sslmode', None) in ('require', 'verify-ca', 'verify-full')
    query.pop('channel_binding', None)
    args = {'ssl': True} if ssl else {}
    if '-pooler' in (parts.hostname or ''):
        # Neon's pooler is PgBouncer in transaction mode: no prepared-statement caches, and unique statement
        # names so two server connections never clash. Costs an extra round trip per query.
        args['statement_cache_size'] = 0
        args['prepared_statement_name_func'] = lambda: f'__asyncpg_{uuid.uuid4()}__'
        query['prepared_statement_cache_size'] = '0'
    return urlunsplit((scheme, parts.netloc, parts.path, urlencode(query), parts.fragment)), args


# A long-running API server keeps its own pool, so it talks to the DIRECT endpoint when one is set: statements
# stay cached and each query is one round trip. (The pooled URL is for many short-lived clients, e.g. serverless.)
# Neon suspends idle compute after 5 minutes and drops its connections; recycling at 4 minutes means a pooled
# connection is never older than that, so no per-checkout ping (one more round trip) is needed.
_url, _args = asyncpg_url(settings.database_url_direct or settings.database_url)
# Pages read in parallel (see api.par), so one page holds several connections for a moment; the pool keeps enough
# for a whole page so a burst reuses warm connections instead of opening new ones (each new one is ~6 round trips).
# LIFO: the connection used last is handed out next, so its prepared-statement cache is warm and a query is one
# round trip instead of two (first-in-first-out cycled through all 32, each one seeing most statements cold).
engine = create_async_engine(_url, connect_args=_args, pool_size=32, max_overflow=8, pool_recycle=240, pool_use_lifo=True)
Session = async_sessionmaker(engine, expire_on_commit=False)


@event.listens_for(engine.sync_engine, 'connect')
def _citext_as_text(dbapi_conn, _record):
    """email and username are citext, an extension type asyncpg does not know. Left alone, asyncpg looks it up
    (several round trips) the first time each pooled connection reads a user, i.e. on some page loads at random.
    Registering it once when the connection opens (during warm-up) takes that off every page load."""
    try:
        dbapi_conn.run_async(lambda c: c.set_type_codec('citext', schema='public', encoder=str, decoder=str, format='text'))
    except Exception:  # no citext extension (e.g. a bare test database): nothing to register
        pass
# Read-only work in parallel: no BEGIN/ROLLBACK around each read, which would cost two extra round trips.
ReadSession = async_sessionmaker(engine.execution_options(isolation_level='AUTOCOMMIT'), expire_on_commit=False)


async def get_db():
    async with Session() as s:
        yield s


# ---------------------------------------------------------------- tables
class Base(DeclarativeBase):
    pass


def _uuid():
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


def _now():
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class User(Base):
    __tablename__ = 'users'
    id: Mapped[uuid.UUID] = _uuid()
    provider: Mapped[str] = mapped_column(String(16))             # google | github | email | dev
    provider_sub: Mapped[str] = mapped_column(String(128))
    email: Mapped[str | None] = mapped_column(CITEXT)
    name: Mapped[str | None] = mapped_column(String(120))
    username: Mapped[str | None] = mapped_column(CITEXT, unique=True)  # null until onboarding
    password_hash: Mapped[str | None] = mapped_column(String(200))  # email sign-up only (scrypt)
    avatar: Mapped[dict] = mapped_column(JSONB, default=dict, server_default='{}')
    track: Mapped[str] = mapped_column(String(8), default='nc150', server_default='nc150')
    prefs: Mapped[dict] = mapped_column(JSONB, default=dict, server_default='{}')  # pins (Send to laptop), week_goal
    email_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # email sign-up only
    created_at: Mapped[datetime] = _now()
    __table_args__ = (UniqueConstraint('provider', 'provider_sub'),)


class ProviderKey(Base):
    """Saved-mode BYOK keys (AES-256-GCM). Used from Phase 2."""
    __tablename__ = 'provider_keys'
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), index=True)
    provider: Mapped[str] = mapped_column(String(16))             # google_genai | groq | anthropic | openai
    ciphertext: Mapped[bytes] = mapped_column(LargeBinary)
    nonce: Mapped[bytes] = mapped_column(LargeBinary)
    last4: Mapped[str] = mapped_column(String(4))
    reasoning_model: Mapped[str | None] = mapped_column(String(80))
    fast_model: Mapped[str | None] = mapped_column(String(80))
    created_at: Mapped[datetime] = _now()
    __table_args__ = (UniqueConstraint('user_id', 'provider'),)


class Question(Base):
    __tablename__ = 'questions'
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    title: Mapped[str] = mapped_column(String(120))
    pattern: Mapped[str] = mapped_column(String(40), index=True)
    difficulty: Mapped[str] = mapped_column(String(8))
    lc_url: Mapped[str] = mapped_column(String(200))
    pack: Mapped[dict | None] = mapped_column(JSONB)              # null until the pack is published
    content_version: Mapped[str | None] = mapped_column(String(16))
    updated_at: Mapped[datetime] = _now()
    __table_args__ = (Index('ix_questions_title_trgm', 'title', postgresql_using='gin',
                            postgresql_ops={'title': 'gin_trgm_ops'}),)


class ListItem(Base):
    __tablename__ = 'list_items'
    list: Mapped[str] = mapped_column(String(8), primary_key=True)  # nc75 | nc150
    question_id: Mapped[int] = mapped_column(ForeignKey('questions.id', ondelete='CASCADE'), primary_key=True)
    position: Mapped[int] = mapped_column(Integer)


class NoteChunk(Base):
    """Filled by ingestion (Phase 2)."""
    __tablename__ = 'note_chunks'
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey('questions.id', ondelete='CASCADE'), index=True)
    section: Mapped[str] = mapped_column(String(40))
    text: Mapped[str] = mapped_column(Text)
    mistake_tags: Mapped[list[str]] = mapped_column(ARRAY(String), default=list, server_default='{}')
    tsv = mapped_column(TSVECTOR, Computed("to_tsvector('english', text)", persisted=True))
    embedding = mapped_column(Vector(384))
    __table_args__ = (
        Index('ix_note_chunks_tsv', 'tsv', postgresql_using='gin'),
        Index('ix_note_chunks_vec', 'embedding', postgresql_using='hnsw',
              postgresql_ops={'embedding': 'vector_cosine_ops'}),
    )


class Attempt(Base):
    __tablename__ = 'attempts'
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'))
    question_id: Mapped[int] = mapped_column(ForeignKey('questions.id', ondelete='CASCADE'))
    code: Mapped[str] = mapped_column(Text)
    verdict: Mapped[str] = mapped_column(String(16))  # accepted | wrong_answer | runtime_error | time_limit
    passed: Mapped[int] = mapped_column(Integer)
    total: Mapped[int] = mapped_column(Integer)
    runtime_ms: Mapped[int | None] = mapped_column(Integer)
    ce: Mapped[dict | None] = mapped_column(JSONB)           # smallest counterexample: input, expected, got
    trace: Mapped[dict | None] = mapped_column(JSONB)        # added beyond v2: replay in Recent submissions
    hint_level: Mapped[int] = mapped_column(Integer, default=0, server_default='0')
    hints: Mapped[list] = mapped_column(JSONB, default=list, server_default='[]')  # added: Hint history text
    created_at: Mapped[datetime] = _now()
    __table_args__ = (Index('ix_attempts_user_time', 'user_id', 'created_at'),
                      Index('ix_attempts_user_question', 'user_id', 'question_id', 'created_at'))


class FailureSignature(Base):
    """Personal memory, written by the agent (Phase 2)."""
    __tablename__ = 'failure_signatures'
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), index=True)
    question_id: Mapped[int] = mapped_column(ForeignKey('questions.id', ondelete='CASCADE'))
    attempt_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey('attempts.id', ondelete='SET NULL'))
    mistake_tag: Mapped[str] = mapped_column(String(60), index=True)
    slip: Mapped[str] = mapped_column(Text)
    facets: Mapped[dict] = mapped_column(JSONB, default=dict, server_default='{}')
    embedding = mapped_column(Vector(384))
    created_at: Mapped[datetime] = _now()
    __table_args__ = (Index('ix_failure_sig_vec', 'embedding', postgresql_using='hnsw',
                            postgresql_ops={'embedding': 'vector_cosine_ops'}),)


class Progress(Base):
    __tablename__ = 'progress'
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'), primary_key=True)
    question_id: Mapped[int] = mapped_column(ForeignKey('questions.id', ondelete='CASCADE'), primary_key=True)
    status: Mapped[str] = mapped_column(String(10))  # attempted | solved
    solved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    assisted: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    attempts_count: Mapped[int] = mapped_column(Integer, default=0, server_default='0')
    hints_used: Mapped[int] = mapped_column(Integer, default=0, server_default='0')
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ChatThread(Base):
    """A tutor or coach conversation, saved on the server so it can be read on any device."""
    __tablename__ = 'chat_threads'
    id: Mapped[uuid.UUID] = _uuid()
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey('users.id', ondelete='CASCADE'))
    mode: Mapped[str] = mapped_column(String(8))  # problem | coach
    question_id: Mapped[int | None] = mapped_column(ForeignKey('questions.id', ondelete='CASCADE'))
    title: Mapped[str] = mapped_column(String(120))
    messages: Mapped[list] = mapped_column(JSONB, default=list, server_default='[]')
    created_at: Mapped[datetime] = _now()
    updated_at: Mapped[datetime] = _now()
    __table_args__ = (Index('ix_chat_threads_user_updated', 'user_id', 'updated_at'),)


# ---------------------------------------------------------------- shared writes
async def record_attempt(db: AsyncSession, *, user_id, question: Question, code: str, verdict: str, passed: int,
                         total: int, runtime_ms=None, ce=None, trace=None, hint_level=0, hints=None,
                         assisted=False) -> Attempt:
    """Store one attempt and roll its result into progress (used by POST /attempts and the agent)."""
    from datetime import datetime, timezone
    a = Attempt(user_id=user_id, question_id=question.id, code=code, verdict=verdict, passed=passed, total=total,
                runtime_ms=runtime_ms, ce=ce, trace=trace, hint_level=hint_level, hints=hints or [])
    db.add(a)
    now = datetime.now(timezone.utc)
    p = await db.get(Progress, (user_id, question.id))
    if p is None:
        p = Progress(user_id=user_id, question_id=question.id, status='attempted', attempts_count=0, hints_used=0)
        db.add(p)
    p.attempts_count += 1
    p.last_attempt_at = now
    p.hints_used += len(hints or [])
    if assisted:
        p.assisted = True
    if verdict == 'accepted' and p.status != 'solved':
        p.status, p.solved_at = 'solved', now
    await db.flush()
    return a
