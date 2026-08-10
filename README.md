# 🏪 UMKM Inventory Predictor

Aplikasi web untuk optimasi persediaan UMKM: memprediksi permintaan, mensimulasikan
skenario stok, dan merekomendasikan level stok yang paling ekonomis.

Seluruh perhitungan berjalan di browser. Tidak ada server, tidak ada instalasi,
tidak ada data yang dikirim ke mana pun.

---

## Cara Menjalankan

**Cara paling cepat:** klik dua kali `index.html`.

**Disarankan** (agar ekspor PNG dan drag-and-drop bekerja optimal), jalankan lewat
server lokal dari dalam folder proyek:

```bash
python -m http.server 8000
```

Lalu buka `http://localhost:8000` di browser.

> Kalau dibuka langsung lewat `file://`, sebagian versi Chrome menolak membaca
> kembali isi canvas. Aplikasi menanganinya dengan mengunduh grafik dalam format
> SVG (kualitas setara, tetap bisa disisipkan ke Word/PowerPoint) alih-alih PNG.

Browser yang didukung: Chrome, Edge, Firefox versi terbaru.

---

## Format Data

File CSV dengan minimal dua kolom: tanggal dan jumlah unit terjual.

```csv
date,sales
2026-01-01,45
2026-01-02,52
2026-01-03,48
```

Nama kolom **bebas** — sistem mendeteksinya otomatis, dan Anda tetap bisa
mengoreksinya lewat dropdown di aplikasi. Yang otomatis ditangani:

| Aspek | Dukungan |
|---|---|
| Pemisah kolom | `,` `;` tab `\|` |
| Format tanggal | `YYYY-MM-DD`, `DD/MM/YYYY`, `MM/DD/YYYY`, `DD-MMM-YYYY`, `MMM DD, YYYY`, plus varian dengan jam |
| Format angka | `1234`, `1.234,50` (Indonesia), `1,234.50` (Inggris), `Rp 1.234` |
| Baris transaksi | Beberapa baris dengan tanggal sama otomatis dijumlahkan |
| Tanggal bolong | Ditangani model tanpa perlu diisi |
| Kolom tambahan | Diabaikan |

Minimal 10 hari data agar model bisa dilatih; **30 hari atau lebih** sangat
disarankan, dan **minimal 28 hari** dibutuhkan agar akurasi bisa diukur lewat
backtesting.

### Mencari dataset

Kata kunci yang berguna di Kaggle atau data.go.id: *retail sales daily*,
*store sales time series*, *demand forecasting dataset*, *superstore sales*.
Dataset level transaksi (satu baris per penjualan) bisa langsung dipakai —
aplikasi akan menjumlahkannya per tanggal.

---

## Alur Aplikasi

| Langkah | Isi |
|---|---|
| **1. Input Data** | Unggah CSV, pemetaan kolom, pratinjau. Opsional: synthetic data augmentation. |
| **2. Pembersihan** | Buang nilai kosong, nilai negatif, dan outlier; urutkan kronologis. |
| **3. Peramalan** | Latih model, tampilkan 4 komponen, ukur akurasi lewat backtesting, prediksi 30 hari. |
| **4. Digital Twin** | Simulasi stok harian, sapu semua level stok, bandingkan skenario. |
| **5. Hasil** | Ringkasan, rekomendasi, 5 grafik, unduhan TXT/CSV/PNG. |

---

## Cara Kerja Modelnya

### 1. Peramalan — additive decomposition

Mengikuti kerangka yang sama dengan Prophet:

```
y(t) = g(t) + s(t) + e(t)
```

- **g(t) — trend**: regresi linear terhadap waktu. Koefisiennya langsung terbaca
  sebagai "penjualan naik/turun sekian unit per hari".
- **s(t) — seasonality**: deret Fourier berperiode 7 hari. Ordenya menyesuaikan
  panjang data (orde 3 untuk data ≥ 28 hari, setara efek hari-dalam-minggu penuh).
  Seasonality tahunan ditambahkan otomatis jika data mencakup lebih dari 2 tahun.
- **e(t) — noise**: residual, dipakai untuk menghitung lebar interval keyakinan.

Koefisien dicari lewat least squares (persamaan normal + ridge kecil untuk
kestabilan numerik). Interval keyakinan memakai rumus baku *prediction interval*
regresi:

```
se(y*) = σ · √(1 + x*ᵀ (XᵀX)⁻¹ x*)
```

