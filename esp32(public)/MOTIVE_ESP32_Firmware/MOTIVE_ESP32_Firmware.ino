/*
 * ============================================================================
 * Project : MOTIVE (Motor Intelligent Vibration & Electrical Diagnostics)
 * Target  : ESP32 (240 MHz)
 * Model   : Edge Impulse - motive-project-1 (Impulse #1, EON Compiler, int8)
 *           - 4 Classes: Normal_Off, Normal_Running, Fault_Unbalance, Fault_Obstruction
 *           - Input    : 168 samples x 4 axes (accX, accY, accZ, currentRms) @ 84.4 Hz
 *           - Perf     : ~38 ms inference, 2.7 KB RAM, 18.0 KB Flash, 100% Test Acc
 *
 * Connectivity (Zero Hardcoded Wi-Fi!):
 *   - WiFiManager by tzapu: Captive portal "MOTIVE-SETUP-XXXX" configures Wi-Fi
 *     + MQTT Broker Host & Port (default 1895), saved permanently in NVS.
 *   - Hold ESP32 BOOT button (GPIO 0) for 3 seconds during startup to reset
 *     Wi-Fi & MQTT credentials and re-open the setup portal.
 *   - MQTT Topics (identified by real ESP32 MAC Address AA:BB:CC:DD:EE:FF):
 *       LWT Status : motive/<MAC>/status     ("online" / LWT "offline", retained)
 *       Telemetry  : motive/<MAC>/telemetry  (JSON every ~2s)
 *
 * Pinout:
 *   - SCT-013-010 (10 primary turns, 47k divider + 10uF) -> GPIO 34 (ADC1)
 *   - DS18B20 Temperature Module (built-in pull-up)      -> GPIO 4  (OneWire)
 *   - ADXL345 Accelerometer                              -> GPIO 21 (SDA), GPIO 22 (SCL) @ 100 kHz
 *
 * Required Arduino Libraries:
 *   1. motive-project-1_inferencing (Add .ZIP: ei-motive-project-1-arduino-1.0.1-impulse-#1.zip)
 *   2. WiFiManager by tzapu
 *   3. PubSubClient by Nick O'Leary
 *   4. Adafruit ADXL345 + Adafruit Unified Sensor
 *   5. OneWire + DallasTemperature
 * ============================================================================
 */

#include <Arduino.h>
#include <Wire.h>
#include <WiFi.h>
#include <esp_mac.h>
#include <WiFiManager.h>
#include <PubSubClient.h>
#include <Preferences.h>
#include <Adafruit_Sensor.h>
#include <Adafruit_ADXL345_U.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <motive-project-1_inferencing.h>

// ============================================================================
// 1. HARDWARE PINS, CALIBRATION & DEFAULTS
// ============================================================================
const int CURRENT_PIN     = 34; // Input-only ADC1 (immune to Wi-Fi)
const int TEMP_PIN        = 4;  // Bidirectional GPIO for DS18B20
const int I2C_SDA         = 21;
const int I2C_SCL         = 22;
const int PORTAL_RESET_PIN = 0; // Built-in ESP32 BOOT button

// Default MQTT Broker (editable anytime via WiFiManager Captive Portal!)
char mqttHost[64] = "YOUR_MQTT_BROKER_IP";
char mqttPortStr[8] = "1895";
uint16_t mqttPort = 1895;

// SCT-013-010 Calibration (10 turns, 47k divider + 10uF cap)
const float SENSOR_RATIO      = 10.0f;
const float VREF              = 3.3f;
const int   PRIMARY_TURNS     = 10;
const float NOISE_FLOOR_TICKS = 22.0f;
const float MAINS_VOLTAGE_V   = 230.0f; // Malaysia AC mains voltage

// ADXL345 Physical Limit EMI Sanity Filter (+/- 4G is ~39.2 m/s^2)
const float MAX_VALID_ACCEL   = 45.0f;

// Thermal Protection Thresholds (decoupled from 2s AI spectral classifier)
const float TEMP_WARNING_C    = 45.0f;
const float TEMP_CRITICAL_C   = 55.0f;

// Fault Persistence Debounce
const float MIN_AI_CONFIDENCE     = 0.70f;
const int   FAULT_CONFIRM_WINDOWS = 2;

