"""Alembic runs migrations over the direct (unpooled) Neon URL when one is set."""
import asyncio

from alembic import context
from sqlalchemy.ext.asyncio import create_async_engine

from app.db import Base, asyncpg_url, settings

target_metadata = Base.metadata


def do_run(connection):
    context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


async def run_online():
    url, args = asyncpg_url(settings.database_url_direct or settings.database_url)
    engine = create_async_engine(url, connect_args=args)
    async with engine.connect() as conn:
        await conn.run_sync(do_run)
    await engine.dispose()


if context.is_offline_mode():
    raise SystemExit('Offline mode is not used; run against a database.')
asyncio.run(run_online())
