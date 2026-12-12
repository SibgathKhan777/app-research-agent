"""run events, MCP servers, app domains and toolkit snapshot

Revision ID: 0003
Revises: 0002

Additive only: new tables and nullable columns, so it is safe on a populated database and
`downgrade` removes exactly what it added.
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0003'
down_revision = '0002'
branch_labels = None
depends_on = None

Json = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql')


def upgrade() -> None:
    op.add_column('apps', sa.Column('domains', Json, nullable=True))
    op.add_column('apps', sa.Column('composio_toolkits', Json, nullable=True))
    op.create_table(
        'run_events',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('run_id', sa.Integer(), sa.ForeignKey('runs.id'), nullable=False),
        sa.Column('seq', sa.Integer(), nullable=False),
        sa.Column('stage', sa.String(length=40), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('data', Json, nullable=True),
        sa.Column('at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('run_id', 'seq', name='uq_run_event_seq'),
    )
    op.create_index('ix_run_events_run_id', 'run_events', ['run_id'])
    op.create_index('ix_run_events_stage', 'run_events', ['stage'])
    op.create_table(
        'mcp_servers',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('app_id', sa.Integer(), sa.ForeignKey('apps.id'), nullable=False),
        sa.Column('name', sa.String(length=300), nullable=False),
        sa.Column('kind', sa.String(length=20), nullable=False),
        sa.Column('namespace', sa.String(length=200), nullable=False),
        sa.Column('repository', sa.Text(), nullable=True),
        sa.Column('endpoints', Json, nullable=True),
        sa.Column('source', sa.String(length=60), nullable=False),
        sa.Column('discovered_at', sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint('app_id', 'name', name='uq_mcp_app_name'),
    )
    op.create_index('ix_mcp_servers_app_id', 'mcp_servers', ['app_id'])
    op.create_index('ix_mcp_servers_kind', 'mcp_servers', ['kind'])


def downgrade() -> None:
    op.drop_index('ix_mcp_servers_kind', 'mcp_servers')
    op.drop_index('ix_mcp_servers_app_id', 'mcp_servers')
    op.drop_table('mcp_servers')
    op.drop_index('ix_run_events_stage', 'run_events')
    op.drop_index('ix_run_events_run_id', 'run_events')
    op.drop_table('run_events')
    op.drop_column('apps', 'composio_toolkits')
    op.drop_column('apps', 'domains')
