from datetime import datetime
from fastapi import HTTPException, status
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import now_my
from app.models.device import Device
from app.models.telemetry import TelemetryRecord
from app.schemas.telemetry import DeviceCreateRequest, TelemetryIngest, normalize_mac_address
from app.services.mqtt_service import mqtt_service
from app.services.ws_manager import ws_manager


def serialize_device(dev: Device) -> dict:
    # Reconcile DB state with real-time MQTT LWT cache
    cached = mqtt_service.get_live_status(dev.mac_address)
    is_online = cached["is_online"] if cached is not None else dev.is_online
    lwt_status = cached["lwt_status"] if cached is not None else dev.lwt_status
    last_seen = cached["last_seen_at"] if (cached and cached.get("last_seen_at")) else dev.last_seen_at

    return {
        "id": dev.id,
        "device_id": dev.device_id,
        "mac_address": dev.mac_address,
        "name": dev.name,
        "location": dev.location,
        "is_online": is_online,
        "lwt_status": lwt_status,
        "temp_warning_c": dev.temp_warning_c,
        "temp_critical_c": dev.temp_critical_c,
        "vib_alert_ms2": dev.vib_alert_ms2,
        "last_seen_at": last_seen.isoformat() if last_seen else None,
        "created_at": dev.created_at.isoformat() if dev.created_at else now_my().isoformat(),
    }


def serialize_record(rec: TelemetryRecord) -> dict:
    return {
        "id": rec.id,
        "device_id": rec.device_id,
        "mac_address": rec.device_id,
        "status": rec.status,
        "confidence": round(rec.confidence, 4),
        "speed": rec.speed,
        "health": rec.health,
        "alert": rec.alert,
        "alert_acknowledged": rec.alert_acknowledged,
        "alert_message": rec.alert_message,
        "vib_rms": round(rec.vib_rms, 3),
        "vib_peak": round(rec.vib_peak, 3),
        "current_a": round(rec.current_a, 3),
        "power_w": round(rec.power_w, 2),
        "temp_c": round(rec.temp_c, 2),
        "dsp_ms": rec.dsp_ms,
        "nn_ms": rec.nn_ms,
        "sample_hz": round(rec.sample_hz, 2),
        "scores": {
            "Normal_Off": round(rec.score_off, 4),
            "Normal_Running": round(rec.score_running, 4),
            "Fault_Unbalance": round(rec.score_unbalance, 4),
            "Fault_Obstruction": round(rec.score_obstruction, 4),
        },
        "created_at": rec.created_at.isoformat() if rec.created_at else now_my().isoformat(),
    }


async def bind_device_for_user(db: AsyncSession, owner_id: int, req: DeviceCreateRequest) -> dict:
    mac = normalize_mac_address(req.mac_address)
    existing = await db.execute(select(Device).where(Device.mac_address == mac))
    found = existing.scalar_one_or_none()
    if found:
        if found.owner_id == owner_id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Node {mac} is already bound to your account.",
            )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Node {mac} is already registered to another operator.",
        )

    # Inherit live LWT presence immediately if ESP32 is already connected to Mosquitto!
    cached = mqtt_service.get_live_status(mac)
    is_online = bool(cached["is_online"]) if cached else False
    lwt_status = cached["lwt_status"] if cached else "offline"
    last_seen = cached["last_seen_at"] if cached else None

    device = Device(
        device_id=mac,
        mac_address=mac,
        name=req.name.strip(),
        location=req.location.strip(),
        owner_id=owner_id,
        is_online=is_online,
        lwt_status=lwt_status,
        temp_warning_c=req.temp_warning_c,
        temp_critical_c=req.temp_critical_c,
        vib_alert_ms2=req.vib_alert_ms2,
        last_seen_at=last_seen,
    )
    db.add(device)
    await db.commit()
    await db.refresh(device)

    data = serialize_device(device)
    await ws_manager.broadcast_to_user(owner_id, {"type": "device_status", "payload": data})
    return data


async def list_user_devices(db: AsyncSession, owner_id: int) -> list[dict]:
    res = await db.execute(
        select(Device).where(Device.owner_id == owner_id).order_by(Device.created_at.asc())
    )
    return [serialize_device(d) for d in res.scalars().all()]


