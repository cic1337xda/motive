# MOTIVE — Docker Topology, Ports & Services (`DOCKER_AND_SERVICES.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English (Current)](DOCKER_AND_SERVICES.md)**
* 🇲🇾 **[Bahasa Melayu](DOCKER_AND_SERVICES_MY.md)**

---

All containers operate inside the shared external bridge network **`pwn20wnd-network`**, run synchronized to Malaysia Time (**`TZ=Asia/Kuala_Lumpur`**, **`PGTZ=Asia/Kuala_Lumpur`**), and enforce JSON log rotation (`max-size: 10m`, `max-file: 3`).

---

## 1. Container & Port Allocation Matrix

Verified conflict-free against host `ss -tulpn` on `your-linux-server`:

| Container Name | Image / Build | Host Port → Container Port | User | Persistent Volume | Role |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **`motive_frontend`** | `./frontend` (`nginx:alpine`) | **`8861` → `80/tcp`** | nginx | — | Static Liquid Glass UI + `/api/` & `/ws/` reverse proxy |
| **`motive_backend`** | `./backend` (`python:3.11-slim`) | **`8860` → `8000/tcp`** | **`appuser`** (non-root) | — | FastAPI REST/WebSocket + Alembic migrations + MQTT subscriber |
| **`motive_mqtt`** | `eclipse-mosquitto:2.0` | **`1895` → `1883/tcp`** | mosquitto | `motive_mqttdata` | MQTT Broker + retained LWT presence |
| **`motive_db`** | `postgres:16-alpine` | **`5470` → `5432/tcp`** | postgres | `motive_pgdata` | PostgreSQL 16 relational store |

---

## 2. Database Migrations (Alembic)

`motive_backend` automatically applies schema migrations on startup (`alembic upgrade head && uvicorn app.main:app ...`):
* `0001_initial_motive`: Creates `users`, `otp_codes`, `devices`, and `telemetry_records`.
* `0002_add_mac_and_lwt`: Adds unique indexed `mac_address`, `is_online`, and `lwt_status` columns to `devices` for multi-node MQTT LWT tracking.

---

## 3. Reverse Proxy & DNS Architecture (NPM + Cloudflare)

| Service | Domain | Cloudflare Proxy Mode | Upstream Target | Notes |
| :--- | :--- | :---: | :---: | :--- |
| **Web Dashboard** | `https://motive.your-domain.com` | Proxied (Orange Cloud) | `motive_frontend:80` | Enable **Websockets Support** & **Force SSL** in Nginx Proxy Manager |
| **MQTT Broker** | `mqtt.your-domain.com:1895` | **DNS Only (Grey Cloud)** | Host TCP `1895` → `motive_mqtt:1883` | Raw TCP MQTT cannot pass through Cloudflare HTTP proxy |

---

## 4. Environment Variables (`.env`)

| Variable | Example / Default | Purpose |
| :--- | :--- | :--- |
| `TZ` / `PGTZ` | `Asia/Kuala_Lumpur` | GMT+8 timezone across OS, Python, and PostgreSQL |
| `FRONTEND_PORT` | `8861` | Host HTTP port for `motive_frontend` |
| `APP_PORT` | `8860` | Host API port for `motive_backend` |
| `DB_PORT` | `5470` | Host PostgreSQL port for `motive_db` |
| `MQTT_PORT` | `1895` | Host TCP MQTT port for `motive_mqtt` |
| `DATABASE_URL` | `postgresql+asyncpg://...@motive_db:5432/motive_db` | Async SQLAlchemy connection string |
| `MQTT_BROKER_HOST` | `motive_mqtt` | Internal Docker hostname for Mosquitto |
| `SECRET_KEY` | `<random-64-hex>` | HS256 JWT signing key |
| `COOKIE_SECURE` | `true` (HTTPS prod) / `false` (HTTP local) | Enforces HTTPS-only cookie transmission |
| `RESEND_API_KEY` | `re_...` | Resend transactional email key for OTP |
| `RESEND_FROM_EMAIL` | `motive@mail.your-domain.com` | Verified sender domain |
| `ALLOWED_ORIGINS` | `https://motive.your-domain.com,...` | CORS & CSRF origin allowlist |

---

## 5. Operational Maintenance Commands

```bash
# Rebuild only frontend after UI changes (~2 seconds, zero DB downtime)
docker compose up -d --build frontend

# Tail backend MQTT + API logs
docker logs -f motive_backend

# Inspect live Mosquitto broker logs
docker logs -f motive_mqtt

# Verify container healthchecks
docker ps --filter "name=motive_"
```
