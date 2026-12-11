"""initial schema

Revision ID: 0001
Revises: 
Create Date: 2026-12-10 02:40:33.073182

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql
import pgvector.sqlalchemy

# revision identifiers, used by Alembic.
revision: str = '0001'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    for ext in ('citext', 'vector', 'pg_trgm'):
        op.execute(f'CREATE EXTENSION IF NOT EXISTS {ext}')
    op.create_table('questions',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('slug', sa.String(length=100), nullable=False),
    sa.Column('title', sa.String(length=120), nullable=False),
    sa.Column('pattern', sa.String(length=40), nullable=False),
    sa.Column('difficulty', sa.String(length=8), nullable=False),
    sa.Column('lc_url', sa.String(length=200), nullable=False),
    sa.Column('pack', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('content_version', sa.String(length=16), nullable=True),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('slug')
    )
    op.create_index(op.f('ix_questions_pattern'), 'questions', ['pattern'], unique=False)
    op.create_index('ix_questions_title_trgm', 'questions', ['title'], unique=False, postgresql_using='gin', postgresql_ops={'title': 'gin_trgm_ops'})
    op.create_table('users',
    sa.Column('id', sa.UUID(), nullable=False),
    sa.Column('provider', sa.String(length=16), nullable=False),
    sa.Column('provider_sub', sa.String(length=128), nullable=False),
    sa.Column('email', postgresql.CITEXT(), nullable=True),
    sa.Column('name', sa.String(length=120), nullable=True),
    sa.Column('username', postgresql.CITEXT(), nullable=True),
    sa.Column('avatar', postgresql.JSONB(astext_type=sa.Text()), server_default='{}', nullable=False),
    sa.Column('track', sa.String(length=8), server_default='nc150', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('provider', 'provider_sub'),
    sa.UniqueConstraint('username')
    )
    op.create_table('attempts',
    sa.Column('id', sa.UUID(), nullable=False),
    sa.Column('user_id', sa.UUID(), nullable=False),
    sa.Column('question_id', sa.Integer(), nullable=False),
    sa.Column('code', sa.Text(), nullable=False),
    sa.Column('verdict', sa.String(length=16), nullable=False),
    sa.Column('passed', sa.Integer(), nullable=False),
    sa.Column('total', sa.Integer(), nullable=False),
    sa.Column('runtime_ms', sa.Integer(), nullable=True),
    sa.Column('ce', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('trace', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    sa.Column('hint_level', sa.Integer(), server_default='0', nullable=False),
    sa.Column('hints', postgresql.JSONB(astext_type=sa.Text()), server_default='[]', nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['question_id'], ['questions.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_attempts_user_question', 'attempts', ['user_id', 'question_id', 'created_at'], unique=False)
    op.create_index('ix_attempts_user_time', 'attempts', ['user_id', 'created_at'], unique=False)
    op.create_table('list_items',
    sa.Column('list', sa.String(length=8), nullable=False),
    sa.Column('question_id', sa.Integer(), nullable=False),
    sa.Column('position', sa.Integer(), nullable=False),
    sa.ForeignKeyConstraint(['question_id'], ['questions.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('list', 'question_id')
    )
    op.create_table('note_chunks',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('question_id', sa.Integer(), nullable=False),
    sa.Column('section', sa.String(length=40), nullable=False),
    sa.Column('text', sa.Text(), nullable=False),
    sa.Column('mistake_tags', postgresql.ARRAY(sa.String()), server_default='{}', nullable=False),
    sa.Column('tsv', postgresql.TSVECTOR(), sa.Computed("to_tsvector('english', text)", persisted=True), nullable=True),
    sa.Column('embedding', pgvector.sqlalchemy.vector.VECTOR(dim=384), nullable=True),
    sa.ForeignKeyConstraint(['question_id'], ['questions.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_note_chunks_question_id'), 'note_chunks', ['question_id'], unique=False)
    op.create_index('ix_note_chunks_tsv', 'note_chunks', ['tsv'], unique=False, postgresql_using='gin')
    op.create_index('ix_note_chunks_vec', 'note_chunks', ['embedding'], unique=False, postgresql_using='hnsw', postgresql_ops={'embedding': 'vector_cosine_ops'})
    op.create_table('progress',
    sa.Column('user_id', sa.UUID(), nullable=False),
    sa.Column('question_id', sa.Integer(), nullable=False),
    sa.Column('status', sa.String(length=10), nullable=False),
    sa.Column('solved_at', sa.DateTime(timezone=True), nullable=True),
    sa.Column('assisted', sa.Boolean(), server_default='false', nullable=False),
    sa.Column('attempts_count', sa.Integer(), server_default='0', nullable=False),
    sa.Column('hints_used', sa.Integer(), server_default='0', nullable=False),
    sa.Column('last_attempt_at', sa.DateTime(timezone=True), nullable=True),
    sa.ForeignKeyConstraint(['question_id'], ['questions.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('user_id', 'question_id')
    )
    op.create_table('provider_keys',
    sa.Column('id', sa.UUID(), nullable=False),
    sa.Column('user_id', sa.UUID(), nullable=False),
    sa.Column('provider', sa.String(length=16), nullable=False),
    sa.Column('ciphertext', sa.LargeBinary(), nullable=False),
    sa.Column('nonce', sa.LargeBinary(), nullable=False),
    sa.Column('last4', sa.String(length=4), nullable=False),
    sa.Column('reasoning_model', sa.String(length=80), nullable=True),
    sa.Column('fast_model', sa.String(length=80), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('user_id', 'provider')
    )
    op.create_index(op.f('ix_provider_keys_user_id'), 'provider_keys', ['user_id'], unique=False)
    op.create_table('failure_signatures',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('user_id', sa.UUID(), nullable=False),
    sa.Column('question_id', sa.Integer(), nullable=False),
    sa.Column('attempt_id', sa.UUID(), nullable=True),
    sa.Column('mistake_tag', sa.String(length=60), nullable=False),
    sa.Column('slip', sa.Text(), nullable=False),
    sa.Column('facets', postgresql.JSONB(astext_type=sa.Text()), server_default='{}', nullable=False),
    sa.Column('embedding', pgvector.sqlalchemy.vector.VECTOR(dim=384), nullable=True),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    sa.ForeignKeyConstraint(['attempt_id'], ['attempts.id'], ondelete='SET NULL'),
    sa.ForeignKeyConstraint(['question_id'], ['questions.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_failure_sig_vec', 'failure_signatures', ['embedding'], unique=False, postgresql_using='hnsw', postgresql_ops={'embedding': 'vector_cosine_ops'})
    op.create_index(op.f('ix_failure_signatures_mistake_tag'), 'failure_signatures', ['mistake_tag'], unique=False)
    op.create_index(op.f('ix_failure_signatures_user_id'), 'failure_signatures', ['user_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_failure_signatures_user_id'), table_name='failure_signatures')
    op.drop_index(op.f('ix_failure_signatures_mistake_tag'), table_name='failure_signatures')
    op.drop_index('ix_failure_sig_vec', table_name='failure_signatures', postgresql_using='hnsw', postgresql_ops={'embedding': 'vector_cosine_ops'})
    op.drop_table('failure_signatures')
    op.drop_index(op.f('ix_provider_keys_user_id'), table_name='provider_keys')
    op.drop_table('provider_keys')
    op.drop_table('progress')
    op.drop_index('ix_note_chunks_vec', table_name='note_chunks', postgresql_using='hnsw', postgresql_ops={'embedding': 'vector_cosine_ops'})
    op.drop_index('ix_note_chunks_tsv', table_name='note_chunks', postgresql_using='gin')
    op.drop_index(op.f('ix_note_chunks_question_id'), table_name='note_chunks')
    op.drop_table('note_chunks')
    op.drop_table('list_items')
    op.drop_index('ix_attempts_user_time', table_name='attempts')
    op.drop_index('ix_attempts_user_question', table_name='attempts')
    op.drop_table('attempts')
    op.drop_table('users')
    op.drop_index('ix_questions_title_trgm', table_name='questions', postgresql_using='gin', postgresql_ops={'title': 'gin_trgm_ops'})
    op.drop_index(op.f('ix_questions_pattern'), table_name='questions')
    op.drop_table('questions')
