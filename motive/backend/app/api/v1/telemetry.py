import csv
import io
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db
from app.models.device import Device
from app.models.telemetry import TelemetryRecord
from app.models.user import User
from app.schemas.common import ApiResponse
from app.schemas.telemetry import DeviceCreateRequest, DeviceUpdateRequest, TelemetryIngest
from app.services.telemetry_service import (
    bind_device_for_user,
    get_recent_telemetry,
    get_summary_stats,
    ingest_telemetry_by_mac,
    list_user_devices,
    serialize_device,
)

router = APIRouter(tags=["telemetry"])


@router.post("/telemetry", response_model=ApiResponse)
async def post_telemetry(
    payload: TelemetryIngest,
    db: AsyncSession = Depends(get_db),
):
    """HTTP fallback ingest (primary path is MQTT motive/<MAC>/telemetry)."""
    raw_mac = payload.mac_address or payload.device_id
    record = await ingest_telemetry_by_mac(db, raw_mac, payload)
    if not record:
        return ApiResponse(
            success=True,
            message="Node MAC not yet claimed by an operator.",
            data=None,
        )
    return ApiResponse(success=True, message="Telemetry recorded.", data=record)


@router.get("/devices", response_model=ApiResponse)
async def get_devices(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    devices = await list_user_devices(db, current_user.id)
    return ApiResponse(success=True, message="Bound ESP32 nodes fetched.", data={"items": devices})


@router.post("/devices", response_model=ApiResponse, status_code=status.HTTP_201_CREATED)
async def create_device(
    body: DeviceCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Bind an ESP32 node to the logged-in user by MAC address."""
    device = await bind_device_for_user(db, current_user.id, body)
    return ApiResponse(success=True, message=f"ESP32 node {device['mac_address']} bound.", data={"device": device})


@router.patch("/devices/{device_pk}", response_model=ApiResponse)
async def update_device(
    device_pk: int,
    body: DeviceUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Ownership-enforced update of ESP32 node settings."""
    res = await db.execute(
        select(Device).where(Device.id == device_pk, Device.owner_id == current_user.id)
    )
    device = res.scalar_one_or_none()
    if not device:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="ESP32 node not found.")

    if body.name is not None:
        device.name = body.name.strip()
    if body.location is not None:
        device.location = body.location.strip()
    if body.temp_warning_c is not None:
        device.temp_warning_c = body.temp_warning_c
    if body.temp_critical_c is not None:
        device.temp_critical_c = body.temp_critical_c
    if body.vib_alert_ms2 is not None:
        device.vib_alert_ms2 = body.vib_alert_ms2

    await db.commit()
    await db.refresh(device)
    return ApiResponse(success=True, message="Node configuration updated.", data={"device": serialize_device(device)})


@router.delete("/devices/{device_pk}", response_model=ApiResponse)
async def delete_device(
    device_pk: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Unbind an ESP32 node from the logged-in user (strict ownership check)."""
    res = await db.execute(
        select(Device).where(Device.id == device_pk, Device.owner_id == current_user.id)
    )
    device = res.scalar_one_or_none()
    if not device:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="ESP32 node not found.")

    mac = device.mac_address
    await db.delete(device)
    await db.commit()
    return ApiResponse(success=True, message=f"Unbound ESP32 node {mac}.", data={"id": device_pk})


@router.get("/telemetry/summary", response_model=ApiResponse)
async def telemetry_summary(
    device_mac: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    data = await get_summary_stats(db, current_user.id, device_mac=device_mac)
    return ApiResponse(success=True, message="Summary fetched.", data=data)


@router.get("/telemetry/history", response_model=ApiResponse)
async def telemetry_history(
    limit: int = Query(default=60, ge=1, le=500),
    alerts_only: bool = Query(default=False),
    device_mac: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    records = await get_recent_telemetry(
        db,
        current_user.id,
        limit=limit,
        alerts_only=alerts_only,
        device_mac=device_mac,
    )
    return ApiResponse(success=True, message="Telemetry history fetched.", data={"items": records})


@router.patch("/telemetry/{record_id}/acknowledge", response_model=ApiResponse)
async def acknowledge_alert(
    record_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(TelemetryRecord).where(
            TelemetryRecord.id == record_id,
            TelemetryRecord.owner_id == current_user.id,
        )
    )
    record = res.scalar_one_or_none()
    if not record:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Telemetry record not found.")

    record.alert_acknowledged = True
    await db.commit()
    return ApiResponse(success=True, message="Alert acknowledged.", data={"id": record.id})


@router.get("/telemetry/export.csv")
async def export_telemetry_csv(
    device_mac: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    records = await get_recent_telemetry(db, current_user.id, limit=500, alerts_only=False, device_mac=device_mac)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "id", "created_at", "mac_address", "status", "confidence", "speed",
        "health", "alert", "vib_rms", "vib_peak", "current_a", "power_w",
        "temp_c", "dsp_ms", "nn_ms", "sample_hz", "alert_message",
    ])
    for r in records:
        writer.writerow([
            r["id"], r["created_at"], r["device_id"], r["status"], r["confidence"],
            r["speed"], r["health"], r["alert"], r["vib_rms"], r["vib_peak"],
            r["current_a"], r["power_w"], r["temp_c"], r["dsp_ms"], r["nn_ms"],
            r["sample_hz"], r["alert_message"],
        ])
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="motive-telemetry-export.csv"'},
    )
