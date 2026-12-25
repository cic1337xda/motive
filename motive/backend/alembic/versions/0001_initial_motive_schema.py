"""Initial MOTIVE schema (users, otp_codes, devices, telemetry_records)

Revision ID: 0001_initial_motive
Revises:
Create Date: 2026-12-07 19:30:00+08:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_initial_motive"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("username", sa.String(length=64), nullable=False, unique=True),
        sa.Column("email", sa.String(length=255), nullable=False, unique=True),
        sa.Column("hashed_password", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False, server_default="operator"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("failed_login_attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_users_email", "users", ["email"])
    op.create_index("ix_users_username", "users", ["username"])

    op.create_table(
        "otp_codes",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("code", sa.String(length=6), nullable=False),
        sa.Column("purpose", sa.String(length=32), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_used", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_otp_codes_user_id", "otp_codes", ["user_id"])

    op.create_table(
        "devices",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("device_id", sa.String(length=64), nullable=False, unique=True),
        sa.Column("name", sa.String(length=128), nullable=False, server_default="Primary Table Fan Motor"),
        sa.Column("location", sa.String(length=128), nullable=False, server_default="FYP Lab Bench 01"),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("temp_warning_c", sa.Float(), nullable=False, server_default="45.0"),
        sa.Column("temp_critical_c", sa.Float(), nullable=False, server_default="55.0"),
        sa.Column("vib_alert_ms2", sa.Float(), nullable=False, server_default="3.0"),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_devices_device_id", "devices", ["device_id"])

    op.create_table(
        "telemetry_records",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("device_id", sa.String(length=64), nullable=False),
        sa.Column("owner_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=False),
        sa.Column("speed", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("health", sa.String(length=24), nullable=False, server_default="NORMAL"),
        sa.Column("alert", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("alert_acknowledged", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("alert_message", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("vib_rms", sa.Float(), nullable=False),
        sa.Column("vib_peak", sa.Float(), nullable=False),
        sa.Column("current_a", sa.Float(), nullable=False),
        sa.Column("power_w", sa.Float(), nullable=False),
        sa.Column("temp_c", sa.Float(), nullable=False),
        sa.Column("dsp_ms", sa.Integer(), nullable=False, server_default="36"),
        sa.Column("nn_ms", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("sample_hz", sa.Float(), nullable=False, server_default="84.4"),
        sa.Column("score_off", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("score_running", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("score_unbalance", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("score_obstruction", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_telemetry_device_created", "telemetry_records", ["device_id", "created_at"])
    op.create_index("ix_telemetry_alert", "telemetry_records", ["alert", "created_at"])


def downgrade() -> None:
    op.drop_table("telemetry_records")
    op.drop_table("devices")
    op.drop_table("otp_codes")
    op.drop_table("users")
