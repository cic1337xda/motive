# MOTIVE — Platform Penyelenggaraan Ramalan Motor Berasaskan Edge AI

> Sistem kontena Docker lengkap terdiri daripada backend FastAPI, pangkalan data PostgreSQL 16, broker MQTT Eclipse Mosquitto (dengan LWT), frontend Nginx *Apple Liquid Glass* bersama kembar digital 3D Three.js reaktif, serta firmware TinyML Edge Impulse atas ESP32.

## Pilihan Bahasa / Language Options
* **[English](README.md)**
* **[Bahasa Melayu (Semasa)](README_MY.md)**

---

## Kelebihan Utama Sistem

* **Edge AI Terus Atas Cip (TinyML):** Model rangkaian neural `Quantized int8` dengan *EON™ Compiler* (`motive-project-1`) berjalan secara langsung di atas mikropengawal ESP32 (240 MHz) pada kadar **84.4 Hz** (`168` sampel × `4` paksi setiap tetingkap 2 saat). Masa inferens sebenar atas perkakasan cuma **5 ms** (`4 ms` DSP FFT + `1 ms` NN), menggunakan hanya **2.7 KB RAM** dan **18.0 KB Flash** dengan **100.00% ketepatan ujian data baharu**.
* **Gabungan 3 Sensor (*Multi-Sensor Fusion*):**
  * **ADXL345** sensor getaran 3-paksi (`GPIO 21/22`, I2C 100 kHz kalis EMI, penapis fizikal `< 45 m/s²`) → blok **Spectral Analysis (FFT 128)**.
  * **SCT-013-010** sensor arus AC (`GPIO 34` ADC1, 10 lilitan wayar, pembahagi voltan `47 kΩ` + kapasitor `10 µF`) → blok **Flatten (skala 10×)**.
  * **DS18B20** sensor suhu perumah motor (`GPIO 4` OneWire tidak menyekat) → telemetri live & perlindungan *overheat* berasingan (`>= 45°C` Amaran, `>= 55°C` Kritikal).
* **Tanpa Hardcode Wi-Fi & Sokongan Berbilang Nod:** Menggunakan **WiFiManager (tzapu)** (*portal AP `MOTIVE-SETUP-XXXX`*) untuk tetapan Wi-Fi dan broker MQTT (`mqtt.your-domain.com:1895`) yang disimpan dalam memori NVS ESP32. Pengguna boleh mendaftar berbilang nod ESP32 melalui **MAC Address kilang eFuse** lengkap dengan pengesanan **Online/Offline MQTT LWT** masa nyata.
* **Kembar Digital 3D Reaktif & Prognostik *Sudden-Death*:** Kipas 3D skrin penuh Three.js yang berubah animasi secara fizikal (putaran Speed 1–3, gegaran & gelang kejutan merah semasa *Unbalance*, kain halangan & pusaran ambar semasa *Obstruction*) bersama **Indeks Kesihatan Motor (0–100%)**, **Risiko Kerosakan Mengejut**, dan **Kekerapan Kerosakan**.

---

## Tindanan Teknologi (*Tech Stack*)

* **Firmware ESP32:** Arduino C++ (ESP32 240 MHz), Edge Impulse SDK (`motive-project-1_inferencing.h`), `WiFiManager`, `PubSubClient` (MQTT + LWT), `Adafruit_ADXL345_U`, `DallasTemperature`
* **Backend:** FastAPI 0.115, SQLAlchemy 2.0 (asyncpg), Alembic, PyJWT, Bcrypt, Paho-MQTT 2.1, Resend Email OTP (`motive@mail.your-domain.com`)
* **Pangkalan Data:** PostgreSQL 16 (diselaraskan ke zon masa `Asia/Kuala_Lumpur` / GMT+8)
* **Pemesejan Masa Nyata:** Eclipse Mosquitto 2.0 (`1895:1883`) + jambatan WebSocket FastAPI (`/ws/telemetry`)
* **Frontend:** HTML5, CSS3 (*Radix Precision* + *Apple Liquid Glass*), ES6 JavaScript, Three.js WebGL, Chart.js 4

---

## Arahan Pemasangan Pantas (Docker)

```bash
# 1. Cipta rangkaian Docker kongsi jika belum wujud
docker network inspect pwn20wnd-network >/dev/null 2>&1 || docker network create pwn20wnd-network

# 2. Salin & tetapkan pemboleh ubah persekitaran
cp .env.example .env

# 3. Bina dan jalankan kesemua 4 kontena
docker compose up -d --build

# 4. Sahkan kesihatan backend, PostgreSQL, dan MQTT
curl http://localhost:8861/api/v1/health
```

---

## Dokumentasi Subsistem

* [`API_DOCUMENTATION.md`](API_DOCUMENTATION.md) — Rujukan lengkap REST API, topik MQTT (telemetri & LWT), dan strim WebSocket.
* [`DOCKER_AND_SERVICES.md`](DOCKER_AND_SERVICES.md) — Topologi kontena, pemetaan port (`8861`, `8860`, `1895`, `5470`), log rotation, tetapan NPM/Cloudflare, dan matriks `.env`.
* [`SECURITY_AND_ARCHITECTURE.md`](SECURITY_AND_ARCHITECTURE.md) — Kawalan keselamatan SOP `DEVELOPMENT.md`, aliran OTP Resend, saluran paip TinyML Edge Impulse, dan formula Indeks Kesihatan Motor.