// Exact Sampling Period from Edge Impulse Model (11.848 ms -> 84.4 Hz)
const unsigned long SAMPLE_INTERVAL_US =
    (unsigned long)(EI_CLASSIFIER_INTERVAL_MS * 1000.0f + 0.5f);

static_assert(EI_CLASSIFIER_RAW_SAMPLES_PER_FRAME == 4,
              "Model expects 4 axes: accX, accY, accZ, currentRms");

// ============================================================================
// 2. GLOBAL INSTANCES & STATE
// ============================================================================
Adafruit_ADXL345_Unified accel = Adafruit_ADXL345_Unified(12345);
OneWire oneWire(TEMP_PIN);
DallasTemperature ds18b20(&oneWire);
Preferences prefs;
WiFiClient wifiClient;
PubSubClient mqttClient(wifiClient);

// Edge Impulse input buffer: 168 samples x 4 axes = 672 floats (~2.6 KB)
static float eiFeatureBuffer[EI_CLASSIFIER_DSP_INPUT_FRAME_SIZE];

// Node Identity (Real Hardware MAC Address)
String deviceMac = "";
String topicStatus = "";
String topicTelemetry = "";
bool shouldSaveConfig = false;

// Idle Baselines (calibrated at boot with fan OFF)
int   lockedAdcOffset = 1780;
float baseX = 0.0f, baseY = 0.0f, baseZ = 0.0f;
float lastValidX = 0.0f, lastValidY = 0.0f, lastValidZ = 0.0f;
bool  adxlReady = false;

// Runtime State
float currentTempC = 28.0f;
int   consecutiveFaultCount = 0;
String lastFaultClass = "";
unsigned long lastMqttAttemptMs = 0;
const unsigned long MQTT_RETRY_INTERVAL_MS = 5000;

struct WindowTelemetry {
  float avgVibMag;
  float peakVibMag;
  float avgCurrentA;
  float powerW;
  float tempC;
  float actualHz;
};

void onSaveConfigCallback() {
  shouldSaveConfig = true;
}

// ============================================================================
// 3. SENSOR HELPER FUNCTIONS
// ============================================================================
int readOversampledADC(int pin) {
  long total = 0;
  for (int i = 0; i < 4; i++) {
    total += analogRead(pin);
  }
  return total >> 2;
}

float readInstantCurrentRms() {
  const int adcSamples = 36;
  uint32_t currentSumSq = 0;
  unsigned long nextAdcUs = micros();

  for (int i = 0; i < adcSamples; i++) {
    int centeredAdc = readOversampledADC(CURRENT_PIN) - lockedAdcOffset;
    currentSumSq += (uint32_t)(centeredAdc * centeredAdc);

    nextAdcUs += 250;
    while ((long)(micros() - nextAdcUs) < 0) {}
  }

  float rawAdcRms = sqrtf((float)currentSumSq / adcSamples);
  float cleanTicks = 0.0f;
  if (rawAdcRms > NOISE_FLOOR_TICKS) {
    cleanTicks = sqrtf((rawAdcRms * rawAdcRms) - (NOISE_FLOOR_TICKS * NOISE_FLOOR_TICKS));
  }
  return (((cleanTicks / 4095.0f) * VREF) * SENSOR_RATIO) / (float)PRIMARY_TURNS;
}

void readCleanVibration() {
  if (!adxlReady) return;

  sensors_event_t event;
  accel.getEvent(&event);
  float vx = event.acceleration.x - baseX;
  float vy = event.acceleration.y - baseY;
  float vz = event.acceleration.z - baseZ;

  if (fabsf(vx) < MAX_VALID_ACCEL &&
      fabsf(vy) < MAX_VALID_ACCEL &&
      fabsf(vz) < MAX_VALID_ACCEL) {
    lastValidX = vx;
    lastValidY = vy;
    lastValidZ = vz;
  }
}

void updateTemperatureAsync() {
  float readTemp = ds18b20.getTempCByIndex(0);
  if (readTemp != DEVICE_DISCONNECTED_C && readTemp > -50.0f && readTemp < 125.0f) {
    currentTempC = readTemp;
  }
  ds18b20.requestTemperatures();
}

