# MOTIVE — Edge AI Motor Predictive Maintenance Platform

> Containerized FastAPI backend, PostgreSQL 16 database, Eclipse Mosquitto MQTT broker (with LWT), Apple Liquid Glass Nginx frontend with reactive Three.js 3D digital twin, and on-device ESP32 Edge Impulse TinyML firmware.

## Language Options / Pilihan Bahasa
* **[English (Current)](README.md)**
* **[Bahasa Melayu](README_MY.md)**

---

## System Highlights

* **On-Device Edge AI (TinyML):** Quantized `int8` EON™ Compiler neural network (`motive-project-1`) running directly on ESP32 (240 MHz) at **84.4 Hz** (`168` samples × `4` axes per 2-second window). Real-hardware inference executes in **5 ms** (`4 ms` DSP FFT + `1 ms` NN) using only **2.7 KB RAM** and **18.0 KB Flash** with **100.00% unseen test accuracy**.
* **Multi-Sensor Fusion:**
  * **ADXL345** 3-axis accelerometer (`GPIO 21/22`, 100 kHz EMI-filtered I2C, `< 45 m/s²` sanity filter) → **Spectral Analysis (FFT 128)**.
  * **SCT-013-010** AC current transformer (`GPIO 34` ADC1, 10 primary turns, `47 kΩ` midpoint divider + `10 µF` capacitor) → **Flatten (scale 10×)**.
  * **DS18B20** motor housing temperature probe (`GPIO 4` OneWire async) → live telemetry & decoupled overheat guard (`>= 45°C` Warning, `>= 55°C` Critical).
* **Zero-Hardcode Provisioning & Multi-Node Fleet:** **WiFiManager (tzapu)** captive portal (`MOTIVE-SETUP-XXXX`) stores Wi-Fi and MQTT broker (`mqtt.your-domain.com:1895`) in ESP32 NVS. Operators bind multiple ESP32 nodes by factory eFuse MAC address (`AA:BB:CC:DD:EE:FF`) with instant **MQTT Last Will & Testament (LWT)** Online/Offline detection.
* **Reactive 3D Digital Twin & Failure Prognostics:** Full-viewport Three.js 3D desk fan that physically vibrates, wobbles, displays rear intake blockage cloth, shifts whole-page atmospheric color, and tracks **Motor Health Index (0–100%)**, **Sudden-Death Risk**, and **Fault Frequency**.

---

## Tech Stack

* **Edge Firmware:** Arduino C++ (ESP32 240 MHz), Edge Impulse SDK (`motive-project-1_inferencing.h`), `WiFiManager`, `PubSubClient` (MQTT + LWT), `Adafruit_ADXL345_U`, `DallasTemperature`
* **Backend:** FastAPI 0.115, SQLAlchemy 2.0 (asyncpg), Alembic, PyJWT, Bcrypt, Paho-MQTT 2.1, Resend Email OTP (`motive@mail.your-domain.com`)
* **Database:** PostgreSQL 16 (`Asia/Kuala_Lumpur` / GMT+8 synchronized)
* **Messaging:** Eclipse Mosquitto 2.0 (`1895:1883`) + owner-scoped FastAPI WebSocket bridge (`/ws/telemetry`)
* **Frontend:** Vanilla HTML5, Radix Precision + Apple Liquid Glass CSS3, ES6 JavaScript, Three.js WebGL, Chart.js 4

---

## Quick Deployment Commands

```bash
# 1. Create shared external Docker network if missing
docker network inspect pwn20wnd-network >/dev/null 2>&1 || docker network create pwn20wnd-network

# 2. Configure environment variables
cp .env.example .env
# Edit .env with PostgreSQL password, JWT secret, and Resend API key

# 3. Build and start all 4 containers
docker compose up -d --build

# 4. Verify backend, PostgreSQL, and MQTT health
curl http://localhost:8861/api/v1/health
```

---

## Subsystem Documentation

* [`API_DOCUMENTATION.md`](API_DOCUMENTATION.md) — Complete REST API, MQTT topic contracts (telemetry + LWT), and WebSocket event schemas.
* [`DOCKER_AND_SERVICES.md`](DOCKER_AND_SERVICES.md) — Container topology, free port allocation (`8861`, `8860`, `1895`, `5470`), log rotation, NPM/Cloudflare proxy rules, and `.env` reference.
* [`SECURITY_AND_ARCHITECTURE.md`](SECURITY_AND_ARCHITECTURE.md) — `DEVELOPMENT.md` security mandates, Resend OTP authentication, Edge Impulse TinyML pipeline, and Motor Health Score / Sudden-Death prognostic formulas.
