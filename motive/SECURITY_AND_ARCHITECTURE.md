# MOTIVE — Security Controls, TinyML Pipeline & Prognostics Architecture (`SECURITY_AND_ARCHITECTURE.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English (Current)](SECURITY_AND_ARCHITECTURE.md)**
* 🇲🇾 **[Bahasa Melayu](SECURITY_AND_ARCHITECTURE_MY.md)**

---

---

## 1. Security Controls (`DEVELOPMENT.md` Compliance Matrix)

| Mandate | Implementation in MOTIVE |
| :--- | :--- |
| **No LocalStorage Session Tokens** | JWT stored exclusively in `HttpOnly`, `SameSite=Lax` (`Secure` in HTTPS prod) cookie (`motive_session`). |
| **Server-Side Role & Auth Checks** | Enforced via FastAPI dependencies `get_current_user` and `require_admin` in `app/api/deps.py`. |
| **Email OTP Verification & Reset** | Cryptographic 6-digit OTP via `secrets.randbelow`, 10-minute GMT+8 expiry, max 5 attempts, single-use, dispatched via Resend (`motive@mail.your-domain.com`). |
| **Rate Limiting & Account Lockout** | Sliding-window IP rate limiter (`app/core/rate_limit.py`) on `/login`, `/register`, `/verify-otp`, `/forgot-password`, `/reset-password`; 15-minute account lock after 5 consecutive failed logins. |
| **Password Strength & Hashing** | Server-side enforcement (8+ chars, uppercase, lowercase, digit, symbol) before Bcrypt (12 rounds). |
| **Ownership Enforcement (Anti-BOLA/IDOR)** | Every device update/unbind, telemetry query, alert acknowledgement, and WebSocket push filters strictly by `owner_id == current_user.id`. Unclaimed ESP32 MACs are never exposed to other accounts. |
| **SQL Injection Prevention** | 100% parameterized SQLAlchemy 2.0 ORM queries; zero raw string interpolation. |
| **CSRF & Security Headers** | `SecurityAndTracingMiddleware` validates `Origin`/`Referer` on browser state-changing requests and injects `X-Request-ID`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy`. |
| **Non-Root Container Hardening** | `motive_backend` executes as unprivileged `appuser`. |

---

## 2. End-to-End Edge AI (TinyML) Architecture

### Dataset Engineering
* **Total Captured Data:** 27 clean 60-second clips (**136,711 samples** at **~84.38 Hz**) across 4 operational classes (`Normal_Off`, `Normal_Running` Speeds 1–3, `Fault_Unbalance` Speeds 1–2, `Fault_Obstruction` Speeds 1–3).
* **Timestamp Regularization (`prepare_clean_dataset.py`):** Edge Impulse computes per-file sample rate from `ts[1] - ts[0]`. Uniform `11.85 ms` (`84.39 Hz`) timestamps eliminated USB serial jitter warping (`75.57%` → **`100.00%`** unseen test accuracy).
* **Stratified Clip-Level Split:** Exact **18 Train / 9 Test** split guaranteeing 2 training clips and 1 completely unseen 60-second test clip for every `(class, speed)` combination.

### Dual-Block Impulse Design (`motive-project-1`)
1. **Windowing:** `2000 ms` window size (`168` samples @ `84.4 Hz`), `500 ms` stride, zero-pad enabled.
2. **Block 1 — Spectral Analysis (`accX, accY, accZ`):** Filter = `none` (gravity baseline subtracted at boot), FFT length = `128`, log spectrum + overlapping FFT frames → extracts harmonic frequency signatures of mechanical unbalance and aerodynamic turbulence.
3. **Block 2 — Flatten (`currentRms`, `Scale axes = 10`):** Extracts DC load envelope statistics (mean, min, max, RMS, std) without high-pass/FFT attenuation, cleanly separating `Normal_Running` Speed 3 (`~0.198–0.208 A`) from `Fault_Obstruction` (`~0.209–0.243 A`).
4. **Decoupled Temperature (`tempC` excluded from ML):** Excluded from the 2-second AI classifier to prevent ambient/thermal-inertia overfitting; retained on ESP32 for live telemetry and deterministic thermal overheat protection (`>= 45°C` Warning, `>= 55°C` Critical).
5. **Classifier:** Fully connected Neural Network (`214` inputs → `Dense 20` → `Dense 10` → `4` softmax outputs), `Auto-weight classes` enabled, deployed via **EON™ Compiler (`Quantized int8`)**.

### Verified On-Device ESP32 Performance
* **Unseen Stratified Test Accuracy (`int8`):** **`100.00%`** (`1,053 / 1,053` windows, F1 = `1.00` all classes)
* **Measured Real ESP32 Latency:** **`4 ms` DSP + `1 ms` NN = `5 ms` total** (vs 38 ms estimate)
* **Footprint:** **`2.7 KB` RAM** (<0.6% of ESP32 SRAM) and **`18.0 KB` Flash** (<0.5% of Flash)

---

## 3. Motor Health Index (0–100%) & Sudden-Death Prognostic Model

To provide intuitive condition-based monitoring and early sudden-death risk prediction, MOTIVE computes a composite **Motor Health Score (`0–100%`)** synchronized across firmware and dashboard:

$$\text{Health Score} = \text{clamp}_{0}^{100}\Big(100 - P_{\text{AI}} - P_{\text{Vib}} - P_{\text{Elec}} - P_{\text{Therm}}\Big)$$

Where:
* **$P_{\text{AI}}$ (Edge AI Fault Penalty, max 55 pts):** `score_unbalance × 55 + score_obstruction × 35`
* **$P_{\text{Vib}}$ (Mechanical Vibration Severity, max 25 pts):** Scales linearly from `1.50 m/s²` to `6.50 m/s²`
* **$P_{\text{Elec}}$ (Electrical Overload, max 15 pts):** Scales linearly from `0.215 A` to `0.265 A`
* **$P_{\text{Therm}}$ (Thermal Stress, max 25 pts):** Scales linearly from `38.0°C` to `58.0°C`

### Risk Tiers & Maintenance Urgency
| Health Score | Failure Risk | Tier Badge | Recommended Action |
| :---: | :---: | :--- | :--- |
| **`85 – 100%`** | `0 – 15%` | **LOW RISK** | Routine operation |
| **`60 – 84%`** | `16 – 40%` | **DEGRADING** | Schedule grille cleaning / blade inspection |
| **`35 – 59%`** | `41 – 65%` | **HIGH FAILURE RISK** | Inspect rotor balance, bearings & intake immediately |
| **`0 – 34%`** | `66 – 100%` | **SUDDEN DEATH RISK** | Immediate shutdown to prevent winding burnout or mechanical failure |
