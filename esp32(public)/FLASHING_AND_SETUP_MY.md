# Panduan Muat Naik Firmware, WiFiManager & Pendaftaran Nod (`FLASHING_AND_SETUP_MY.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English](FLASHING_AND_SETUP.md)**
* 🇲🇾 **[Bahasa Melayu (Semasa)](FLASHING_AND_SETUP_MY.md)**

---

## 1. Perpustakaan Arduino IDE Yang Diperlukan

1. **Pakej Papan (*Board Package*):** `esp32` oleh Espressif Systems (v2.x atau v3.x). Pilih **ESP32 Dev Module** (`240 MHz`, `115200` baud).
2. **Pasang melalui *Arduino Library Manager*:**
   * `WiFiManager` oleh **tzapu**
   * `PubSubClient` oleh **Nick O'Leary**
   * `Adafruit ADXL345` + `Adafruit Unified Sensor`
   * `OneWire` + `DallasTemperature`
3. **Pasang SDK Edge Impulse (`.zip`):**
   * Eksport model anda dari Edge Impulse Studio (**Deployment $\rightarrow$ Arduino Library**, *EON™ Compiler*, `Quantized int8`).
   * Dalam Arduino IDE: **Sketch $\rightarrow$ Include Library $\rightarrow$ Add .ZIP Library...** dan pilih fail `.zip` tersebut (`motive-project-1_inferencing`).

---

## 2. Muat Naik Firmware & Kalibrasi Awal

1. Buka [`MOTIVE_ESP32_Firmware/MOTIVE_ESP32_Firmware.ino`](MOTIVE_ESP32_Firmware/MOTIVE_ESP32_Firmware.ino).
2. Klik **Upload** ke papan ESP32.
3. Buka **Serial Monitor (`115200 baud`)** dan pastikan kipas **OFF selama 2 saat** semasa ESP32 baru hidup bagi kalibrasi asas ADC dan graviti.
4. Salin alamat MAC kilang yang dicetak pada kotak permulaan (cth: `20:9B:A9:87:FC:AC`).

---

## 3. Tetapan Wi-Fi & MQTT Tanpa Hardcode (WiFiManager)

1. Pada boot pertama, ESP32 membuka hotspot Wi-Fi sementara bernama **`MOTIVE-SETUP-XXXX`** (4 aksara terakhir MAC).
2. Sambung menggunakan telefon atau komputer riba; portal tetapan akan terbuka automatik (atau layari `http://192.168.4.1`).
3. Pilih rangkaian **Wi-Fi 2.4 GHz** anda dan masukkan kata laluan.
4. Masukkan **Alamat IP / Host Broker MQTT** (cth: `192.168.1.50` atau `mqtt.your-domain.com`) dan **Port** (`1895`), kemudian tekan **Save**.
5. Tetapan disimpan kekal dalam memori NVS. Untuk tukar Wi-Fi atau pelayan kemudian hari, **tekan dan tahan butang `BOOT` (`GPIO 0`) selama 3 saat semasa menghidupkan ESP32**.

---

## 4. Mendaftar Berbilang Nod ESP32 di Web Dashboard

1. Log masuk ke web dashboard MOTIVE dan buka **Node Settings** (`/settings`).
2. Masukkan alamat MAC ESP32 (`20:9B:A9:87:FC:AC`), nama kipas, lokasi, dan had amaran, lalu tekan **+ Connect & Bind ESP32 Node**.
3. Status nod akan bertukar kepada **`ONLINE · LWT`** sebaik bersambung ke Mosquitto. Ulang untuk kipas ke-2 atau ke-3 dan tukar paparan aktif terus dari bar atas dashboard.
