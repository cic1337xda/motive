<p align="center">
  <img src="logo.svg" width="120" height="120" alt="MOTIVE Logo" />
</p>

<h1 align="center">MOTIVE</h1>

<p align="center">
  <b>On-Device ESP32 Edge AI Predictive Maintenance &amp; Reactive 3D Motor Diagnostics Platform</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/MCU-ESP32%20240MHz-blue?style=flat-square" alt="ESP32" />
  <img src="https://img.shields.io/badge/Edge%20AI-Edge%20Impulse%20int8%20EON-0A84FF?style=flat-square" alt="Edge Impulse" />
  <img src="https://img.shields.io/badge/Sensors-ADXL345%20%2B%20SCT--013%20%2B%20DS18B20-34C759?style=flat-square" alt="Multi-Sensor Fusion" />
  <img src="https://img.shields.io/badge/Backend-FastAPI%20%2B%20PostgreSQL%2016-009688?style=flat-square" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Transport-Mosquitto%20MQTT%20%2B%20LWT%20%2B%20WS-660066?style=flat-square" alt="MQTT" />
  <img src="https://img.shields.io/badge/Deploy-Docker%20Compose-2496ED?style=flat-square" alt="Docker" />
</p>

> **MOTIVE** (*Motor Intelligent Vibration &amp; Electrical Diagnostics*) is an end-to-end Industrial IoT and TinyML predictive maintenance platform that runs real-time spectral FFT fault classification directly on an **ESP32** microcontroller (**5 ms** total latency, **2.7 KB** RAM, **100% unseen test accuracy**) to detect early **Blade Unbalance**, **Airflow Obstruction**, and **Thermal Overheat** before catastrophic motor failure, visualized through a reactive **Three.js 3D Digital Twin** dashboard.

---

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English Documentation (Current)](README.md)**
* 🇲🇾 **[Dokumentasi Bahasa Melayu](README_MY.md)**

---

## 🏗️ High-Level System Architecture

```text
+--------------------------------------+      MQTT (motive/<MAC>/telemetry)      +-----------------------------+
|        ESP32 Edge AI Node            | ======================================> |  Eclipse Mosquitto Broker   |
|  - ADXL345 3-Axis (I2C 100kHz: 21/22)|                                         |  TCP Port: 1895 -> 1883     |
|  - SCT-013-010 AC Clamp (GPIO 34)    |      LWT (motive/<MAC>/status)          |  Retained Online / Offline  |
|  - DS18B20 Temp Probe (GPIO 4)       | ======================================> +--------------+--------------+
|  - Edge Impulse int8 EON (5 ms)      |                                                        |
|  - WiFiManager Captive Portal        |                                          Paho-MQTT     |
+--------------------------------------+                                          Subscriber    v
                                                                                 +-----------------------------+
+--------------------------------------+      WebSocket (/ws/telemetry)          |   FastAPI Backend Engine    |
|    Reactive 3D Web Dashboard         | <====================================== |  - JWT HttpOnly + Lockout   |
|  - 100vh Three.js 3D Fan Twin        |                                         |  - Rate Limit + CSRF Guard  |
|  - Adaptive Fault Page Themes        | <-------------------------------------> |  - Multi-Node MAC Binding   |
|  - Motor Health Index (0-100%)       |          REST API (/api/v1/*)           |  - PostgreSQL 16 + Alembic  |
|  - Degradation Trend & Alert Logs    |                                         +--------------+--------------+
+--------------------------------------+                                                        |
                                                                                   Resend API   v
                                                                                 +-----------------------------+
                                                                                 |  Email OTP (6-Digit / 10m)  |
                                                                                 +-----------------------------+
```

---

## 🔌 Hardware Circuit & Wiring Schematic

<p align="center">
  <img src="Schematic_Motive_2026-12-23.png" width="860" alt="MOTIVE Hardware Circuit Schematic" />
</p>

