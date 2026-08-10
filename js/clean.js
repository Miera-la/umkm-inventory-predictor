/* ============================================================
   clean.js — Pembersihan data otomatis (proses backend).

   Urutan: buang nilai kosong -> buang nilai negatif -> buang outlier
   -> urutkan kronologis -> validasi. Semua langkah dicatat supaya bisa
   ditampilkan sebagai ringkasan ke pengguna.
   ============================================================ */
(function (global) {
    'use strict';

    var UIP = global.UIP = global.UIP || {};
    var CSV = UIP.CSV;

    /** Median dari array angka (array akan disalin, bukan dimutasi). */
    function median(arr) {
        if (!arr.length) return NaN;
        var s = arr.slice().sort(function (a, b) { return a - b; });
        var mid = Math.floor(s.length / 2);
        return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    }

    /** Median rolling terpusat dengan jendela ganjil. */
    function rollingMedian(values, window) {
        var half = Math.floor(window / 2), out = [];
        for (var i = 0; i < values.length; i++) {
            var lo = Math.max(0, i - half), hi = Math.min(values.length, i + half + 1);
            out.push(median(values.slice(lo, hi)));
        }
        return out;
    }

    /**
     * Deteksi outlier dengan modified z-score terhadap median rolling.
     * Memakai MAD (median absolute deviation) sehingga tahan terhadap
     * nilai ekstrem itu sendiri, dan rolling supaya tren tidak ikut dianggap outlier.
     */
    function flagOutliers(values, threshold) {
        var n = values.length;
        if (n < 10) return values.map(function () { return false; });

        var base = rollingMedian(values, Math.min(15, n % 2 ? n : n - 1));
        var resid = values.map(function (v, i) { return v - base[i]; });
        var mad = median(resid.map(function (r) { return Math.abs(r); }));

        // MAD nol berarti data hampir konstan -> jatuhkan ke standar deviasi
        var scale = mad > 1e-9 ? mad * 1.4826 : stdev(resid);
        if (!(scale > 1e-9)) return values.map(function () { return false; });

        return resid.map(function (r) { return Math.abs(r) / scale > threshold; });
    }

    function stdev(arr) {
        if (arr.length < 2) return 0;
        var m = arr.reduce(function (a, b) { return a + b; }, 0) / arr.length;
        var v = arr.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / (arr.length - 1);
        return Math.sqrt(v);
    }

    /**
     * Jalankan pipeline pembersihan.
     * @param {Array<{date:Date, ds:string, y:number}>} series deret harian mentah
     * @param {object} [opts] { removeOutliers:boolean, outlierThreshold:number }
     */
    function clean(series, opts) {
        opts = opts || {};
        var threshold = opts.outlierThreshold || 3.5;
        var doOutliers = opts.removeOutliers !== false;

        var log = {
            inputRows: series.length,
            missingRemoved: 0,
            negativeRemoved: 0,
            outliersRemoved: 0,
            outlierDates: [],
            gapsDetected: 0,
            reordered: false
        };

        // 1) Buang nilai kosong / bukan angka
        var step = series.filter(function (p) {
            var ok = p && p.date instanceof Date && isFinite(p.y);
            if (!ok) log.missingRemoved++;
            return ok;
        });

        // 2) Buang penjualan negatif (retur / kesalahan input)
        step = step.filter(function (p) {
            if (p.y < 0) { log.negativeRemoved++; return false; }
            return true;
        });

        // 3) Urutkan kronologis
        var before = step.map(function (p) { return p.ds; }).join('|');
        step.sort(function (a, b) { return a.date - b.date; });
        log.reordered = before !== step.map(function (p) { return p.ds; }).join('|');

        // 4) Buang outlier ekstrem
        if (doOutliers && step.length >= 10) {
            var flags = flagOutliers(step.map(function (p) { return p.y; }), threshold);
            var kept = [];
            for (var i = 0; i < step.length; i++) {
                if (flags[i]) {
                    log.outliersRemoved++;
                    if (log.outlierDates.length < 12) log.outlierDates.push(step[i].ds + ' (' + fmtNum(step[i].y) + ')');
                } else kept.push(step[i]);
            }
            step = kept;
        }

        // 5) Catat tanggal yang bolong (model tetap bisa menanganinya)
        if (step.length > 1) {
            var span = CSV.dayDiff(step[0].date, step[step.length - 1].date) + 1;
            log.gapsDetected = Math.max(0, span - step.length);
        }

        // 6) Pembulatan ke unit utuh (stok tidak pecahan)
        var cleaned = step.map(function (p) {
            return { date: p.date, ds: p.ds, y: Math.round(p.y * 100) / 100 };
        });

        log.outputRows = cleaned.length;
        log.summary = describe(cleaned);
        return { series: cleaned, log: log };
    }

    /** Statistik deskriptif untuk kartu ringkasan. */
    function describe(series) {
        if (!series.length) return null;
        var ys = series.map(function (p) { return p.y; });
        var sum = ys.reduce(function (a, b) { return a + b; }, 0);
        var mean = sum / ys.length;
        return {
            days: series.length,
            start: series[0].ds,
            end: series[series.length - 1].ds,
            total: sum,
            mean: mean,
            median: median(ys),
            min: Math.min.apply(null, ys),
            max: Math.max.apply(null, ys),
            stdev: stdev(ys),
            cv: mean > 0 ? stdev(ys) / mean : 0
        };
    }

    function fmtNum(v) {
        return Math.abs(v) >= 1000 ? v.toLocaleString('id-ID') : String(Math.round(v * 100) / 100);
    }

    UIP.Clean = {
        clean: clean,
        describe: describe,
        median: median,
        stdev: stdev
    };
})(window);
