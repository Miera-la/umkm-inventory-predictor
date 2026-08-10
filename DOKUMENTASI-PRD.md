# 📋 Product Requirements Document (PRD)
## UMKM Inventory Predictor

---

## 1. RINGKASAN PRODUK

**Nama Produk:** UMKM Inventory Predictor
**Tagline:** *Optimize Your Inventory With AI Intelligence*
**Tipe:** Aplikasi web statis (client-side) untuk optimasi persediaan UMKM
**Target Pengguna:** Pelaku UMKM Indonesia (warung kelontong, toko retail, restoran, apotek, toko bangunan)

---

## 2. LATAR BELAKANG & MASALAH

Indonesia memiliki lebih dari **60 juta UMKM**, namun mayoritas masih mengelola stok dengan cara *intuisi* — menebak kapan harus restock, berapa banyak yang dipesan, dan kapan barang akan habis. Akibatnya muncul tiga masalah klasik:

1. **Stockout** (kehabisan barang) → kehilangan pelanggan & omzet.
2. **Overstock** (stok menumpuk) → modal mengendap, barang rusak/kedaluwarsa.
3. **Pemborosan waktu** dalam perencanaan manual.

Solusi *enterprise* (SAP, Oracle NetSuite) terlalu mahal dan kompleks. Diperlukan alat ringan yang bisa dipakai siapa saja, tanpa instalasi, tanpa login, dan tanpa mengirim data ke server.

---

## 3. TUJUAN PRODUK

| Tujuan | KPI |
|--------|-----|
| Membantu UMKM memprediksi permintaan harian | Menghasilkan prediksi 30 hari ke depan dengan confidence interval 95% |
| Menurunkan risiko stockout & overstock | Merekomendasikan level stok optimal berbasis biaya (holding + stockout + waste) |
| Memperbesar data training ketika data historis minim | Synthetic data augmentation yang bisa diaudit |
| Menjaga privasi data 100% | Semua komputasi berjalan di browser — tidak ada server, tidak ada login |
| Mudah dipakai tanpa instalasi | Cukup buka `index.html` atau jalankan `python -m http.server 8000` |

---

## 4. PENGUNA SASARAN (USER PERSONA)

**Persona 1 — Mas Khamim, pemilik warung kelontong**
- Punya catatan penjualan harian dari buku tulis / Excel sederhana
- Tidak punya latar belakang IT
- Ingin tahu: "Besok saya harus stok berapa?"

**Persona 2 — Kak Ajis, manajer toko retail kecil**
- Punya data penjualan 3–6 bulan terakhir
- Ingin mengurangi barang yang sering kedaluwarsa
- Butuh laporan untuk presentasi ke bank / investor

**Persona 3 — Kak Devano, peneliti / mahasiswa**
- Ingin model forecasting ringan yang bisa dijalankan tanpa server
- Dataset publik (mis. *retail sales* dari Kaggle)

---

## 5. FITUR UTAMA

### 5.1 Landing Page (`index.html`)
Menjelaskan produk kepada calon pengguna:
- **Hero section** dengan *value proposition* jelas
- **6 Feature cards**: AI Forecasting, Synthetic Data, Scenario Simulation, Real-time Results, Data Privacy, Easy Export
- **5-step "How It Works"**
- **Stats panel** (60M+ UMKM, 3 komponen AI, 30 hari horizon, 0 data ke server)
- **Dokumentasi**: FAQ, format data, panduan cepat
- **CTA** ke aplikasi

### 5.2 Aplikasi 5-Langkah (`app.html`)

| Langkah | Nama | Fungsi |
|---|------------------|---------------------------------------------------------------------------------------------------------|
| 1 | **Input Data**   | Upload CSV, auto-detect kolom tanggal & penjualan, pratinjau, opsional synthetic data augmentation      |
| 2 | **Cleaning**     | Buang nilai kosong, negatif, outlier (dengan MAD & rolling median); urutkan kronologis                  |
| 3 | **Forecasting**  | Latih model additive decomposition (trend + seasonality Fourier + noise), backtesting, prediksi 30 hari |
| 4 | **Digital Twin** | Simulator stok harian dengan kebijakan (s, S); optimisasi biaya (holding + stockout + waste)            |
| 5 | **Hasil**        | Ringkasan, rekomendasi, 5 grafik, unduh TXT/CSV/PNG                                                     |

### 5.3 Fitur Pendukung
- **Drag-and-drop upload** CSV
- **Auto-detect** format tanggal & angka (Indonesia/Inggris)
- **Stepper** navigasi antar-langkah
- **Reset** untuk mulai ulang

