# MOTIVE — Rujukan API, MQTT & WebSocket (`API_DOCUMENTATION_MY.md`)

## 📑 Language Options / Pilihan Bahasa
* 🇬🇧 **[English](API_DOCUMENTATION.md)**
* 🇲🇾 **[Bahasa Melayu (Semasa)](API_DOCUMENTATION_MY.md)**

---

Semua titik hujung (*endpoint*) REST memulangkan sampul JSON seragam:

```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": { ... },
  "error": null
}
```

Setiap respons HTTP turut menyertakan header `X-Request-ID`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, dan `Referrer-Policy: strict-origin-when-cross-origin`.

---

## 1. Kesihatan Sistem

| Kaedah | Endpoint | Akses | Penerangan |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/health` | Awam | Menguji sambungan PostgreSQL (`SELECT 1`), status subscriber MQTT Mosquitto, dan memulangkan cap masa Malaysia (GMT+8). |

---

## 2. Pengesahan Akaun & Kitar Hayat (OTP Resend + HttpOnly JWT)

Token sesi dikeluarkan secara eksklusif sebagai cookie **`HttpOnly`**, **`SameSite=Lax`** (`motive_session`) dan tidak pernah disimpan dalam `localStorage`.

| Kaedah | Endpoint | Had Kadar | Penerangan |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/v1/auth/register` | 6 / min | Mengesahkan kekuatan kata laluan, *hash* Bcrypt, mencipta akaun tidak aktif, dan menghantar OTP 6-digit melalui Resend. |
| `POST` | `/api/v1/auth/verify-otp` | 10 / min | Mengesahkan OTP 6-digit (tamat tempoh 10 minit, maks 5 cubaan, sekali guna), mengaktifkan akaun & mengeluarkan cookie JWT. |
| `POST` | `/api/v1/auth/login` | 12 / min | Log masuk menggunakan emel/nama pengguna; mengunci akaun 15 minit selepas 5 cubaan gagal berturut-turut. |
| `POST` | `/api/v1/auth/logout` | — | Memadam cookie sesi `motive_session`. |
| `POST` | `/api/v1/auth/forgot-password` | 6 / min | Menghantar kod OTP tetapan semula kata laluan 6-digit melalui Resend. |
| `POST` | `/api/v1/auth/reset-password` | 8 / min | Mengesahkan OTP & kekuatan kata laluan baharu serta membuka kunci akaun. |
| `GET` | `/api/v1/users/me` | Cookie | Memulangkan profil pengendali yang sedang log masuk. |

---

## 3. Pengurusan Berbilang Nod ESP32 & Pengikatan Alamat MAC

Semua operasi peranti dan telemetri menguatkuasakan semakan pemilikan ketat `owner_id == current_user.id` (mencegah BOLA/IDOR).

| Kaedah | Endpoint | Akses | Penerangan |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/devices` | Cookie | Menyenaraikan semua nod ESP32 milik pengguna berserta status **MQTT LWT** `is_online` masa nyata. |
| `POST` | `/api/v1/devices` | Cookie | Mendaftar & mengikat nod ESP32 melalui alamat MAC (`AA:BB:CC:DD:EE:FF`). |
| `PATCH` | `/api/v1/devices/{id}` | Cookie | Mengemas kini nama aset, lokasi, serta had suhu/getaran amaran. |
| `DELETE` | `/api/v1/devices/{id}` | Cookie | Menyahikat (*unbind*) nod ESP32 daripada akaun pengguna. |

---

## 4. Sejarah Telemetri, Amaran & Eksport CSV

| Kaedah | Endpoint | Akses | Penerangan |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/telemetry/summary?device_mac=...` | Cookie | Memulangkan senarai nod, status LWT nod aktif, jumlah frame, amaran belum disahkan, dan frame terkini. |
| `GET` | `/api/v1/telemetry/history?limit=120&alerts_only=false&device_mac=...` | Cookie | Memulangkan sehingga 500 rekod sejarah terbaharu dahulu. |
| `PATCH` | `/api/v1/telemetry/{record_id}/acknowledge` | Cookie | Menanda amaran kerosakan sebagai telah disahkan (*acknowledged*). |
| `GET` | `/api/v1/telemetry/export.csv?device_mac=...` | Cookie | Memuat turun arkib telemetri dalam format CSV. |
| `POST` | `/api/v1/telemetry` *(alias `/api/telemetry`)* | Peranti | Laluan sandaran HTTP untuk ingest telemetri (laluan utama ialah MQTT). |

---

## 5. Kontrak Topik MQTT Mosquitto (Port `1895`) & WebSocket (`/ws/telemetry`)

| Topik MQTT | QoS | Retain | Penerangan |
| :--- | :---: | :---: | :--- |
| `motive/<MAC>/status` | `1` | `true` | `"online"` ketika bersambung; broker auto-terbit **LWT** `"offline"` apabila ESP32 terputus kuasa/Wi-Fi |
| `motive/<MAC>/telemetry` | `0` | `false` | Muatan JSON hasil klasifikasi Edge AI + 3 sensor + Indeks Kesihatan Motor setiap ~2 saat |

**WebSocket (`/ws/telemetry`):** Memerlukan cookie `motive_session` yang sah dan hanya menolak mesej milik akaun pengguna tersebut:
* `{"type": "telemetry", "payload": { ... }}` — Frame telemetri baharu secara langsung.
* `{"type": "device_status", "payload": { ... }}` — Perubahan status **LWT Online/Offline** serta-merta.
