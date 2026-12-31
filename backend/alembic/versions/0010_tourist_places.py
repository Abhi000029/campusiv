"""Add tourist_places table for merged IV + Tourist Trip planning.

Revision ID: 0010_tourist_places
Revises: 0009_magic_link_hr_approval
Create Date: 2026-12-26
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0010_tourist_places"
down_revision: Union[str, None] = "0009_magic_link_hr_approval"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "tourist_places",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("slug", sa.String(length=180), nullable=False),
        sa.Column("city", sa.String(length=80), nullable=False),
        sa.Column("state", sa.String(length=80), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("best_time", sa.String(length=80), nullable=False),
        sa.Column("avg_duration_hours", sa.Float(), nullable=False),
        sa.Column("entry_fee_inr", sa.Integer(), nullable=False),
        sa.Column("latitude", sa.Float(), nullable=False),
        sa.Column("longitude", sa.Float(), nullable=False),
        sa.Column("location_url", sa.String(length=400), nullable=False),
        sa.Column("is_verified", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )
    op.create_index("ix_tourist_places_city", "tourist_places", ["city"], unique=False)
    op.create_index("ix_tourist_places_category", "tourist_places", ["category"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_tourist_places_category", table_name="tourist_places")
    op.drop_index("ix_tourist_places_city", table_name="tourist_places")
    op.drop_table("tourist_places")
