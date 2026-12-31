"""Add Magic-Link HR approval token and response audit columns to iv_requests.

Revision ID: 0009_magic_link_hr_approval
Revises: 0008_phase6_full_ai_platform
Create Date: 2026-12-22
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0009_magic_link_hr_approval"
down_revision: Union[str, None] = "0008_phase6_full_ai_platform"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("iv_requests") as batch_op:
        batch_op.add_column(sa.Column("approval_token_hash", sa.String(length=128), nullable=True))
        batch_op.add_column(
            sa.Column("approval_token_expires_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.add_column(
            sa.Column("hr_responded_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.add_column(
            sa.Column("hr_responder_name", sa.String(length=120), nullable=False, server_default="")
        )
        batch_op.add_column(
            sa.Column("hr_responder_email", sa.String(length=255), nullable=False, server_default="")
        )
        batch_op.add_column(
            sa.Column("proposed_alternate_date", sa.String(length=20), nullable=False, server_default="")
        )
        batch_op.create_unique_constraint(
            "uq_iv_requests_approval_token_hash", ["approval_token_hash"]
        )


def downgrade() -> None:
    with op.batch_alter_table("iv_requests") as batch_op:
        batch_op.drop_constraint("uq_iv_requests_approval_token_hash", type_="unique")
        batch_op.drop_column("proposed_alternate_date")
        batch_op.drop_column("hr_responder_email")
        batch_op.drop_column("hr_responder_name")
        batch_op.drop_column("hr_responded_at")
        batch_op.drop_column("approval_token_expires_at")
        batch_op.drop_column("approval_token_hash")
