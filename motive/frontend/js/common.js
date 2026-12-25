/**
 * MOTIVE Shared UI Utilities — Auth Guard, Theme Engine, Toasts, Simulation & Node Prefs
 * Strictly zero localStorage session tokens (HttpOnly JWT cookie only).
 */
(function (global) {
  "use strict";

  const THEME_KEY = "motive_ui_theme";
  const SIM_KEY = "motive_simulation_mode";
  const ACTIVE_MAC_KEY = "motive_active_mac";

  function applyTheme(mode) {
    const body = document.body;
    if (mode === "light") {
      body.classList.remove("dark");
      body.classList.add("light");
    } else {
      body.classList.remove("light");
      body.classList.add("dark");
    }
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch (_) {}
  }

  function initTheme() {
    let saved = "dark";
    try {
      saved = localStorage.getItem(THEME_KEY) || "dark";
    } catch (_) {}
    applyTheme(saved);

    const btn = document.getElementById("theme-toggle-btn");
    if (btn) {
      btn.addEventListener("click", () => {
        const next = document.body.classList.contains("dark") ? "light" : "dark";
        applyTheme(next);
        window.dispatchEvent(new CustomEvent("motive:theme-changed", { detail: { theme: next } }));
      });
    }
  }

  function getSimulationEnabled() {
    try {
      return localStorage.getItem(SIM_KEY) === "true";
    } catch (_) {
      return false;
    }
  }

  function setSimulationEnabled(enabled) {
    try {
      localStorage.setItem(SIM_KEY, enabled ? "true" : "false");
    } catch (_) {}
  }

  function getSelectedNodeMac() {
    try {
      return localStorage.getItem(ACTIVE_MAC_KEY) || "";
    } catch (_) {
      return "";
    }
  }

  function setSelectedNodeMac(mac) {
    try {
      if (mac) localStorage.setItem(ACTIVE_MAC_KEY, mac);
      else localStorage.removeItem(ACTIVE_MAC_KEY);
    } catch (_) {}
  }

  function showToast(message, type = "info", durationMs = 3800) {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(-6px)";
      el.style.transition = "all 0.25s ease";
      setTimeout(() => el.remove(), 260);
    }, durationMs);
  }

  async function apiFetch(url, options = {}) {
    const opts = Object.assign(
      {
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      },
      options
    );
    const resp = await fetch(url, opts);
    let json = null;
    try {
      json = await resp.json();
    } catch (_) {
      json = { success: false, message: `HTTP ${resp.status}` };
    }
    if (!resp.ok) {
      const msg = (json && (json.message || json.detail)) || `Request failed (${resp.status})`;
      const err = new Error(msg);
      err.status = resp.status;
      throw err;
    }
    return json;
  }

  async function requireAuth() {
    try {
      const res = await apiFetch("/api/v1/users/me", { method: "GET" });
      const user = res.data && res.data.user;
      if (!user) throw new Error("Unauthenticated");

      const nameEl = document.getElementById("sidebar-user-name");
      const roleEl = document.getElementById("sidebar-user-role");
      const avatarEl = document.getElementById("sidebar-user-avatar");
      if (nameEl) nameEl.textContent = user.username;
      if (roleEl) roleEl.textContent = user.role === "admin" ? "Lead Engineer" : "Operator";
      if (avatarEl) {
        avatarEl.textContent = (user.username || "M").charAt(0).toUpperCase();
        avatarEl.title = `${user.username} (${user.email})`;
      }
      return user;
    } catch (_) {
      window.location.href = "/login";
      return null;
    }
  }

  function bindLogout() {
    const btn = document.getElementById("sidebar-logout-btn");
    if (!btn) return;
    btn.addEventListener("click", async () => {
      try {
        await apiFetch("/api/v1/auth/logout", { method: "POST" });
      } catch (_) {}
      window.location.href = "/login";
    });
  }

  function setFooterYear() {
    const el = document.getElementById("year");
    if (el) el.textContent = String(new Date().getFullYear());
  }

  function mapTelemetryToVisualState(data) {
    if (!data) return "off";
    if (data.temp_c >= 45.0 && data.health === "CRITICAL") return "overheat";
    if (data.status === "Fault_Unbalance") return "unbalance";
    if (data.status === "Fault_Obstruction") return "obstruction";
    if (data.temp_c >= 45.0) return "overheat";
    if (data.status === "Normal_Running") return "normal";
    return "off";
  }

  function formatStatusLabel(status) {
    switch (status) {
      case "Normal_Off": return "Standby (Off)";
      case "Normal_Running": return "Normal Running";
      case "Fault_Unbalance": return "Fault: Blade Unbalance";
      case "Fault_Obstruction": return "Fault: Airflow Obstruction";
      default: return status || "Unknown";
    }
  }

  function formatMyTime(iso) {
    if (!iso) return "--";
    try {
      const d = new Date(iso);
      return d.toLocaleTimeString("en-MY", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });
    } catch (_) {
      return iso;
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    bindLogout();
    setFooterYear();
  });

  global.MotiveApp = {
    showToast,
    apiFetch,
    requireAuth,
    getSimulationEnabled,
    setSimulationEnabled,
    getSelectedNodeMac,
    setSelectedNodeMac,
    mapTelemetryToVisualState,
    formatStatusLabel,
    formatMyTime,
  };
})(window);