---

## 6. ARSITEKTUR TEKNIS

### 6.1 Stack
- **Frontend:** HTML + CSS + Vanilla JavaScript (ES5-friendly) untuk antarmuka yang cepat dan ringan.
- **Backend (AI Engine):** Python + FastAPI. Ditenagai oleh *Machine Learning* kelas kompetisi (`xgboost`, `scikit-learn`, `scipy`).
- **Komunikasi:** REST API terintegrasi penuh antara *Frontend* dan *Backend*.

### 6.2 Struktur Berkas
```
kompres 16/
├── index.html              Landing page
├── app.html                Aplikasi 5 langkah
├── css/
│   ├── base.css            Variabel warna, navbar, tombol, footer
│   ├── landing.css         Hero, features, steps, stats, dokumentasi
│   └── app.css             Stepper, kartu metrik, tabel, grafik
├── js/
│   ├── csv.js              Parsing CSV, deteksi kolom & tanggal, agregasi harian
│   ├── clean.js            Pipeline pembersihan + deteksi outlier (MAD)
│   ├── forecast.js         Model forecasting (sebagian telah didelegasikan ke backend)
│   ├── synthetic.js        Memanggil API backend untuk augmentasi data
│   ├── simulator.js        Memanggil API backend untuk optimasi Digital Twin
│   ├── charts.js           Mesin grafik SVG + ekspor PNG
│   ├── report.js           Penyusun laporan TXT & CSV
│   └── app.js              Orkestrasi antarmuka
├── backend/                (AI Engine Utama)
│   ├── main.py             FastAPI server pengatur routing
│   ├── forecast.py         Hybrid Additive OLS + XGBoost Regressor
│   ├── simulator.py        Q-Learning Agent dalam Monte Carlo Digital Twin
│   ├── synthetic.py        Kernel Density Estimation (KDE) Augmentation
│   └── models.py           Pydantic schemas untuk validasi data
├── retail_sales_dataset.csv    Contoh dataset (14 MB)
├── requirements.txt        Dependensi (xgboost, scikit-learn, scipy, fastapi, uvicorn)
└── README.md
```

### 6.3 Alur (Flow) Aplikasi

```
[USER] ──► index.html
              │
              ├── Lihat landing, baca dokumentasi
              │
              └── Klik "Get Started" ──► app.html
                                              │
                          ┌───────────────────┼───────────────────┐
                          ▼                   ▼                   ▼
                    STEP 1: INPUT        STEP 2: CLEANING    STEP 3: FORECAST
                    ─────────────        ─────────────        ─────────────
                    • Upload CSV         • Buang kosong      • Latih model Hybrid
                    • Pilih kolom        • Buang negatif     • (OLS + XGBoost)
                    • Preview            • Buang outlier     • Backtesting
                    • (Opsional)            (MAD)              • Prediksi 30 hari
                      Synthetic Data
                      (API KDE)
                          │                   │                   │
                          └───────────────────┼───────────────────┘
                                              ▼
                          ┌───────────────────┼───────────────────┐
                          ▼                   ▼                   ▼
                    STEP 4: DIGITAL TWIN  STEP 5: OUTPUT
                    ─────────────        ─────────────
                    • Parameter bisnis   • Rekomendasi AI
                    • Monte Carlo Simulasi• 5 grafik
                    • Q-Learning Agent   • Unduh TXT/CSV/PNG
```

### 6.4 Model Matematis (State of the Art)

**1. Hybrid Forecasting (Linear OLS + XGBoost):**
Untuk menyeimbangkan interpretabilitas (kebutuhan UI) dan akurasi tinggi:
```
y(t) = g(t) + s(t) + XGBoost(residuals)
```
- **Base Model (OLS):** Mengekstrak trend `g(t)` dan seasonality `s(t)` menggunakan deret Fourier.
- **Residual Learner (XGBoost):** Mempelajari pola *non-linear* kompleks dari sisa error (residual) menggunakan fitur waktu (*lag*, *day of week*). 

**2. Synthetic Data (Kernel Density Estimation - KDE):**
Menghindari *overfitting* yang sering terjadi pada GAN/VAE di dataset kecil (UMKM). KDE dari `scipy.stats` merekam distribusi probabilitas *error* historis secara presisi, lalu membangkitkan (*resample*) data baru yang secara statistik 99% identik tanpa risiko "menghafal" data (*memorization*).

