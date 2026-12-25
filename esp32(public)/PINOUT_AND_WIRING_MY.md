# Panduan Pinout & Pendawaian Perkakasan (`PINOUT_AND_WIRING_MY.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English](PINOUT_AND_WIRING.md)**
* 🇲🇾 **[Bahasa Melayu (Semasa)](PINOUT_AND_WIRING_MY.md)**

---

## 1. Jadual Pinout Utama ESP32

| Pin ESP32 | Modul / Komponen | Isyarat | Catatan |
| :--- | :--- | :--- | :--- |
| **`GPIO 34`** | SCT-013-010 (Tip Jack 3.5mm) | `ADC1_CH6` | Pin ADC1 *input-only* (kebal daripada gangguan Wi-Fi ADC2) |
| **`GPIO 21`** | ADXL345 `SDA` | Data I2C | Kelajuan `100 kHz` supaya stabil terhadap gangguan EMI motor |
| **`GPIO 22`** | ADXL345 `SCL` | Jam I2C | Alamat `0x53` (`SDO` ke `GND`, `CS` ke `3V3`) |
| **`GPIO 4`** | DS18B20 `DQ / DAT` | Data 1-Wire | Memerlukan pull-up `4.7 kΩ` ke `3V3` (terbina pada modul adapter) |
| **`GPIO 0`** | Butang `BOOT` Terbina | Reset Portal | Tahan 3 saat masa boot untuk padam tetapan WiFiManager & MQTT |
| **`3V3`** | ADXL345, DS18B20, `R2 (47 kΩ)` | Kuasa 3.3V | Jangan sambung `5V` ke ADXL345 atau pembahagi voltan ADC |
| **`GND`** | ADXL345, DS18B20, `R1 (47 kΩ)`, `C1 (-)` | Ground Bersama | Semua ground wajib disambung bersama (*Common GND*) |

---

## 2. Litar Bias Voltan Pertengahan SCT-013-010

Sensor SCT-013-010 mengeluarkan isyarat voltan AC `±1 Vrms` (perintang beban dalaman siap terbina). Oleh kerana ADC ESP32 cuma menerima `0 V – 3.3 V`, pembahagi voltan `47 kΩ / 47 kΩ` + kapasitor `10 µF` mengangkat titik tengah gelombang ke `~1.65 V`:

```text
                       +3.3V (ESP32 3V3)
                         │
                        ┌┴┐
                        │ │ R2 = 47 kΩ
                        └┬┘
                         │
    SCT-013-010          ├──────────────────────┐
   (10 lilitan AC)       │ SL / V_BIAS (~1.65V) │
   ┌─────────────┐       │                    ┌─┴─┐
   │  3.5mm TRS  │       │                    │ + │ C1 = 10 µF
   │   Sleeve ───┼───────┘                    └───┘ (Elektrolitik)
   │   Ring   ───┼── NC                         │
   │   Tip    ───┼────────────────┐            ┌┴┐
   └─────────────┘                │            │ │ R1 = 47 kΩ
                                  │            └┬┘
                                  ▼             │
                            ESP32 GPIO 34      GND
```

---

## 3. Nota Keselamatan Elektrik & Pemasangan EMI

1. **Pengasingan AC Tanpa Potong Wayar:** Lilitkan **HANYA satu wayar Hidup (Live / L) yang masih bertebat** (10 lilitan) melalui teras SCT-013-010. Jangan kepit wayar Live dan Neutral sekali gus (medan magnet akan saling membatalkan menjadi `0 A`).
2. **Pemasangan ADXL345 Kemas:** Lekatkan modul ADXL345 secara rata dan kukuh pada perumah motor supaya getaran *Fault_Unbalance* tidak diserap oleh pita longgar.
3. **Kalibrasi Awal Masa Boot:** Pastikan kipas **OFF** selama 2 saat sebaik ESP32 dihidupkan supaya `lockedAdcOffset` dan graviti asas (`baseX, baseY, baseZ`) dikalibrasi dengan tepat.
