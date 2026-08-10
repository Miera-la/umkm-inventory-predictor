/* ============================================================
   report.js — Penyusunan berkas unduhan (TXT, CSV, PNG).
   ============================================================ */
(function (global) {
    'use strict';

    var UIP = global.UIP = global.UIP || {};
    var rupiah = function(v) { return "Rp " + Math.round(v).toLocaleString("id-ID"); };

    /** Picu unduhan file dari string di sisi klien. */
    function download(filename, content, mime) {
        var blob = new Blob(['﻿' + content], { type: (mime || 'text/plain') + ';charset=utf-8' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }

    function num(v, dec) {
        if (!isFinite(v)) return '-';
        return v.toFixed(dec === undefined ? 2 : dec);
    }

    function pad(s, n) {
        s = String(s);
        return s.length >= n ? s : s + ' '.repeat(n - s.length);
    }

    function line(ch, n) { return (ch || '=').repeat(n || 68); }

    /* ---------- Laporan TXT ---------------------------------------------- */

    function buildTxt(state) {
        if (!state || !state.cleanSummary) {
            return 'Analisis belum lengkap — jalankan langkah 1 sampai 4 terlebih dahulu.';
        }
        var L = [];
        var d = new Date();
        var stamp = d.toISOString().slice(0, 16).replace('T', ' ');

        L.push(line('='));
        L.push('  UMKM INVENTORY PREDICTOR — LAPORAN ANALISIS');
        L.push('  Dibuat: ' + stamp + ' (waktu UTC)');
        L.push(line('='));
        L.push('');

        // 1. Data
        var s = state.cleanSummary;
        L.push('1. RINGKASAN DATA');
        L.push(line('-'));
        L.push('  Sumber file        : ' + (state.fileName || '-'));
        L.push('  Periode data       : ' + s.start + '  s/d  ' + s.end);
        L.push('  Jumlah hari        : ' + s.days + ' hari');
        L.push('  Total unit terjual : ' + num(s.total, 0));
        L.push('  Rata-rata harian   : ' + num(s.mean, 1) + ' unit');
        L.push('  Median harian      : ' + num(s.median, 1) + ' unit');
        L.push('  Terendah / tertinggi: ' + num(s.min, 0) + ' / ' + num(s.max, 0) + ' unit');
        L.push('  Simpangan baku     : ' + num(s.stdev, 2) + ' unit (variasi ' + num(s.cv * 100, 1) + '%)');
        if (state.cleanLog) {
            L.push('  Pembersihan        : ' + state.cleanLog.missingRemoved + ' data kosong, ' +
                state.cleanLog.negativeRemoved + ' nilai negatif, ' +
                state.cleanLog.outliersRemoved + ' outlier dibuang');
        }
        L.push('');

        // 2. Data sintetis
        if (state.synthetic) {
            var q = state.synthetic.quality;
            L.push('2. SYNTHETIC DATA AUGMENTATION');
            L.push(line('-'));
            L.push('  Hari sintetis dibuat : ' + state.synthetic.series.length + ' hari (' +
                state.synthetic.params.from + ' s/d ' + state.synthetic.params.to + ')');
            L.push('  Seed generator       : ' + state.synthetic.params.seed + ' (dapat direproduksi)');
            L.push('  Rata-rata asli/sintetis: ' + num(q.real.mean, 1) + ' / ' + num(q.synthetic.mean, 1) +
                ' unit (selisih ' + num(q.meanDiffPct, 1) + '%, sebagian besar dijelaskan oleh tren)');
            L.push('  Korelasi pola mingguan : ' + num(q.dowCorrelation, 3));
            L.push('  Selisih koefisien variasi: ' + num(q.cvDiffPct, 1) + '%');
            L.push('  Penilaian              : ' + q.verdict.label);
            L.push('');
        }

        // 3. Forecast
        if (state.backtest && state.backtest.ok) {
            var b = state.backtest;
            L.push((state.synthetic ? '3' : '2') + '. AKURASI MODEL (BACKTESTING)');
            L.push(line('-'));
            L.push('  Metode  : model dilatih pada ' + b.realTrainSize + ' hari pertama, diuji pada ' +
                b.testSize + ' hari terakhir (' + b.testStart + ' s/d ' + b.testEnd + ')');
            L.push('  MAE     : ' + num(b.mae, 2) + ' unit  (rata-rata meleset sekian unit)');
            L.push('  RMSE    : ' + num(b.rmse, 2) + ' unit');
            L.push('  MAPE    : ' + num(b.mape, 2) + ' %     -> ' + b.badge.label);
            L.push('  Baseline (penjualan hari yang sama minggu lalu) MAE: ' + num(b.baseline.mae, 2) + ' unit');
            if (isFinite(b.skill)) {
                L.push('  Model ' + (b.skill >= 0 ? 'lebih baik' : 'lebih buruk') + ' ' +
                    num(Math.abs(b.skill), 1) + '% dibanding baseline tersebut.');
            }
            L.push('');
        }

        if (state.backtestAugmented && state.backtestAugmented.ok) {
            var a = state.backtestAugmented, r = state.backtest;
            L.push('   PERBANDINGAN: DATA ASLI SAJA vs DATA ASLI + SINTETIS');
            L.push('   ' + pad('', 24) + pad('MAE', 12) + pad('RMSE', 12) + 'MAPE');
            L.push('   ' + pad('Asli saja', 24) + pad(num(r.mae, 2), 12) + pad(num(r.rmse, 2), 12) + num(r.mape, 2) + '%');
            L.push('   ' + pad('Asli + sintetis', 24) + pad(num(a.mae, 2), 12) + pad(num(a.rmse, 2), 12) + num(a.mape, 2) + '%');
            var imp = (1 - a.mae / r.mae) * 100;
            L.push('   Perubahan MAE: ' + (imp >= 0 ? '-' : '+') + num(Math.abs(imp), 1) + '% ' +
                (imp >= 0 ? '(lebih akurat)' : '(kurang akurat)'));
            L.push('');
        }

        // 4. Komponen model
        if (state.components) {
            var c = state.components;
            L.push('   KOMPONEN MODEL');
            L.push(line('-'));
            L.push('  Trend       : ' + c.trendLabel + ', ' + num(c.slopePerDay, 3) + ' unit/hari (' +
                num(c.slopePer30, 1) + ' unit per 30 hari)');
            L.push('  Noise       : simpangan baku residual ' + num(c.noiseSd, 2) + ' unit (' + num(c.noisePct, 1) + '% dari rata-rata)');
            if (c.hasWeekly) {
                L.push('  Seasonality (efek hari dalam seminggu):');
                c.weekly.forEach(function (w) {
                    L.push('      ' + pad(w.day, 10) + (w.effect >= 0 ? '+' : '') + num(w.effect, 2) +
                        ' unit  (' + (w.pct >= 0 ? '+' : '') + num(w.pct, 1) + '%)');
                });
            }
            L.push('');
        }

        // 5. Forecast table
        if (state.forecast) {
            L.push('   PREDIKSI ' + state.forecast.length + ' HARI KE DEPAN');
            L.push(line('-'));
            L.push('  ' + pad('Tanggal', 14) + pad('Prediksi', 12) + pad('Batas Bawah', 14) + 'Batas Atas');
            state.forecast.forEach(function (f) {
                L.push('  ' + pad(f.ds, 14) + pad(num(f.yhat, 1), 12) + pad(num(f.lower, 1), 14) + num(f.upper, 1));
            });
            L.push('  (batas = interval keyakinan 95%)');
            L.push('');
        }

        // 6. Simulasi
        if (state.optimalRun) {
            var sm = state.optimalRun.summary, p = state.optimalRun.params;
            L.push('   HASIL SIMULASI DIGITAL TWIN');
            L.push(line('-'));
            L.push('  Parameter:');
            L.push('    Harga jual / unit      : ' + rupiah(p.sellingPrice));
            L.push('    Modal / unit           : ' + rupiah(p.unitCost));
            L.push('    Biaya simpan/unit/hari : ' + rupiah(p.holdingCostPerUnitPerDay));
            L.push('    Susut per hari         : ' + num(p.wasteRatePerDay * 100, 1) + '%');
            L.push('    Lead time pemesanan    : ' + p.leadTimeDays + ' hari');
            L.push('');
            L.push('  Level stok disimulasikan : ' + sm.stockLevel + ' unit');
            L.push('  Titik pesan ulang        : ' + sm.reorderPoint + ' unit');
            L.push('');
            L.push('  BIAYA ' + sm.horizon + ' HARI:');
            L.push('    Holding cost   : ' + rupiah(sm.totalHoldingCost));
            L.push('    Stockout cost  : ' + rupiah(sm.totalStockoutCost));
            L.push('    Waste cost     : ' + rupiah(sm.totalWasteCost));
            L.push('    TOTAL          : ' + rupiah(sm.totalCost) + '  (rata-rata ' + rupiah(sm.avgDailyCost) + '/hari)');
            L.push('');
            L.push('  RISIKO:');
            L.push('    Hari kehabisan stok : ' + sm.stockoutDays + ' dari ' + sm.horizon + ' hari (' + num(sm.stockoutProbability, 1) + '%) — ' + sm.risk.label);
            L.push('    Unit tidak terlayani: ' + num(sm.unitsShort, 0) + ' unit');
            L.push('    Service level       : ' + num(sm.serviceLevel, 1) + '%');
            L.push('    Estimasi susut      : ' + num(sm.wasteUnits, 1) + ' unit (' + num(sm.wasteRate, 1) + '%) — ' + sm.wasteLabel.label);
            L.push('    Potensi omzet hilang: ' + rupiah(sm.lostRevenue));
            L.push('');
        }

        // 7. Perbandingan skenario
        if (state.scenarios && state.scenarios.length) {
            L.push('   PERBANDINGAN SKENARIO');
            L.push(line('-'));
            L.push('  ' + pad('Skenario', 16) + pad('Stok', 8) + pad('Total Biaya', 16) + pad('Stockout', 11) + 'Susut');
            state.scenarios.forEach(function (sc) {
                L.push('  ' + pad(sc.name, 16) + pad(sc.stock, 8) + pad(rupiah(sc.summary.totalCost), 16) +
                    pad(num(sc.summary.stockoutProbability, 1) + '%', 11) + num(sc.summary.wasteUnits, 0) + ' unit');
            });
            L.push('');
        }

        // 8. Rekomendasi
        if (state.optimalRun) {
            L.push('   REKOMENDASI');
            L.push(line('='));
            L.push('  LEVEL STOK OPTIMAL: ' + state.optimalRun.summary.stockLevel + ' unit');
            L.push('  Perkiraan biaya    : ' + rupiah(state.optimalRun.summary.totalCost) + ' per ' + state.optimalRun.summary.horizon + ' hari');
            L.push('');
            L.push('  ' + state.optimalRun.summary.interpretation);
            L.push('');
            L.push('  LANGKAH KONKRET:');
            (state.actions || []).forEach(function (a, i) {
                L.push('    ' + (i + 1) + '. ' + a);
            });
            L.push('');
        }

        L.push(line('='));
        L.push('  CATATAN: Prediksi bersifat estimasi berbasis pola historis. Kejadian');
        L.push('  di luar pola (hari raya, promo besar, gangguan pasokan) tidak tercakup.');
        L.push('  Tinjau ulang secara berkala dengan data terbaru.');
        L.push(line('='));

        return L.join('\r\n');
    }

    /* ---------- CSV ------------------------------------------------------ */

    function csvEscape(v) {
        var s = String(v === null || v === undefined ? '' : v);
        return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }

    function toCsv(rows) {
        return rows.map(function (r) { return r.map(csvEscape).join(','); }).join('\r\n');
    }

    /** CSV gabungan: prediksi harian + hasil simulasi harian. */
    function buildCsv(state) {
        var rows = [];

        rows.push(['# UMKM Inventory Predictor — data ekspor']);
        rows.push(['# Dibuat', new Date().toISOString()]);
        rows.push([]);

        rows.push(['## PREDIKSI 30 HARI']);
        rows.push(['tanggal', 'hari_ke', 'prediksi', 'batas_bawah_95', 'batas_atas_95', 'komponen_trend', 'komponen_seasonal']);
        (state.forecast || []).forEach(function (f) {
            rows.push([f.ds, f.horizon, f.yhat.toFixed(2), f.lower.toFixed(2), f.upper.toFixed(2),
                f.trend.toFixed(3), f.seasonal.toFixed(3)]);
        });
        rows.push([]);

        if (state.optimalRun) {
            rows.push(['## SIMULASI HARIAN (stok = ' + state.optimalRun.summary.stockLevel + ' unit)']);
            rows.push(['hari', 'tanggal', 'stok_awal', 'barang_datang', 'permintaan', 'terjual',
                'kekurangan', 'susut', 'stok_akhir', 'pesan', 'biaya_simpan', 'biaya_stockout',
                'biaya_susut', 'biaya_harian', 'status']);
            state.optimalRun.days.forEach(function (d) {
                rows.push([d.day, d.ds, d.openingStock.toFixed(1), d.received, d.demand, d.sold,
                    d.shortage, d.waste.toFixed(2), d.closingStock.toFixed(1), d.ordered,
                    Math.round(d.holdingCost), Math.round(d.stockoutCost), Math.round(d.wasteCost),
                    Math.round(d.dailyCost), d.status]);
            });
            rows.push([]);
        }

        if (state.scenarios && state.scenarios.length) {
            rows.push(['## PERBANDINGAN SKENARIO']);
            rows.push(['skenario', 'level_stok', 'total_biaya', 'biaya_simpan', 'biaya_stockout',
                'biaya_susut', 'stockout_persen', 'service_level_persen', 'susut_unit']);
            state.scenarios.forEach(function (sc) {
                var s = sc.summary;
                rows.push([sc.name, sc.stock, Math.round(s.totalCost), Math.round(s.totalHoldingCost),
                    Math.round(s.totalStockoutCost), Math.round(s.totalWasteCost),
                    s.stockoutProbability.toFixed(1), s.serviceLevel.toFixed(1), s.wasteUnits.toFixed(1)]);
            });
            rows.push([]);
        }

        rows.push(['## DATA HISTORIS (SETELAH DIBERSIHKAN)']);
        rows.push(['tanggal', 'penjualan', 'sumber']);
        (state.trainingSeries || state.cleanSeries || []).forEach(function (p) {
            rows.push([p.ds, p.y, p.synthetic ? 'sintetis' : 'asli']);
        });

        return toCsv(rows);
    }

    /** CSV khusus data sintetis, untuk audit terpisah. */
    function buildSyntheticCsv(synthetic) {
        var rows = [['date', 'sales', 'source']];
        synthetic.series.forEach(function (p) { rows.push([p.ds, p.y, 'synthetic']); });
        return toCsv(rows);
    }

    UIP.Report = {
        download: download,
        buildTxt: buildTxt,
        buildCsv: buildCsv,
        buildSyntheticCsv: buildSyntheticCsv,
        toCsv: toCsv
    };
})(window);
