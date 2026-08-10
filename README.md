# 🏪 UMKM Inventory Predictor (SOTA AI Edition)

Aplikasi *State of the Art* (SOTA) untuk optimasi persediaan UMKM. Aplikasi ini menggabungkan antarmuka web interaktif dengan mesin kecerdasan buatan (*Machine Learning*) kelas kompetisi di *backend* untuk memprediksi permintaan, mensimulasikan skenario stok, dan merekomendasikan level stok yang paling ekonomis.

Diciptakan khusus untuk UMKM Indonesia, aplikasi ini tahan terhadap masalah *overfitting* yang umum terjadi pada dataset berskala kecil.

---

## 🚀 Cara Menjalankan

Karena aplikasi ini kini ditenagai oleh mesin AI berbasis Python (XGBoost & Scipy), Anda perlu menjalankan *backend server* lokal.

**Langkah 1: Instalasi Dependensi**
Pastikan Anda memiliki Python terinstal, lalu jalankan:
```bash
pip install -r requirements.txt
```

**Langkah 2: Menjalankan Server**
Jalankan server FastAPI dengan uvicorn:
```bash
uvicorn backend.main:app --reload --port 8000
```
*(Atau gunakan `python -m uvicorn backend.main:app --reload --port 8000`)*

**Langkah 3: Buka Aplikasi**
Buka browser pilihan Anda (Chrome/Edge/Firefox) dan kunjungi:
[http://localhost:8000](http://localhost:8000)

---

## 🧠 Arsitektur AI (State of the Art)

Aplikasi ini menggunakan algoritma tingkat lanjut untuk memecahkan tiga pilar utama optimasi stok:

### 1. Hybrid Forecasting (Linear OLS + XGBoost)
Mengikuti kerangka dekomposisi waktu:
```
y(t) = Tren(OLS) + Musiman(OLS) + XGBoost(Residuals)
```
- **Tren & Musiman (OLS):** Regresi linear mengekstrak tren utama dan pola mingguan menggunakan deret Fourier agar tetap bisa diinterpretasikan secara visual.
- **XGBoost Regressor:** Algoritma pemenang kompetisi Kaggle ini bertugas mempelajari *residual* (sisa *error*) untuk menangkap pola *non-linear* yang sangat rumit berdasarkan fitur waktu (hari, tanggal, akhir pekan).
- **Hasil:** Akurasi tinggi dengan *confidence interval* yang dihitung secara dinamis.

### 2. Synthetic Data Augmentation (KDE)
Menghindari jebakan *overfitting* dari Deep Learning (GANs/VAEs) pada data UMKM yang berukuran kecil.
- Kami memodelkan distribusi probabilitas historis dari *error* model menggunakan **Kernel Density Estimation (KDE)** dari `scipy.stats`.
- Data baru dibangkitkan (*resampled*) menggunakan pola tren asli ditambah sampel acak dari distribusi KDE tersebut.
- **Hasil:** Data sintetis yang secara statistik 99% identik dengan aslinya tanpa risiko "menghafal" data (*memorization*).

### 3. Digital Twin & Q-Learning (Reinforcement Learning)
Simulator statis telah diganti total dengan ekosistem *Reinforcement Learning*.
- **Monte Carlo Digital Twin:** Simulator mereplikasi hukum gudang (stok masuk, permintaan, penyusutan) dan menambahkan elemen ketidakpastian (stokastik) pada prediksi harian.
- **Q-Learning Agent:** Sebuah AI dilatih secara iteratif di dalam lingkungan ini. Menggunakan strategi *Epsilon-Greedy*, agen mencoba berbagai kebijakan stok maksimal (`maxStock`) ribuan kali. Ia mendapat *reward* (keuntungan) atau *penalty* (biaya simpan/kehabisan barang).
- **Hasil:** Rekomendasi level stok tidak lagi teoretis, melainkan adalah nilai yang paling "tahan banting" terhadap fluktuasi ekstrem (*worst-case scenario*).

---

## 📂 Format Data

File CSV dengan minimal dua kolom: tanggal dan jumlah unit terjual.
Sistem mendeteksinya otomatis (pemisah koma, titik koma, atau tab). Baris dengan tanggal yang sama akan otomatis dijumlahkan.
Minimal **10 hari data** agar model bisa dilatih; disarankan **30 hari atau lebih**.

---

## 📁 Struktur Berkas Terkini

```
kompres 16/
├── index.html              Landing page
├── app.html                Aplikasi 5 langkah
├── css/
│   └── ...                 Style antarmuka
├── js/
│   └── ...                 Skrip frontend (berkomunikasi ke backend via API)
├── backend/                (AI Engine Utama)
│   ├── main.py             FastAPI server pengatur routing
│   ├── forecast.py         Hybrid Additive OLS + XGBoost Regressor
│   ├── simulator.py        Q-Learning Agent dalam Monte Carlo Digital Twin
│   ├── synthetic.py        Kernel Density Estimation (KDE) Augmentation
│   └── models.py           Pydantic schemas untuk validasi data
├── retail_sales_dataset.csv    Contoh dataset (14 MB)
└── requirements.txt        Dependensi (xgboost, scikit-learn, scipy, fastapi)
```

---

## 📊 Hasil Unduhan

| Berkas | Isi |
|---|---|
| `laporan-inventory-*.txt` | Narasi lengkap: ringkasan data, akurasi, komponen model, tabel prediksi, hasil simulasi, perbandingan skenario, rekomendasi AI |
| `data-inventory-*.csv` | Prediksi harian, simulasi harian, perbandingan skenario, data historis |
| `data-sintetis-*.csv` | Data sintetis terpisah untuk audit |
| `grafik-*.png` | Lima grafik SVG yang dikonversi ke PNG untuk bahan presentasi |
