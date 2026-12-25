# Hardware Pinout & Wiring Guide (`PINOUT_AND_WIRING.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English (Current)](PINOUT_AND_WIRING.md)**
* 🇲🇾 **[Bahasa Melayu](PINOUT_AND_WIRING_MY.md)**

---

## 1. Master ESP32 Pinout Table

| ESP32 Pin | Module / Component | Signal | Notes |
| :--- | :--- | :--- | :--- |
| **`GPIO 34`** | SCT-013-010 (3.5mm TRS Tip) | `ADC1_CH6` | Input-only ADC1 pin (immune to Wi-Fi ADC2 contention) |
| **`GPIO 21`** | ADXL345 `SDA` | I2C Data | `100 kHz` standard clock for EMI resilience over jumper wires |
| **`GPIO 22`** | ADXL345 `SCL` | I2C Clock | Address `0x53` (`SDO` tied to `GND`, `CS` tied to `3V3`) |
| **`GPIO 4`** | DS18B20 `DQ / DAT` | 1-Wire Data | Requires `4.7 kΩ` pull-up to `3V3` (built-in on adapter board) |
| **`GPIO 0`** | Onboard `BOOT` Button | Factory Reset | Hold 3 s during boot to wipe WiFiManager & MQTT NVS credentials |
| **`3V3`** | ADXL345, DS18B20, `R2 (47 kΩ)` | Regulated 3.3V | Never feed `5V` into ADXL345 or ADC bias divider |
| **`GND`** | ADXL345, DS18B20, `R1 (47 kΩ)`, `C1 (-)` | Common Ground | Single star ground reference |

---

## 2. SCT-013-010 AC Current Midpoint Bias Circuit

The SCT-013-010 outputs a `±1 Vrms` AC voltage (internal burden resistor built-in). Because ESP32's ADC accepts strictly `0 V – 3.3 V`, a `47 kΩ / 47 kΩ` divider + `10 µF` decoupling capacitor shifts the AC waveform center to `~1.65 V`:

```text
                       +3.3V (ESP32 3V3)
                         │
                        ┌┴┐
                        │ │ R2 = 47 kΩ
                        └┬┘
                         │
    SCT-013-010          ├──────────────────────┐
   (10 primary turns)    │ SL / V_BIAS (~1.65V) │
   ┌─────────────┐       │                    ┌─┴─┐
   │  3.5mm TRS  │       │                    │ + │ C1 = 10 µF
   │   Sleeve ───┼───────┘                    └───┘ (Electrolytic)
   │   Ring   ───┼── NC                         │
   │   Tip    ───┼────────────────┐            ┌┴┐
   └─────────────┘                │            │ │ R1 = 47 kΩ
                                  │            └┬┘
                                  ▼             │
                            ESP32 GPIO 34      GND
```

---

## 3. Electrical Safety & EMI Mounting Notes

1. **Non-Invasive Mains Isolation:** Pass **ONLY the insulated single Live (L) conductor** (10 turns) through the SCT-013-010 split core. Never clamp both Live and Neutral together (magnetic fields cancel to 0 A), and never expose bare 230V AC copper near the 3.3V ESP32 board.
2. **Rigid ADXL345 Mounting:** Mount the ADXL345 firmly flat onto the motor housing. Loose tape absorbs mechanical harmonics and weakens `Fault_Unbalance` amplitude.
3. **Idle Boot Calibration:** Keep the fan **OFF** for 2 seconds immediately after powering the ESP32 so `lockedAdcOffset` and gravity offsets (`baseX, baseY, baseZ`) calibrate accurately.