sehingga ketidakpastian melebar secara alami makin jauh horizon prediksinya —
bukan lebar tetap yang dikarang.

### 2. Synthetic data augmentation

Model dilatih pada data asli yang sudah dibersihkan, lalu dipakai merekonstruksi
trend + seasonality pada tanggal-tanggal **sebelum** data asli dimulai, ditambah
noise berdistribusi normal dengan simpangan baku yang sama dengan residual asli.
Hasilnya adalah riwayat yang lebih panjang dan menyambung.

Generator acaknya deterministik (mulberry32 dengan seed), jadi hasilnya bisa
direproduksi dan diaudit — file sintetisnya dapat diunduh terpisah.

Kualitas dinilai lewat korelasi profil mingguan dan koefisien variasi, yaitu
ukuran yang tidak bergantung pada level. Selisih rata-rata sengaja **tidak**
dijadikan vonis: kalau data punya tren, data sintetis di periode lebih awal
memang seharusnya berlevel berbeda.

### 3. Digital twin simulator

Kebijakan persediaan **(s, S)** yang lazim dipakai di dunia nyata:

- **S** — level stok maksimum yang dituju setiap kali memesan
- **s** — titik pesan ulang; saat posisi persediaan menyentuhnya, pesanan dibuat
- **lead time** — jeda sampai barang datang

Tiap hari dihitung: barang datang → permintaan (dari hasil prediksi) → penjualan →
kekurangan → penyusutan → tiga jenis biaya (simpan, kehabisan, susut) → keputusan
pemesanan. Optimizer menyapu ±70 level stok dan memilih total biaya terendah.

### Bagaimana akurasi diukur

Lewat **backtesting**, bukan in-sample: model dilatih ulang hanya dengan bagian
awal data, lalu diuji pada ±20% data terakhir yang belum pernah dilihatnya.
MAE, RMSE, dan MAPE dihitung dari periode uji itu.

Sebagai pembanding jujur, aplikasi juga menghitung *seasonal naive baseline*
(menebak dengan angka penjualan hari yang sama minggu lalu). Kalau model tidak
mengalahkannya, itu akan terlihat apa adanya.

---

## Struktur Berkas

```
kompres 16/
├── index.html          Landing page
├── app.html            Aplikasi 5 langkah
├── css/
│   ├── base.css        Variabel warna, navbar, tombol, footer
│   ├── landing.css     Hero, features, steps, stats, dokumentasi
│   └── app.css         Stepper, kartu metrik, tabel, grafik
├── js/
│   ├── csv.js          Parsing CSV, deteksi kolom & tanggal, agregasi harian
│   ├── clean.js        Pipeline pembersihan + deteksi outlier (MAD)
│   ├── forecast.js     Model additive, least squares, backtesting, metrik
│   ├── synthetic.js    Augmentasi data + verifikasi kualitas
│   ├── simulator.js    Digital twin (s,S), penghitungan biaya, optimizer
│   ├── charts.js       Mesin grafik SVG + ekspor PNG
│   ├── report.js       Penyusun laporan TXT & CSV
│   └── app.js          Orkestrasi antarmuka
└── README.md
```

Tidak ada dependensi eksternal. Tidak ada CDN, tidak ada `npm install`.

---

## Hasil Unduhan

| Berkas | Isi |
|---|---|
| `laporan-inventory-*.txt` | Narasi lengkap: ringkasan data, akurasi, komponen model, tabel prediksi, hasil simulasi, perbandingan skenario, rekomendasi |
| `data-inventory-*.csv` | Prediksi harian, simulasi harian, perbandingan skenario, data historis — siap dibuka di Excel |
| `data-sintetis-*.csv` | Data sintetis terpisah untuk audit |
| `grafik-*.png` | Lima grafik untuk presentasi |

---

## Batasan yang Perlu Diketahui

- Prediksi dibangun dari pola historis. Kejadian di luar pola — hari raya, promo
  besar, gangguan pasokan, pesaing baru — tidak tercakup.
- Trend dimodelkan linear, sehingga horizon prediksi yang sangat panjang
  (di atas ±90 hari) akan makin tidak dapat diandalkan.
- Simulator memakai satu jenis produk agregat, bukan per-SKU.
- Parameter biaya (harga jual, modal, biaya simpan, susut) adalah **input**, bukan
  hasil analisis. Rekomendasi hanya seakurat angka yang Anda isikan.
