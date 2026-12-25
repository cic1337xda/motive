# Spesifikasi Protokol MQTT & Gelung Firmware ESP32 (`MQTT_SPECIFICATION_MY.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English](MQTT_SPECIFICATION.md)**
* 🇲🇾 **[Bahasa Melayu (Semasa)](MQTT_SPECIFICATION_MY.md)**

---

## 1. Identiti Broker & Klien

* **Pengangkutan:** MQTT v3.1.1 atas TCP (`PubSubClient`, saiz penimbal `1024` bait, *keepalive* `15` saat).
* **Port Lalai:** `1895` (ditetapkan melalui portal WiFiManager dan disimpan dalam NVS `Preferences` ESP32).
* **ID Nod Perkakasan:** Alamat MAC STA kilang dibaca terus dari silikon eFuse ESP32 melalui `esp_read_mac(macBytes, ESP_MAC_WIFI_STA)` (cth: `20:9B:A9:87:FC:AC`), memastikan alamat MAC sah walaupun sebelum radio Wi-Fi bermula.
* **Format Client ID:** `motive-<MAC_TANPA_TITIK_BERTINDIH>` (cth: `motive-209BA987FCAC`).

---

## 2. Topik & Last Will and Testament (LWT)

| Topik | QoS | Retain | Muatan (*Payload*) | Tujuan |
| :--- | :---: | :---: | :--- | :--- |
| `motive/<MAC>/status` | `1` | `true` | `"online"` / `"offline"` | Status kehadiran; Mosquitto auto-hantar LWT `"offline"` dalam ~15–22 saat jika bekalan kuasa atau Wi-Fi terputus |
| `motive/<MAC>/telemetry` | `0` | `false` | JSON (~480 bait) | Dihantar selepas setiap tetingkap persampelan 2 saat & inferens Edge AI 5 ms |

---

## 3. Skema Muatan Telemetri JSON

```json
{
  "device_id": "20:9B:A9:87:FC:AC",
  "mac_address": "20:9B:A9:87:FC:AC",
  "status": "Normal_Running",
  "confidence": 0.9960,
  "speed": 2,
  "health": "NORMAL",
  "health_score": 100,
  "alert": false,
  "alert_message": "Motor operating normally",
  "vib_rms": 1.030,
  "vib_peak": 2.340,
  "current_a": 0.186,
  "power_w": 42.80,
  "temp_c": 29.88,
  "dsp_ms": 4,
  "nn_ms": 1,
  "sample_hz": 84.40,
  "scores": {
    "Normal_Off": 0.0000,
    "Normal_Running": 0.9960,
    "Fault_Unbalance": 0.0020,
    "Fault_Obstruction": 0.0020
  }
}
```

---

## 4. Gelung Persampelan Tanpa Jitter & Kalis Luar Talian

1. **Kutipan Tetingkap (`168` sampel @ `11,848 µs` = `84.40 Hz`):** Hanya mengutip bacaan arus AC (36 sampel *oversampled*) + getaran ADXL345 ditapis EMI (`< 45 m/s²`). Tiada panggilan Wi-Fi, MQTT, atau OneWire di dalam tetingkap 2 saat ini.
2. **Bacaan Suhu Tak Menyekat:** Membaca DS18B20 (`11-bit`) dan memulakan penukaran seterusnya di antara tetingkap.
3. **Inferens Edge AI Atas Cip (`5 ms`):** Menjalankan `run_classifier()` sepenuhnya di atas ESP32 (`4 ms` DSP FFT/Flatten + `1 ms` NN `Quantized int8`).
4. **Pasca-Pemprosesan:** Menjalankan penapis *coast-down* arus sifar (`I < 0.025 A` & `Vib < 0.45 m/s²`), anggaran kelajuan (`0/1/2/3`), pengesahan kerosakan 2 tetingkap berturut-turut, dan kiraan Indeks Kesihatan Motor (`0–100%`).
5. **Hantaran MQTT Tak Menyekat:** Menghantar JSON jika bersambung; mencuba sambung semula setiap `5000 ms` menggunakan `millis()` tanpa menyekat pengesanan AI luar talian.
