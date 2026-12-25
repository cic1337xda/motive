import asyncio
from contextlib import asynccontextmanager
import logging
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_db
from app.api.v1 import auth, health, telemetry, users, ws
from app.core.config import settings
from app.core.middleware import SecurityAndTracingMiddleware
from app.schemas.common import ApiResponse
from app.schemas.telemetry import TelemetryIngest
from app.services.mqtt_service import mqtt_service
from app.services.telemetry_service import ingest_telemetry_by_mac

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    loop = asyncio.get_running_loop()
    mqtt_service.start(loop)
    yield
    mqtt_service.stop()


app = FastAPI(
    title=settings.APP_NAME,
    version="2.0.0",
    lifespan=lifespan,
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
)

app.add_middleware(SecurityAndTracingMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(HTTPException)
async def http_exception_envelope(_request: Request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "success": False,
            "message": exc.detail if isinstance(exc.detail, str) else "Request failed",
            "data": None,
            "error": f"HTTP_{exc.status_code}",
        },
    )


app.include_router(health.router, prefix="/api/v1")
app.include_router(auth.router, prefix="/api/v1")
app.include_router(users.router, prefix="/api/v1")
app.include_router(telemetry.router, prefix="/api/v1")
app.include_router(ws.router)


@app.post("/api/telemetry", response_model=ApiResponse, tags=["telemetry"])
async def post_telemetry_alias(
    payload: TelemetryIngest,
    db: AsyncSession = Depends(get_db),
):
    raw_mac = payload.mac_address or payload.device_id
    record = await ingest_telemetry_by_mac(db, raw_mac, payload)
    return ApiResponse(success=True, message="Telemetry processed.", data=record)