// ============================================================================
// 4. DETERMINISTIC FAN SPEED ESTIMATOR (Calibrated to Empirical Dataset)
// ============================================================================
int estimateFanSpeed(const char* predictedClass, float avgCurrentA, float avgVibMag) {
  if (strcmp(predictedClass, "Normal_Off") == 0 || avgCurrentA < 0.050f) return 0;

  if (strcmp(predictedClass, "Normal_Running") == 0) {
    // Live verified bands: S1 ~0.172-0.187A, S2 ~0.193-0.198A, S3 ~0.206-0.212A
    if (avgCurrentA < 0.1895f) return 1;
    if (avgCurrentA < 0.2020f) return 2;
    return 3;
  }

  if (strcmp(predictedClass, "Fault_Obstruction") == 0) {
    if (avgCurrentA < 0.2180f) return 1;
    if (avgCurrentA < 0.2330f) return 2;
    return 3;
  }

  if (strcmp(predictedClass, "Fault_Unbalance") == 0) {
    if (avgVibMag < 4.60f && avgCurrentA < 0.205f) return 1;
    if (avgVibMag < 9.50f && avgCurrentA < 0.220f) return 2;
    return 3;
  }

  return 0;
}

// ============================================================================
// 5. COLLECT EXACT 2-SECOND WINDOW (168 SAMPLES @ 84.4 Hz, ZERO JITTER)
// ============================================================================
WindowTelemetry collectSensorWindow() {
  WindowTelemetry t = {0};
  float sumVibMag = 0.0f;
  float peakVibMag = 0.0f;
  float sumCurrent = 0.0f;

  unsigned long windowStartUs = micros();

  for (size_t i = 0; i < EI_CLASSIFIER_RAW_SAMPLE_COUNT; i++) {
    unsigned long sampleStartUs = micros();

    float iRms = readInstantCurrentRms();
    readCleanVibration();

    size_t offset = i * EI_CLASSIFIER_RAW_SAMPLES_PER_FRAME;
    eiFeatureBuffer[offset + 0] = lastValidX;
    eiFeatureBuffer[offset + 1] = lastValidY;
    eiFeatureBuffer[offset + 2] = lastValidZ;
    eiFeatureBuffer[offset + 3] = iRms;

    float vibMag = sqrtf(lastValidX * lastValidX +
                         lastValidY * lastValidY +
                         lastValidZ * lastValidZ);
    sumVibMag += vibMag;
    if (vibMag > peakVibMag) peakVibMag = vibMag;
    sumCurrent += iRms;

    while ((long)(micros() - sampleStartUs) < (long)SAMPLE_INTERVAL_US) {}
  }

  unsigned long windowDurUs = micros() - windowStartUs;
  t.avgVibMag   = sumVibMag / EI_CLASSIFIER_RAW_SAMPLE_COUNT;
  t.peakVibMag  = peakVibMag;
  t.avgCurrentA = sumCurrent / EI_CLASSIFIER_RAW_SAMPLE_COUNT;
  t.powerW      = t.avgCurrentA * MAINS_VOLTAGE_V;
  t.tempC       = currentTempC;
  t.actualHz    = (windowDurUs > 0)
                      ? ((float)EI_CLASSIFIER_RAW_SAMPLE_COUNT * 1000000.0f / (float)windowDurUs)
                      : 0.0f;
  return t;
}

// ============================================================================
// 6. MQTT CONNECTION WITH LWT (Last Will & Testament)
// ============================================================================
void ensureMqttConnected() {
  if (WiFi.status() != WL_CONNECTED) return;
  if (mqttClient.connected()) {
    mqttClient.loop();
    return;
  }

  unsigned long now = millis();
  if (now - lastMqttAttemptMs < MQTT_RETRY_INTERVAL_MS) return;
  lastMqttAttemptMs = now;

  String clientId = "motive-" + deviceMac;
  clientId.replace(":", "");

  Serial.printf("[MQTT] Connecting to %s:%u as %s...\n", mqttHost, mqttPort, clientId.c_str());

  // Connect with LWT: if power/Wi-Fi drops, broker automatically publishes retained "offline"
  bool ok = mqttClient.connect(
      clientId.c_str(),
      nullptr,
      nullptr,
      topicStatus.c_str(), // LWT topic: motive/<MAC>/status
      1,                   // LWT QoS 1
      true,                // LWT Retained
      "offline"            // LWT Payload on unexpected disconnect
  );

  if (ok) {
    // Announce live online presence (retained so dashboard sees ONLINE immediately)
    mqttClient.publish(topicStatus.c_str(), "online", true);
    Serial.printf("[MQTT] Connected! Published retained 'online' -> %s\n", topicStatus.c_str());
  } else {
    Serial.printf("[MQTT] Connect failed (rc=%d). Continuing offline Edge AI.\n", mqttClient.state());
  }
}

