"""offering history: terms, sections, seat readings, patterns, source runs

Revision ID: 0004
Revises: 0003
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = '0004'
down_revision = '0003'
branch_labels = None
depends_on = None

JSONT = sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), 'postgresql')


def upgrade() -> None:
    op.create_table('source_run',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('school_id', sa.Integer(), nullable=False),
        sa.Column('source', sa.String(length=80), nullable=False),
        sa.Column('term_code', sa.String(length=16), nullable=True),
        sa.Column('started_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('finished_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('stats', JSONT, nullable=False),
        sa.ForeignKeyConstraint(['school_id'], ['school.id']),
        sa.PrimaryKeyConstraint('id'))
    op.create_table('term',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('school_id', sa.Integer(), nullable=False),
        sa.Column('code', sa.String(length=16), nullable=False),
        sa.Column('year', sa.Integer(), nullable=False),
        sa.Column('season', sa.String(length=10), nullable=False),
        sa.Column('kind', sa.String(length=12), nullable=False),
        sa.Column('complete', sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(['school_id'], ['school.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('school_id', 'code'))
    op.create_table('section',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('school_id', sa.Integer(), nullable=False),
        sa.Column('term_id', sa.Integer(), nullable=False),
        sa.Column('source_run_id', sa.Integer(), nullable=True),
        sa.Column('course_code', sa.String(length=20), nullable=False),
        sa.Column('cross_listed', JSONT, nullable=False),
        sa.Column('section_number', sa.String(length=20), nullable=False),
        sa.Column('component', sa.String(length=12), nullable=False),
        sa.Column('linked_group', sa.String(length=40), nullable=True),
        sa.Column('meetings', JSONT, nullable=False),
        sa.Column('mode', sa.String(length=12), nullable=False),
        sa.Column('status', sa.String(length=12), nullable=False),
        sa.ForeignKeyConstraint(['school_id'], ['school.id']),
        sa.ForeignKeyConstraint(['term_id'], ['term.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['source_run_id'], ['source_run.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('term_id', 'course_code', 'section_number'))
    op.create_index('ix_section_school_course', 'section', ['school_id', 'course_code'], unique=False)
    op.create_table('seat_reading',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('section_id', sa.Integer(), nullable=False),
        sa.Column('source_run_id', sa.Integer(), nullable=True),
        sa.Column('available', sa.Integer(), nullable=True),
        sa.Column('total', sa.Integer(), nullable=True),
        sa.Column('read_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['section_id'], ['section.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['source_run_id'], ['source_run.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'))
    op.create_index(op.f('ix_seat_reading_section_id'), 'seat_reading', ['section_id'], unique=False)
    op.create_table('offering_pattern',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('school_id', sa.Integer(), nullable=False),
        sa.Column('course_code', sa.String(length=20), nullable=False),
        sa.Column('data', JSONT, nullable=False),
        sa.Column('label', sa.String(length=20), nullable=True),
        sa.Column('computed_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['school_id'], ['school.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('school_id', 'course_code'))


def downgrade() -> None:
    op.drop_table('offering_pattern')
    op.drop_index(op.f('ix_seat_reading_section_id'), table_name='seat_reading')
    op.drop_table('seat_reading')
    op.drop_index('ix_section_school_course', table_name='section')
    op.drop_table('section')
    op.drop_table('term')
    op.drop_table('source_run')
