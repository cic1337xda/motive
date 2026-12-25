# ESP32 Flashing, WiFiManager & Node Pairing Guide (`FLASHING_AND_SETUP.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English (Current)](FLASHING_AND_SETUP.md)**
* 🇲🇾 **[Bahasa Melayu](FLASHING_AND_SETUP_MY.md)**

---

## 1. Required Arduino IDE Libraries

1. **Board Package:** `esp32` by Espressif Systems (v2.x or v3.x). Select **ESP32 Dev Module** (`240 MHz`, `115200` baud).
2. **Install via Arduino Library Manager:**
   * `WiFiManager` by **tzapu**
   * `PubSubClient` by **Nick O'Leary**
   * `Adafruit ADXL345` + `Adafruit Unified Sensor`
   * `OneWire` + `DallasTemperature`
3. **Install Edge Impulse SDK (`.zip`):**
   * Export your model from Edge Impulse Studio (**Deployment $\rightarrow$ Arduino Library**, EON™ Compiler, `Quantized int8`).
   * In Arduino IDE: **Sketch $\rightarrow$ Include Library $\rightarrow$ Add .ZIP Library...** and select the exported `.zip` (`motive-project-1_inferencing`).

---

## 2. Flashing & Initial Calibration

1. Open [`MOTIVE_ESP32_Firmware/MOTIVE_ESP32_Firmware.ino`](MOTIVE_ESP32_Firmware/MOTIVE_ESP32_Firmware.ino).
2. Click **Upload** to flash your ESP32.
3. Open **Serial Monitor (`115200 baud`)** and keep the fan **OFF for 2 seconds** at boot while idle ADC and gravity baselines calibrate.
4. Note the factory MAC address printed in the startup banner (e.g. `20:9B:A9:87:FC:AC`).

---

## 3. Zero-Hardcode Wi-Fi & MQTT Provisioning (WiFiManager)

1. On first boot, the ESP32 creates a Wi-Fi setup hotspot named **`MOTIVE-SETUP-XXXX`** (last 4 hex digits of its MAC address).
2. Connect using a phone or laptop; a captive portal opens automatically (or browse to `http://192.168.4.1`).
3. Select your **2.4 GHz Wi-Fi network** and enter its password.
4. Enter your **MQTT Broker IP / Host** (e.g. `192.168.1.50` or `mqtt.your-domain.com`) and **Port** (`1895`), then click **Save**.
5. Settings persist across reboots in ESP32 NVS. To reconfigure later for a new router or server, **hold the ESP32 `BOOT` button (`GPIO 0`) for 3 seconds during power-on**.

---

## 4. Binding Multiple ESP32 Nodes in the Dashboard

1. Sign in to the MOTIVE web dashboard and open **Node Settings** (`/settings`).
2. Enter your ESP32's MAC address (`20:9B:A9:87:FC:AC`), a friendly name, location, and alert thresholds, then click **+ Connect & Bind ESP32 Node**.
3. The node immediately displays **`ONLINE · LWT`** once connected to Mosquitto. Repeat for additional fan nodes (2, 3, or more) and switch between them live from the dashboard header.
