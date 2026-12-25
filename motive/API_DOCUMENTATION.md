# MOTIVE — API, MQTT & WebSocket Reference (`API_DOCUMENTATION.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English (Current)](API_DOCUMENTATION.md)**
* 🇲🇾 **[Bahasa Melayu](API_DOCUMENTATION_MY.md)**

---

All REST endpoints return the standardized JSON envelope mandated by `DEVELOPMENT.md`:

```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": { ... },
  "error": null
}
```

Every HTTP response also carries `X-Request-ID`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin`.

---

## 1. System Health

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/health` | Public | Verifies PostgreSQL (`SELECT 1`), Mosquitto MQTT subscriber connectivity, and returns Malaysia GMT+8 timestamp. |

Example response:
```json
{
  "status": "healthy",
  "database": "connected",
  "mqtt": "connected",
  "timestamp": "2026-12-23T19:00:00+08:00"
}
```

---

## 2. Authentication & Account Lifecycle (Resend OTP + HttpOnly JWT)

Session tokens are issued strictly as **`HttpOnly`**, **`SameSite=Lax`** cookies (`motive_session`). Tokens are never stored in browser `localStorage` or `sessionStorage`.

| Method | Endpoint | Rate Limit | Description |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/v1/auth/register` | 6 / min | Validates password strength, hashes with Bcrypt, creates inactive user, and sends 6-digit OTP via Resend (`motive@mail.your-domain.com`). |
| `POST` | `/api/v1/auth/verify-otp` | 10 / min | Verifies 6-digit OTP (10-min expiry, max 5 attempts, single-use), activates account, and sets `HttpOnly` JWT cookie. |
| `POST` | `/api/v1/auth/login` | 12 / min | Authenticates via email or username; enforces 15-min lockout after 5 consecutive failures; sets `HttpOnly` JWT cookie. |
| `POST` | `/api/v1/auth/logout` | — | Clears `motive_session` cookie. |
| `POST` | `/api/v1/auth/forgot-password` | 6 / min | Dispatches 6-digit password reset OTP via Resend. |
| `POST` | `/api/v1/auth/reset-password` | 8 / min | Validates reset OTP + password strength, updates Bcrypt hash, clears lockouts. |
| `GET` | `/api/v1/users/me` | Cookie | Returns authenticated operator profile. |

---

## 3. Multi-Node ESP32 Fleet & MAC Address Binding

All node management and telemetry queries enforce strict `owner_id == current_user.id` checks to prevent BOLA/IDOR vulnerabilities.

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/devices` | Cookie | Lists all ESP32 nodes bound to the signed-in user with real-time MQTT LWT `is_online` status. |
| `POST` | `/api/v1/devices` | Cookie | Claims/binds an ESP32 node by hardware MAC address (`AA:BB:CC:DD:EE:FF`). Inherits live LWT presence immediately if already online on Mosquitto. |
| `PATCH` | `/api/v1/devices/{id}` | Cookie | Updates node display name, location, and thermal/vibration thresholds. |
| `DELETE` | `/api/v1/devices/{id}` | Cookie | Unbinds an ESP32 node from the operator's account. |

### Bind Device Request (`POST /api/v1/devices`)
```json
{
  "mac_address": "20:9B:A9:87:FC:AC",
  "name": "Lab Bench Fan #1",
  "location": "FYP Lab Bench 01",
  "temp_warning_c": 45.0,
  "temp_critical_c": 55.0,
  "vib_alert_ms2": 3.0
}
```

---

## 4. Telemetry History, Alerts & CSV Export

| Method | Endpoint | Auth | Description |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/telemetry/summary?device_mac=...` | Cookie | Returns bound node list, active node LWT status, total frames, active unacknowledged alerts, and latest telemetry frame. |
| `GET` | `/api/v1/telemetry/history?limit=120&alerts_only=false&device_mac=...` | Cookie | Returns up to 500 historical frames ordered newest-first. |
| `PATCH` | `/api/v1/telemetry/{record_id}/acknowledge` | Cookie | Marks a fault alert record as acknowledged (ownership-enforced). |
| `GET` | `/api/v1/telemetry/export.csv?device_mac=...` | Cookie | Streams a downloadable CSV archive (up to 500 records). |
| `POST` | `/api/v1/telemetry` *(alias `/api/telemetry`)* | Device | HTTP fallback ingest endpoint (primary path is MQTT). |

---

## 5. Mosquitto MQTT Topic Contract (Port `1895`)

* **External Broker:** `mqtt.your-domain.com:1895` (TCP, mapped to `motive_mqtt:1883`)
* **Node Identifier:** Factory eFuse STA MAC (`esp_read_mac`), uppercase colon-separated (`20:9B:A9:87:FC:AC`).

| Topic Pattern | QoS | Retain | Direction | Payload |
| :--- | :---: | :---: | :---: | :--- |
| `motive/<MAC>/status` | `1` | `true` | ESP32 → Broker → Backend | `"online"` on connect; broker auto-publishes **LWT** `"offline"` on unexpected power/Wi-Fi loss (~15–22s keepalive). |
| `motive/<MAC>/telemetry` | `0` | `false` | ESP32 → Broker → Backend | JSON Edge AI classification & sensor frame every ~2 seconds. |

### Telemetry JSON Payload (`motive/<MAC>/telemetry`)
```json
{
  "device_id": "20:9B:A9:87:FC:AC",
  "mac_address": "20:9B:A9:87:FC:AC",
  "status": "Normal_Running",
  "confidence": 0.996,
  "speed": 2,
  "health": "NORMAL",
  "health_score": 100,
  "alert": false,
  "alert_message": "Motor operating normally",
  "vib_rms": 1.03,
  "vib_peak": 2.34,
  "current_a": 0.186,
  "power_w": 42.8,
  "temp_c": 29.88,
  "dsp_ms": 4,
  "nn_ms": 1,
  "sample_hz": 84.40,
  "scores": {
    "Normal_Off": 0.000,
    "Normal_Running": 0.996,
    "Fault_Unbalance": 0.002,
    "Fault_Obstruction": 0.002
  }
}
```

---

## 6. Real-Time WebSocket Stream (`/ws/telemetry`)

Requires valid `motive_session` HttpOnly cookie (unauthenticated sockets are rejected with close code `1008`). Messages are strictly scoped to the signed-in user's bound nodes:

1. **Live Telemetry Frame:** `{"type": "telemetry", "payload": { ... }}`
2. **Instant LWT Presence Change:** `{"type": "device_status", "payload": {"mac_address": "...", "is_online": true, "lwt_status": "online", ...}}`
