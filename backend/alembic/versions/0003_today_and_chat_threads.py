"""Studio Path: users.prefs (pins, weekly goal) and chat_threads (coach and tutor chats saved on the server)

Revision ID: 0003
Revises: 0002
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = '0003'
down_revision = '0002'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('users', sa.Column('prefs', postgresql.JSONB(), server_default='{}', nullable=False))
    op.create_table(
        'chat_threads',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('user_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('mode', sa.String(8), nullable=False),
        sa.Column('question_id', sa.Integer(), sa.ForeignKey('questions.id', ondelete='CASCADE'), nullable=True),
        sa.Column('title', sa.String(120), nullable=False),
        sa.Column('messages', postgresql.JSONB(), server_default='[]', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index('ix_chat_threads_user_updated', 'chat_threads', ['user_id', 'updated_at'])


def downgrade() -> None:
    op.drop_index('ix_chat_threads_user_updated', 'chat_threads')
    op.drop_table('chat_threads')
    op.drop_column('users', 'prefs')
