/**
 * MOTIVE Login Gateway — Full-Bleed Reactive 3D Fan Showcase + Secure Cookie Auth
 */
(function () {
  "use strict";

  const SHOWCASE_SCENES = [
    { mode: "normal",      label: "Normal Running · Speed 2", vib: "1.14 m/s²", curr: "0.182 A", temp: "31.2 °C", speed: 2, vibNum: 1.14, tempNum: 31.2 },
    { mode: "unbalance",   label: "Fault: Blade Unbalance",   vib: "6.28 m/s²", curr: "0.209 A", temp: "34.8 °C", speed: 2, vibNum: 6.28, tempNum: 34.8 },
    { mode: "obstruction", label: "Fault: Airflow Blocked",   vib: "1.94 m/s²", curr: "0.241 A", temp: "33.1 °C", speed: 3, vibNum: 1.94, tempNum: 33.1 },
  ];

  function switchView(name) {
    ["login", "register", "otp", "forgot"].forEach((id) => {
      const el = document.getElementById(`${id}-view`);
      if (el) el.style.display = id === name ? "block" : "none";
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    // Redirect straight to dashboard if already authenticated via HttpOnly cookie
    fetch("/api/v1/users/me", { credentials: "same-origin" })
      .then((r) => {
        if (r.ok) window.location.href = "/";
      })
      .catch(() => {});

    // View switchers
    document.querySelectorAll("[data-switch-view]").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.switchView));
    });

    // Initialize Full-Bleed 3D Fan Cinema Stage
    let fanStage = null;
    let paused = false;
    let sceneIndex = 0;

    function applyShowcase(idx) {
      const sc = SHOWCASE_SCENES[idx % SHOWCASE_SCENES.length];
      document.documentElement.setAttribute("data-fan-state", sc.mode);
      document.body.setAttribute("data-fan-state", sc.mode);

      const st = document.getElementById("showcase-status");
      const vb = document.getElementById("showcase-vib");
      const cr = document.getElementById("showcase-curr");
      const tp = document.getElementById("showcase-temp");
      if (st) st.textContent = sc.label;
      if (vb) vb.textContent = sc.vib;
      if (cr) cr.textContent = sc.curr;
      if (tp) tp.textContent = sc.temp;

      if (fanStage) {
        fanStage.updateState({
          mode: sc.mode,
          speed: sc.speed,
          vibRms: sc.vibNum,
          tempC: sc.tempNum,
        });
      }
    }

    if (typeof MotiveFanStage !== "undefined") {
      fanStage = new MotiveFanStage("#login-3d-stage", {
        cinemaMode: true,
        interactive: false,
        offsetX: -0.55,
        preset: "iso",
      });
      applyShowcase(0);
    }

    // Cycle showcase states every 5.5 seconds to demonstrate reactive page theme
    setInterval(() => {
      if (paused) return;
      sceneIndex = (sceneIndex + 1) % SHOWCASE_SCENES.length;
      applyShowcase(sceneIndex);
    }, 5500);

    // Pause / Resume button
    const pauseBtn = document.getElementById("cinema-pause-btn");
    const pauseIcon = document.getElementById("cinema-pause-icon");
    if (pauseBtn) {
      pauseBtn.addEventListener("click", () => {
        paused = !paused;
        pauseBtn.setAttribute("aria-pressed", paused ? "true" : "false");
        if (fanStage) fanStage.setPaused(paused);
        if (pauseIcon) {
          pauseIcon.innerHTML = paused
            ? '<polygon points="6 4 20 12 6 20 6 4"></polygon>'
            : '<rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect>';
        }
      });
    }

    // 1. Login Form
    const loginForm = document.getElementById("login-form");
    if (loginForm) {
      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = document.getElementById("login-submit-btn");
        const identifier = document.getElementById("login-identifier").value.trim();
        const password = document.getElementById("login-password").value;

        btn.disabled = true;
        btn.textContent = "Verifying...";
        try {
          await MotiveApp.apiFetch("/api/v1/auth/login", {
            method: "POST",
            body: JSON.stringify({ identifier, password }),
          });
          MotiveApp.showToast("Signed in. Launching MOTIVE Studio...", "success");
          setTimeout(() => {
            window.location.href = "/";
          }, 400);
        } catch (err) {
          MotiveApp.showToast(err.message || "Sign in failed.", "error");
          btn.disabled = false;
          btn.textContent = "Sign in to studio";
        }
      });
    }

    // 2. Register Form
    const regForm = document.getElementById("register-form");
    if (regForm) {
      regForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const username = document.getElementById("reg-username").value.trim();
        const email = document.getElementById("reg-email").value.trim();
        const password = document.getElementById("reg-password").value;
        try {
          const res = await MotiveApp.apiFetch("/api/v1/auth/register", {
            method: "POST",
            body: JSON.stringify({ username, email, password }),
          });
          MotiveApp.showToast(res.message, "success", 5000);
          document.getElementById("otp-email").value = email;
          switchView("otp");
        } catch (err) {
          MotiveApp.showToast(err.message, "error");
        }
      });
    }

    // 3. Verify OTP Form
    const otpForm = document.getElementById("otp-form");
    if (otpForm) {
      otpForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const email = document.getElementById("otp-email").value.trim();
        const code = document.getElementById("otp-code").value.trim();
        try {
          await MotiveApp.apiFetch("/api/v1/auth/verify-otp", {
            method: "POST",
            body: JSON.stringify({ email, code }),
          });
          MotiveApp.showToast("Account verified! Redirecting...", "success");
          setTimeout(() => {
            window.location.href = "/";
          }, 450);
        } catch (err) {
          MotiveApp.showToast(err.message, "error");
        }
      });
    }

    // 4. Forgot & Reset Password Forms
    const forgotForm = document.getElementById("forgot-form");
    const resetForm = document.getElementById("reset-form");
    if (forgotForm) {
      forgotForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const email = document.getElementById("forgot-email").value.trim();
        try {
          const res = await MotiveApp.apiFetch("/api/v1/auth/forgot-password", {
            method: "POST",
            body: JSON.stringify({ email }),
          });
          MotiveApp.showToast(res.message, "success", 5000);
          if (resetForm) resetForm.style.display = "flex";
        } catch (err) {
          MotiveApp.showToast(err.message, "error");
        }
      });
    }
    if (resetForm) {
      resetForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const email = document.getElementById("forgot-email").value.trim();
        const code = document.getElementById("reset-code").value.trim();
        const new_password = document.getElementById("reset-password").value;
        try {
          const res = await MotiveApp.apiFetch("/api/v1/auth/reset-password", {
            method: "POST",
            body: JSON.stringify({ email, code, new_password }),
          });
          MotiveApp.showToast(res.message, "success");
          switchView("login");
        } catch (err) {
          MotiveApp.showToast(err.message, "error");
        }
      });
    }
  });
})();
