import re
from datetime import datetime
from pydantic import BaseModel, Field, field_validator


MAC_CLEAN_RE = re.compile(r"^[0-9A-F]{12}$")


def normalize_mac_address(raw: str) -> str:
    """Normalize MAC address (AA:BB:CC:DD:EE:FF, aa-bb-..., or AABBCCDDEEFF) -> AA:BB:CC:DD:EE:FF."""
    hex_only = re.sub(r"[^0-9A-Fa-f]", "", (raw or "").strip()).upper()
    if not MAC_CLEAN_RE.match(hex_only):
        raise ValueError("Invalid MAC address format. Expected 12 hex characters (e.g. 24:6F:28:AB:CD:EF).")
    return ":".join(hex_only[i : i + 2] for i in range(0, 12, 2))


class ClassScores(BaseModel):
    Normal_Off: float = Field(default=0.0, ge=0.0, le=1.0)
    Normal_Running: float = Field(default=0.0, ge=0.0, le=1.0)
    Fault_Unbalance: float = Field(default=0.0, ge=0.0, le=1.0)
    Fault_Obstruction: float = Field(default=0.0, ge=0.0, le=1.0)


class TelemetryIngest(BaseModel):
    device_id: str = Field(default="", max_length=64)
    mac_address: str | None = Field(default=None, max_length=32)
    status: str = Field(..., max_length=32)
    confidence: float = Field(..., ge=0.0, le=1.0)
    speed: int = Field(default=0, ge=0, le=3)
    health: str = Field(default="NORMAL", max_length=24)
    alert: bool = False
    alert_message: str = Field(default="", max_length=255)
    vib_rms: float = Field(..., ge=0.0)
    vib_peak: float = Field(default=0.0, ge=0.0)
    current_a: float = Field(..., ge=0.0)
    power_w: float = Field(..., ge=0.0)
    temp_c: float = Field(...)
    dsp_ms: int = Field(default=36, ge=0)
    nn_ms: int = Field(default=2, ge=0)
    sample_hz: float = Field(default=84.4, ge=0.0)
    scores: ClassScores = Field(default_factory=ClassScores)


class DeviceCreateRequest(BaseModel):
    mac_address: str = Field(..., min_length=12, max_length=32)
    name: str = Field(..., min_length=2, max_length=128)
    location: str = Field(default="FYP Lab Bench", min_length=2, max_length=128)
    temp_warning_c: float = Field(default=45.0, ge=25.0, le=90.0)
    temp_critical_c: float = Field(default=55.0, ge=30.0, le=110.0)
    vib_alert_ms2: float = Field(default=3.0, ge=0.5, le=20.0)

    @field_validator("mac_address")
    @classmethod
    def check_mac(cls, v: str) -> str:
        return normalize_mac_address(v)


class DeviceUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=128)
    location: str | None = Field(default=None, min_length=2, max_length=128)
    temp_warning_c: float | None = Field(default=None, ge=25.0, le=90.0)
    temp_critical_c: float | None = Field(default=None, ge=30.0, le=110.0)
    vib_alert_ms2: float | None = Field(default=None, ge=0.5, le=20.0)


class DeviceOut(BaseModel):
    id: int
    device_id: str
    mac_address: str
    name: str
    location: str
    is_online: bool
    lwt_status: str
    temp_warning_c: float
    temp_critical_c: float
    vib_alert_ms2: float
    last_seen_at: datetime | None
    created_at: datetime

    class Config:
        from_attributes = True
