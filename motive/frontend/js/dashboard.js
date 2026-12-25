/**
 * MOTIVE Full-Screen 3D Command Studio Controller (Multi-Node MQTT + LWT Edition)
 * ---------------------------------------------------------------------------
 * - 100vh full-bleed reactive 3D Fan Hero + Floating Liquid Glass HUD Pods
 * - Smooth 60 FPS scroll-driven zoom-shrink choreography revealing Analytics & Table
 * - Real-time owner-scoped WebSocket (/ws/telemetry) for MQTT telemetry & LWT Online/Offline
 * - Multi-node MAC switching + Settings-gated Simulation Mode (OFF by default)
 */
(function () {
  "use strict";

  const SIM_PROFILES = {
    off: {
      device_id: "SIMULATOR",
      status: "Normal_Off",
      confidence: 0.996,
      speed: 0,
      health: "OFF",
      alert: false,
      alert_message: "Fan motor is in standby. Ready for real-time 84.4 Hz monitoring.",
      vib_rms: 0.08,
      vib_peak: 0.24,
      current_a: 0.0,
      power_w: 0.0,
      temp_c: 27.4,
      dsp_ms: 36,
      nn_ms: 2,
      sample_hz: 84.4,
      scores: { Normal_Off: 0.996, Normal_Running: 0.002, Fault_Unbalance: 0.001, Fault_Obstruction: 0.001 },
    },
    s1: {
      device_id: "SIMULATOR",
      status: "Normal_Running",
      confidence: 0.994,
      speed: 1,
      health: "NORMAL",
      alert: false,
      alert_message: "Balanced laminar airflow at Speed 1. All vibration and electrical metrics nominal.",
      vib_rms: 0.97,
      vib_peak: 2.35,
      current_a: 0.173,
      power_w: 39.8,
      temp_c: 29.5,
      dsp_ms: 36,
      nn_ms: 2,
      sample_hz: 84.4,
      scores: { Normal_Off: 0.001, Normal_Running: 0.994, Fault_Unbalance: 0.002, Fault_Obstruction: 0.003 },
    },
    s2: {
      device_id: "SIMULATOR",
      status: "Normal_Running",
      confidence: 0.997,
      speed: 2,
      health: "NORMAL",
      alert: false,
      alert_message: "Balanced laminar airflow at Speed 2. Edge AI classifier confirms healthy spectrum.",
      vib_rms: 1.12,
      vib_peak: 2.84,
      current_a: 0.182,
      power_w: 41.9,
      temp_c: 33.4,
      dsp_ms: 36,
      nn_ms: 2,
      sample_hz: 84.4,
      scores: { Normal_Off: 0.000, Normal_Running: 0.997, Fault_Unbalance: 0.001, Fault_Obstruction: 0.002 },
    },
    s3: {
      device_id: "SIMULATOR",
      status: "Normal_Running",
      confidence: 0.992,
      speed: 3,
      health: "NORMAL",
      alert: false,
      alert_message: "High-speed operation (Speed 3) within calibrated dynamic vibration envelope.",
      vib_rms: 1.22,
      vib_peak: 3.72,
      current_a: 0.198,
      power_w: 45.5,
      temp_c: 35.4,
      dsp_ms: 36,
      nn_ms: 2,
      sample_hz: 84.4,
      scores: { Normal_Off: 0.000, Normal_Running: 0.992, Fault_Unbalance: 0.003, Fault_Obstruction: 0.005 },
    },
    unbalance: {
      device_id: "SIMULATOR",
      status: "Fault_Unbalance",
      confidence: 0.995,
      speed: 2,
      health: "CRITICAL",
      alert: true,
      alert_message: "CRITICAL: Severe blade unbalance detected. Inspect fan blades for mass asymmetry immediately.",
      vib_rms: 6.24,
      vib_peak: 14.3,
      current_a: 0.209,
      power_w: 48.1,
      temp_c: 34.9,
      dsp_ms: 36,
      nn_ms: 2,
      sample_hz: 84.4,
      scores: { Normal_Off: 0.000, Normal_Running: 0.002, Fault_Unbalance: 0.995, Fault_Obstruction: 0.003 },
    },
    obstruction: {
      device_id: "SIMULATOR",
      status: "Fault_Obstruction",
      confidence: 0.989,
      speed: 3,
      health: "WARNING",
      alert: true,
      alert_message: "WARNING: Rear intake obstruction detected. Current load elevated — clear airflow grille.",
      vib_rms: 1.92,
      vib_peak: 4.82,
      current_a: 0.242,
      power_w: 55.7,
      temp_c: 33.0,
      dsp_ms: 36,
      nn_ms: 2,
      sample_hz: 84.4,
      scores: { Normal_Off: 0.000, Normal_Running: 0.008, Fault_Unbalance: 0.003, Fault_Obstruction: 0.989 },
    },
    overheat: {
      device_id: "SIMULATOR",
      status: "Fault_Obstruction",
      confidence: 0.941,
      speed: 3,
      health: "CRITICAL",
      alert: true,
      alert_message: "CRITICAL: Motor housing thermal limit exceeded (56.4°C). Shut down motor immediately.",
      vib_rms: 2.08,
      vib_peak: 5.10,
      current_a: 0.246,
      power_w: 56.6,
      temp_c: 56.4,
      dsp_ms: 36,
      nn_ms: 2,
      sample_hz: 84.4,
      scores: { Normal_Off: 0.000, Normal_Running: 0.025, Fault_Unbalance: 0.034, Fault_Obstruction: 0.941 },
    },
  };

  let fanStage = null;
  let chart = null;
  let healthChart = null;
  let activeSim = "live";
  let simInterval = null;
  let alertsOnlyFilter = false;
  let boundDevices = [];
  let selectedMac = "";
  let historyCache = [];
  let simHistoryCache = [];
  const MAX_CHART_POINTS = 30;
  const MAX_HEALTH_POINTS = 40;

  function setPageVisualState(mode) {
    document.documentElement.setAttribute("data-fan-state", mode);
    document.body.setAttribute("data-fan-state", mode);
  }

  function jitter(val, pct = 0.025) {
    const delta = (Math.random() - 0.5) * 2 * val * pct;
    return Math.max(0, val + delta);
  }

  function getActiveDevice() {
    return boundDevices.find((d) => d.mac_address === selectedMac) || boundDevices[0] || null;
  }

  function renderNodeSelector() {
    const select = document.getElementById("node-select");
    const cta = document.getElementById("bind-node-cta");
    const lwtPill = document.getElementById("lwt-status-pill");
    if (!select || !cta || !lwtPill) return;

    if (!boundDevices.length) {
      select.style.display = "none";
      cta.style.display = "inline-flex";
      lwtPill.style.display = "none";
      return;
    }

    cta.style.display = "none";
    lwtPill.style.display = "inline-flex";
    select.style.display = "inline-block";

    if (!selectedMac || !boundDevices.some((d) => d.mac_address === selectedMac)) {
      const saved = MotiveApp.getSelectedNodeMac();
      selectedMac = boundDevices.some((d) => d.mac_address === saved)
        ? saved
        : boundDevices[0].mac_address;
      MotiveApp.setSelectedNodeMac(selectedMac);
    }

    select.innerHTML = boundDevices
      .map((d) => {
        const dot = d.is_online ? "●" : "○";
        const sel = d.mac_address === selectedMac ? "selected" : "";
        return `<option value="${d.mac_address}" ${sel}>${dot} ${d.name} (${d.mac_address.slice(-5)})</option>`;
      })
      .join("");

    updateLwtBadge();
  }

  function updateLwtBadge() {
    const dot = document.getElementById("esp-status-dot");
    const txt = document.getElementById("esp-status-text");
    if (!dot || !txt) return;

    if (activeSim !== "live") {
      dot.className = "status-dot warning";
      txt.textContent = "Simulator Mode";
      return;
    }

    const dev = getActiveDevice();
    if (!dev) {
      dot.className = "status-dot";
      txt.textContent = "No Node Bound";
      return;
    }

    if (dev.is_online) {
      dot.className = "status-dot online";
      txt.textContent = "Online · LWT";
    } else {
      dot.className = "status-dot alert";
      txt.textContent = "Offline · LWT";
    }
  }

  function initScrollChoreography() {
    const frame = document.getElementById("hero-3d-frame");
    const hud = document.getElementById("hero-hud-layer");
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!frame || !hud) return;

    let smoothP = 0;

    function tick() {
      const vh = Math.max(window.innerHeight, 600);
      const rawP = Math.max(0, Math.min(1, window.scrollY / (vh * 0.68)));
      smoothP += (rawP - smoothP) * (reduced ? 1 : 0.14);

      const eased = 1 - Math.pow(1 - smoothP, 2.2);
      const scale = 1 - eased * 0.52;
      const translateY = -eased * 16;
      const radius = eased * 44;
      const frameOpacity = 1 - eased * 0.42;

      frame.style.transform = `translate3d(0, ${translateY.toFixed(2)}vh, 0) scale(${scale.toFixed(4)})`;
      frame.style.borderRadius = `${radius.toFixed(1)}px`;
      frame.style.opacity = frameOpacity.toFixed(3);
      frame.classList.toggle("shrunk", eased > 0.14);

      const hudOpacity = Math.max(0, 1 - eased * 1.65);
      const hudLift = -eased * 42;
      hud.style.opacity = hudOpacity.toFixed(3);
      hud.style.transform = `translate3d(0, ${hudLift.toFixed(1)}px, 0)`;
      hud.style.pointerEvents = hudOpacity < 0.12 ? "none" : "";

      if (fanStage) {
        fanStage.setScrollProgress(eased);
      }
      requestAnimationFrame(tick);
    }

    requestAnimationFrame(tick);

    const downBtn = document.getElementById("scroll-to-analytics-btn");
    const upBtn = document.getElementById("scroll-to-top-btn");
    const sheet = document.getElementById("analytics-sheet");
    if (downBtn && sheet) {
      downBtn.addEventListener("click", () => sheet.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
    if (upBtn) {
      upBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
    }
  }

  function updateAdvisor(data, mode, offlineOverride = false) {
    const box = document.getElementById("advisor-box");
    if (!box) return;
    if (offlineOverride) {
      const dev = getActiveDevice();
      box.innerHTML = dev
        ? `<strong>Node Offline (LWT):</strong> ESP32 <span class="mono">${dev.mac_address}</span> disconnected from Mosquitto MQTT (port 1895). Check power supply or WiFiManager connection.`
        : '<strong>No ESP32 Bound Yet:</strong> Open <a href="/settings" style="color:var(--blue-11);text-decoration:underline;">Node Settings</a> to key in your ESP32 MAC address and connect it to MQTT.';
      return;
    }
    if (mode === "overheat") {
      box.innerHTML =
        "<strong>Thermal Emergency:</strong> DS18B20 housing temperature exceeded 45–55°C safety envelope. Disconnect AC power, clear rear grille vents, and inspect winding insulation before restart.";
    } else if (mode === "unbalance") {
      box.innerHTML =
        `<strong>Mechanical Unbalance (${data.vib_rms.toFixed(2)} m/s²):</strong> Severe radial harmonic detected in ADXL345 FFT spectrum. Check blades for attached debris, cracks, or loose hub nut before bearing wear accelerates.`;
    } else if (mode === "obstruction") {
      box.innerHTML =
        `<strong>Intake Obstruction (${data.current_a.toFixed(3)} A / ${data.power_w.toFixed(1)} W):</strong> Elevated AC current load paired with turbulent low-frequency vibration indicates blocked rear intake or dust-clogged grille. Clean rear guard to restore airflow.`;
    } else if (mode === "normal") {
      box.innerHTML =
        `<strong>Healthy Operation (Speed ${data.speed}):</strong> 3-axis vibration (${data.vib_rms.toFixed(2)} m/s²), AC load (${data.current_a.toFixed(3)} A), and motor temperature (${data.temp_c.toFixed(1)}°C) are all within calibrated baseline limits.`;
    } else {
      box.innerHTML =
        "<strong>Standby Mode:</strong> Fan rotor is stationary (0.000 A). ESP32 continues autonomous 84.4 Hz monitoring over MQTT and will wake live diagnostics immediately when switched on.";
    }
  }

  function computeMotorHealth(data, offlineOverride) {
    if (offlineOverride || !data) {
      return { score: null, risk: 0, tier: "OFFLINE", badgeCls: "badge-off", colorCls: "standby", barColor: "#8b8d98", mech: "--", elec: "--", therm: "--" };
    }
    const scores = data.scores || {};
    const sUnbal = Number(scores.Fault_Unbalance || 0);
    const sObstr = Number(scores.Fault_Obstruction || 0);
    const vib = Number(data.vib_rms || 0);
    const curr = Number(data.current_a || 0);
    const temp = Number(data.temp_c || 27);

    // Weighted degradation model (AI Fault + ISO Vibration + Electrical Load + Thermal Stress)
    const pAi    = sUnbal * 55 + sObstr * 35;
    const pVib   = Math.min(25, Math.max(0, (vib - 1.50) / 5.0) * 25);
    const pElec  = Math.min(15, Math.max(0, (curr - 0.205) / 0.050) * 15);
    const pTherm = Math.min(25, Math.max(0, (temp - 38.0) / 20.0) * 25);

    const score = Math.round(Math.max(0, Math.min(100, 100 - pAi - pVib - pElec - pTherm)));
    const risk = 100 - score;

    const mechScore  = Math.round(Math.max(0, Math.min(100, 100 - (sUnbal * 65) - (pVib * 1.4))));
    const elecScore  = Math.round(Math.max(0, Math.min(100, 100 - (sObstr * 45) - (pElec * 3.0))));
    const thermScore = Math.round(Math.max(0, Math.min(100, 100 - (pTherm * 4.0))));

    let tier = "LOW RISK";
    let badgeCls = "badge-normal";
    let colorCls = "";
    let barColor = "#32d74b";

    if (score < 35) {
      tier = "SUDDEN DEATH RISK";
      badgeCls = "badge-unbalance";
      colorCls = "critical";
      barColor = "#ff453a";
    } else if (score < 60) {
      tier = "HIGH FAILURE RISK";
      badgeCls = "badge-unbalance";
      colorCls = "critical";
      barColor = "#ff6b2b";
    } else if (score < 85) {
      tier = "DEGRADING";
      badgeCls = "badge-obstruction";
      colorCls = "degrading";
      barColor = "#ff9f0a";
    }

    return {
      score,
      risk,
      tier,
      badgeCls,
      colorCls,
      barColor,
      mech: `${mechScore}%`,
      elec: `${elecScore}%`,
      therm: `${thermScore}%`,
    };
  }

  function renderFrame(data, pushToChart = true, offlineOverride = false) {
    if (!data) return;
    const mode = offlineOverride ? "off" : MotiveApp.mapTelemetryToVisualState(data);
    setPageVisualState(mode);

    if (fanStage) {
      fanStage.updateState({
        mode,
        speed: offlineOverride ? 0 : (data.speed || 0),
        vibRms: offlineOverride ? 0 : (data.vib_rms || 0),
        currentA: offlineOverride ? 0 : (data.current_a || 0),
        tempC: data.temp_c || 27.4,
        confidence: data.confidence || 0,
      });
    }

    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };

    const dev = getActiveDevice();
    const label = offlineOverride
      ? (dev ? "Node Offline (LWT)" : "No ESP32 Bound")
      : MotiveApp.formatStatusLabel(data.status);

    setText("kpi-status", label);
    setText("kpi-health-chip", offlineOverride ? "OFFLINE" : (mode === "overheat" ? "OVERHEAT" : (data.health || "NORMAL")));
    setText("kpi-confidence", offlineOverride ? "--" : `${((data.confidence || 0) * 100).toFixed(1)}%`);
    setText(
      "hero-alert-text",
      offlineOverride
        ? (dev ? `Waiting for MQTT heartbeat from ${dev.mac_address} on port 1895.` : "Key in your ESP32 MAC address in Node Settings to begin live telemetry.")
        : (data.alert_message || "Real-time Edge Impulse inference active.")
    );
    setText("kpi-vib", Number(offlineOverride ? 0 : (data.vib_rms || 0)).toFixed(2));
    setText("kpi-vib-peak", `${Number(offlineOverride ? 0 : (data.vib_peak || 0)).toFixed(2)} m/s²`);
    setText("kpi-current", Number(offlineOverride ? 0 : (data.current_a || 0)).toFixed(3));
    setText("kpi-power", `${Number(offlineOverride ? 0 : (data.power_w || 0)).toFixed(1)} W`);
    setText("kpi-temp", Number(data.temp_c || 0).toFixed(1));
    setText("kpi-speed-chip", `SPEED ${offlineOverride ? 0 : (data.speed || 0)}`);
    setText(
      "kpi-temp-state",
      data.temp_c >= 55 ? "CRITICAL (>=55°C)" : data.temp_c >= 45 ? "WARNING (>=45°C)" : "Nominal (<45°C)"
    );

    setText("mini-status", label);
    setText("mini-vib", `${Number(offlineOverride ? 0 : (data.vib_rms || 0)).toFixed(2)} m/s²`);
    setText("mini-curr", `${Number(offlineOverride ? 0 : (data.current_a || 0)).toFixed(3)} A`);
    setText("mini-temp", `${Number(data.temp_c || 0).toFixed(1)} °C`);
    setText("mini-speed", `SPEED ${offlineOverride ? 0 : (data.speed || 0)}`);
    setText("sheet-device-id", dev ? `${dev.name} (${dev.mac_address})` : (data.device_id || "Unbound"));

    const rpmApprox = offlineOverride || !data.speed ? 0 : data.speed === 1 ? 920 : data.speed === 2 ? 1180 : 1410;
    setText("hud-mode-label", `~${rpmApprox} RPM`);
    const flowLabel =
      mode === "off"
        ? "Idle"
        : mode === "obstruction"
        ? "Choked / Blocked"
        : mode === "unbalance"
        ? "Turbulent Wobble"
        : "Laminar Clean";
    setText("hud-physics-label", `Airflow: ${flowLabel}`);

    const banner = document.getElementById("reactive-alert-banner");
    const bTitle = document.getElementById("alert-banner-title");
    const bMsg = document.getElementById("alert-banner-msg");
    const bChip = document.getElementById("alert-banner-chip");
    const showAlert = !offlineOverride && (mode === "unbalance" || mode === "obstruction" || mode === "overheat" || data.alert);
    if (banner) {
      banner.classList.toggle("visible", !!showAlert);
      if (bTitle) {
        bTitle.textContent =
          mode === "overheat"
            ? "CRITICAL THERMAL OVERHEAT DETECTED"
            : mode === "unbalance"
            ? "CRITICAL MECHANICAL FAULT: BLADE UNBALANCE"
            : "PREDICTIVE WARNING: AIRFLOW OBSTRUCTION";
      }
      if (bMsg) bMsg.textContent = data.alert_message || "Inspect motor assembly.";
      if (bChip) {
        bChip.textContent = data.health || (mode === "obstruction" ? "WARNING" : "CRITICAL");
        bChip.className = `badge mono ${mode === "obstruction" ? "badge-obstruction" : "badge-unbalance"}`;
      }
    }

    const scores = offlineOverride ? {} : (data.scores || {});
    const updateBar = (key, barId, txtId) => {
      const pct = Math.max(0, Math.min(100, (scores[key] || 0) * 100));
      const bar = document.getElementById(barId);
      const txt = document.getElementById(txtId);
      if (bar) bar.style.width = `${pct.toFixed(1)}%`;
      if (txt) txt.textContent = `${pct.toFixed(1)}%`;
    };
    updateBar("Normal_Running", "score-running-bar", "score-running-txt");
    updateBar("Normal_Off", "score-off-bar", "score-off-txt");
    updateBar("Fault_Unbalance", "score-unbalance-bar", "score-unbalance-txt");
    updateBar("Fault_Obstruction", "score-obstruction-bar", "score-obstruction-txt");

    // Update Motor Health Index & Sudden-Death Risk Meter
    const mh = computeMotorHealth(data, offlineOverride);
    const scoreEl = document.getElementById("health-score-val");
    const riskEl = document.getElementById("failure-risk-val");
    const riskBadge = document.getElementById("health-risk-badge");
    const meterFill = document.getElementById("health-meter-fill");
    if (scoreEl) {
      scoreEl.textContent = mh.score === null ? "--%" : `${mh.score}%`;
      scoreEl.className = `health-score-num mono ${mh.colorCls}`;
    }
    if (riskEl) riskEl.textContent = mh.score === null ? "--" : `${mh.risk}%`;
    if (riskBadge) {
      riskBadge.textContent = mh.tier;
      riskBadge.className = `badge mono ${mh.badgeCls}`;
    }
    if (meterFill) {
      meterFill.style.width = mh.score === null ? "0%" : `${mh.score}%`;
      meterFill.style.background = mh.barColor;
    }
    setText("sub-mech", mh.mech);
    setText("sub-elec", mh.elec);
    setText("sub-therm", mh.therm);
    setText("mini-health", mh.score === null ? "--%" : `${mh.score}%`);

    if (pushToChart && healthChart && !offlineOverride && mh.score !== null) {
      const tsLabel = MotiveApp.formatMyTime(data.created_at || new Date().toISOString());
      healthChart.data.labels.push(tsLabel);
      healthChart.data.datasets[0].data.push(mh.score);
      healthChart.data.datasets[1].data.push(60); // Warning threshold
      healthChart.data.datasets[2].data.push(35); // Sudden-death critical threshold

      if (healthChart.data.labels.length > MAX_HEALTH_POINTS) {
        healthChart.data.labels.shift();
        healthChart.data.datasets.forEach((ds) => ds.data.shift());
      }

      healthChart.data.datasets[0].borderColor = mh.barColor;
      healthChart.data.datasets[0].backgroundColor = `${mh.barColor}26`;
      healthChart.update("none");
    }

    setText("prof-dsp", `${data.dsp_ms ?? 36} ms`);
    setText("prof-nn", `${data.nn_ms ?? 2} ms`);
    setText("prof-hz", `${Number(data.sample_hz || 84.4).toFixed(1)} Hz`);

    updateAdvisor(data, mode, offlineOverride);

    if (pushToChart && chart && !offlineOverride) {
      const tsLabel = MotiveApp.formatMyTime(data.created_at || new Date().toISOString());
      chart.data.labels.push(tsLabel);
      chart.data.datasets[0].data.push(Number(data.vib_rms || 0));
      chart.data.datasets[1].data.push(Number(data.current_a || 0) * 10);
      chart.data.datasets[2].data.push(Number(data.temp_c || 0));

      if (chart.data.labels.length > MAX_CHART_POINTS) {
        chart.data.labels.shift();
        chart.data.datasets.forEach((ds) => ds.data.shift());
      }

      const vibColor =
        mode === "unbalance" || mode === "overheat"
          ? "#ff453a"
          : mode === "obstruction"
          ? "#ff9f0a"
          : "#3d63dd";
      chart.data.datasets[0].borderColor = vibColor;
      chart.data.datasets[0].backgroundColor = `${vibColor}26`;
      chart.update("none");

      setText("chart-frame-count", `${chart.data.labels.length} live frames`);
    }
  }

  function badgeClass(status) {
    if (status === "Fault_Unbalance") return "badge-unbalance";
    if (status === "Fault_Obstruction") return "badge-obstruction";
    if (status === "Normal_Running") return "badge-normal";
    return "badge-off";
  }

  function renderPrognostics(records) {
    const setText = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    const setBar = (barId, txtId, count, total) => {
      const pct = total > 0 ? (count / total) * 100 : 0;
      const bar = document.getElementById(barId);
      const txt = document.getElementById(txtId);
      if (bar) bar.style.width = `${pct.toFixed(1)}%`;
      if (txt) txt.textContent = `${count} (${pct.toFixed(1)}%)`;
    };

    const total = records.length;
    if (!total) {
      setText("prog-avg-health", "--%");
      setText("prog-min-health", "Lowest: --%");
      setText("prog-fault-rate", "0.0%");
      setText("prog-fault-count", "0 / 0 frames");
      setBar("freq-healthy-bar", "freq-healthy-txt", 0, 0);
      setBar("freq-unbal-bar", "freq-unbal-txt", 0, 0);
      setBar("freq-obstr-bar", "freq-obstr-txt", 0, 0);
      setBar("freq-therm-bar", "freq-therm-txt", 0, 0);
      return;
    }

    let sumScore = 0;
    let minScore = 100;
    let unbalCount = 0;
    let obstrCount = 0;
    let thermCount = 0;
    let faultCount = 0;
    const scoreList = [];

    for (const r of records) {
      const mh = computeMotorHealth(r, false);
      const sc = mh.score === null ? 100 : mh.score;
      scoreList.push(sc);
      sumScore += sc;
      if (sc < minScore) minScore = sc;

      const isUnbal = r.status === "Fault_Unbalance";
      const isObstr = r.status === "Fault_Obstruction";
      const isTherm = Number(r.temp_c || 0) >= 45.0;
      if (isUnbal) unbalCount++;
      if (isObstr) obstrCount++;
      if (isTherm) thermCount++;
      if (isUnbal || isObstr || isTherm || sc < 60) faultCount++;
    }

    const healthyCount = Math.max(0, total - faultCount);
    const avgScore = Math.round(sumScore / total);
    const faultPct = (faultCount / total) * 100;

    setText("prog-avg-health", `${avgScore}%`);
    setText("prog-min-health", `Lowest: ${minScore}%`);
    setText("prog-fault-rate", `${faultPct.toFixed(1)}%`);
    setText("prog-fault-count", `${faultCount} / ${total} frames`);

    setBar("freq-healthy-bar", "freq-healthy-txt", healthyCount, total);
    setBar("freq-unbal-bar", "freq-unbal-txt", unbalCount, total);
    setBar("freq-obstr-bar", "freq-obstr-txt", obstrCount, total);
    setBar("freq-therm-bar", "freq-therm-txt", thermCount, total);

    // Trend slope: compare newest half vs older half (records are newest-first)
    const half = Math.max(1, Math.floor(scoreList.length / 2));
    const recentAvg = scoreList.slice(0, half).reduce((a, b) => a + b, 0) / half;
    const olderSlice = scoreList.slice(half);
    const olderAvg = olderSlice.length ? olderSlice.reduce((a, b) => a + b, 0) / olderSlice.length : recentAvg;
    const delta = recentAvg - olderAvg;

    const trendBadge = document.getElementById("prog-trend-badge");
    const urgencyChip = document.getElementById("prog-urgency-chip");
    if (trendBadge) {
      if (recentAvg < 40 || faultPct >= 40) {
        trendBadge.textContent = "IMMINENT FAILURE RISK";
        trendBadge.className = "badge badge-unbalance mono";
      } else if (delta <= -8 || faultPct >= 15) {
        trendBadge.textContent = `DEGRADING (${delta.toFixed(0)}%)`;
        trendBadge.className = "badge badge-obstruction mono";
      } else {
        trendBadge.textContent = "STABLE HEALTH";
        trendBadge.className = "badge badge-normal mono";
      }
    }
    if (urgencyChip) {
      if (minScore < 35 || faultPct >= 30) {
        urgencyChip.textContent = "IMMEDIATE SERVICE";
        urgencyChip.className = "badge badge-unbalance mono";
      } else if (minScore < 70 || faultPct >= 10) {
        urgencyChip.textContent = "SCHEDULE INSPECT";
        urgencyChip.className = "badge badge-obstruction mono";
      } else {
        urgencyChip.textContent = "ROUTINE";
        urgencyChip.className = "badge badge-normal mono";
      }
    }
  }

  function renderTable() {
    const tbody = document.getElementById("telemetry-tbody");
    if (!tbody) return;
    const rows = alertsOnlyFilter ? historyCache.filter((r) => r.alert) : historyCache;

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;padding:28px;color:var(--gray-11);">${
        alertsOnlyFilter ? "No maintenance alerts recorded for this node yet." : "Waiting for MQTT telemetry frames from your bound ESP32 node..."
      }</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .slice(0, 25)
      .map((r) => {
        const mh = computeMotorHealth(r, false);
        const actionCell = r.alert
          ? r.alert_acknowledged
            ? '<span class="badge badge-off">Acknowledged</span>'
            : `<button type="button" class="preset-btn" data-ack-id="${r.id}">Acknowledge</button>`
          : '<span style="color:var(--gray-11);font-size:12px;">—</span>';
        return `
          <tr>
            <td class="mono">${MotiveApp.formatMyTime(r.created_at)}</td>
            <td class="mono">${r.device_id}</td>
            <td><span class="badge ${badgeClass(r.status)}">${MotiveApp.formatStatusLabel(r.status)}</span></td>
            <td><span class="badge ${mh.badgeCls} mono">${mh.score}%</span></td>
            <td class="mono">${(r.confidence * 100).toFixed(1)}%</td>
            <td class="mono">Speed ${r.speed}</td>
            <td class="mono">${Number(r.vib_rms).toFixed(2)} m/s²</td>
            <td class="mono">${Number(r.current_a).toFixed(3)} A · ${Number(r.power_w).toFixed(1)} W</td>
            <td class="mono">${Number(r.temp_c).toFixed(1)} °C</td>
            <td style="text-align:right;">${actionCell}</td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("[data-ack-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = Number(btn.dataset.ackId);
        try {
          await MotiveApp.apiFetch(`/api/v1/telemetry/${id}/acknowledge`, { method: "PATCH" });
          const target = historyCache.find((x) => x.id === id);
          if (target) target.alert_acknowledged = true;
          renderTable();
          MotiveApp.showToast("Maintenance alert acknowledged.", "success");
        } catch (err) {
          MotiveApp.showToast(err.message, "error");
        }
      });
    });
  }

  function resetChart() {
    if (chart) {
      chart.data.labels = [];
      chart.data.datasets.forEach((ds) => { ds.data = []; });
      chart.update("none");
    }
    if (healthChart) {
      healthChart.data.labels = [];
      healthChart.data.datasets.forEach((ds) => { ds.data = []; });
      healthChart.update("none");
    }
  }

  function initHealthChart() {
    const canvas = document.getElementById("healthTrendChart");
    if (!canvas || typeof Chart === "undefined") return;

    const isDark = document.body.classList.contains("dark");
    const gridColor = isDark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";
    const textColor = isDark ? "#b2b3bd" : "#62636c";

    healthChart = new Chart(canvas.getContext("2d"), {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "Motor Health Score (%)",
            data: [],
            borderColor: "#32d74b",
            backgroundColor: "rgba(50, 215, 75, 0.16)",
            borderWidth: 2.5,
            tension: 0.3,
            fill: true,
            pointRadius: 2.5,
          },
          {
            label: "Degrading Threshold (60%)",
            data: [],
            borderColor: "rgba(255, 159, 10, 0.65)",
            borderWidth: 1.4,
            borderDash: [6, 5],
            pointRadius: 0,
            fill: false,
          },
          {
            label: "Sudden-Death Risk (35%)",
            data: [],
            borderColor: "rgba(255, 69, 58, 0.75)",
            borderWidth: 1.4,
            borderDash: [4, 4],
            pointRadius: 0,
            fill: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            labels: { color: textColor, boxWidth: 12, font: { size: 11.5, weight: "600" } },
          },
        },
        scales: {
          x: {
            grid: { color: gridColor },
            ticks: { color: textColor, maxTicksLimit: 8, font: { size: 11 } },
          },
          y: {
            min: 0,
            max: 100,
            grid: { color: gridColor },
            ticks: { color: textColor, font: { size: 11 }, callback: (v) => `${v}%` },
          },
        },
      },
    });

    window.addEventListener("motive:theme-changed", (ev) => {
      if (!healthChart) return;
      const dark = ev.detail.theme === "dark";
      const gc = dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";
      const tc = dark ? "#b2b3bd" : "#62636c";
      healthChart.options.plugins.legend.labels.color = tc;
      healthChart.options.scales.x.grid.color = gc;
      healthChart.options.scales.x.ticks.color = tc;
      healthChart.options.scales.y.grid.color = gc;
      healthChart.options.scales.y.ticks.color = tc;
      healthChart.update();
    });
  }

  function initChart() {
    const canvas = document.getElementById("telemetryChart");
    if (!canvas || typeof Chart === "undefined") return;

    const isDark = document.body.classList.contains("dark");
    const gridColor = isDark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";
    const textColor = isDark ? "#b2b3bd" : "#62636c";

    chart = new Chart(canvas.getContext("2d"), {
      type: "line",
      data: {
        labels: [],
        datasets: [
          {
            label: "Vibration RMS (m/s²)",
            data: [],
            borderColor: "#3d63dd",
            backgroundColor: "rgba(61, 99, 221, 0.14)",
            borderWidth: 2.2,
            tension: 0.32,
            fill: true,
            pointRadius: 2,
          },
          {
            label: "AC Current (×10 A)",
            data: [],
            borderColor: "#32d74b",
            backgroundColor: "transparent",
            borderWidth: 2,
            tension: 0.32,
            pointRadius: 1.5,
          },
          {
            label: "Motor Temp (°C)",
            data: [],
            borderColor: "#ff9f0a",
            backgroundColor: "transparent",
            borderWidth: 1.8,
            borderDash: [5, 4],
            tension: 0.25,
            pointRadius: 1.5,
            yAxisID: "yTemp",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: {
          legend: {
            labels: { color: textColor, boxWidth: 12, font: { size: 11.5, weight: "600" } },
          },
        },
        scales: {
          x: {
            grid: { color: gridColor },
            ticks: { color: textColor, maxTicksLimit: 8, font: { size: 11 } },
          },
          y: {
            beginAtZero: true,
            grid: { color: gridColor },
            ticks: { color: textColor, font: { size: 11 } },
          },
          yTemp: {
            position: "right",
            suggestedMin: 20,
            suggestedMax: 60,
            grid: { drawOnChartArea: false },
            ticks: { color: "#ff9f0a", font: { size: 11 } },
          },
        },
      },
    });

    window.addEventListener("motive:theme-changed", (ev) => {
      if (!chart) return;
      const dark = ev.detail.theme === "dark";
      const gc = dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";
      const tc = dark ? "#b2b3bd" : "#62636c";
      chart.options.plugins.legend.labels.color = tc;
      chart.options.scales.x.grid.color = gc;
      chart.options.scales.x.ticks.color = tc;
      chart.options.scales.y.grid.color = gc;
      chart.options.scales.y.ticks.color = tc;
      chart.update();
    });
  }

  async function loadSelectedNodeData() {
    try {
      const macQuery = selectedMac ? `&device_mac=${encodeURIComponent(selectedMac)}` : "";
      const sumQuery = selectedMac ? `?device_mac=${encodeURIComponent(selectedMac)}` : "";
      const [sumRes, histRes] = await Promise.all([
        MotiveApp.apiFetch(`/api/v1/telemetry/summary${sumQuery}`),
        MotiveApp.apiFetch(`/api/v1/telemetry/history?limit=120${macQuery}`),
      ]);

      boundDevices = (sumRes.data && sumRes.data.devices) || [];
      renderNodeSelector();

      historyCache = (histRes.data && histRes.data.items) || [];
      renderTable();
      renderPrognostics(historyCache);
      resetChart();

      const dev = getActiveDevice();
      const isOnline = dev ? !!dev.is_online : false;

      if (activeSim === "live") {
        if (historyCache.length > 0 && isOnline) {
          historyCache
            .slice(0, MAX_CHART_POINTS)
            .reverse()
            .forEach((rec) => renderFrame(rec, true, false));
        } else {
          if (historyCache.length > 0) {
            historyCache
              .slice(0, MAX_CHART_POINTS)
              .reverse()
              .forEach((rec) => renderFrame(rec, true, false));
          }
          renderFrame(historyCache[0] || SIM_PROFILES.off, false, !isOnline);
        }
      }
      updateLwtBadge();
    } catch (_) {
      renderFrame(SIM_PROFILES.off, false, true);
    }
  }

  function connectWebSocket() {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${window.location.host}/ws/telemetry`;

    function open() {
      const ws = new WebSocket(wsUrl);
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);

          // Real-Time MQTT LWT Online/Offline Notification
          if (msg.type === "device_status" && msg.payload) {
            const updated = msg.payload;
            const idx = boundDevices.findIndex((d) => d.mac_address === updated.mac_address);
            if (idx >= 0) boundDevices[idx] = updated;
            else boundDevices.push(updated);
            renderNodeSelector();

            if (updated.mac_address === selectedMac && activeSim === "live") {
              if (!updated.is_online) {
                renderFrame(historyCache[0] || SIM_PROFILES.off, false, true);
                MotiveApp.showToast(`${updated.name} went OFFLINE (MQTT LWT).`, "warning");
              } else {
                MotiveApp.showToast(`${updated.name} is now ONLINE (MQTT LWT).`, "success");
              }
            }
          }

          // Real-Time MQTT Telemetry Frame
          if (msg.type === "telemetry" && msg.payload) {
            const rec = msg.payload;
            const mac = rec.mac_address || rec.device_id;
            const devIdx = boundDevices.findIndex((d) => d.mac_address === mac);
            if (devIdx >= 0 && !boundDevices[devIdx].is_online) {
              boundDevices[devIdx].is_online = true;
              boundDevices[devIdx].lwt_status = "online";
              renderNodeSelector();
            }

            if (!selectedMac || mac === selectedMac) {
              historyCache.unshift(rec);
              if (historyCache.length > 200) historyCache.pop();
              renderTable();
              if (activeSim === "live") {
                renderPrognostics(historyCache);
                renderFrame(rec, true, false);
              }
            }
          }
        } catch (_) {}
      };
      ws.onclose = () => setTimeout(open, 3500);
    }

    open();
  }

  function setSimMode(key) {
    activeSim = key;
    document.querySelectorAll("[data-sim]").forEach((b) => {
      b.classList.toggle("active", b.dataset.sim === key);
    });

    if (simInterval) {
      clearInterval(simInterval);
      simInterval = null;
    }

    if (key === "live") {
      updateLwtBadge();
      const dev = getActiveDevice();
      const online = dev ? !!dev.is_online : false;
      renderPrognostics(historyCache);
      renderFrame(historyCache[0] || SIM_PROFILES.off, false, !online);
      MotiveApp.showToast("Switched to Live ESP32 MQTT stream.", "info", 2200);
      return;
    }

    const base = SIM_PROFILES[key];
    if (!base) return;
    updateLwtBadge();

    const emitSimFrame = () => {
      const frame = Object.assign({}, base, {
        vib_rms: jitter(base.vib_rms, 0.04),
        vib_peak: jitter(base.vib_peak, 0.05),
        current_a: jitter(base.current_a, 0.015),
        power_w: jitter(base.power_w, 0.015),
        temp_c: jitter(base.temp_c, 0.006),
        created_at: new Date().toISOString(),
      });
      simHistoryCache.unshift(frame);
      if (simHistoryCache.length > 60) simHistoryCache.pop();
      renderPrognostics(simHistoryCache);
      renderFrame(frame, true, false);
    };

    emitSimFrame();
    simInterval = setInterval(emitSimFrame, 1800);
  }

  document.addEventListener("DOMContentLoaded", async () => {
    const user = await MotiveApp.requireAuth();
    if (!user) return;

    // Show interactive simulation dock ONLY when toggled ON in Node Settings!
    const simDock = document.getElementById("sim-deck-container");
    if (simDock && MotiveApp.getSimulationEnabled()) {
      simDock.style.display = "flex";
    }

    if (typeof MotiveFanStage !== "undefined") {
      fanStage = new MotiveFanStage("#dashboard-3d-stage", {
        cinemaMode: false,
        interactive: true,
        offsetX: 0,
        preset: "iso",
      });
    }

    initScrollChoreography();
    initHealthChart();
    initChart();

    const nodeSelect = document.getElementById("node-select");
    if (nodeSelect) {
      nodeSelect.addEventListener("change", () => {
        selectedMac = nodeSelect.value;
        MotiveApp.setSelectedNodeMac(selectedMac);
        loadSelectedNodeData();
      });
    }

    document.querySelectorAll("[data-cam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-cam]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        if (fanStage) fanStage.setPreset(btn.dataset.cam);
      });
    });

    const pauseBtn = document.getElementById("twin-pause-btn");
    if (pauseBtn) {
      let isPaused = false;
      pauseBtn.addEventListener("click", () => {
        isPaused = !isPaused;
        pauseBtn.setAttribute("aria-pressed", isPaused ? "true" : "false");
        pauseBtn.textContent = isPaused ? "Resume" : "Pause";
        if (fanStage) fanStage.setPaused(isPaused);
      });
    }

    document.querySelectorAll("[data-sim]").forEach((btn) => {
      btn.addEventListener("click", () => setSimMode(btn.dataset.sim));
    });

    const fAll = document.getElementById("filter-all-btn");
    const fAlerts = document.getElementById("filter-alerts-btn");
    if (fAll && fAlerts) {
      fAll.addEventListener("click", () => {
        alertsOnlyFilter = false;
        fAll.classList.add("active");
        fAlerts.classList.remove("active");
        renderTable();
      });
      fAlerts.addEventListener("click", () => {
        alertsOnlyFilter = true;
        fAlerts.classList.add("active");
        fAll.classList.remove("active");
        renderTable();
      });
    }

    selectedMac = MotiveApp.getSelectedNodeMac();
    await loadSelectedNodeData();
    connectWebSocket();
  });
})();
