from datetime import datetime
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TelemetryRecord(Base):
    __tablename__ = "telemetry_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    owner_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False)
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    speed: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    health: Mapped[str] = mapped_column(String(24), nullable=False, default="NORMAL")
    alert: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    alert_acknowledged: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    alert_message: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    vib_rms: Mapped[float] = mapped_column(Float, nullable=False)
    vib_peak: Mapped[float] = mapped_column(Float, nullable=False)
    current_a: Mapped[float] = mapped_column(Float, nullable=False)
    power_w: Mapped[float] = mapped_column(Float, nullable=False)
    temp_c: Mapped[float] = mapped_column(Float, nullable=False)
    dsp_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=36)
    nn_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=2)
    sample_hz: Mapped[float] = mapped_column(Float, nullable=False, default=84.4)
    score_off: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    score_running: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    score_unbalance: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    score_obstruction: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
