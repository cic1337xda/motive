"""Add mac_address, is_online, lwt_status to devices for MQTT multi-node + LWT

Revision ID: 0002_add_mac_and_lwt
Revises: 0001_initial_motive
Create Date: 2026-12-07 21:55:00+08:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_add_mac_and_lwt"
down_revision = "0001_initial_motive"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("devices", sa.Column("mac_address", sa.String(length=32), nullable=True))
    op.add_column("devices", sa.Column("is_online", sa.Boolean(), nullable=False, server_default=sa.text("false")))
    op.add_column("devices", sa.Column("lwt_status", sa.String(length=16), nullable=False, server_default="offline"))

    op.execute("UPDATE devices SET mac_address = UPPER(device_id) WHERE mac_address IS NULL")
    op.alter_column("devices", "mac_address", nullable=False)
    op.create_index("ix_devices_mac_address", "devices", ["mac_address"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_devices_mac_address", table_name="devices")
    op.drop_column("devices", "lwt_status")
    op.drop_column("devices", "is_online")
    op.drop_column("devices", "mac_address")
