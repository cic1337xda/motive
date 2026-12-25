from datetime import datetime
from zoneinfo import ZoneInfo
from pydantic_settings import BaseSettings

MY_TZ = ZoneInfo("Asia/Kuala_Lumpur")


def now_my() -> datetime:
    """Return timezone-aware Malaysia time (Asia/Kuala_Lumpur / GMT+8)."""
    return datetime.now(MY_TZ)


class Settings(BaseSettings):
    APP_NAME: str = "MOTIVE Predictive Maintenance API"
    TZ: str = "Asia/Kuala_Lumpur"

    DATABASE_URL: str = "postgresql+asyncpg://motive_user:change_me_strong_password@motive_db:5432/motive_db"

    MQTT_BROKER_HOST: str = "motive_mqtt"
    MQTT_BROKER_PORT: int = 1883

    SECRET_KEY: str = "motive-edge-ai-jwt-2026-super-secret-change-in-prod"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_HOURS: int = 24
    COOKIE_NAME: str = "motive_session"
    COOKIE_SECURE: bool = False

    RESEND_API_KEY: str = ""
    RESEND_FROM_EMAIL: str = "motive@mail.flowkraft.xyz"

    ALLOWED_ORIGINS: str = "http://localhost:8861,http://127.0.0.1:8861,https://motive.flowkraft.xyz"

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.ALLOWED_ORIGINS.split(",") if o.strip()]

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
