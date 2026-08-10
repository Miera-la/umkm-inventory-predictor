/* ============================================================
   csv.js — Pembacaan CSV, deteksi kolom otomatis, agregasi harian.

   Dirancang untuk menerima file "apa adanya" dari internet:
   delimiter bisa koma/titik koma/tab, tanggal bisa beberapa format,
   dan baris bisa berupa transaksi (banyak baris untuk satu tanggal).
   ============================================================ */
(function (global) {
    'use strict';

    var UIP = global.UIP = global.UIP || {};

    /* ---------- Parsing mentah ------------------------------------------ */

    /** Tebak delimiter dari baris-baris pertama: yang paling konsisten menang. */
    function detectDelimiter(text) {
        var candidates = [',', ';', '\t', '|'];
        var lines = text.split(/\r?\n/).filter(function (l) { return l.trim() !== ''; }).slice(0, 10);
        if (!lines.length) return ',';

        var best = ',', bestScore = -1;
        candidates.forEach(function (d) {
            var counts = lines.map(function (l) { return splitLine(l, d).length; });
            var first = counts[0];
            if (first < 2) return;
            // konsisten = semua baris punya jumlah kolom sama
            var consistent = counts.every(function (c) { return c === first; });
            var score = first * (consistent ? 10 : 1);
            if (score > bestScore) { bestScore = score; best = d; }
        });
        return best;
    }

    /** Pecah satu baris CSV dengan dukungan tanda kutip ganda. */
    function splitLine(line, delim) {
        var out = [], cur = '', inQuotes = false;
        for (var i = 0; i < line.length; i++) {
            var ch = line[i];
            if (inQuotes) {
                if (ch === '"') {
                    if (line[i + 1] === '"') { cur += '"'; i++; }
                    else inQuotes = false;
                } else cur += ch;
            } else if (ch === '"') {
                inQuotes = true;
            } else if (ch === delim) {
                out.push(cur); cur = '';
            } else cur += ch;
        }
        out.push(cur);
        return out.map(function (s) { return s.trim(); });
    }

    /** Teks CSV -> { headers, rows } (rows = array of array of string). */
    function parse(text) {
        text = text.replace(/^﻿/, ''); // buang BOM
        var delim = detectDelimiter(text);
        var lines = text.split(/\r?\n/).filter(function (l) { return l.trim() !== ''; });
        if (!lines.length) throw new Error('File CSV kosong.');

        var table = lines.map(function (l) { return splitLine(l, delim); });
        var width = table[0].length;

        // Baris pertama dianggap header jika tidak seluruhnya berupa angka/tanggal
        var firstLooksLikeData = table[0].every(function (c) {
            return c === '' || isNumeric(c) || parseDate(c) !== null;
        });

        var headers, rows;
        if (firstLooksLikeData) {
            headers = table[0].map(function (_, i) { return 'kolom_' + (i + 1); });
            rows = table;
        } else {
            headers = table[0].map(function (h, i) { return h || ('kolom_' + (i + 1)); });
            rows = table.slice(1);
        }

        rows = rows.filter(function (r) { return r.length >= Math.min(2, width); });
        return { headers: headers, rows: rows, delimiter: delim };
    }

    /* ---------- Nilai ---------------------------------------------------- */

    function isNumeric(s) {
        if (typeof s !== 'string') return typeof s === 'number' && isFinite(s);
        s = s.trim();
        if (s === '') return false;
        return isFinite(toNumber(s));
    }

    /**
     * Konversi string ke angka dengan toleransi format Indonesia & Eropa.
     * "1.234,50" -> 1234.5 ; "1,234.50" -> 1234.5 ; "Rp 45" -> 45
     */
    function toNumber(s) {
        if (typeof s === 'number') return s;
        if (s === null || s === undefined) return NaN;
        var t = String(s).replace(/[^\d.,\-]/g, '').trim();
        if (t === '' || t === '-') return NaN;

        var hasDot = t.indexOf('.') !== -1, hasComma = t.indexOf(',') !== -1;
        if (hasDot && hasComma) {
            // pemisah desimal = yang muncul paling akhir
            if (t.lastIndexOf(',') > t.lastIndexOf('.')) t = t.replace(/\./g, '').replace(',', '.');
            else t = t.replace(/,/g, '');
        } else if (hasComma) {
            var parts = t.split(',');
            // "1,234" (ribuan) vs "45,5" (desimal)
            if (parts.length === 2 && parts[1].length === 3 && parts[0].length <= 3) t = t.replace(',', '');
            else t = t.replace(/,/g, '.');
        }
        return parseFloat(t);
    }

    var MONTHS = {
        jan: 0, feb: 1, mar: 2, apr: 3, may: 4, mei: 4, jun: 5, jul: 6,
        aug: 7, agu: 7, ags: 7, sep: 8, oct: 9, okt: 9, nov: 10, dec: 11, des: 11
    };

    /**
     * Parse tanggal -> objek Date (UTC, tengah malam) atau null.
     * Mendukung YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY, DD-MMM-YYYY, dan varian
     * dengan komponen jam yang akan diabaikan.
     */
    function parseDate(s) {
        if (s instanceof Date) return isNaN(s) ? null : s;
        if (typeof s !== 'string') return null;
        var t = s.trim();
        if (t === '') return null;

        // buang komponen waktu
        t = t.replace(/[T\s]+\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*(AM|PM|am|pm)?.*$/, '');
        t = t.trim();

        var m;

        // YYYY-MM-DD atau YYYY/MM/DD
        m = t.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/);
        if (m) return mkDate(+m[1], +m[2], +m[3]);

        // DD-MMM-YYYY / 05 Jan 2026
        m = t.match(/^(\d{1,2})[-\/\s]([A-Za-z]{3,})[-\/\s](\d{4})$/);
        if (m) {
            var mo = MONTHS[m[2].slice(0, 3).toLowerCase()];
            if (mo === undefined) return null;
            return mkDate(+m[3], mo + 1, +m[1]);
        }

        // MMM DD, YYYY
        m = t.match(/^([A-Za-z]{3,})\s+(\d{1,2}),?\s+(\d{4})$/);
        if (m) {
            var mo2 = MONTHS[m[1].slice(0, 3).toLowerCase()];
            if (mo2 === undefined) return null;
            return mkDate(+m[3], mo2 + 1, +m[2]);
        }

        // DD/MM/YYYY atau MM/DD/YYYY (ambigu — diputuskan di tahap deteksi kolom)
        m = t.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/);
        if (m) {
            var a = +m[1], b = +m[2], y = +m[3];
            if (y < 100) y += y < 70 ? 2000 : 1900;
            if (a > 12 && b <= 12) return mkDate(y, b, a);   // pasti DD/MM
            if (b > 12 && a <= 12) return mkDate(y, a, b);   // pasti MM/DD
            return mkDate(y, b, a);                          // default DD/MM (umum di Indonesia)
        }

        return null;
    }

    function mkDate(y, m, d) {
        if (m < 1 || m > 12 || d < 1 || d > 31) return null;
        var dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
        return dt;
    }

    /** Date -> "YYYY-MM-DD" */
    function fmtDate(d) {
        var y = d.getUTCFullYear(),
            m = String(d.getUTCMonth() + 1).padStart(2, '0'),
            dd = String(d.getUTCDate()).padStart(2, '0');
        return y + '-' + m + '-' + dd;
    }

    var DAY_MS = 86400000;

    /** Selisih hari antara dua Date (UTC). */
    function dayDiff(a, b) { return Math.round((b.getTime() - a.getTime()) / DAY_MS); }

    /** Date + n hari. */
    function addDays(d, n) { return new Date(d.getTime() + n * DAY_MS); }

    /* ---------- Deteksi kolom -------------------------------------------- */

    var DATE_HINTS = /(date|tanggal|tgl|waktu|time|periode|day|hari|invoicedate|order.?date)/i;
    var SALES_HINTS = /(sales|penjualan|terjual|qty|quantity|jumlah|unit|units|demand|volume|amount|total|kuantitas|pcs)/i;

    /**
     * Tebak indeks kolom tanggal & penjualan.
     * Skor = seberapa banyak nilai yang valid + bonus dari nama kolom.
     */
    function detectColumns(headers, rows) {
        var sample = rows.slice(0, Math.min(rows.length, 400));
        var n = headers.length;
        var dateScores = [], numScores = [];

        for (var c = 0; c < n; c++) {
            var okDate = 0, okNum = 0, seen = 0;
            for (var r = 0; r < sample.length; r++) {
                var v = sample[r][c];
                if (v === undefined || v === '') continue;
                seen++;
                if (parseDate(v)) okDate++;
                if (isNumeric(v)) okNum++;
            }
            var ratioD = seen ? okDate / seen : 0;
            var ratioN = seen ? okNum / seen : 0;
            dateScores.push(ratioD + (DATE_HINTS.test(headers[c]) ? 0.5 : 0));
            numScores.push(ratioN + (SALES_HINTS.test(headers[c]) ? 0.5 : 0));
        }

        var dateIdx = argMax(dateScores);
        if (dateScores[dateIdx] < 0.5) dateIdx = -1;

        // kolom penjualan: numerik terbaik yang bukan kolom tanggal
        var salesIdx = -1, bestNum = -1;
        for (var i = 0; i < n; i++) {
            if (i === dateIdx) continue;
            if (numScores[i] > bestNum) { bestNum = numScores[i]; salesIdx = i; }
        }
        if (bestNum < 0.5) salesIdx = -1;

        return { dateIdx: dateIdx, salesIdx: salesIdx };
    }

    function argMax(arr) {
        var bi = 0;
        for (var i = 1; i < arr.length; i++) if (arr[i] > arr[bi]) bi = i;
        return bi;
    }

    /**
     * Ubah tabel mentah menjadi deret harian.
     * Baris dengan tanggal sama dijumlahkan (mendukung data level transaksi).
     *
     * @returns {{series: Array<{date: Date, ds: string, y: number}>, stats: object}}
     */
    function toDailySeries(rows, dateIdx, salesIdx) {
        var map = new Map();
        var badDate = 0, badValue = 0, merged = 0;

        for (var i = 0; i < rows.length; i++) {
            var row = rows[i];
            var d = parseDate(row[dateIdx]);
            if (!d) { badDate++; continue; }
            var v = toNumber(row[salesIdx]);
            if (!isFinite(v)) { badValue++; continue; }

            var key = fmtDate(d);
            if (map.has(key)) { map.get(key).y += v; merged++; }
            else map.set(key, { date: d, ds: key, y: v });
        }

        var series = Array.from(map.values()).sort(function (a, b) { return a.date - b.date; });

        return {
            series: series,
            stats: {
                rawRows: rows.length,
                badDate: badDate,
                badValue: badValue,
                mergedRows: merged,
                uniqueDays: series.length
            }
        };
    }

    UIP.CSV = {
        parse: parse,
        detectColumns: detectColumns,
        toDailySeries: toDailySeries,
        parseDate: parseDate,
        fmtDate: fmtDate,
        toNumber: toNumber,
        isNumeric: isNumeric,
        dayDiff: dayDiff,
        addDays: addDays,
        DAY_MS: DAY_MS
    };
})(window);