async def update_device_lwt_status(
    db: AsyncSession,
    mac_address: str,
    is_online: bool,
    lwt_status: str,
    seen_at: datetime,
) -> None:
    res = await db.execute(select(Device).where(Device.mac_address == mac_address))
    device = res.scalar_one_or_none()
    if not device:
        return  # Node exists on MQTT broker but not yet claimed by a user in Settings

    device.is_online = is_online
    device.lwt_status = lwt_status
    device.last_seen_at = seen_at
    await db.commit()

    await ws_manager.broadcast_to_user(
        device.owner_id,
        {"type": "device_status", "payload": serialize_device(device)},
    )


async def ingest_telemetry_by_mac(db: AsyncSession, raw_mac: str, payload: TelemetryIngest) -> dict | None:
    try:
        mac = normalize_mac_address(raw_mac)
    except ValueError:
        return None

    dev_res = await db.execute(select(Device).where(Device.mac_address == mac))
    device = dev_res.scalar_one_or_none()
    if not device:
        # Strict ownership model: ignore persistence until a user keys in this MAC in Settings
        return None

    now = now_my()
    device.is_online = True
    device.lwt_status = "online"
    device.last_seen_at = now

    record = TelemetryRecord(
        device_id=mac,
        owner_id=device.owner_id,
        status=payload.status,
        confidence=payload.confidence,
        speed=payload.speed,
        health=payload.health,
        alert=payload.alert,
        alert_message=payload.alert_message,
        vib_rms=payload.vib_rms,
        vib_peak=payload.vib_peak,
        current_a=payload.current_a,
        power_w=payload.power_w,
        temp_c=payload.temp_c,
        dsp_ms=payload.dsp_ms,
        nn_ms=payload.nn_ms,
        sample_hz=payload.sample_hz,
        score_off=payload.scores.Normal_Off,
        score_running=payload.scores.Normal_Running,
        score_unbalance=payload.scores.Fault_Unbalance,
        score_obstruction=payload.scores.Fault_Obstruction,
        created_at=now,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)

    data = serialize_record(record)
    await ws_manager.broadcast_to_user(device.owner_id, {"type": "telemetry", "payload": data})
    return data


async def get_recent_telemetry(
    db: AsyncSession,
    owner_id: int,
    limit: int = 60,
    alerts_only: bool = False,
    device_mac: str | None = None,
) -> list[dict]:
    stmt = select(TelemetryRecord).where(TelemetryRecord.owner_id == owner_id)
    if device_mac:
        try:
            stmt = stmt.where(TelemetryRecord.device_id == normalize_mac_address(device_mac))
        except ValueError:
            stmt = stmt.where(TelemetryRecord.device_id == device_mac)
    if alerts_only:
        stmt = stmt.where(TelemetryRecord.alert.is_(True))
    stmt = stmt.order_by(desc(TelemetryRecord.created_at)).limit(min(limit, 500))
    res = await db.execute(stmt)
    return [serialize_record(r) for r in res.scalars().all()]


async def get_summary_stats(
    db: AsyncSession,
    owner_id: int,
    device_mac: str | None = None,
) -> dict:
    devices = await list_user_devices(db, owner_id)
    selected_mac = None
    if device_mac:
        try:
            selected_mac = normalize_mac_address(device_mac)
        except ValueError:
            selected_mac = device_mac
    elif devices:
        selected_mac = devices[0]["mac_address"]

    base_filter = [TelemetryRecord.owner_id == owner_id]
    if selected_mac:
        base_filter.append(TelemetryRecord.device_id == selected_mac)

    total_q = await db.execute(select(func.count(TelemetryRecord.id)).where(*base_filter))
    alert_q = await db.execute(
        select(func.count(TelemetryRecord.id)).where(
            *base_filter,
            TelemetryRecord.alert.is_(True),
            TelemetryRecord.alert_acknowledged.is_(False),
        )
    )
    latest_q = await db.execute(
        select(TelemetryRecord)
        .where(*base_filter)
        .order_by(desc(TelemetryRecord.created_at))
        .limit(1)
    )
    latest = latest_q.scalar_one_or_none()

    active_device = next((d for d in devices if d["mac_address"] == selected_mac), None)
    return {
        "mqtt_connected": mqtt_service.connected,
        "total_frames": total_q.scalar() or 0,
        "active_alerts": alert_q.scalar() or 0,
        "devices": devices,
        "active_device": active_device,
        "device_online": bool(active_device["is_online"]) if active_device else False,
        "latest": serialize_record(latest) if latest else None,
    }
