<p align="center">
  <img src="logo.svg" width="120" height="120" alt="Logo MOTIVE" />
</p>

<h1 align="center">MOTIVE</h1>

<p align="center">
  <b>Platform Penyelenggaraan Ramalan Edge AI ESP32 &amp; Diagnostik Motor 3D Reaktif</b>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/MCU-ESP32%20240MHz-blue?style=flat-square" alt="ESP32" />
  <img src="https://img.shields.io/badge/Edge%20AI-Edge%20Impulse%20int8%20EON-0A84FF?style=flat-square" alt="Edge Impulse" />
  <img src="https://img.shields.io/badge/Sensor-ADXL345%20%2B%20SCT--013%20%2B%20DS18B20-34C759?style=flat-square" alt="Multi-Sensor Fusion" />
  <img src="https://img.shields.io/badge/Backend-FastAPI%20%2B%20PostgreSQL%2016-009688?style=flat-square" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Protokol-Mosquitto%20MQTT%20%2B%20LWT%20%2B%20WS-660066?style=flat-square" alt="MQTT" />
  <img src="https://img.shields.io/badge/Deploy-Docker%20Compose-2496ED?style=flat-square" alt="Docker" />
</p>

> **MOTIVE** (*Motor Intelligent Vibration &amp; Electrical Diagnostics*) ialah platform IoT Industri dan TinyML penyelenggaraan ramalan lengkap yang menjalankan pengelasan kerosakan spektrum FFT secara terus di atas mikropengawal **ESP32** (**5 ms** jumlah latensi, **2.7 KB** RAM, **100% ketepatan data ujian baharu**) untuk mengesan awal **Bilah Tidak Seimbang**, **Aliran Udara Tersumbat**, dan **Suhu Lampau** sebelum kegagalan motor mengejut, dipaparkan melalui **Kembar Digital 3D Three.js** yang reaktif.

---

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English Documentation](README.md)**
* 🇲🇾 **[Dokumentasi Bahasa Melayu (Semasa)](README_MY.md)**

---

## 🏗️ Seni Bina Sistem Aras Tinggi

```text
+--------------------------------------+      MQTT (motive/<MAC>/telemetry)      +-----------------------------+
|        Nod Edge AI ESP32             | ======================================> |  Broker Eclipse Mosquitto   |
|  - ADXL345 3-Paksi (I2C 100kHz:21/22)|                                         |  Port TCP: 1895 -> 1883     |
|  - SCT-013-010 Arus AC (GPIO 34)     |      LWT (motive/<MAC>/status)          |  Status Online / Offline    |
|  - DS18B20 Suhu Motor (GPIO 4)       | ======================================> +--------------+--------------+
|  - Edge Impulse int8 EON (5 ms)      |                                                        |
|  - Portal WiFiManager (tzapu)        |                                          Subscriber    |
+--------------------------------------+                                          Paho-MQTT     v
                                                                                 +-----------------------------+
+--------------------------------------+      WebSocket (/ws/telemetry)          |   Enjin Backend FastAPI     |
|    Dashboard Web 3D Reaktif          | <====================================== |  - JWT HttpOnly + Lockout   |
|  - Kipas 3D Three.js 100vh           |                                         |  - Rate Limit + CSRF Guard  |
|  - Tema Warna Adaptif Ikut Kerosakan | <-------------------------------------> |  - Pengikatan MAC Multi-Nod |
|  - Indeks Kesihatan Motor (0-100%)   |          REST API (/api/v1/*)           |  - PostgreSQL 16 + Alembic  |
|  - Graf Penurunan & Log Amaran       |                                         +--------------+--------------+
+--------------------------------------+                                                        |
                                                                                   API Resend   v
                                                                                 +-----------------------------+
                                                                                 |  OTP Emel (6-Digit / 10m)   |
                                                                                 +-----------------------------+
```

---

## 🔌 Litar Perkakasan & Rajah Skematik

<p align="center">
  <img src="Schematic_Motive_2026-12-23.png" width="860" alt="Rajah Skematik Litar MOTIVE" />
</p>

* 📄 **Muat Turun PDF Skematik Boleh Cetak:** [`Schematic_Motive_2026-12-23.pdf`](Schematic_Motive_2026-12-23.pdf)
* 📄 **Panduan Pendawaian & Pinout Terperinci:** [`esp32(public)/PINOUT_AND_WIRING_MY.md`](<esp32(public)/PINOUT_AND_WIRING_MY.md>)

---

## 📌 Jadual Pinout Perkakasan

| Pin ESP32 | Komponen Disambung | Isyarat / Bas | Spesifikasi Teknikal |
| :--- | :--- | :--- | :--- |
| **GPIO 34** | SCT-013-010 (Tip Jack 3.5mm) | Input Analog (`ADC1_CH6`) | 12-bit (`0–4095`), `ADC_11db`, 10 lilitan wayar, bias `47 kΩ / 47 kΩ` + `10 µF` (`~1.65 V`) |
| **GPIO 21** | ADXL345 (`SDA`) | Bas I2C (`Wire`) | Logik 3.3V, kelajuan `100 kHz` kalis EMI, alamat `0x53` |
| **GPIO 22** | ADXL345 (`SCL`) | Bas I2C (`Wire`) | Julat `±4G`, kadar `400 Hz`, penapis EMI `< 45 m/s²` |
| **GPIO 4** | DS18B20 (`DQ / DAT`) | Bas 1-Wire | 11-bit (`0.125°C`), bacaan tidak menyekat, pull-up `4.7 kΩ` |
| **GPIO 0** | Butang `BOOT` Terbina | Input Digital (`INPUT_PULLUP`) | Tahan 3 saat masa boot untuk reset tetapan WiFiManager & MQTT |
| **3V3** | ADXL345, DS18B20 &amp; `R2 (47 kΩ)` | Rel Kuasa 3.3V | Rel kuasa sensor 3.3V terkawal |
| **GND** | Semua Sensor, `R1 (47 kΩ)`, `C1 (10 µF)` | Ground Rujukan | Ground bersama (*Common GND*) |

