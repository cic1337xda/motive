# MOTIVE — Topologi Docker, Port & Perkhidmatan (`DOCKER_AND_SERVICES_MY.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English](DOCKER_AND_SERVICES.md)**
* 🇲🇾 **[Bahasa Melayu (Semasa)](DOCKER_AND_SERVICES_MY.md)**

---

Kesemua kontena beroperasi dalam rangkaian jambatan kongsi **`pwn20wnd-network`**, diselaraskan ke Waktu Malaysia (**`TZ=Asia/Kuala_Lumpur`**, **`PGTZ=Asia/Kuala_Lumpur`**), dan dilengkapi putaran log JSON (`max-size: 10m`, `max-file: 3`).

---

## 1. Matriks Kontena & Pemetaan Port

| Nama Kontena | Imej / Binaan | Port Host → Kontena | Pengguna | Storan Kekal | Peranan |
| :--- | :--- | :---: | :---: | :---: | :--- |
| **`motive_frontend`** | `./frontend` (`nginx:alpine`) | **`8861` → `80/tcp`** | nginx | — | UI *Apple Liquid Glass* 3D + proksi balikan `/api/` & `/ws/` |
| **`motive_backend`** | `./backend` (`python:3.11-slim`) | **`8860` → `8000/tcp`** | **`appuser`** (bukan root) | — | FastAPI REST/WebSocket + migrasi Alembic + subscriber MQTT |
| **`motive_mqtt`** | `eclipse-mosquitto:2.0` | **`1895` → `1883/tcp`** | mosquitto | `motive_mqttdata` | Broker MQTT + status kehadiran LWT |
| **`motive_db`** | `postgres:16-alpine` | **`5470` → `5432/tcp`** | postgres | `motive_pgdata` | Pangkalan data PostgreSQL 16 |

---

## 2. Migrasi Pangkalan Data (Alembic)

`motive_backend` menjalankan `alembic upgrade head` secara automatik setiap kali kontena bermula:
* `0001_initial_motive`: Mencipta jadual `users`, `otp_codes`, `devices`, dan `telemetry_records`.
* `0002_add_mac_and_lwt`: Menambah kolum `mac_address` (unik & diindeks), `is_online`, dan `lwt_status` pada jadual `devices`.

---

## 3. Seni Bina Reverse Proxy & DNS (Nginx Proxy Manager + Cloudflare)

| Perkhidmatan | Domain Contoh | Mod Proksi Cloudflare | Sasaran Upstream | Nota |
| :--- | :--- | :---: | :---: | :--- |
| **Web Dashboard** | `https://motive.your-domain.com` | Proxied (Awan Oren) | `motive_frontend:80` | Aktifkan **Websockets Support** & **Force SSL** dalam NPM |
| **Broker MQTT** | `mqtt.your-domain.com:1895` | **DNS Only (Awan Kelabu)** | Host TCP `1895` → `motive_mqtt:1883` | Trafik TCP mentah MQTT tidak melalui proksi HTTP Cloudflare |

---

## 4. Arahan Operasi & Penyelenggaraan

```bash
# Bina semula frontend sahaja selepas kemas kini UI (~2 saat)
docker compose up -d --build frontend

# Pantau log backend FastAPI + MQTT
docker logs -f motive_backend

# Pantau log broker Mosquitto
docker logs -f motive_mqtt

# Semak status kesihatan semua kontena
docker ps --filter "name=motive_"
```
