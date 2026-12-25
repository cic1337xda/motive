# ESP32 MQTT Protocol & Firmware State Machine (`MQTT_SPECIFICATION.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English (Current)](MQTT_SPECIFICATION.md)**
* 🇲🇾 **[Bahasa Melayu](MQTT_SPECIFICATION_MY.md)**

---

## 1. Broker & Client Identity

* **Transport:** Standard MQTT v3.1.1 over TCP (`PubSubClient`, buffer size `1024` bytes, keepalive `15` s).
* **Default Port:** `1895` (configured via WiFiManager captive portal and persisted in ESP32 NVS `Preferences`).
* **Hardware Node ID:** Factory STA MAC read directly from ESP32 eFuse via `esp_read_mac(macBytes, ESP_MAC_WIFI_STA)` (e.g., `20:9B:A9:87:FC:AC`), ensuring reliable non-zero MAC identification before Wi-Fi radio start.
* **Client ID Format:** `motive-<MAC_NO_COLONS>` (e.g., `motive-209BA987FCAC`).

---

## 2. Topics & Last Will and Testament (LWT)

| Topic | QoS | Retain | Payload | Purpose |
| :--- | :---: | :---: | :--- | :--- |
| `motive/<MAC>/status` | `1` | `true` | `"online"` / `"offline"` | Retained presence; Mosquitto auto-publishes LWT `"offline"` ~15–22 s after unexpected disconnect or power loss |
| `motive/<MAC>/telemetry` | `0` | `false` | JSON (~480 bytes) | Emitted after every 2-second sampling & 5 ms Edge AI inference cycle |

---

## 3. Telemetry Payload Schema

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

## 4. Jitter-Free Sampling & Offline-Resilient Execution Loop

1. **Window Capture (`168` samples @ `11,848 µs` = `84.40 Hz`):** Exclusively samples 36-point oversampled AC current RMS + EMI-filtered ADXL345 (`< 45 m/s²`). Zero Wi-Fi, MQTT, or OneWire calls occur inside the 2-second sampling window.
2. **Async Temperature Read:** Reads DS18B20 (`11-bit`) and triggers next conversion between windows.
3. **On-Device Edge AI Inference (`5 ms`):** Executes `run_classifier()` completely offline on ESP32 (`4 ms` FFT/Flatten DSP + `1 ms` Quantized `int8` NN).
4. **Post-Processing:** Applies zero-current coast-down guard (`I < 0.025 A` & `Vib < 0.45 m/s²`), speed estimation (`0/1/2/3`), 2-window fault confirmation debounce, and composite `0–100%` Health Score.
5. **Non-Blocking MQTT Publish:** Publishes JSON if connected; retries every `5000 ms` via `millis()` without blocking offline Edge AI diagnostics.