* 📄 **Download Printable Schematic PDF:** [`Schematic_Motive_2026-12-23.pdf`](Schematic_Motive_2026-12-23.pdf)
* 📄 **Detailed Wiring & Pinout Guide:** [`esp32(public)/PINOUT_AND_WIRING.md`](<esp32(public)/PINOUT_AND_WIRING.md>)

---

## 📌 Hardware Pinout Table

| ESP32 Pin | Connected Component | Signal / Bus | Technical Specifications |
| :--- | :--- | :--- | :--- |
| **GPIO 34** | SCT-013-010 (3.5mm TRS Tip) | Analog Input (`ADC1_CH6`) | 12-bit (`0–4095`), `ADC_11db`, 10 primary turns, `47 kΩ / 47 kΩ` + `10 µF` bias (`~1.65 V`) |
| **GPIO 21** | ADXL345 (`SDA`) | I2C Bus (`Wire`) | 3.3V logic, `100 kHz` EMI-resistant clock, Addr `0x53` |
| **GPIO 22** | ADXL345 (`SCL`) | I2C Bus (`Wire`) | `±4G` range, `400 Hz` ODR, `< 45 m/s²` EMI sanity filter |
| **GPIO 4** | DS18B20 (`DQ / DAT`) | 1-Wire Bus | 11-bit (`0.125°C`), async non-blocking reads, `4.7 kΩ` pull-up |
| **GPIO 0** | Onboard `BOOT` Button | Digital Input (`INPUT_PULLUP`) | Hold 3 s on boot to reset saved WiFiManager & MQTT settings |
| **3V3** | ADXL345, DS18B20 &amp; `R2 (47 kΩ)` | Regulated 3.3V Rail | Shared low-noise 3.3V sensor rail |
| **GND** | All Sensors, `R1 (47 kΩ)`, `C1 (10 µF)` | Reference Ground | Common ground plane |

---

## ✨ Key Features & Algorithmic Highlights

* **On-Device Dual-Block TinyML (`motive-project-1`):**
  * **Spectral Analysis (128-pt FFT)** on 3-axis dynamic vibration (`accX, accY, accZ`) isolates harmonic unbalance peaks.
  * **Flatten (`10×` scale)** on `currentRms` preserves DC load envelope separation between healthy high speed and obstructed airflow.
  * **Decoupled Thermal Guard:** `tempC` is excluded from the 2-second neural classifier to eliminate ambient temperature overfitting and handled via deterministic overheat thresholds (`>= 45°C` Warning, `>= 55°C` Critical).
  * **Verified Real-Hardware Performance:** **100.00%** accuracy across 9 unseen stratified test clips (`Quantized int8` EON™), executing in **5 ms** (`4 ms` DSP + `1 ms` NN) using **2.7 KB RAM** and **18.0 KB Flash**.
* **Zero-Hardcode Provisioning & Multi-Node MAC Fleet:** Uses **WiFiManager (tzapu)** captive portal (`MOTIVE-SETUP-XXXX`) with NVS persistence and hardware eFuse MAC addressing (`esp_read_mac`) with automatic **MQTT LWT** Online/Offline detection.
* **Reactive 3D Digital Twin & Sudden-Death Prognostics:** Full-viewport Three.js 3D fan dynamically animates Speed 1–3, eccentric shaft wobble + crimson shockwaves (`Fault_Unbalance`), rear cloth intake blockage + turbulent amber airflow (`Fault_Obstruction`), and thermal stator glow (`Overheat`), paired with a **0–100% Motor Health Index**, **Degradation Trend Chart**, and **Fault Frequency** analytics.
* **Production Security Baseline:** `HttpOnly` JWT cookies, Resend 6-digit Email OTP verification & password reset, Bcrypt hashing, IP rate limiting, 5-strike 15-minute lockout, CSRF validation, owner-scoped BOLA/IDOR checks, and non-root Docker execution.

---

## 📁 Repository Structure