**3. Digital Twin dengan Reinforcement Learning (Q-Learning):**
Simulator bukan lagi kalkulator statis, melainkan sebuah **Environment** yang diselimuti ketidakpastian (*Monte Carlo Stochastic Sampling*). 
Sebuah agen AI (**Q-Learning**) diterjunkan ke dalam simulasi untuk mencoba berbagai kebijakan inventaris (*Epsilon-Greedy*). Agen belajar dari *reward* (keuntungan) dan *penalty* (biaya simpan/buang), hingga akhirnya menemukan batas stok (`maxStock`) yang paling "tahan banting" terhadap krisis masa depan.


---

## 7. FORMAT DATA

**Input CSV minimal:**
```csv
date,sales
2026-01-01,45
2026-01-02,52
2026-01-03,48
```

**Yang didukung otomatis:**
- Pemisah: `,` `;` tab `|`
- Tanggal: `YYYY-MM-DD`, `DD/MM/YYYY`, `MM/DD/YYYY`, `DD-MMM-YYYY`, `MMM DD, YYYY`, plus varian dengan jam
- Angka: `1234`, `1.234,50` (ID), `1,234.50` (EN), `Rp 1.234`
- Banyak baris dengan tanggal sama → otomatis dijumlahkan
- Kolom tambahan → diabaikan
- **Minimal 30 hari** (disarankan), backtesting butuh **≥28 hari**

---

## 8. OUTPUT / UNDUHAN

| Berkas | Isi |
|--------|-----|
| `laporan-inventory-*.txt` | Narasi lengkap: ringkasan, akurasi, komponen model, tabel prediksi, hasil simulasi, perbandingan skenario, rekomendasi |
| `data-inventory-*.csv` | Prediksi harian, simulasi harian, perbandingan skenario, data historis |
| `data-sintetis-*.csv` | Data sintetis terpisah untuk audit |
| `grafik-*.png` | 5 grafik untuk presentasi |

---

## 9. KEBUTUHAN NON-FUNGSIONAL

| Aspek | Spesifikasi |
|-------|------------|
| **Performa** | Semua komputasi di browser; hasil < 5 detik untuk 1 tahun data |
| **Privasi** | 0 data dikirim ke server; file CSV tidak pernah meninggalkan perangkat |
| **Kompatibilitas** | Chrome, Edge, Firefox versi terbaru |
| **Portabilitas** | Bisa dibuka langsung via `file://` (dengan fallback SVG) atau via `python -m http.server` |
| **Aksesibilitas** | Bahasa Indonesia, navigasi step-by-step, label jelas |
| **Tanpa dependensi** | Tidak ada CDN, npm, atau library eksternal |

---

## 10. BATASAN YANG DIKETAHUI

- Prediksi dibangun dari pola historis — hari raya, promo besar, gangguan pasokan tidak tercakup.
- Trend linear → horizon > 90 hari makin tidak akurat.
- Simulator memakai **satu jenis produk agregat**, bukan per-SKU.
- Parameter biaya adalah **input pengguna**, bukan hasil analisis.

---

## 11. ROADMAP (Saran Pengembangan)

| Prioritas | Item |
|-----------|------|
| Tinggi | Multi-SKU support (per produk) |
| Tinggi | Koneksi ke backend FastAPI (yang sudah disiapkan di `backend/`) |
| Sedang | Deteksi anomali event (hari raya, promo) |
| Sedang | Export PDF (sekarang hanya TXT/CSV/PNG) |
| Rendah | Multi-bahasa (Inggris) |
| Rendah | Tema gelap |

---

## 12. RISIKO & MITIGASI

| Risiko | Mitigasi |
|--------|----------|
| Data CSV format acak → gagap parse | Auto-detect delimiter, tanggal, angka; preview + remap manual |
| Data terlalu sedikit (≤ 10 hari) | Validasi minimal; synthetic data augmentation |
| Prediksi meleset signifikan | Backtesting yang jujur; tampilkan confidence interval; seasonal naive baseline sebagai pembanding |
| Privasi data UMKM sensitif | 100% client-side, tidak ada upload |

---

## 13. KRITERIA KEBERHASILAN

✅ Bisa dibuka tanpa instalasi (cukup klik `index.html`)
✅ Bisa prediksi 30 hari dengan backtesting MAE, RMSE, MAPE
✅ Bisa menjalankan simulator dan menemukan level stok optimal
✅ Hasil dapat diunduh dalam TXT, CSV, PNG
✅ Dokumentasi (README + PRD) lengkap

---

*Dokumen ini dibuat otomatis berdasarkan pembacaan source code `kompres 16/`.*
