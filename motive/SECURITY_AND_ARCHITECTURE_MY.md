# MOTIVE — Kawalan Keselamatan, Saluran Paip TinyML & Seni Bina Prognostik (`SECURITY_AND_ARCHITECTURE_MY.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English](SECURITY_AND_ARCHITECTURE.md)**
* 🇲🇾 **[Bahasa Melayu (Semasa)](SECURITY_AND_ARCHITECTURE_MY.md)**

---

## 1. Matriks Kawalan Keselamatan

| Keperluan Keselamatan | Pelaksanaan Dalam MOTIVE |
| :--- | :--- |
| **Tiada Token Sesi dalam LocalStorage** | JWT disimpan secara eksklusif dalam cookie `HttpOnly`, `SameSite=Lax` (`Secure` untuk HTTPS produksi). |
| **Pengesahan Peranan di Pelayan** | Dikuatkuasakan sepenuhnya melalui *dependency* FastAPI (`get_current_user`, `require_admin`). |
| **Pengesahan OTP Emel & Reset Kata Laluan** | OTP kriptografi 6-digit (`secrets.randbelow`), tamat tempoh 10 minit GMT+8, maks 5 cubaan, sekali guna melalui API Resend. |
| **Had Kadar & Kunci Akaun** | Penapis kadar IP (*sliding-window*) pada semua endpoint auth; kunci akaun 15 minit selepas 5 cubaan log masuk gagal. |
| **Kekuatan Kata Laluan & Bcrypt** | Validasi pelayan (8+ aksara, huruf besar, kecil, nombor, simbol) sebelum *hashing* Bcrypt (12 pusingan). |
| **Pengasingan Pemilikan (Anti-BOLA/IDOR)** | Setiap pertanyaan peranti, sejarah telemetri, pengesahan amaran, dan strim WebSocket ditapis ketat mengikut `owner_id`. |
| **Perlindungan SQL Injection & CSRF** | 100% pertanyaan ORM berparameter SQLAlchemy 2.0; middleware mengesahkan `Origin`/`Referer` serta menyuntik `X-Request-ID`, `X-Frame-Options`, dan `X-Content-Type-Options`. |
| **Kontena Bukan Root** | `motive_backend` berjalan sebagai pengguna tanpa keistimewaan `appuser`. |

---

## 2. Seni Bina Edge AI (TinyML) Hujung ke Hujung

* **Kejuruteraan Dataset:** 27 klip rakaman 60 saat (**136,711 sampel** pada **~84.38 Hz**) merangkumi 4 kelas (`Normal_Off`, `Normal_Running` Speed 1–3, `Fault_Unbalance` Speed 1–2, `Fault_Obstruction` Speed 1–3). Penyeragaman sela masa `11.85 ms` dan pembahagian berstrata ikut klip penuh (**18 Latihan / 9 Ujian baharu**) meningkatkan ketepatan ujian kepada **100.00%**.
* **Reka Bentuk Impulse 2-Blok (`motive-project-1`):**
  1. **Spectral Analysis (FFT 128)** pada getaran `accX, accY, accZ` (penapis `none`, graviti ditolak semasa boot).
  2. **Flatten (skala `10×`)** pada `currentRms` untuk mengekalkan paras beban arus DC.
  3. **`tempC` Diasingkan:** Tidak dimasukkan ke dalam model AI 2 saat untuk elak *overfitting* suhu bilik; berfungsi sebagai perlindungan *overheat* bebas (`>= 45°C` Amaran, `>= 55°C` Kritikal).
* **Prestasi Atas Perkakasan ESP32 Sebenar:** Ketepatan ujian `Quantized int8` **100.00%** (`1,053/1,053` tetingkap, F1 = `1.00`), masa inferens sebenar **`5 ms`** (`4 ms` DSP + `1 ms` NN), **`2.7 KB` RAM**, dan **`18.0 KB` Flash**.

---

## 3. Model Indeks Kesihatan Motor (`0–100%`) & Ramalan *Sudden-Death*

$$\text{Health Score} = \text{clamp}_{0}^{100}\Big(100 - P_{\text{AI}} - P_{\text{Vib}} - P_{\text{Elec}} - P_{\text{Therm}}\Big)$$

* **$P_{\text{AI}}$ (Penalti Kerosakan AI, maks 55):** `score_unbalance × 55 + score_obstruction × 35`
* **$P_{\text{Vib}}$ (Getaran Mekanikal, maks 25):** Naik linear dari `1.50 m/s²` ke `6.50 m/s²`
* **$P_{\text{Elec}}$ (Beban Arus, maks 15):** Naik linear dari `0.215 A` ke `0.265 A`
* **$P_{\text{Therm}}$ (Tekanan Suhu, maks 25):** Naik linear dari `38.0°C` ke `58.0°C`

| Markah Kesihatan | Risiko Kegagalan | Tahap Risiko | Cadangan Tindakan |
| :---: | :---: | :--- | :--- |
| **`85 – 100%`** | `0 – 15%` | **LOW RISK** | Operasi normal rutin |
| **`60 – 84%`** | `16 – 40%` | **DEGRADING** | Jadualkan pembersihan jeriji / pemeriksaan bilah |
| **`35 – 59%`** | `41 – 65%` | **HIGH FAILURE RISK** | Periksa keseimbangan bilah, galas & aliran udara segera |
| **`0 – 34%`** | `66 – 100%` | **SUDDEN DEATH RISK** | Matikan motor serta-merta bagi mengelakkan kegagalan penuh |
