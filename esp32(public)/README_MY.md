# Firmware Edge AI ESP32 MOTIVE

> Firmware TinyML Edge Impulse di atas cip ESP32 (240 MHz) bersama ADXL345, SCT-013-010, DS18B20, portal WiFiManager (tzapu), dan telemetri Mosquitto MQTT + LWT.

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English](README.md)**
* 🇲🇾 **[Bahasa Melayu (Semasa)](README_MY.md)**

---

## Ringkasan Seni Bina Perkakasan

```text
[ADXL345 ±4G @ 100kHz I2C] ──(GPIO 21/22)──┐
[SCT-013-010 + 47k/10uF]   ──(GPIO 34 ADC)─┼──> [ESP32 240 MHz] ──> [Edge Impulse int8 EON (5ms)]
[DS18B20 Async 11-bit]     ──(GPIO 4 1-W)──┘           │
                                                       ▼  WiFiManager + PubSubClient
                                              [Broker MQTT :1895 + LWT Online/Offline]
```

## Senarai Komponen (BOM)

| Ref | Komponen | Spesifikasi | Kuantiti |
| :--- | :--- | :--- | :---: |
| `U1` | ESP32 DevKit V1 | Dwi-teras 240 MHz, Wi-Fi, ADC1 12-bit | 1 |
| `U2` | ADXL345 (GY-291) | Sensor Getaran 3-Paksi (`±4G`, I2C `0x53`) | 1 |
| `U3` | Modul DS18B20 | Prob Suhu Kalis Air + perintang pull-up `4.7 kΩ` | 1 |
| `J1` | SCT-013-010 + Jack 3.5mm TRS | Pengubah Arus 10A/1V (10 lilitan wayar hidup AC) | 1 |
| `R1, R2` | Perintang Pembahagi Bias | `47 kΩ`, 1/4W, ±1% | 2 |
| `C1` | Kapasitor Penapis Bias | `10 µF` Elektrolitik (16V–50V) | 1 |

---

## Panduan Terperinci
* [`PINOUT_AND_WIRING_MY.md`](PINOUT_AND_WIRING_MY.md) — Jadual pinout, litar pembahagi voltan bias, dan keselamatan elektrik/EMI.
* [`MQTT_SPECIFICATION_MY.md`](MQTT_SPECIFICATION_MY.md) — Topik alamat MAC kilang eFuse, kontrak LWT, skema JSON, dan gelung persampelan tepat `84.4 Hz`.
* [`FLASHING_AND_SETUP_MY.md`](FLASHING_AND_SETUP_MY.md) — Perpustakaan Arduino IDE, pemasangan SDK Edge Impulse, tetapan WiFiManager, dan pengikatan nod.
