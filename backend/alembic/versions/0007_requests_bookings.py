"""Add iv_requests (company decisions) and hotel_bookings tables.

Revision ID: 0007_requests_bookings
Revises: 0006_real_locations
Create Date: 2026-12-20
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007_requests_bookings"
down_revision: Union[str, None] = "0006_real_locations"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "iv_requests",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("company_id", sa.Integer(), nullable=False),
        sa.Column("trip_id", sa.Integer(), nullable=True),
        sa.Column("proposed_date", sa.String(length=20), nullable=False),
        sa.Column("student_count", sa.Integer(), nullable=False),
        sa.Column("department", sa.String(length=120), nullable=False),
        sa.Column("subject", sa.String(length=220), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("email_sent", sa.Boolean(), nullable=False),
        sa.Column("channel", sa.String(length=32), nullable=False),
        sa.Column(
            "status",
            sa.Enum("pending", "accepted", "rejected", name="iv_decision_status", native_enum=False),
            nullable=False,
        ),
        sa.Column("company_note", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["trip_id"], ["trips.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_iv_requests_user_id", "iv_requests", ["user_id"], unique=False)
    op.create_index("ix_iv_requests_company_id", "iv_requests", ["company_id"], unique=False)
    op.create_index("ix_iv_requests_status", "iv_requests", ["status"], unique=False)

    op.create_table(
        "hotel_bookings",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("hotel_id", sa.Integer(), nullable=False),
        sa.Column("check_in_date", sa.String(length=20), nullable=False),
        sa.Column("check_out_date", sa.String(length=20), nullable=False),
        sa.Column("guest_count", sa.Integer(), nullable=False),
        sa.Column("rooms_needed", sa.Integer(), nullable=False),
        sa.Column("special_requirements", sa.Text(), nullable=False),
        sa.Column("estimated_total_inr", sa.Integer(), nullable=False),
        sa.Column("email_sent", sa.Boolean(), nullable=False),
        sa.Column(
            "status",
            sa.Enum("pending", "confirmed", "cancelled", name="booking_status", native_enum=False),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["hotel_id"], ["hotels.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_hotel_bookings_user_id", "hotel_bookings", ["user_id"], unique=False)
    op.create_index("ix_hotel_bookings_hotel_id", "hotel_bookings", ["hotel_id"], unique=False)
    op.create_index("ix_hotel_bookings_status", "hotel_bookings", ["status"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_hotel_bookings_status", table_name="hotel_bookings")
    op.drop_index("ix_hotel_bookings_hotel_id", table_name="hotel_bookings")
    op.drop_index("ix_hotel_bookings_user_id", table_name="hotel_bookings")
    op.drop_table("hotel_bookings")

    op.drop_index("ix_iv_requests_status", table_name="iv_requests")
    op.drop_index("ix_iv_requests_company_id", table_name="iv_requests")
    op.drop_index("ix_iv_requests_user_id", table_name="iv_requests")
    op.drop_table("iv_requests")