```text
.
├── .gitignore
├── README.md
├── README_MY.md
├── logo.svg
├── favicon.svg
├── favicon.ico
├── Schematic_Motive_2026-12-23.png
├── Schematic_Motive_2026-12-23.pdf
├── esp32(public)/
│   ├── README.md
│   ├── README_MY.md
│   ├── PINOUT_AND_WIRING.md
│   ├── PINOUT_AND_WIRING_MY.md
│   ├── MQTT_SPECIFICATION.md
│   ├── MQTT_SPECIFICATION_MY.md
│   ├── FLASHING_AND_SETUP.md
│   ├── FLASHING_AND_SETUP_MY.md
│   └── MOTIVE_ESP32_Firmware/
│       └── MOTIVE_ESP32_Firmware.ino
└── motive/
    ├── .env.example
    ├── docker-compose.yml
    ├── README.md
    ├── README_MY.md
    ├── API_DOCUMENTATION.md
    ├── API_DOCUMENTATION_MY.md
    ├── DOCKER_AND_SERVICES.md
    ├── DOCKER_AND_SERVICES_MY.md
    ├── SECURITY_AND_ARCHITECTURE.md
    ├── SECURITY_AND_ARCHITECTURE_MY.md
    ├── mosquitto/
    │   └── config/
    │       └── mosquitto.conf
    ├── backend/
    │   ├── Dockerfile
    │   ├── requirements.txt
    │   ├── alembic.ini
    │   ├── alembic/
    │   └── app/
    │       ├── main.py
    │       ├── core/
    │       ├── models/
    │       ├── schemas/
    │       ├── services/
    │       └── api/v1/
    └── frontend/
        ├── Dockerfile
        ├── nginx.conf
        ├── index.html
        ├── login.html
        ├── history.html
        ├── settings.html
        ├── privacy.html
        ├── 404.html
        ├── logo.svg
        ├── favicon.svg
        ├── favicon.ico
        ├── robots.txt
        ├── sitemap.xml
        ├── llms.txt
        ├── css/style.css
        └── js/
            ├── common.js
            ├── fan3d.js
            ├── login.js
            └── dashboard.js
```

---

## 🚀 Quick Start Guide

### 1. Deploy the Docker Stack
```bash
# Ensure shared external Docker network exists
docker network inspect pwn20wnd-network >/dev/null 2>&1 || docker network create pwn20wnd-network

# Configure environment variables
cd motive
cp .env.example .env
# Edit .env with PostgreSQL password, JWT secret, and Resend API key

# Build and start all 4 containers (db, mqtt, backend, frontend)
docker compose up -d --build
```

### 2. Flash ESP32 Firmware & Provision via WiFiManager
1. Install required libraries in Arduino IDE (`motive-project-1_inferencing`, `WiFiManager` by tzapu, `PubSubClient`, `Adafruit ADXL345`, `OneWire`, `DallasTemperature`).
2. Flash [`esp32(public)/MOTIVE_ESP32_Firmware/MOTIVE_ESP32_Firmware.ino`](<esp32(public)/MOTIVE_ESP32_Firmware/MOTIVE_ESP32_Firmware.ino>). Keep the fan **OFF** for 2 seconds during boot baseline calibration.
3. Connect to the **`MOTIVE-SETUP-XXXX`** Wi-Fi portal, select your Wi-Fi network, and enter your MQTT broker IP/domain and port **`1895`**. Full guide: [`esp32(public)/FLASHING_AND_SETUP.md`](<esp32(public)/FLASHING_AND_SETUP.md>).

### 3. Access the Dashboard & Bind Your Node
1. Open `http://localhost:8861/login` and register your account via 6-digit Email OTP.
2. Navigate to **Node Settings** (`/settings`) and enter the ESP32 factory MAC address printed on Serial Monitor / WiFiManager portal.
3. Return to **Live 3D Studio** (`/`) to monitor real-time 3D fan state, AI probabilities, Motor Health Index, and prognostic trends.

---

## 📜 License
* Developed for **Educational Purposes Only**.
