/* ============================================================
   app.js — Orkestrasi antarmuka: alur 5 langkah.
   ============================================================ */
(function (global) {
    'use strict';

    var UIP = global.UIP;
    var CSV = UIP.CSV || {}, Clean = UIP.Clean || {}, Charts = UIP.Charts || {}, Report = UIP.Report || {};


    var C = Charts ? Charts.COLORS : { primary: '#3182ce', accent: '#d69e2e', success: '#38a169', danger: '#e53e3e', warning: '#dd6b20', info: '#319795', secondary: '#718096' };
    var rupiah = function(v) { return "Rp " + Math.round(v).toLocaleString("id-ID"); };

    /* ---------- State ---------------------------------------------------- */

    var state = {
        fileName: null, headers: [], rows: [], dateIdx: -1, salesIdx: -1,
        rawSeries: null, rawStats: null,
        cleanSeries: null, cleanLog: null, cleanSummary: null,
        synthetic: null, trainingSeries: null,
        model: null, components: null, forecast: null,
        backtest: null, backtestAugmented: null,
        simRun: null, optimalRun: null, optimizeResult: null,
        scenarios: null, actions: null,
        maxStepUnlocked: 1
    };

    /* ---------- Utilitas DOM --------------------------------------------- */

    function $(id) { return document.getElementById(id); }

    function esc(s) {
        return String(s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function fmtInt(v) {
        if (!isFinite(v)) return '-';
        return Math.round(v).toLocaleString('id-ID');
    }

    function fmtNum(v, dec) {
        if (!isFinite(v)) return '-';
        return v.toLocaleString('id-ID', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    }

    var MONTH_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

    function fmtDateShort(d) {
        return d.getUTCDate() + ' ' + MONTH_ID[d.getUTCMonth()];
    }

    function fmtDateLong(d) {
        return d.getUTCDate() + ' ' + MONTH_ID[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
    }

    function metric(label, value, sub, tone) {
        return '<div class="metric' + (tone ? ' tone-' + tone : '') + '">' +
            '<div class="metric-label">' + esc(label) + '</div>' +
            '<div class="metric-value">' + value + '</div>' +
            (sub ? '<div class="metric-sub">' + sub + '</div>' : '') +
            '</div>';
    }

    function alertBox(kind, html) {
        return '<div class="alert ' + kind + '">' + html + '</div>';
    }

    function badge(tone, label) {
        return '<span class="badge tone-' + tone + '">' + esc(label) + '</span>';
    }

    function loading(el, message) {
        el.innerHTML = '<div class="loading"><div class="spinner"></div><span>' + esc(message) + '</span></div>';
    }

    /** Buat kotak grafik + tombol unduh PNG. Mengembalikan div tempat menggambar. */
    function chartBox(parent, title, note, pngName) {
        var box = document.createElement('div');
        box.className = 'chart-box';

        var head = document.createElement('div');
        head.className = 'chart-head';
        head.innerHTML = '<div><div class="chart-title">' + esc(title) + '</div>' +
            (note ? '<div class="chart-note">' + esc(note) + '</div>' : '') + '</div>';

        if (pngName) {
            var btn = document.createElement('button');
            btn.className = 'btn btn-secondary btn-sm';
            btn.type = 'button';
            btn.textContent = 'PNG';
            btn.addEventListener('click', function () {
                var svg = box.querySelector('svg');
                if (svg) Charts.toPNG(svg, pngName + '.png').catch(function (e) { alert(e.message); });
            });
            head.appendChild(btn);
        }

        var canvas = document.createElement('div');
        canvas.className = 'chart-canvas';
        if (pngName) canvas.dataset.png = pngName;

        box.appendChild(head);
        box.appendChild(canvas);
        parent.appendChild(box);
        return canvas;
    }

    /* ---------- Navigasi langkah ----------------------------------------- */

    function go(step) {
        if (step > state.maxStepUnlocked) return;
        for (var i = 1; i <= 5; i++) {
            $('panel-' + i).classList.toggle('active', i === step);
        }
        document.querySelectorAll('.stepper-item').forEach(function (b) {
            var n = +b.dataset.step;
            b.classList.toggle('current', n === step);
            b.classList.toggle('done', n < step && n < state.maxStepUnlocked);
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (step === 4) prepareSimulationDefaults();
        if (step === 5) renderFinal();
    }

    function unlock(step) {
        state.maxStepUnlocked = Math.max(state.maxStepUnlocked, step);
        document.querySelectorAll('.stepper-item').forEach(function (b) {
            b.disabled = +b.dataset.step > state.maxStepUnlocked;
        });
    }

    /* ================= LANGKAH 1: INPUT DATA ============================= */

    function handleFile(file) {
        if (!file) return;
        state.fileName = file.name;
        var reader = new FileReader();

        reader.onerror = function () {
            $('uploadStatus').innerHTML = alertBox('danger', 'Gagal membaca file. Coba file lain.');
        };

        reader.onload = function (e) {
            try {
                var parsed = CSV.parse(String(e.target.result));
                state.headers = parsed.headers;
                state.rows = parsed.rows;

                var det = CSV.detectColumns(parsed.headers, parsed.rows);
                state.dateIdx = det.dateIdx;
                state.salesIdx = det.salesIdx;

                fillSelect($('colDate'), parsed.headers, det.dateIdx);
                fillSelect($('colSales'), parsed.headers, det.salesIdx);
                $('mappingBox').classList.remove('hidden');

                renderPreview();

                if (det.dateIdx < 0 || det.salesIdx < 0) {
                    $('uploadStatus').innerHTML = alertBox('warning',
                        '<b>File terbaca (' + fmtInt(parsed.rows.length) + ' baris), tapi kolom belum dikenali otomatis.</b><br>' +
                        'Pilih kolom tanggal dan kolom penjualan secara manual di bawah, lalu klik “Terapkan Pemetaan”.');
                    return;
                }

                applyMapping();
            } catch (err) {
                $('uploadStatus').innerHTML = alertBox('danger', 'Gagal memproses file: ' + esc(err.message));
            }
        };

        reader.readAsText(file);
    }

    function fillSelect(sel, headers, selected) {
        sel.innerHTML = headers.map(function (h, i) {
            return '<option value="' + i + '"' + (i === selected ? ' selected' : '') + '>' + esc(h) + '</option>';
        }).join('');
    }

    function renderPreview() {
        var head = '<thead><tr>' + state.headers.map(function (h, i) {
            var mark = i === state.dateIdx ? ' 📅' : (i === state.salesIdx ? ' 🔢' : '');
            return '<th>' + esc(h) + mark + '</th>';
        }).join('') + '</tr></thead>';

        var body = '<tbody>' + state.rows.slice(0, 5).map(function (r) {
            return '<tr>' + state.headers.map(function (_, i) {
                return '<td>' + esc(r[i] === undefined ? '' : r[i]) + '</td>';
            }).join('') + '</tr>';
        }).join('') + '</tbody>';

        $('previewTable').innerHTML = head + body;
    }

    function applyMapping() {
        state.dateIdx = +$('colDate').value;
        state.salesIdx = +$('colSales').value;
        renderPreview();

        var res;
        try {
            res = CSV.toDailySeries(state.rows, state.dateIdx, state.salesIdx);
        } catch (err) {
            $('uploadStatus').innerHTML = alertBox('danger', esc(err.message));
            return;
        }

        state.rawSeries = res.series;
        state.rawStats = res.stats;

        if (res.series.length < 10) {
            $('uploadStatus').innerHTML = alertBox('danger',
                '<b>Hanya ' + res.series.length + ' hari data yang berhasil dibaca.</b><br>' +
                'Pastikan kolom tanggal dan penjualan sudah benar. Aplikasi butuh minimal 10 hari ' +
                '(disarankan 30 hari atau lebih).');
            $('toStep2').disabled = true;
            $('btnSynth').disabled = true;
            return;
        }

        var s = Clean.describe(res.series);
        var warn = res.series.length < 30
            ? alertBox('warning', 'Data hanya ' + res.series.length + ' hari. Model tetap bisa dijalankan, ' +
                'tapi akurasi akan terbatas. Pertimbangkan memakai synthetic data augmentation di bawah.')
            : '';

        $('uploadStatus').innerHTML =
            alertBox('success', '<b>✅ Data berhasil dimuat: ' + fmtInt(res.series.length) + ' hari</b> ' +
                'dari file <span class="mono">' + esc(state.fileName) + '</span> (' + fmtInt(res.stats.rawRows) + ' baris mentah' +
                (res.stats.mergedRows ? ', ' + fmtInt(res.stats.mergedRows) + ' baris digabung per tanggal' : '') + ').') + warn;

        $('dataSummary').innerHTML =
            '<h3>Ringkasan Data</h3>' +
            '<div class="metrics">' +
            metric('Periode', fmtDateShort(res.series[0].date) + ' – ' + fmtDateShort(res.series[res.series.length - 1].date),
                s.start + ' s/d ' + s.end) +
            metric('Jumlah Hari', fmtInt(s.days), 'hari tercatat') +
            metric('Rata-rata Harian', fmtNum(s.mean, 1), 'unit per hari') +
            metric('Rentang', fmtInt(s.min) + ' – ' + fmtInt(s.max), 'terendah – tertinggi') +
            '</div>' +
            (res.stats.badDate || res.stats.badValue
                ? alertBox('info', 'Dilewati saat pembacaan: ' + fmtInt(res.stats.badDate) +
                    ' baris tanggal tidak valid, ' + fmtInt(res.stats.badValue) + ' baris nilai tidak valid.')
                : '');

        $('toStep2').disabled = false;
        $('btnSynth').disabled = false;
        $('synthLock').className = 'badge tone-info';
        $('synthLock').textContent = 'Siap dipakai';
        unlock(2);
    }

    /* ---------- Synthetic ------------------------------------------------ */

    function runSynthetic() {
        var box = $('synthResult');
        var days = Math.max(14, Math.min(720, +$('synthDays').value || 90));
        var seed = +$('synthSeed').value || 1;

        loading(box, 'Mempelajari pola data Anda dan membangkitkan data sintetis...');

        var seriesPayload = state.rawSeries.map(function(s) { return { ds: s.ds, y: s.y }; });
        fetch('/api/synthetic', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ series: seriesPayload, days: days, seed: seed, noise_scale: 1.0 })
        }).then(function(res) {
            if (!res.ok) throw new Error("Gagal mengambil data sintetis");
            return res.json();
        }).then(function(result) {
            try {
                result.series.forEach(function(s) { s.date = new Date(s.date || s.ds); });
                state.synthetic = result;

                var q = result.quality;
                var html = alertBox('success',
                    '<b>✅ ' + fmtInt(result.series.length) + ' hari data sintetis dibuat</b> ' +
                    '(' + result.params.from + ' s/d ' + result.params.to + '), ' +
                    'menyambung tepat sebelum data asli Anda.');

                html += '<div class="metrics">' +
                    metric('Kemiripan Pola Mingguan', fmtNum(q.dowCorrelation, 3),
                        'korelasi profil hari (maks 1,000)', q.verdict.tone) +
                    metric('Kemiripan Fluktuasi', fmtNum(q.cvDiffPct, 1) + '%',
                        'selisih koefisien variasi') +
                    metric('Level Rata-rata', (q.meanDiffPct >= 0 ? '+' : '') + fmtNum(q.meanDiffPct, 1) + '%',
                        fmtNum(q.synthetic.mean, 1) + ' vs ' + fmtNum(q.real.mean, 1) + ' unit') +
                    metric('Total Data Latih', fmtInt(state.rawSeries.length + result.series.length),
                        'dari ' + fmtInt(state.rawSeries.length) + ' hari asli') +
                    '</div>' +
                    '<div class="pill-row">' + badge(q.verdict.tone, q.verdict.label) +
                    badge('muted', 'seed ' + result.params.seed) + '</div>';

                if (Math.abs(q.meanDiffPct) > 8) {
                    html += alertBox('info',
                        '<b>Kenapa level rata-ratanya berbeda?</b> Data sintetis ditempatkan pada periode ' +
                         'yang lebih awal, sedangkan penjualan Anda punya tren ' +
                         esc((result.model && result.model.components ? result.model.components.trendLabel : 'tertentu')) + '. Perbedaan level justru menandakan ' +
                         'tren ikut tertiru — yang dinilai di sini adalah bentuk polanya, bukan tingginya.');
                }

                box.innerHTML = html;

                var cmp = chartBox(box, 'Perbandingan Pola: Asli vs Sintetis',
                    'Rata-rata penjualan per hari dalam seminggu. Batang yang berdekatan berarti pola berhasil ditiru.',
                    'pola-asli-vs-sintetis');
                Charts.bars(cmp, {
                    height: 260,
                    categories: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
                    series: [
                        { name: 'Data asli', color: C.primary, values: q.realProfile },
                        { name: 'Data sintetis', color: C.accent, values: q.synthProfile }
                    ],
                    yFormat: function (v) { return fmtNum(v, 0); }
                });

                var tl = chartBox(box, 'Deret Waktu Gabungan',
                    'Data sintetis (kiri) menyambung ke data asli (kanan).',
                    'deret-gabungan');
                
                // Polyfill function for combine since it might be missing
                var combSeries = result.series.concat(state.rawSeries);
                var origin = combSeries[0].date || new Date(combSeries[0].ds);
                Charts.line(tl, {
                    height: 260,
                    series: [
                        {
                            name: 'Sintetis', color: C.accent, width: 1.6,
                            data: result.series.map(function (p) { return { x: CSV.dayDiff(origin, p.date), y: p.y }; })
                        },
                        {
                            name: 'Asli', color: C.primary, width: 1.8,
                            data: state.rawSeries.map(function (p) { return { x: CSV.dayDiff(origin, p.date), y: p.y }; })
                        }
                    ],
                    markerX: CSV.dayDiff(origin, state.rawSeries[0].date),
                    markerLabel: 'awal data asli',
                    xLabel: function (x) { return fmtDateShort(CSV.addDays(origin, x)); },
                    yFormat: function (v) { return fmtNum(v, 0); }
                });

                $('btnSynthDownload').classList.remove('hidden');
                $('btnSynthRemove').classList.remove('hidden');
                $('btnCompare').classList.remove('hidden');
            } catch (err) {
                box.innerHTML = alertBox('danger', 'Gagal memproses data sintetis: ' + esc(err.message));
            }
        }).catch(function(err) {
            box.innerHTML = alertBox('danger', 'Gagal membuat data sintetis: ' + esc(err.message));
        });
    }

    function removeSynthetic() {
        state.synthetic = null;
        state.backtestAugmented = null;
        $('synthResult').innerHTML = alertBox('info', 'Data sintetis dihapus. Model akan dilatih dengan data asli saja.');
        $('btnSynthDownload').classList.add('hidden');
        $('btnSynthRemove').classList.add('hidden');
        $('btnCompare').classList.add('hidden');
    }

    /* ================= LANGKAH 2: PEMBERSIHAN ============================ */

    function runClean() {
        var box = $('cleanResult');
        loading(box, 'Membersihkan data...');

        setTimeout(function () {
            var res = Clean.clean(state.rawSeries, { removeOutliers: $('chkOutlier').checked });
            state.cleanSeries = res.series;
            state.cleanLog = res.log;
            state.cleanSummary = res.log.summary;

            if (res.series.length < 10) {
                box.innerHTML = alertBox('danger', 'Setelah pembersihan hanya tersisa ' + res.series.length +
                    ' hari data — terlalu sedikit untuk dianalisis.');
                $('toStep3').disabled = true;
                return;
            }

            var s = res.log.summary;
            var html = alertBox('success', '<b>✅ Data berhasil dibersihkan.</b> ' +
                fmtInt(res.log.inputRows) + ' baris masuk → ' + fmtInt(res.log.outputRows) + ' baris siap dianalisis.');

            html += '<div class="metrics">' +
                metric('Baris Diproses', fmtInt(res.log.outputRows), 'dari ' + fmtInt(res.log.inputRows) + ' baris') +
                metric('Nilai Kosong', fmtInt(res.log.missingRemoved), 'dibuang',
                    res.log.missingRemoved ? 'warning' : 'success') +
                metric('Nilai Negatif', fmtInt(res.log.negativeRemoved), 'dibuang',
                    res.log.negativeRemoved ? 'warning' : 'success') +
                metric('Outlier', fmtInt(res.log.outliersRemoved), 'dibuang',
                    res.log.outliersRemoved ? 'warning' : 'success') +
                '</div>';

            html += '<div class="metrics">' +
                metric('Rata-rata', fmtNum(s.mean, 1), 'unit/hari') +
                metric('Median', fmtNum(s.median, 1), 'unit/hari') +
                metric('Simpangan Baku', fmtNum(s.stdev, 2), 'variasi ' + fmtNum(s.cv * 100, 1) + '%') +
                metric('Total Terjual', fmtInt(s.total), 'unit selama ' + s.days + ' hari') +
                '</div>';

            if (res.log.outlierDates.length) {
                html += alertBox('info', '<b>Tanggal yang dianggap outlier:</b> ' +
                    esc(res.log.outlierDates.join(', ')) +
                    '. Kalau ini sebenarnya hari promo atau kejadian nyata yang penting, ' +
                    'hilangkan centang “Buang outlier” lalu bersihkan ulang.');
            }
            if (res.log.gapsDetected > 0) {
                html += alertBox('info', 'Terdapat ' + fmtInt(res.log.gapsDetected) +
                    ' tanggal yang tidak ada datanya (toko tutup atau tidak dicatat). ' +
                    'Model menanganinya langsung tanpa perlu diisi.');
            }

            box.innerHTML = html;

            var cv = chartBox(box, 'Data Penjualan Setelah Dibersihkan', s.start + ' s/d ' + s.end, 'data-bersih');
            var origin = res.series[0].date;
            Charts.line(cv, {
                height: 280,
                series: [{
                    name: 'Penjualan harian', color: C.primary, width: 1.8,
                    data: res.series.map(function (p) { return { x: CSV.dayDiff(origin, p.date), y: p.y }; })
                }],
                xLabel: function (x) { return fmtDateShort(CSV.addDays(origin, x)); },
                yFormat: function (v) { return fmtNum(v, 0); }
            });

            var tbl = document.createElement('div');
            tbl.innerHTML = '<h3>Pratinjau Data Bersih</h3><div class="table-wrap"><table>' +
                '<thead><tr><th>Tanggal</th><th class="num">Penjualan</th></tr></thead><tbody>' +
                res.series.slice(0, 5).map(function (p) {
                    return '<tr><td>' + p.ds + '</td><td class="num">' + fmtNum(p.y, 0) + '</td></tr>';
                }).join('') + '</tbody></table></div>';
            box.appendChild(tbl);

            $('toStep3').disabled = false;
            unlock(3);
        }, 220);
    }

    /* ================= LANGKAH 3: PERAMALAN ============================== */

    function runTrain() {
        var box = $('trainResult');
        loading(box, 'Melatih model dan menghitung akurasi...');

        var horizon = Math.max(7, Math.min(120, +$('horizonInput').value || 30));
        
        var trainData = state.cleanSeries;
        if (state.synthetic) {
            trainData = state.synthetic.series.concat(state.cleanSeries);
        }
        state.trainingSeries = trainData;

        var seriesPayload = trainData.map(function(s) { return { ds: s.ds, y: s.y }; });
        
        fetch('/api/forecast', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ series: seriesPayload, horizon: horizon })
        }).then(function(res) {
            if (!res.ok) throw new Error("Gagal melatih model");
            return res.json();
        }).then(function(data) {
            try {
                data.forecast.forEach(function(f) { f.date = new Date(f.date || f.ds); });
                
                state.model = data.model;
                state.components = data.components;
                state.forecast = data.forecast;
                state.backtest = data.backtest;
                state.backtestAugmented = null;

                renderTrain(box, horizon);
                $('toStep4').disabled = false;
                unlock(4);
            } catch (err) {
                box.innerHTML = alertBox('danger', 'Gagal memproses model: ' + esc(err.message));
            }
        }).catch(function (err) {
            box.innerHTML = alertBox('danger', 'Gagal melatih model: ' + esc(err.message));
        });
    }

    function renderTrain(box, horizon) {
        var m = state.model, c = state.components, bt = state.backtest;
        var html = '';

        html += alertBox('success', '<b>✅ Model terlatih.</b> ' +
            fmtInt(m.n) + ' hari data latih' +
            (state.synthetic ? ' (termasuk ' + fmtInt(state.synthetic.series.length) + ' hari sintetis)' : '') +
            ', prediksi ' + horizon + ' hari ke depan mulai ' +
            fmtDateLong(state.forecast[0].date) + '.');

        /* --- Empat komponen --- */
        html += '<h3>Komponen Model</h3><div class="comp-grid">';
        html += '<div class="comp-card"><div class="comp-num">KOMPONEN 1</div><h4>Trend</h4>' +
            '<p>Arah jangka panjang penjualan.</p>' +
            '<div class="comp-value">' + (c.slopePerDay >= 0 ? '+' : '') + fmtNum(c.slopePerDay, 2) + ' unit/hari</div>' +
            '<p>' + esc('Penjualan ' + c.trendLabel + ' sekitar ' + fmtNum(Math.abs(c.slopePer30), 1) + ' unit per 30 hari.') + '</p></div>';

        var seasonText = c.hasWeekly && c.bestDay
            ? c.bestDay.day + ' tertinggi (' + (c.bestDay.pct >= 0 ? '+' : '') + fmtNum(c.bestDay.pct, 0) + '%), ' +
              c.worstDay.day + ' terendah (' + fmtNum(c.worstDay.pct, 0) + '%).'
            : 'Data belum cukup panjang untuk mengukur pola mingguan.';
        html += '<div class="comp-card"><div class="comp-num">KOMPONEN 2</div><h4>Seasonality</h4>' +
            '<p>Pola yang berulang tiap minggu.</p>' +
            '<div class="comp-value">' + (c.hasWeekly ? '±' + fmtNum(Math.abs(c.bestDay.effect), 1) + ' unit' : '–') + '</div>' +
            '<p>' + esc(seasonText) + '</p></div>';

        html += '<div class="comp-card"><div class="comp-num">KOMPONEN 3</div><h4>Noise</h4>' +
            '<p>Fluktuasi acak yang tidak bisa diprediksi.</p>' +
            '<div class="comp-value">±' + fmtNum(c.noiseSd, 2) + ' unit</div>' +
            '<p>' + esc('Setara ' + fmtNum(c.noisePct, 1) + '% dari rata-rata penjualan. Inilah yang membentuk lebar pita ketidakpastian.') + '</p></div>';

        html += '<div class="comp-card"><div class="comp-num">KOMPONEN 4</div><h4>Gabungan</h4>' +
            '<p>Trend + Seasonality, dengan noise sebagai rentang keyakinan.</p>' +
            '<div class="comp-value">' + fmtNum(state.forecast[0].yhat, 0) + ' unit</div>' +
            '<p>' + esc('Prediksi hari pertama (' + state.forecast[0].ds + '), rentang ' +
                fmtNum(state.forecast[0].lower, 0) + '–' + fmtNum(state.forecast[0].upper, 0) + ' unit.') + '</p></div>';
        html += '</div>';

        /* --- Akurasi --- */
        html += '<h3>Akurasi Model (Backtesting)</h3>';
        if (bt.ok) {
            html += '<p class="lead">Model dilatih ulang hanya dengan ' + fmtInt(bt.realTrainSize) +
                ' hari pertama, lalu diuji pada ' + bt.testSize + ' hari terakhir (' +
                bt.testStart + ' s/d ' + bt.testEnd + ') yang belum pernah dilihatnya.</p>';

            html += '<div class="metrics">' +
                metric('MAE', fmtNum(bt.mae, 2) + ' unit', 'rata-rata meleset sekian unit') +
                metric('RMSE', fmtNum(bt.rmse, 2) + ' unit', 'menghukum kesalahan besar') +
                metric('MAPE', fmtNum(bt.mape, 2) + '%', 'rata-rata error dalam persen', bt.badge.tone) +
                metric('Kualitas', bt.badge.icon + ' ' + bt.badge.label,
                    isFinite(bt.skill)
                        ? (bt.skill >= 0 ? 'Unggul ' : 'Tertinggal ') + fmtNum(Math.abs(bt.skill), 1) + '% dari baseline'
                        : '', bt.badge.tone) +
                '</div>';

            html += alertBox('info', '<b>Pembanding jujur:</b> menebak dengan angka penjualan hari yang sama minggu lalu ' +
                'menghasilkan MAE ' + fmtNum(bt.baseline.mae, 2) + ' unit. Model ini menghasilkan MAE ' +
                fmtNum(bt.mae, 2) + ' unit' +
                (isFinite(bt.skill)
                    ? ', yaitu ' + (bt.skill >= 0 ? '<b>lebih baik ' : '<b>lebih buruk ') + fmtNum(Math.abs(bt.skill), 1) + '%</b>.'
                    : '.'));
        } else {
            html += alertBox('warning', esc(bt.reason) +
                ' Prediksi tetap dibuat, tetapi angka akurasinya belum bisa diukur.');
        }

        box.innerHTML = html;

        /* --- Grafik backtest --- */
        if (bt.ok) {
            var bc = chartBox(box, 'Uji Akurasi: Aktual vs Prediksi',
                'Periode uji ' + bt.testStart + ' s/d ' + bt.testEnd + ' — data ini tidak dipakai saat melatih.',
                'uji-akurasi');
            Charts.line(bc, {
                height: 260,
                series: [
                    { name: 'Aktual', color: C.primary, width: 2, dot: true, data: bt.detail.map(function (d, i) { return { x: i, y: d.actual }; }) },
                    { name: 'Prediksi model', color: C.accent, width: 2, dash: '6 4', dot: true, data: bt.detail.map(function (d, i) { return { x: i, y: d.predicted }; }) }
                ],
                xLabel: function (x) { return bt.detail[x] ? bt.detail[x].ds.slice(5) : ''; },
                yFormat: function (v) { return fmtNum(v, 0); }
            });
        }

        /* --- Grafik prediksi utama --- */
        var hist = state.trainingSeries;
        var origin = hist[0].date;
        var fc = chartBox(box, 'Riwayat Penjualan + Prediksi ' + horizon + ' Hari',
            'Area abu-abu adalah interval keyakinan 95%: rentang tempat penjualan sebenarnya kemungkinan besar berada.',
            'prediksi-' + horizon + '-hari');

        var seriesList = [];
        if (state.synthetic) {
            seriesList.push({
                name: 'Sintetis', color: 'rgba(255,165,0,0.55)', width: 1.4,
                data: state.synthetic.series.map(function (p) { return { x: CSV.dayDiff(origin, p.date), y: p.y }; })
            });
        }
        seriesList.push({
            name: 'Penjualan aktual', color: C.primary, width: 1.9,
            data: state.cleanSeries.map(function (p) { return { x: CSV.dayDiff(origin, p.date), y: p.y }; })
        });
        seriesList.push({
            name: 'Prediksi', color: C.success, width: 2.4,
            data: state.forecast.map(function (p) { return { x: CSV.dayDiff(origin, p.date), y: p.yhat }; })
        });

        Charts.line(fc, {
            height: 340,
            series: seriesList,
            bands: [{
                name: 'Interval 95%', color: 'rgba(72,187,120,0.16)',
                data: state.forecast.map(function (p) {
                    return { x: CSV.dayDiff(origin, p.date), lo: p.lower, hi: p.upper };
                })
            }],
            markerX: CSV.dayDiff(origin, state.cleanSeries[state.cleanSeries.length - 1].date),
            markerLabel: 'hari ini',
            xLabel: function (x) { return fmtDateShort(CSV.addDays(origin, x)); },
            yFormat: function (v) { return fmtNum(v, 0); }
        });

        /* --- Pola mingguan --- */
        if (c.hasWeekly) {
            var wk = chartBox(box, 'Komponen Seasonality Mingguan',
                'Selisih terhadap rata-rata: batang positif berarti hari ramai, negatif berarti hari sepi.',
                'pola-mingguan');
            Charts.bars(wk, {
                height: 240,
                legend: false,
                categories: c.weekly.map(function (w) { return w.day.slice(0, 3); }),
                series: [{
                    name: 'Efek', color: C.secondary,
                    values: c.weekly.map(function (w) { return w.effect; })
                }],
                yFormat: function (v) { return fmtNum(v, 1); }
            });
        }

        /* --- Tabel prediksi --- */
        var tbl = document.createElement('div');
        tbl.innerHTML = '<h3>Tabel Prediksi</h3><div class="table-wrap"><table>' +
            '<thead><tr><th>Hari</th><th>Tanggal</th><th class="num">Prediksi</th>' +
            '<th class="num">Batas Bawah</th><th class="num">Batas Atas</th></tr></thead><tbody>' +
            state.forecast.map(function (f) {
                return '<tr><td>' + f.horizon + '</td><td>' + fmtDateLong(f.date) + '</td>' +
                    '<td class="num"><b>' + fmtNum(f.yhat, 1) + '</b></td>' +
                    '<td class="num">' + fmtNum(f.lower, 1) + '</td>' +
                    '<td class="num">' + fmtNum(f.upper, 1) + '</td></tr>';
            }).join('') + '</tbody></table></div>';
        box.appendChild(tbl);

        if (state.synthetic) $('btnCompare').classList.remove('hidden');
        if (state.backtestAugmented) renderComparison();
    }

    function runComparison() {
        if (!state.synthetic || !state.cleanSeries) {
            alert('Jalankan Generate Synthetic Data terlebih dahulu di Langkah 1.');
            return;
        }

        var box = $('trainResult');
        var loadingDiv = document.createElement('div');
        loadingDiv.id = 'comparisonBox';
        var old = document.getElementById('comparisonBox');
        if (old) old.remove();
        loading(loadingDiv, 'Menjalankan uji banding, harap tunggu...');
        box.appendChild(loadingDiv);

        var realPayload = state.cleanSeries.map(function(p) { return { ds: p.ds, y: p.y }; });
        var synthPayload = state.synthetic.series.map(function(p) { return { ds: p.ds, y: p.y }; });

        fetch('/api/backtest-augmented', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ series: realPayload, synthetic_series: synthPayload })
        })
        .then(function(res) {
            if (!res.ok) throw new Error('Gagal menjalankan uji banding (server error).');
            return res.json();
        })
        .then(function(data) {
            // Simpan hasil augmented ke state, lalu gunakan realOnly sebagai pembanding
            state.backtestAugmented = data.augmented;
            // Override backtest state dari realOnly yang dijalankan dengan set test yang sama
            state.backtest = data.realOnly;
            renderComparison();
        })
        .catch(function(err) {
            var d = document.getElementById('comparisonBox');
            if (d) d.innerHTML = alertBox('danger', 'Gagal: ' + esc(err.message));
        });
    }

    function renderComparison() {
        var a = state.backtestAugmented, r = state.backtest;
        var old = document.getElementById('comparisonBox');
        if (old) old.remove();

        var div = document.createElement('div');
        div.id = 'comparisonBox';

        if (!a || !a.ok) {
            div.innerHTML = '<h3>Perbandingan Data Asli vs Augmented</h3>' +
                alertBox('warning', esc(a ? a.reason : 'Perbandingan tidak tersedia.'));
            $('trainResult').appendChild(div);
            return;
        }

        var maeImp = (1 - a.mae / r.mae) * 100;
        var rmseImp = (1 - a.rmse / r.rmse) * 100;
        var better = maeImp > 0;

        div.innerHTML = '<h3>Perbandingan: Data Asli vs Data Asli + Sintetis</h3>' +
            '<p class="lead">Keduanya diuji pada periode uji yang sama dan seluruhnya data asli, ' +
            'jadi perbandingannya setara. Data sintetis hanya menambah bahan latih.</p>' +
            '<div class="table-wrap"><table><thead><tr>' +
            '<th>Skenario Pelatihan</th><th class="num">Hari Latih</th><th class="num">MAE</th>' +
            '<th class="num">RMSE</th><th class="num">MAPE</th></tr></thead><tbody>' +
            '<tr><td>Data asli saja</td><td class="num">' + fmtInt(r.trainSize) + '</td>' +
            '<td class="num">' + fmtNum(r.mae, 2) + '</td><td class="num">' + fmtNum(r.rmse, 2) + '</td>' +
            '<td class="num">' + fmtNum(r.mape, 2) + '%</td></tr>' +
            '<tr><td>Data asli + sintetis</td><td class="num">' + fmtInt(a.trainSize) + '</td>' +
            '<td class="num"><b>' + fmtNum(a.mae, 2) + '</b></td><td class="num"><b>' + fmtNum(a.rmse, 2) + '</b></td>' +
            '<td class="num"><b>' + fmtNum(a.mape, 2) + '%</b></td></tr>' +
            '</tbody></table></div>' +
            alertBox(better ? 'success' : 'warning',
                better
                    ? '<b>Augmentasi membantu.</b> MAE turun ' + fmtNum(maeImp, 1) + '% dan RMSE turun ' +
                      fmtNum(rmseImp, 1) + '% dibanding melatih dengan data asli saja.'
                    : '<b>Augmentasi belum membantu pada data ini.</b> MAE justru naik ' +
                      fmtNum(Math.abs(maeImp), 1) + '%. Ini wajar terjadi jika data asli sudah cukup panjang ' +
                      'atau polanya tidak stabil — hasil apa adanya ini lebih berharga daripada angka yang dipaksakan. ' +
                      'Coba kurangi jumlah hari sintetis, atau lanjutkan tanpa augmentasi.');

        $('trainResult').appendChild(div);
        div.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    /* ================= LANGKAH 4: DIGITAL TWIN =========================== */

    function readParams() {
        return {
            sellingPrice: +$('pSellingPrice').value,
            unitCost: +$('pUnitCost').value,
            holdingCostPerUnitPerDay: +$('pHolding').value,
            wasteRatePerDay: (+$('pWaste').value) / 100,
            leadTimeDays: +$('pLeadTime').value,
            reorderPointPct: (+$('pReorder').value) / 100
        };
    }

    function prepareSimulationDefaults() {
        if (!state.forecast || state.simRun) return;
        var avg = state.forecast.reduce(function (s, f) { return s + f.yhat; }, 0) / state.forecast.length;
        var suggested = Math.max(1, Math.round(avg * 3));
        var max = Math.max(20, Math.round(avg * 12));
        $('stockInput').value = suggested;
        $('stockRange').max = max;
        $('stockRange').value = Math.min(suggested, max);
        $('stockRangeHint').textContent = 'Rata-rata permintaan hasil prediksi: ' + fmtNum(avg, 1) + ' unit/hari';
    }

    function runSimulation() {
        var box = $('simResult');
        var params = readParams();
        var stock = Math.max(1, Math.round(+$('stockInput').value || 1));
        params.maxStock = stock;

        if (params.sellingPrice < params.unitCost) {
            box.innerHTML = alertBox('warning',
                'Harga jual lebih rendah dari modal. Margin dihitung nol, sehingga biaya kehabisan stok ' +
                'tidak akan muncul dalam simulasi. Periksa kembali angkanya.');
        }

        loading(box, 'Menjalankan simulasi harian dan menyapu level stok...');

        var forecastPayload = state.forecast.map(function(f) { return { ds: f.ds, yhat: f.yhat }; });
        fetch('/api/simulate', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ forecast: forecastPayload, params: params })
        }).then(function(res) {
            if (!res.ok) throw new Error("Gagal mensimulasikan data");
            return res.json();
        }).then(function(data) {
            try {
                state.optimizeResult = data.optimizeResult;
                state.simRun = data.simRun;
                state.optimalRun = data.optimalRun;
                state.scenarios = data.scenarios;
                state.actions = data.actions;

                renderSimulation(box);
                $('toStep5').disabled = false;
                unlock(5);
            } catch (err) {
                box.innerHTML = alertBox('danger', 'Gagal memproses simulasi: ' + esc(err.message));
            }
        }).catch(function (err) {
            box.innerHTML = alertBox('danger', 'Simulasi gagal: ' + esc(err.message));
        });
    }

    function runOptimize() {
        var params = readParams();
        params.maxStock = 1; // dummy for optimization
        var forecastPayload = state.forecast.map(function(f) { return { ds: f.ds, yhat: f.yhat }; });
        fetch('/api/simulate', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ forecast: forecastPayload, params: params })
        }).then(function(res){ return res.json(); }).then(function(data){
            var bestStock = data.optimizeResult.best.stock;
            $('stockInput').value = bestStock;
            $('stockRange').value = Math.min(bestStock, +$('stockRange').max);
            runSimulation();
        }).catch(function(err){ alert("Gagal mencari level optimal"); });
    }

    function renderSimulation(box) {
        var run = state.simRun, s = run.summary;
        var best = state.optimizeResult.best;
        var isOptimal = s.stockLevel === best.stock;

        var html = alertBox(isOptimal ? 'success' : 'info',
            isOptimal
                ? '<b>✅ Level stok ' + fmtInt(s.stockLevel) + ' unit adalah yang paling murah</b> dari ' +
                  state.optimizeResult.curve.length + ' level yang diuji.'
                : '<b>Level stok ' + fmtInt(s.stockLevel) + ' unit disimulasikan.</b> ' +
                  'Level termurah menurut penyapuan otomatis adalah <b>' + fmtInt(best.stock) + ' unit</b> ' +
                  'dengan total biaya ' + rupiah(best.totalCost) + ' (selisih ' +
                  rupiah(s.totalCost - best.totalCost) + ').');

        html += '<div class="metrics">' +
            metric('Total Biaya ' + s.horizon + ' Hari', rupiah(s.totalCost),
                'rata-rata ' + rupiah(s.avgDailyCost) + '/hari') +
            metric('Risiko Kehabisan Stok', fmtNum(s.stockoutProbability, 1) + '%',
                s.stockoutDays + ' dari ' + s.horizon + ' hari · ' + s.risk.label, s.risk.tone) +
            metric('Penyusutan', fmtNum(s.wasteUnits, 0) + ' unit',
                fmtNum(s.wasteRate, 1) + '% dari barang masuk · ' + s.wasteLabel.label, s.wasteLabel.tone) +
            metric('Service Level', fmtNum(s.serviceLevel, 1) + '%',
                fmtInt(s.totalSold) + ' dari ' + fmtInt(s.totalDemand) + ' unit permintaan terlayani') +
            '</div>';

        html += '<div class="metrics">' +
            metric('Biaya Simpan', rupiah(s.totalHoldingCost), 'stok mengendap') +
            metric('Biaya Kehabisan', rupiah(s.totalStockoutCost), fmtInt(s.unitsShort) + ' unit tidak terlayani') +
            metric('Biaya Susut', rupiah(s.totalWasteCost), 'barang rusak/kedaluwarsa') +
            metric('Titik Pesan Ulang', fmtInt(s.reorderPoint) + ' unit',
                s.ordersPlaced + ' kali pesan · lead time ' + s.leadTimeDays + ' hari') +
            '</div>';

        html += alertBox('info', esc(s.interpretation));
        box.innerHTML = html;

        /* --- Kurva biaya vs level stok --- */
        var cc = chartBox(box, 'Total Biaya menurut Level Stok',
            'Titik terendah pada garis ungu adalah level stok paling ekonomis.',
            'kurva-biaya-stok');
        var curve = state.optimizeResult.curve;
        Charts.line(cc, {
            height: 300,
            series: [
                { name: 'Total biaya', color: C.secondary, width: 2.6, data: curve.map(function (r) { return { x: r.stock, y: r.totalCost }; }) },
                { name: 'Biaya simpan', color: C.info, width: 1.5, data: curve.map(function (r) { return { x: r.stock, y: r.holding }; }) },
                { name: 'Biaya kehabisan', color: C.danger, width: 1.5, data: curve.map(function (r) { return { x: r.stock, y: r.stockout }; }) },
                { name: 'Biaya susut', color: C.warning, width: 1.5, data: curve.map(function (r) { return { x: r.stock, y: r.waste }; }) }
            ],
            markerX: best.stock,
            markerLabel: 'optimal: ' + best.stock + ' unit',
            xLabel: function (x) { return x + ' u'; },
            yFormat: function (v) { return Charts.fmtShort(v); }
        });

        /* --- Komposisi biaya --- */
        var dn = chartBox(box, 'Komposisi Biaya', 'Level stok ' + s.stockLevel + ' unit.', 'komposisi-biaya');
        Charts.donut(dn, {
            height: 260,
            items: [
                { label: 'Biaya simpan', value: s.totalHoldingCost, color: C.info },
                { label: 'Biaya kehabisan', value: s.totalStockoutCost, color: C.danger },
                { label: 'Biaya susut', value: s.totalWasteCost, color: C.warning }
            ],
            centerValue: rupiah(s.totalCost),
            centerLabel: 'total ' + s.horizon + ' hari',
            valueFormat: rupiah
        });

        /* --- Pergerakan stok antar skenario --- */
        var sc = chartBox(box, 'Pergerakan Stok Harian per Skenario',
            'Garis menyentuh nol berarti barang habis pada hari itu.', 'pergerakan-stok');
        var palette = [C.warning, C.success, C.danger, C.primary];
        Charts.line(sc, {
            height: 300,
            series: state.scenarios.map(function (scn, i) {
                return {
                    name: scn.name + ' (' + scn.stock + 'u)',
                    color: palette[i % palette.length],
                    width: 1.9,
                    data: scn.days.map(function (d) { return { x: d.day, y: d.closingStock }; })
                };
            }),
            xLabel: function (x) { return 'Hari ' + x; },
            yFormat: function (v) { return fmtNum(v, 0); }
        });

        /* --- Perbandingan skenario --- */
        var cmp = document.createElement('div');
        cmp.innerHTML = '<h3>Perbandingan Skenario</h3><div class="scenario-grid">' +
            state.scenarios.map(function (scn) {
                var ss = scn.summary;
                var isBest = scn.stock === best.stock;
                return '<div class="scenario-card' + (isBest ? ' best' : '') + '">' +
                    '<h4>' + esc(scn.name) + (isBest ? badge('success', 'Termurah') : '') + '</h4>' +
                    '<div class="scenario-stock">' + fmtInt(scn.stock) + ' <span style="font-size:.8rem;color:var(--muted)">unit</span></div>' +
                    '<div class="scenario-row"><span>Total biaya</span><b>' + rupiah(ss.totalCost) + '</b></div>' +
                    '<div class="scenario-row"><span>Kehabisan stok</span><b>' + fmtNum(ss.stockoutProbability, 1) + '%</b></div>' +
                    '<div class="scenario-row"><span>Service level</span><b>' + fmtNum(ss.serviceLevel, 1) + '%</b></div>' +
                    '<div class="scenario-row"><span>Penyusutan</span><b>' + fmtNum(ss.wasteUnits, 0) + ' unit</b></div>' +
                    '<div class="scenario-row"><span>Omzet hilang</span><b>' + rupiah(ss.lostRevenue) + '</b></div>' +
                    '</div>';
            }).join('') + '</div>';
        box.appendChild(cmp);

        /* --- Tabel harian --- */
        var tbl = document.createElement('div');
        tbl.innerHTML = '<h3>Rincian Simulasi Harian (stok ' + s.stockLevel + ' unit)</h3>' +
            '<div class="table-wrap"><table><thead><tr>' +
            '<th>Hari</th><th>Tanggal</th><th class="num">Stok Awal</th><th class="num">Datang</th>' +
            '<th class="num">Permintaan</th><th class="num">Terjual</th><th class="num">Kurang</th>' +
            '<th class="num">Susut</th><th class="num">Stok Akhir</th><th class="num">Biaya Hari Ini</th>' +
            '<th>Status</th></tr></thead><tbody>' +
            run.days.map(function (d) {
                var cls = d.status === 'stockout' ? 'row-stockout' : (d.status === 'overstock' ? 'row-overstock' : '');
                var st = d.status === 'stockout' ? '🔴 Habis' : (d.status === 'overstock' ? '🟡 Menumpuk' : '🟢 Normal');
                return '<tr class="' + cls + '"><td>' + d.day + '</td><td>' + d.ds + '</td>' +
                    '<td class="num">' + fmtNum(d.openingStock, 0) + '</td>' +
                    '<td class="num">' + (d.received ? fmtInt(d.received) : '–') + '</td>' +
                    '<td class="num">' + fmtInt(d.demand) + '</td>' +
                    '<td class="num">' + fmtInt(d.sold) + '</td>' +
                    '<td class="num">' + (d.shortage ? '<b style="color:var(--danger)">' + fmtInt(d.shortage) + '</b>' : '–') + '</td>' +
                    '<td class="num">' + fmtNum(d.waste, 1) + '</td>' +
                    '<td class="num">' + fmtNum(d.closingStock, 0) + '</td>' +
                    '<td class="num">' + rupiah(d.dailyCost) + '</td>' +
                    '<td>' + st + '</td></tr>';
            }).join('') + '</tbody></table></div>';
        box.appendChild(tbl);
    }

    /* ================= LANGKAH 5: HASIL ================================== */

    function renderFinal() {
        if (!state.optimalRun) return;

        var s = state.optimalRun.summary;
        var c = state.components;
        var bt = state.backtest;

        var html = '<div class="metrics">' +
            metric('Rata-rata Penjualan', fmtNum(state.cleanSummary.mean, 1),
                'unit per hari (' + state.cleanSummary.days + ' hari data)') +
            metric('Akurasi Model (MAPE)', bt && bt.ok ? fmtNum(bt.mape, 1) + '%' : '–',
                bt && bt.ok ? bt.badge.icon + ' ' + bt.badge.label : 'belum terukur',
                bt && bt.ok ? bt.badge.tone : 'muted') +
            metric('Level Stok Optimal', fmtInt(s.stockLevel) + ' unit',
                'pesan ulang di ' + fmtInt(s.reorderPoint) + ' unit', 'success') +
            metric('Perkiraan Biaya', rupiah(s.totalCost),
                'selama ' + s.horizon + ' hari ke depan') +
            '</div>';

        html += '<div class="metrics">' +
            metric('Risiko Kehabisan', fmtNum(s.stockoutProbability, 1) + '%', s.risk.label, s.risk.tone) +
            metric('Perkiraan Susut', fmtNum(s.wasteUnits, 0) + ' unit', s.wasteLabel.label, s.wasteLabel.tone) +
            metric('Service Level', fmtNum(s.serviceLevel, 1) + '%', 'permintaan yang terlayani') +
            metric('Tren Penjualan', (c.slopePerDay >= 0 ? '+' : '') + fmtNum(c.slopePer30, 1),
                'unit per 30 hari (' + c.trendLabel + ')') +
            '</div>';

        html += alertBox('success', '<b>Rekomendasi:</b> ' + esc(s.interpretation));

        html += '<h3>Langkah Konkret</h3><ul class="action-list">' +
            (state.actions || []).map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') +
            '</ul>';

        html += alertBox('warning',
            '<b>Catatan penting.</b> Angka di atas adalah estimasi dari pola historis Anda. ' +
            'Kejadian di luar pola — hari raya, promo besar, gangguan pasokan, pesaing baru — tidak tercakup. ' +
            'Perbarui analisis setiap bulan dengan data penjualan terbaru.');

        $('finalSummary').innerHTML = html;

        renderFinalCharts();
    }

    function renderFinalCharts() {
        var wrap = $('finalCharts');
        wrap.innerHTML = '';

        var hist = state.trainingSeries;
        var origin = hist[0].date;

        /* 1. Riwayat + prediksi */
        var c1 = chartBox(wrap, '1. Riwayat Penjualan + Prediksi',
            'Garis biru data aktual, hijau prediksi, area hijau muda interval keyakinan 95%.',
            'grafik-1-prediksi');
        var series1 = [];
        if (state.synthetic) {
            series1.push({
                name: 'Sintetis', color: 'rgba(255,165,0,0.5)', width: 1.3,
                data: state.synthetic.series.map(function (p) { return { x: CSV.dayDiff(origin, p.date), y: p.y }; })
            });
        }
        series1.push({
            name: 'Aktual', color: C.primary, width: 1.9,
            data: state.cleanSeries.map(function (p) { return { x: CSV.dayDiff(origin, p.date), y: p.y }; })
        });
        series1.push({
            name: 'Prediksi', color: C.success, width: 2.4,
            data: state.forecast.map(function (p) { return { x: CSV.dayDiff(origin, p.date), y: p.yhat }; })
        });
        Charts.line(c1, {
            height: 340,
            series: series1,
            bands: [{
                name: 'Interval 95%', color: 'rgba(72,187,120,0.16)',
                data: state.forecast.map(function (p) { return { x: CSV.dayDiff(origin, p.date), lo: p.lower, hi: p.upper }; })
            }],
            markerX: CSV.dayDiff(origin, state.cleanSeries[state.cleanSeries.length - 1].date),
            markerLabel: 'hari ini',
            xLabel: function (x) { return fmtDateShort(CSV.addDays(origin, x)); },
            yFormat: function (v) { return fmtNum(v, 0); }
        });

        /* 2. Asli vs sintetis */
        if (state.synthetic) {
            var q = state.synthetic.quality;
            var c2 = chartBox(wrap, '2. Pola Asli vs Sintetis',
                'Bukti bahwa data sintetis meniru pola mingguan yang sama. Korelasi ' + fmtNum(q.dowCorrelation, 3) + '.',
                'grafik-2-asli-vs-sintetis');
            Charts.bars(c2, {
                height: 260,
                categories: ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'],
                series: [
                    { name: 'Asli', color: C.primary, values: q.realProfile },
                    { name: 'Sintetis', color: C.accent, values: q.synthProfile }
                ],
                yFormat: function (v) { return fmtNum(v, 0); }
            });
        }

        /* 3. Pergerakan stok */
        var c3 = chartBox(wrap, '3. Pergerakan Stok per Skenario',
            'Digital twin: sisa stok tiap hari untuk masing-masing level stok.',
            'grafik-3-pergerakan-stok');
        var palette = [C.warning, C.success, C.danger, C.primary];
        Charts.line(c3, {
            height: 300,
            series: state.scenarios.map(function (scn, i) {
                return {
                    name: scn.name + ' (' + scn.stock + 'u)',
                    color: palette[i % palette.length], width: 1.9,
                    data: scn.days.map(function (d) { return { x: d.day, y: d.closingStock }; })
                };
            }),
            xLabel: function (x) { return 'Hari ' + x; },
            yFormat: function (v) { return fmtNum(v, 0); }
        });

        /* 4. Komposisi biaya */
        var s = state.optimalRun.summary;
        var c4 = chartBox(wrap, '4. Komposisi Biaya pada Level Optimal',
            'Level ' + s.stockLevel + ' unit selama ' + s.horizon + ' hari.',
            'grafik-4-komposisi-biaya');
        Charts.donut(c4, {
            height: 260,
            items: [
                { label: 'Biaya simpan', value: s.totalHoldingCost, color: C.info },
                { label: 'Biaya kehabisan', value: s.totalStockoutCost, color: C.danger },
                { label: 'Biaya susut', value: s.totalWasteCost, color: C.warning }
            ],
            centerValue: rupiah(s.totalCost),
            centerLabel: 'total biaya',
            valueFormat: rupiah
        });

        /* 5. Kurva biaya */
        var c5 = chartBox(wrap, '5. Total Biaya menurut Level Stok',
            'Dasar pemilihan level optimal.', 'grafik-5-kurva-biaya');
        Charts.line(c5, {
            height: 300,
            series: [{
                name: 'Total biaya', color: C.secondary, width: 2.6,
                data: state.optimizeResult.curve.map(function (r) { return { x: r.stock, y: r.totalCost }; })
            }],
            markerX: state.optimizeResult.best.stock,
            markerLabel: 'optimal',
            xLabel: function (x) { return x + ' u'; },
            yFormat: function (v) { return Charts.fmtShort(v); }
        });
    }

    /* ---------- Unduhan --------------------------------------------------- */

    function stamp() {
        var d = new Date();
        return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    }

    function downloadTxt() {
        Report.download('laporan-inventory-' + stamp() + '.txt', Report.buildTxt(state), 'text/plain');
        $('downloadStatus').innerHTML = alertBox('success', 'Laporan TXT diunduh.');
    }

    function downloadCsv() {
        Report.download('data-inventory-' + stamp() + '.csv', Report.buildCsv(state), 'text/csv');
        $('downloadStatus').innerHTML = alertBox('success', 'Data CSV diunduh. Buka dengan Excel atau Google Sheets.');
    }

    function downloadCharts() {
        var boxes = Array.prototype.slice.call($('finalCharts').querySelectorAll('.chart-canvas'));
        if (!boxes.length) { $('downloadStatus').innerHTML = alertBox('warning', 'Belum ada grafik untuk diunduh.'); return; }

        $('downloadStatus').innerHTML = alertBox('info', 'Menyiapkan ' + boxes.length + ' gambar...');

        var chain = Promise.resolve();
        boxes.forEach(function (b) {
            chain = chain.then(function () {
                var svg = b.querySelector('svg');
                if (!svg) return null;
                return Charts.toPNG(svg, (b.dataset.png || 'grafik') + '.png')
                    .then(function () { return new Promise(function (r) { setTimeout(r, 350); }); });
            });
        });

        chain.then(function () {
            $('downloadStatus').innerHTML = alertBox('success', boxes.length + ' grafik diunduh sebagai PNG.');
        }).catch(function (e) {
            $('downloadStatus').innerHTML = alertBox('danger', 'Gagal mengunduh grafik: ' + esc(e.message));
        });
    }

    /* ---------- Pemasangan event ----------------------------------------- */

    function init() {
        // Langkah 1
        $('dropzone').addEventListener('click', function () { $('fileInput').click(); });
        $('fileInput').addEventListener('change', function (e) { handleFile(e.target.files[0]); });

        ['dragenter', 'dragover'].forEach(function (ev) {
            $('dropzone').addEventListener(ev, function (e) {
                e.preventDefault(); this.classList.add('dragover');
            });
        });
        ['dragleave', 'drop'].forEach(function (ev) {
            $('dropzone').addEventListener(ev, function (e) {
                e.preventDefault(); this.classList.remove('dragover');
            });
        });
        $('dropzone').addEventListener('drop', function (e) {
            if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
        });

        $('btnRemap').addEventListener('click', applyMapping);
        $('btnSynth').addEventListener('click', runSynthetic);
        $('btnSynthRemove').addEventListener('click', removeSynthetic);
        $('btnSynthDownload').addEventListener('click', function () {
            if (!state.synthetic) return;
            Report.download('data-sintetis-' + stamp() + '.csv',
                Report.buildSyntheticCsv(state.synthetic), 'text/csv');
        });

        // Langkah 2 & 3
        $('btnClean').addEventListener('click', runClean);
        $('btnTrain').addEventListener('click', runTrain);
        $('btnCompare').addEventListener('click', runComparison);

        // Langkah 4
        $('btnSimulate').addEventListener('click', runSimulation);
        $('btnOptimize').addEventListener('click', runOptimize);
        $('stockRange').addEventListener('input', function () { $('stockInput').value = this.value; });
        $('stockInput').addEventListener('input', function () {
            var v = +this.value;
            if (v > +$('stockRange').max) $('stockRange').max = v;
            $('stockRange').value = v;
        });

        // Langkah 5
        $('btnTxt').addEventListener('click', downloadTxt);
        $('btnCsv').addEventListener('click', downloadCsv);
        $('btnPng').addEventListener('click', downloadCharts);

        // Navigasi
        document.querySelectorAll('.stepper-item').forEach(function (b) {
            b.addEventListener('click', function () { go(+this.dataset.step); });
        });
        document.querySelectorAll('[data-goto]').forEach(function (b) {
            b.addEventListener('click', function () { go(+this.dataset.goto); });
        });
        $('toStep2').addEventListener('click', function () { go(2); });
        $('toStep3').addEventListener('click', function () { go(3); });
        $('toStep4').addEventListener('click', function () { go(4); });
        $('toStep5').addEventListener('click', function () { go(5); });

        $('btnReset').addEventListener('click', function () {
            if (confirm('Mulai ulang dari awal? Semua hasil analisis saat ini akan hilang.')) location.reload();
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})(window);
