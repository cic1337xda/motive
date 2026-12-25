from datetime import datetime
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Device(Base):
    __tablename__ = "devices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    mac_address: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(128), nullable=False, default="Table Fan Motor")
    location: Mapped[str] = mapped_column(String(128), nullable=False, default="Lab Bench")
    owner_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    is_online: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    lwt_status: Mapped[str] = mapped_column(String(16), nullable=False, default="offline")
    temp_warning_c: Mapped[float] = mapped_column(Float, nullable=False, default=45.0)
    temp_critical_c: Mapped[float] = mapped_column(Float, nullable=False, default=55.0)
    vib_alert_ms2: Mapped[float] = mapped_column(Float, nullable=False, default=3.0)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