---

## ✨ Ciri Utama & Sorotan Algoritma

* **TinyML 2-Blok Atas Cip (`motive-project-1`):**
  * **Spectral Analysis (FFT 128-titik)** pada getaran 3-paksi (`accX, accY, accZ`) untuk mengekstrak frekuensi harmonik ketidakseimbangan bilah.
  * **Flatten (skala `10×`)** pada `currentRms` untuk mengekalkan paras beban arus DC antara operasi normal dan aliran udara tersumbat.
  * **Pengasingan Suhu (*Thermal Guard*):** `tempC` diasingkan daripada model AI 2 saat bagi mengelakkan *overfitting* suhu bilik dan berfungsi sebagai perlindungan *overheat* (`>= 45°C` Amaran, `>= 55°C` Kritikal).
  * **Prestasi Sebenar Disahkan:** Ketepatan **100.00%** ke atas 9 klip ujian berstrata baharu (`Quantized int8` EON™), berjalan dalam **5 ms** (`4 ms` DSP + `1 ms` NN) menggunakan **2.7 KB RAM** dan **18.0 KB Flash**.
* **Tetapan Tanpa Hardcode & Berbilang Nod MAC:** Menggunakan portal **WiFiManager (tzapu)** (`MOTIVE-SETUP-XXXX`) dengan simpanan NVS dan alamat MAC kilang eFuse (`esp_read_mac`) bersama pengesanan **MQTT LWT** Online/Offline secara automatik.
* **Kembar Digital 3D Reaktif & Prognostik *Sudden-Death*:** Kipas 3D Three.js skrin penuh menganimasikan Speed 1–3, gegaran aci + gelombang kejutan merah (`Fault_Unbalance`), kain halangan intake + aliran udara ambar (`Fault_Obstruction`), serta teras panas (`Overheat`), digandingkan dengan **Indeks Kesihatan Motor (0–100%)**, **Graf Penurunan Kesihatan**, dan **Kekerapan Kerosakan**.
* **Keselamatan Tahap Produksi:** Cookie JWT `HttpOnly`, pengesahan OTP 6-digit emel Resend & tetapan semula kata laluan, *hashing* Bcrypt, had kadar IP (*rate limiting*), kunci akaun 15 minit selepas 5 cubaan gagal, perlindungan CSRF, pengesahan pemilikan anti-BOLA/IDOR, dan kontena Docker bukan root.

---

## 📁 Struktur Repositori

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

## 🚀 Panduan Mula Pantas

### 1. Jalankan Tindanan Docker
```bash
# Pastikan rangkaian Docker kongsi wujud
docker network inspect pwn20wnd-network >/dev/null 2>&1 || docker network create pwn20wnd-network

# Sediakan fail pemboleh ubah persekitaran
cd motive
cp .env.example .env
# Kemas kini .env dengan kata laluan PostgreSQL, kunci JWT, dan API key Resend

# Bina dan jalankan kesemua 4 kontena (db, mqtt, backend, frontend)
docker compose up -d --build
```

### 2. Muat Naik Firmware ESP32 & Tetapan WiFiManager
1. Pasang perpustakaan yang diperlukan dalam Arduino IDE (`motive-project-1_inferencing`, `WiFiManager` oleh tzapu, `PubSubClient`, `Adafruit ADXL345`, `OneWire`, `DallasTemperature`).
2. Muat naik [`esp32(public)/MOTIVE_ESP32_Firmware/MOTIVE_ESP32_Firmware.ino`](<esp32(public)/MOTIVE_ESP32_Firmware/MOTIVE_ESP32_Firmware.ino>). Pastikan kipas **OFF** selama 2 saat semasa kalibrasi awal boot.
3. Sambung ke hotspot **`MOTIVE-SETUP-XXXX`**, pilih Wi-Fi dan masukkan alamat IP/domain broker MQTT serta port **`1895`**. Panduan penuh: [`esp32(public)/FLASHING_AND_SETUP_MY.md`](<esp32(public)/FLASHING_AND_SETUP_MY.md>).

### 3. Akses Dashboard & Daftar Nod Anda
1. Buka `http://localhost:8861/login` dan daftar akaun melalui OTP Emel 6-digit.
2. Pergi ke **Node Settings** (`/settings`) dan masukkan alamat MAC kilang ESP32 yang dipaparkan di Serial Monitor / portal WiFiManager.
3. Kembali ke **Live 3D Studio** (`/`) untuk memantau kipas 3D masa nyata, probabiliti AI, Indeks Kesihatan Motor, dan graf trend penurunan.

---

## 📜 Lesen
* Dibangunkan untuk **Tujuan Pendidikan Sahaja** (*Educational Purposes Only*).
