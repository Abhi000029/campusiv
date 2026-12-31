"""Phase 4 schema: hotels table, company website/phone, student profile fields.

Revision ID: 0005_phase4_hotels_profiles
Revises: 0004_phase3_trips_and_rosters
Create Date: 2026-12-20
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005_phase4_hotels_profiles"
down_revision: Union[str, None] = "0004_phase3_trips_and_rosters"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Extended manual student details on users
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(
            sa.Column("roll_number", sa.String(length=40), nullable=False, server_default="")
        )
        batch_op.add_column(
            sa.Column("emergency_contact", sa.String(length=40), nullable=False, server_default="")
        )
        batch_op.add_column(
            sa.Column("preferred_city", sa.String(length=80), nullable=False, server_default="")
        )
        batch_op.add_column(
            sa.Column("interests", sa.String(length=400), nullable=False, server_default="")
        )
        batch_op.add_column(
            sa.Column("dietary_preference", sa.String(length=40), nullable=False, server_default="")
        )
        batch_op.add_column(
            sa.Column("bio", sa.String(length=400), nullable=False, server_default="")
        )

    # Website, phone, and registration source on companies
    with op.batch_alter_table("companies") as batch_op:
        batch_op.add_column(
            sa.Column("contact_phone", sa.String(length=40), nullable=False, server_default="")
        )
        batch_op.add_column(
            sa.Column("website", sa.String(length=255), nullable=False, server_default="")
        )
        batch_op.add_column(
            sa.Column("source", sa.String(length=32), nullable=False, server_default="seed")
        )

    # New hotels table
    op.create_table(
        "hotels",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("slug", sa.String(length=180), nullable=False),
        sa.Column("city", sa.String(length=80), nullable=False),
        sa.Column("state", sa.String(length=80), nullable=False),
        sa.Column("address", sa.String(length=255), nullable=False),
        sa.Column("star_rating", sa.Float(), nullable=False),
        sa.Column("price_per_night_inr", sa.Integer(), nullable=False),
        sa.Column("max_group_capacity", sa.Integer(), nullable=False),
        sa.Column("amenities", sa.String(length=400), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("website", sa.String(length=255), nullable=False),
        sa.Column("contact_phone", sa.String(length=40), nullable=False),
        sa.Column("contact_email", sa.String(length=255), nullable=False),
        sa.Column("is_verified", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )
    op.create_index("ix_hotels_slug", "hotels", ["slug"], unique=True)
    op.create_index("ix_hotels_city", "hotels", ["city"], unique=False)
    op.create_index("ix_hotels_is_verified", "hotels", ["is_verified"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_hotels_is_verified", table_name="hotels")
    op.drop_index("ix_hotels_city", table_name="hotels")
    op.drop_index("ix_hotels_slug", table_name="hotels")
    op.drop_table("hotels")

    with op.batch_alter_table("companies") as batch_op:
        batch_op.drop_column("source")
        batch_op.drop_column("website")
        batch_op.drop_column("contact_phone")

    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_column("bio")
        batch_op.drop_column("dietary_preference")
        batch_op.drop_column("interests")
        batch_op.drop_column("preferred_city")
        batch_op.drop_column("emergency_contact")
        batch_op.drop_column("roll_number")