// ============================================================================
// 7. SETUP (Sensors -> Calibration -> WiFiManager -> MQTT LWT)
// ============================================================================
void setup() {
  Serial.begin(115200);
  delay(300);

  pinMode(PORTAL_RESET_PIN, INPUT_PULLUP);

  Serial.println("\n====================================================");
  Serial.println("  MOTIVE - Edge AI Predictive Maintenance (ESP32)");
  Serial.println("  WiFiManager (tzapu) + Mosquitto MQTT + LWT");
  Serial.println("====================================================");

  // Read permanent factory STA MAC straight from ESP32 eFuse (never 00:00:00:00:00:00!)
  WiFi.mode(WIFI_STA);
  uint8_t macBytes[6] = {0};
  esp_read_mac(macBytes, ESP_MAC_WIFI_STA);
  char macBuf[18];
  snprintf(macBuf, sizeof(macBuf), "%02X:%02X:%02X:%02X:%02X:%02X",
           macBytes[0], macBytes[1], macBytes[2], macBytes[3], macBytes[4], macBytes[5]);
  deviceMac = String(macBuf);
  topicStatus    = "motive/" + deviceMac + "/status";
  topicTelemetry = "motive/" + deviceMac + "/telemetry";

  Serial.println("+--------------------------------------------------+");
  Serial.printf("|  ESP32 MAC ADDRESS : %-28s|\n", deviceMac.c_str());
  Serial.println("|  Key in this MAC inside MOTIVE Node Settings!    |");
  Serial.println("+--------------------------------------------------+");

  // 1. Configure ADC (SCT-013)
  analogReadResolution(12);
  analogSetAttenuation(ADC_11db);

  // 2. Initialize ADXL345 @ 100 kHz I2C
  Wire.begin(I2C_SDA, I2C_SCL);
  Wire.setClock(100000);
  for (int attempt = 0; attempt < 5; attempt++) {
    if (accel.begin()) {
      adxlReady = true;
      break;
    }
    delay(50);
  }
  if (adxlReady) {
    accel.setRange(ADXL345_RANGE_4_G);
    accel.setDataRate(ADXL345_DATARATE_400_HZ);
    Serial.println("[OK] ADXL345 initialized (4G, 400Hz, I2C 100kHz)");
  } else {
    Serial.println("[ERR] ADXL345 not found! Check SDA=21, SCL=22.");
  }

  // 3. Initialize DS18B20
  ds18b20.begin();
  ds18b20.setResolution(11);
  ds18b20.setWaitForConversion(true);
  ds18b20.requestTemperatures();
  float initTemp = ds18b20.getTempCByIndex(0);
  if (initTemp != DEVICE_DISCONNECTED_C && initTemp > -50.0f) {
    currentTempC = initTemp;
  }
  ds18b20.setWaitForConversion(false);
  ds18b20.requestTemperatures();
  Serial.printf("[OK] DS18B20 initialized (Initial Temp: %.2f C)\n", currentTempC);

  // 4. Calibrate Idle Baselines (KEEP FAN OFF DURING BOOT!)
  Serial.println("[CAL] Calibrating idle baselines (keep fan OFF)...");
  long adcSum = 0;
  for (int i = 0; i < 800; i++) {
    adcSum += readOversampledADC(CURRENT_PIN);
    delayMicroseconds(200);
  }
  lockedAdcOffset = adcSum / 800;

  if (adxlReady) {
    int validCalCount = 0;
    for (int i = 0; i < 60 && validCalCount < 50; i++) {
      sensors_event_t event;
      accel.getEvent(&event);
      if (fabsf(event.acceleration.x) < MAX_VALID_ACCEL &&
          fabsf(event.acceleration.y) < MAX_VALID_ACCEL &&
          fabsf(event.acceleration.z) < MAX_VALID_ACCEL) {
        baseX += event.acceleration.x;
        baseY += event.acceleration.y;
        baseZ += event.acceleration.z;
        validCalCount++;
      }
      delay(10);
    }
    if (validCalCount > 0) {
      baseX /= validCalCount;
      baseY /= validCalCount;
      baseZ /= validCalCount;
    }
  }
  Serial.printf("[OK] Baseline ADC=%d | Accel=(%.2f, %.2f, %.2f) m/s^2\n",
                lockedAdcOffset, baseX, baseY, baseZ);

  // 5. Load saved MQTT Broker config from NVS Preferences
  prefs.begin("motive", false);
  String savedHost = prefs.getString("mqtt_host", mqttHost);
  String savedPort = prefs.getString("mqtt_port", mqttPortStr);
  savedHost.toCharArray(mqttHost, sizeof(mqttHost));
  savedPort.toCharArray(mqttPortStr, sizeof(mqttPortStr));
  mqttPort = (uint16_t)atoi(mqttPortStr);
  if (mqttPort == 0) mqttPort = 1895;

  // 6. WiFiManager by tzapu (Zero Hardcoded Wi-Fi!)
  WiFiManager wm;
  wm.setSaveConfigCallback(onSaveConfigCallback);
  wm.setConfigPortalTimeout(180); // 3 minutes portal timeout before offline Edge AI fallback

  // Show MAC address right inside the captive portal for easy setup!
  String macBanner = "<p style='font-size:13px;padding:8px;background:#172448;color:#fff;border-radius:8px;'>"
                     "<strong>ESP32 MAC:</strong> " + deviceMac + "<br>"
                     "Enter this MAC in MOTIVE Settings to bind this node.</p>";
  WiFiManagerParameter customMacInfo(macBanner.c_str());
  WiFiManagerParameter customMqttHost("mqtt_host", "MQTT Broker IP / Host", mqttHost, 63);
  WiFiManagerParameter customMqttPort("mqtt_port", "MQTT Port (default 1895)", mqttPortStr, 7);

  wm.addParameter(&customMacInfo);
  wm.addParameter(&customMqttHost);
  wm.addParameter(&customMqttPort);

  // Optional factory reset: hold BOOT button (GPIO 0) for 3 seconds during boot
  if (digitalRead(PORTAL_RESET_PIN) == LOW) {
    Serial.println("[WIFI] BOOT button held — waiting 3s to reset WiFiManager settings...");
    delay(3000);
    if (digitalRead(PORTAL_RESET_PIN) == LOW) {
      Serial.println("[WIFI] Resetting saved Wi-Fi credentials!");
      wm.resetSettings();
    }
  }

  String apSuffix = deviceMac.substring(12); // Last 2 bytes e.g. CD:EF
  apSuffix.replace(":", "");
  String apName = "MOTIVE-SETUP-" + apSuffix;

  Serial.printf("[WIFI] Starting WiFiManager (Setup AP: %s)...\n", apName.c_str());
  if (!wm.autoConnect(apName.c_str())) {
    Serial.println("[WARN] WiFiManager portal timed out. Running in Offline Edge AI mode.");
  } else {
    Serial.printf("[OK] Wi-Fi connected! IP: %s\n", WiFi.localIP().toString().c_str());
  }

  if (shouldSaveConfig) {
    strncpy(mqttHost, customMqttHost.getValue(), sizeof(mqttHost) - 1);
    strncpy(mqttPortStr, customMqttPort.getValue(), sizeof(mqttPortStr) - 1);
    mqttPort = (uint16_t)atoi(mqttPortStr);
    if (mqttPort == 0) mqttPort = 1895;

    prefs.putString("mqtt_host", mqttHost);
    prefs.putString("mqtt_port", String(mqttPort));
    Serial.printf("[OK] Saved MQTT config -> %s:%u\n", mqttHost, mqttPort);
  }
  prefs.end();

  // 7. Configure PubSubClient MQTT
  mqttClient.setServer(mqttHost, mqttPort);
  mqttClient.setBufferSize(1024); // Essential for full JSON telemetry payload
  mqttClient.setKeepAlive(15);    // Fast LWT offline detection (~22s on power loss)
  ensureMqttConnected();

  Serial.printf("[READY] Model: %s | Window: %d @ %.1f Hz | Topic: %s\n\n",
                EI_CLASSIFIER_PROJECT_NAME,
                EI_CLASSIFIER_RAW_SAMPLE_COUNT,
                EI_CLASSIFIER_FREQUENCY,
                topicTelemetry.c_str());
}

