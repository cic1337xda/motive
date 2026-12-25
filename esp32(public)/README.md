# MOTIVE ESP32 Edge AI Firmware

> On-device Edge Impulse TinyML firmware for ESP32 (240 MHz) with ADXL345, SCT-013-010, DS18B20, WiFiManager captive portal provisioning, and Mosquitto MQTT + LWT telemetry.

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English (Current)](README.md)**
* 🇲🇾 **[Bahasa Melayu](README_MY.md)**

---

## Hardware Architecture Summary

```text
[ADXL345 ±4G @ 100kHz I2C] ──(GPIO 21/22)──┐
[SCT-013-010 + 47k/10uF]   ──(GPIO 34 ADC)─┼──> [ESP32 240 MHz] ──> [Edge Impulse int8 EON (5ms)]
[DS18B20 Async 11-bit]     ──(GPIO 4 1-W)──┘           │
                                                       ▼  WiFiManager + PubSubClient
                                              [MQTT Broker :1895 + LWT Online/Offline]
```

## Bill of Materials (BOM)

| Ref | Component | Specification | Qty |
| :--- | :--- | :--- | :---: |
| `U1` | ESP32 DevKit V1 | Dual-core 240 MHz, Wi-Fi, 12-bit ADC1 | 1 |
| `U2` | ADXL345 (GY-291) | 3-Axis Digital Accelerometer (`±4G`, I2C `0x53`) | 1 |
| `U3` | DS18B20 Module | Waterproof Temperature Probe + `4.7 kΩ` pull-up | 1 |
| `J1` | SCT-013-010 + 3.5mm TRS Jack | 10A/1V Split-Core Current Transformer (10 primary turns) | 1 |
| `R1, R2` | Midpoint Bias Resistors | `47 kΩ`, 1/4W, ±1% Metal Film | 2 |
| `C1` | Bias Decoupling Capacitor | `10 µF` Electrolytic (16V–50V) | 1 |

---

## Detailed Guides
* [`PINOUT_AND_WIRING.md`](PINOUT_AND_WIRING.md) — Pinout tables, bias divider circuit, and EMI/electrical safety notes.
* [`MQTT_SPECIFICATION.md`](MQTT_SPECIFICATION.md) — Factory eFuse MAC topics, LWT contract, JSON payload schema, and jitter-free sampling loop.
* [`FLASHING_AND_SETUP.md`](FLASHING_AND_SETUP.md) — Arduino IDE libraries, Edge Impulse SDK import, WiFiManager provisioning, and node pairing.
