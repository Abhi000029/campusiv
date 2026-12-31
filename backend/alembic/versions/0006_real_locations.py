"""Add address and Google Maps location_url to companies and hotels.

Revision ID: 0006_real_locations
Revises: 0005_phase4_hotels_profiles
Create Date: 2026-12-20
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006_real_locations"
down_revision: Union[str, None] = "0005_phase4_hotels_profiles"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("companies") as batch_op:
        batch_op.add_column(
            sa.Column("address", sa.String(length=255), nullable=False, server_default="")
        )
        batch_op.add_column(
            sa.Column("location_url", sa.String(length=400), nullable=False, server_default="")
        )

    with op.batch_alter_table("hotels") as batch_op:
        batch_op.add_column(
            sa.Column("location_url", sa.String(length=400), nullable=False, server_default="")
        )


def downgrade() -> None:
    with op.batch_alter_table("hotels") as batch_op:
        batch_op.drop_column("location_url")

    with op.batch_alter_table("companies") as batch_op:
        batch_op.drop_column("location_url")
        batch_op.drop_column("address")