// ============================================================================
// 8. MAIN LOOP (2s Clean Sampling -> 38ms Edge AI -> MQTT Publish + LWT)
// ============================================================================
void loop() {
  // 1. Collect exact 2-second multi-sensor window (jitter-free)
  WindowTelemetry telemetry = collectSensorWindow();

  // 2. Read async temperature between windows
  updateTemperatureAsync();
  telemetry.tempC = currentTempC;

  // 3. Run Edge Impulse On-Device Classifier
  signal_t signal;
  int err = numpy::signal_from_buffer(eiFeatureBuffer,
                                      EI_CLASSIFIER_DSP_INPUT_FRAME_SIZE,
                                      &signal);
  if (err != 0) {
    Serial.printf("[ERR] Failed to create EI signal (%d)\n", err);
    return;
  }

  ei_impulse_result_t result = {0};
  EI_IMPULSE_ERROR res = run_classifier(&signal, &result, false);
  if (res != EI_IMPULSE_OK) {
    Serial.printf("[ERR] run_classifier failed (%d)\n", res);
    return;
  }

  // 4. Identify top class & per-class scores
  const char* topLabel = "Unknown";
  float topScore = 0.0f;
  float scoreObstruction = 0.0f;
  float scoreUnbalance   = 0.0f;
  float scoreOff         = 0.0f;
  float scoreRunning     = 0.0f;

  for (size_t ix = 0; ix < EI_CLASSIFIER_LABEL_COUNT; ix++) {
    const char* label = result.classification[ix].label;
    float val = result.classification[ix].value;

    if (val > topScore) {
      topScore = val;
      topLabel = label;
    }

    if (strcmp(label, "Fault_Obstruction") == 0) scoreObstruction = val;
    else if (strcmp(label, "Fault_Unbalance") == 0) scoreUnbalance = val;
    else if (strcmp(label, "Normal_Off") == 0) scoreOff = val;
    else if (strcmp(label, "Normal_Running") == 0) scoreRunning = val;
  }

  // 4b. Zero-current coast-down guard (prevents brief Normal_Running flicker while blades slow down after switching OFF)
  if (telemetry.avgCurrentA < 0.025f && telemetry.avgVibMag < 0.45f) {
    topLabel = "Normal_Off";
    topScore = fmaxf(scoreOff, 0.95f);
  }

  // 5. Estimate Fan Speed (0, 1, 2, 3)
  int estSpeed = estimateFanSpeed(topLabel, telemetry.avgCurrentA, telemetry.avgVibMag);

  // 6. Fault Persistence Filter & Thermal Overheat Guard
  bool isAiFault = (strcmp(topLabel, "Fault_Unbalance") == 0 ||
                    strcmp(topLabel, "Fault_Obstruction") == 0) &&
                   (topScore >= MIN_AI_CONFIDENCE);

  if (isAiFault) {
    if (lastFaultClass == topLabel) consecutiveFaultCount++;
    else {
      lastFaultClass = topLabel;
      consecutiveFaultCount = 1;
    }
  } else {
    consecutiveFaultCount = 0;
    lastFaultClass = "";
  }

  bool faultAlertConfirmed = (consecutiveFaultCount >= FAULT_CONFIRM_WINDOWS);
  bool tempWarning  = (telemetry.tempC >= TEMP_WARNING_C);
  bool tempCritical = (telemetry.tempC >= TEMP_CRITICAL_C);

  const char* healthLevel = "NORMAL";
  const char* alertMessage = "Motor operating normally";

  if (tempCritical) {
    healthLevel = "CRITICAL";
    alertMessage = "CRITICAL: Motor overheating detected! Shut down immediately.";
  } else if (faultAlertConfirmed && strcmp(topLabel, "Fault_Unbalance") == 0) {
    healthLevel = "CRITICAL";
    alertMessage = "ALERT: Severe blade unbalance detected. Inspect fan blades.";
  } else if (faultAlertConfirmed && strcmp(topLabel, "Fault_Obstruction") == 0) {
    healthLevel = "WARNING";
    alertMessage = "ALERT: Airflow obstruction / dirty grille detected. Clean intake.";
  } else if (tempWarning) {
    healthLevel = "WARNING";
    alertMessage = "WARNING: Elevated motor housing temperature.";
  } else if (strcmp(topLabel, "Normal_Off") == 0) {
    healthLevel = "OFF";
    alertMessage = "Fan motor is stopped (standby).";
  }

  // 6b. Compute Composite Motor Health Score (0 - 100%) for Sudden-Death Prediction
  float pAi    = (scoreUnbalance * 55.0f) + (scoreObstruction * 35.0f);
  float pVib   = fminf(25.0f, fmaxf(0.0f, (telemetry.avgVibMag - 1.50f) / 5.0f) * 25.0f);
  float pElec  = fminf(15.0f, fmaxf(0.0f, (telemetry.avgCurrentA - 0.215f) / 0.050f) * 15.0f);
  float pTherm = fminf(25.0f, fmaxf(0.0f, (telemetry.tempC - 38.0f) / 20.0f) * 25.0f);
  int healthScore = (int)roundf(fmaxf(0.0f, fminf(100.0f, 100.0f - pAi - pVib - pElec - pTherm)));

  // 7. Serial Monitor Diagnostics
  Serial.println("----------------------------------------------------");
  Serial.printf("NODE     : %s | MQTT: %s | HEALTH SCORE: %d%%\n",
                deviceMac.c_str(), mqttClient.connected() ? "ONLINE" : "OFFLINE", healthScore);
  Serial.printf("STATUS   : %-18s (%.1f%%) | Speed: %d | Health: %s\n",
                topLabel, topScore * 100.0f, estSpeed, healthLevel);
  Serial.printf("SENSORS  : Vib=%.2f m/s^2 (Peak %.2f) | I=%.3f A | P=%.1f W | T=%.2f C\n",
                telemetry.avgVibMag, telemetry.peakVibMag,
                telemetry.avgCurrentA, telemetry.powerW, telemetry.tempC);
  Serial.printf("TIMING   : SampleRate=%.2f Hz | DSP=%d ms | NN=%d ms\n",
                telemetry.actualHz, result.timing.dsp, result.timing.classification);

  // 8. Publish Telemetry over MQTT (motive/<MAC>/telemetry)
  ensureMqttConnected();
  if (mqttClient.connected()) {
    char jsonBuf[700];
    snprintf(
        jsonBuf, sizeof(jsonBuf),
        "{\"device_id\":\"%s\",\"mac_address\":\"%s\",\"status\":\"%s\",\"confidence\":%.4f,"
        "\"speed\":%d,\"health\":\"%s\",\"health_score\":%d,\"alert\":%s,\"alert_message\":\"%s\","
        "\"vib_rms\":%.3f,\"vib_peak\":%.3f,\"current_a\":%.3f,\"power_w\":%.2f,"
        "\"temp_c\":%.2f,\"dsp_ms\":%d,\"nn_ms\":%d,\"sample_hz\":%.2f,"
        "\"scores\":{\"Normal_Off\":%.4f,\"Normal_Running\":%.4f,"
        "\"Fault_Unbalance\":%.4f,\"Fault_Obstruction\":%.4f}}",
        deviceMac.c_str(), deviceMac.c_str(), topLabel, topScore,
        estSpeed, healthLevel, healthScore,
        (faultAlertConfirmed || tempWarning || tempCritical) ? "true" : "false",
        alertMessage,
        telemetry.avgVibMag, telemetry.peakVibMag, telemetry.avgCurrentA, telemetry.powerW,
        telemetry.tempC, result.timing.dsp, result.timing.classification, telemetry.actualHz,
        scoreOff, scoreRunning, scoreUnbalance, scoreObstruction);

    bool pubOk = mqttClient.publish(topicTelemetry.c_str(), jsonBuf, false);
    if (!pubOk) {
      Serial.println("[MQTT] Telemetry publish failed.");
    }
    mqttClient.loop();
  }
}
