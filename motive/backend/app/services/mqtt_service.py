import asyncio
import json
import logging
from datetime import datetime
import paho.mqtt.client as mqtt

from app.core.config import now_my, settings
from app.core.database import AsyncSessionLocal
from app.schemas.telemetry import TelemetryIngest, normalize_mac_address

logger = logging.getLogger("motive.mqtt")


class MotiveMqttService:
    """
    Subscribes to Mosquitto MQTT broker:
      - motive/<MAC>/status    : LWT retained "online" / "offline" presence
      - motive/<MAC>/telemetry : Live ESP32 Edge AI JSON frames
    """

    def __init__(self) -> None:
        self._client: mqtt.Client | None = None
        self._loop: asyncio.AbstractEventLoop | None = None
        # In-memory live presence cache (keyed by normalized MAC: "AA:BB:CC:DD:EE:FF")
        self.live_presence: dict[str, dict] = {}
        self.connected: bool = False

    def get_live_status(self, mac_address: str) -> dict | None:
        return self.live_presence.get(mac_address.upper())

    def start(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop
        client = mqtt.Client(
            callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
            client_id="motive-backend-subscriber",
            clean_session=True,
        )
        client.on_connect = self._on_connect
        client.on_disconnect = self._on_disconnect
        client.on_message = self._on_message
        client.reconnect_delay_set(min_delay=1, max_delay=30)

        try:
            client.connect_async(settings.MQTT_BROKER_HOST, settings.MQTT_BROKER_PORT, keepalive=60)
            client.loop_start()
            self._client = client
            logger.info(
                "MQTT subscriber connecting to %s:%d",
                settings.MQTT_BROKER_HOST,
                settings.MQTT_BROKER_PORT,
            )
        except Exception as exc:
            logger.error("Failed to initialize MQTT client: %s", exc)

    def stop(self) -> None:
        if self._client:
            try:
                self._client.loop_stop()
                self._client.disconnect()
            except Exception:
                pass
            self._client = None
            self.connected = False

    def _on_connect(self, client, userdata, flags, reason_code, properties=None):
        if reason_code == 0:
            self.connected = True
            client.subscribe("motive/+/status", qos=1)
            client.subscribe("motive/+/telemetry", qos=0)
            logger.info("MQTT connected & subscribed to motive/+/status and motive/+/telemetry")
        else:
            logger.warning("MQTT connect returned reason_code=%s", reason_code)

    def _on_disconnect(self, client, userdata, disconnect_flags, reason_code, properties=None):
        self.connected = False
        logger.warning("MQTT disconnected (reason=%s); will auto-reconnect", reason_code)

    def _on_message(self, client, userdata, msg):
        if not self._loop:
            return
        topic = msg.topic
        raw_payload = msg.payload.decode("utf-8", errors="ignore").strip()
        parts = topic.split("/")
        if len(parts) != 3 or parts[0] != "motive":
            return

        raw_mac, channel = parts[1], parts[2]
        try:
            mac = normalize_mac_address(raw_mac)
        except ValueError:
            logger.warning("Ignoring MQTT message with invalid MAC topic: %s", topic)
            return

        if channel == "status":
            asyncio.run_coroutine_threadsafe(
                self._handle_lwt_status(mac, raw_payload),
                self._loop,
            )
        elif channel == "telemetry":
            asyncio.run_coroutine_threadsafe(
                self._handle_telemetry(mac, raw_payload),
                self._loop,
            )

    async def _handle_lwt_status(self, mac: str, raw_payload: str) -> None:
        from app.services.telemetry_service import update_device_lwt_status

        state_str = raw_payload.lower()
        if state_str.startswith("{"):
            try:
                parsed = json.loads(raw_payload)
                state_str = str(parsed.get("status", "offline")).lower()
            except Exception:
                state_str = "offline"

        is_online = state_str in {"online", "1", "true", "connected"}
        lwt_status = "online" if is_online else "offline"
        seen_at: datetime = now_my()

        self.live_presence[mac] = {
            "mac_address": mac,
            "is_online": is_online,
            "lwt_status": lwt_status,
            "last_seen_at": seen_at,
        }

        try:
            async with AsyncSessionLocal() as db:
                await update_device_lwt_status(db, mac, is_online, lwt_status, seen_at)
        except Exception as exc:
            logger.exception("Error handling LWT status for %s: %s", mac, exc)

    async def _handle_telemetry(self, mac: str, raw_payload: str) -> None:
        from app.services.telemetry_service import ingest_telemetry_by_mac

        try:
            data = json.loads(raw_payload)
            data["mac_address"] = mac
            if not data.get("device_id"):
                data["device_id"] = mac
            payload = TelemetryIngest.model_validate(data)
        except Exception as exc:
            logger.warning("Invalid telemetry JSON from %s: %s", mac, exc)
            return

        seen_at = now_my()
        self.live_presence[mac] = {
            "mac_address": mac,
            "is_online": True,
            "lwt_status": "online",
            "last_seen_at": seen_at,
        }

        try:
            async with AsyncSessionLocal() as db:
                await ingest_telemetry_by_mac(db, mac, payload)
        except Exception as exc:
            logger.exception("Error persisting MQTT telemetry from %s: %s", mac, exc)


mqtt_service = MotiveMqttService()
