/* ============================================================
   charts.js — Mesin grafik SVG mandiri (tanpa library eksternal).

   Semua gaya visual ditulis sebagai atribut presentasi (bukan CSS class)
   supaya SVG-nya self-contained dan bisa dirasterisasi menjadi PNG.
   ============================================================ */
(function (global) {
    'use strict';

    var UIP = global.UIP = global.UIP || {};

    var NS = 'http://www.w3.org/2000/svg';
    var FONT = "'Segoe UI', Inter, -apple-system, sans-serif";

    var COLORS = {
        grid: 'rgba(160,174,192,0.14)',
        axis: 'rgba(160,174,192,0.35)',
        text: '#a0aec0',
        textStrong: '#e0e0e0',
        primary: '#667eea',
        secondary: '#764ba2',
        accent: '#ffa500',
        success: '#48bb78',
        warning: '#ecc94b',
        danger: '#f56565',
        info: '#4fd1c5',
        bg: '#0f1330'
    };

    var registry = []; // untuk re-render saat ukuran jendela berubah

    function el(name, attrs) {
        var node = document.createElementNS(NS, name);
        if (attrs) {
            Object.keys(attrs).forEach(function (k) {
                if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
            });
        }
        return node;
    }

    function text(str, x, y, attrs) {
        var t = el('text', Object.assign({
            x: x, y: y, fill: COLORS.text, 'font-family': FONT, 'font-size': 11
        }, attrs || {}));
        t.textContent = str;
        return t;
    }

    /** Pilih batas & langkah sumbu yang "bulat" secara visual. */
    function niceScale(min, max, ticks) {
        ticks = ticks || 5;
        if (!isFinite(min) || !isFinite(max)) return { min: 0, max: 1, step: 0.25, ticks: [0, 0.25, 0.5, 0.75, 1] };
        if (min === max) { min = min - 1; max = max + 1; }
        var range = max - min;
        var rough = range / ticks;
        var mag = Math.pow(10, Math.floor(Math.log10(rough)));
        var norm = rough / mag;
        var step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
        var lo = Math.floor(min / step) * step;
        var hi = Math.ceil(max / step) * step;
        var out = [];
        for (var v = lo; v <= hi + step * 0.5; v += step) out.push(Math.round(v * 1e9) / 1e9);
        return { min: lo, max: hi, step: step, ticks: out };
    }

    function fmtShort(v) {
        var a = Math.abs(v);
        if (a >= 1e9) return (v / 1e9).toFixed(1) + 'M';
        if (a >= 1e6) return (v / 1e6).toFixed(1) + 'jt';
        if (a >= 1e3) return (v / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'rb';
        return String(Math.round(v * 100) / 100);
    }

    function prepare(container) {
        container.innerHTML = '';
        if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
        return Math.max(320, container.clientWidth || 640);
    }

    function makeSvg(width, height) {
        return el('svg', {
            xmlns: NS,
            width: width,
            height: height,
            viewBox: '0 0 ' + width + ' ' + height,
            style: 'width:100%;height:auto;display:block;overflow:visible'
        });
    }

    function tooltipFor(container) {
        var tip = document.createElement('div');
        tip.className = 'chart-tooltip';
        tip.style.display = 'none';
        container.appendChild(tip);
        return tip;
    }

    /* ================= Grafik garis ====================================== */

    /**
     * cfg = {
     *   height, series: [{name, color, data:[{x,y}], dash, width, dot}],
     *   bands:  [{name, color, data:[{x,lo,hi}]}],
     *   xLabel: fn(x) -> string, yFormat: fn(v) -> string,
     *   legend: bool, markerX: number, markerLabel: string, yTitle: string
     * }
     */
    function line(container, cfg) {
        var width = prepare(container);
        var height = cfg.height || 320;
        var legendH = cfg.legend === false ? 0 : 26;
        var pad = { l: 56, r: 16, t: 14, b: 34 + legendH };

        var svg = makeSvg(width, height);
        var iw = width - pad.l - pad.r;
        var ih = height - pad.t - pad.b;

        // --- domain
        var xs = [], ys = [];
        (cfg.series || []).forEach(function (s) {
            s.data.forEach(function (p) { xs.push(p.x); if (isFinite(p.y)) ys.push(p.y); });
        });
        (cfg.bands || []).forEach(function (b) {
            b.data.forEach(function (p) { xs.push(p.x); ys.push(p.lo, p.hi); });
        });
        if (!xs.length) { container.appendChild(svg); return svg; }

        var xMin = Math.min.apply(null, xs), xMax = Math.max.apply(null, xs);
        if (xMin === xMax) xMax = xMin + 1;
        var yScale = niceScale(Math.min(0, Math.min.apply(null, ys)), Math.max.apply(null, ys), 5);

        var X = function (v) { return pad.l + (v - xMin) / (xMax - xMin) * iw; };
        var Y = function (v) { return pad.t + ih - (v - yScale.min) / (yScale.max - yScale.min) * ih; };

        // --- grid + sumbu Y
        yScale.ticks.forEach(function (t) {
            var y = Y(t);
            svg.appendChild(el('line', { x1: pad.l, y1: y, x2: pad.l + iw, y2: y, stroke: COLORS.grid, 'stroke-width': 1 }));
            svg.appendChild(text((cfg.yFormat || fmtShort)(t), pad.l - 8, y + 4, { 'text-anchor': 'end' }));
        });

        // --- sumbu X
        var xTicks = 6;
        for (var i = 0; i <= xTicks; i++) {
            var xv = xMin + (xMax - xMin) * (i / xTicks);
            var px = X(xv);
            svg.appendChild(el('line', { x1: px, y1: pad.t + ih, x2: px, y2: pad.t + ih + 4, stroke: COLORS.axis }));
            var label = cfg.xLabel ? cfg.xLabel(Math.round(xv)) : String(Math.round(xv));
            svg.appendChild(text(label, px, pad.t + ih + 18, {
                'text-anchor': i === 0 ? 'start' : (i === xTicks ? 'end' : 'middle')
            }));
        }
        svg.appendChild(el('line', { x1: pad.l, y1: pad.t + ih, x2: pad.l + iw, y2: pad.t + ih, stroke: COLORS.axis }));

        // --- pita ketidakpastian
        (cfg.bands || []).forEach(function (b) {
            if (!b.data.length) return;
            var d = 'M' + b.data.map(function (p) { return X(p.x) + ',' + Y(p.hi); }).join('L');
            for (var j = b.data.length - 1; j >= 0; j--) d += 'L' + X(b.data[j].x) + ',' + Y(b.data[j].lo);
            d += 'Z';
            svg.appendChild(el('path', { d: d, fill: b.color || 'rgba(102,126,234,0.18)', stroke: 'none' }));
        });

        // --- penanda vertikal (mis. batas historis vs prediksi)
        if (cfg.markerX !== undefined && cfg.markerX !== null) {
            var mx = X(cfg.markerX);
            svg.appendChild(el('line', {
                x1: mx, y1: pad.t, x2: mx, y2: pad.t + ih,
                stroke: COLORS.accent, 'stroke-width': 1.5, 'stroke-dasharray': '5 4', opacity: 0.75
            }));
            if (cfg.markerLabel) {
                svg.appendChild(text(cfg.markerLabel, mx + 6, pad.t + 12, { fill: COLORS.accent, 'font-size': 10 }));
            }
        }

        // --- garis data
        (cfg.series || []).forEach(function (s) {
            var pts = s.data.filter(function (p) { return isFinite(p.y); });
            if (!pts.length) return;
            var d = 'M' + pts.map(function (p) { return X(p.x) + ',' + Y(p.y); }).join('L');
            svg.appendChild(el('path', {
                d: d, fill: 'none', stroke: s.color || COLORS.primary,
                'stroke-width': s.width || 2,
                'stroke-dasharray': s.dash || null,
                'stroke-linejoin': 'round', 'stroke-linecap': 'round'
            }));
            if (s.dot && pts.length <= 60) {
                pts.forEach(function (p) {
                    svg.appendChild(el('circle', { cx: X(p.x), cy: Y(p.y), r: 2.5, fill: s.color || COLORS.primary }));
                });
            }
        });

        // --- legenda
        if (cfg.legend !== false) {
            var items = (cfg.series || []).filter(function (s) { return s.name; })
                .map(function (s) { return { name: s.name, color: s.color, dash: s.dash }; });
            (cfg.bands || []).forEach(function (b) { if (b.name) items.push({ name: b.name, color: b.color, box: true }); });

            var lx = pad.l, ly = height - 10;
            items.forEach(function (it) {
                var g = el('g');
                if (it.box) {
                    g.appendChild(el('rect', { x: lx, y: ly - 9, width: 14, height: 9, fill: it.color, rx: 2 }));
                } else {
                    g.appendChild(el('line', {
                        x1: lx, y1: ly - 5, x2: lx + 16, y2: ly - 5,
                        stroke: it.color, 'stroke-width': 2.5, 'stroke-dasharray': it.dash || null, 'stroke-linecap': 'round'
                    }));
                }
                g.appendChild(text(it.name, lx + 21, ly - 1, { 'font-size': 11 }));
                svg.appendChild(g);
                lx += 30 + it.name.length * 6.2;
            });
        }

        container.appendChild(svg);

        // --- interaksi hover
        if (cfg.hover !== false) attachHover(container, svg, cfg, X, Y, pad, iw, ih, xMin, xMax);

        register(container, cfg, line);
        return svg;
    }

    function attachHover(container, svg, cfg, X, Y, pad, iw, ih, xMin, xMax) {
        var tip = tooltipFor(container);
        var guide = el('line', {
            x1: 0, y1: pad.t, x2: 0, y2: pad.t + ih,
            stroke: 'rgba(224,224,224,0.35)', 'stroke-width': 1, opacity: 0
        });
        svg.appendChild(guide);

        var overlay = el('rect', { x: pad.l, y: pad.t, width: iw, height: ih, fill: 'transparent' });
        svg.appendChild(overlay);

        overlay.addEventListener('mousemove', function (evt) {
            var rect = svg.getBoundingClientRect();
            var scale = rect.width / svg.getAttribute('width');
            var px = (evt.clientX - rect.left) / scale;
            var xv = xMin + (px - pad.l) / iw * (xMax - xMin);

            var rows = [], headline = null;
            (cfg.series || []).forEach(function (s) {
                var nearest = null, bestD = Infinity;
                s.data.forEach(function (p) {
                    var d = Math.abs(p.x - xv);
                    if (d < bestD) { bestD = d; nearest = p; }
                });
                if (nearest && bestD <= (xMax - xMin) / iw * 25 && isFinite(nearest.y)) {
                    if (headline === null) headline = nearest.x;
                    rows.push('<span style="color:' + (s.color || COLORS.primary) + '">■</span> ' +
                        s.name + ': <b>' + (cfg.yFormat || fmtShort)(nearest.y) + '</b>');
                }
            });

            if (!rows.length) { tip.style.display = 'none'; guide.setAttribute('opacity', 0); return; }

            (cfg.bands || []).forEach(function (b) {
                var nearest = null, bestD = Infinity;
                b.data.forEach(function (p) {
                    var d = Math.abs(p.x - headline);
                    if (d < bestD) { bestD = d; nearest = p; }
                });
                if (nearest && bestD < 0.51) {
                    rows.push('<span style="opacity:.6">' + (b.name || 'Rentang') + ': ' +
                        (cfg.yFormat || fmtShort)(nearest.lo) + ' – ' + (cfg.yFormat || fmtShort)(nearest.hi) + '</span>');
                }
            });

            var title = cfg.xLabel ? cfg.xLabel(headline) : String(headline);
            tip.innerHTML = '<div class="tip-title">' + title + '</div>' + rows.join('<br>');
            tip.style.display = 'block';

            var gx = X(headline);
            guide.setAttribute('x1', gx); guide.setAttribute('x2', gx); guide.setAttribute('opacity', 1);

            var left = gx * scale;
            tip.style.left = Math.min(Math.max(left + 12, 4), rect.width - tip.offsetWidth - 4) + 'px';
            tip.style.top = Math.max(4, (evt.clientY - rect.top) - tip.offsetHeight - 12) + 'px';
        });

        overlay.addEventListener('mouseleave', function () {
            tip.style.display = 'none';
            guide.setAttribute('opacity', 0);
        });
    }

    /* ================= Grafik batang berkelompok ========================= */

    /**
     * cfg = { height, categories:[..], series:[{name,color,values:[..]}], yFormat }
     */
    function bars(container, cfg) {
        var width = prepare(container);
        var height = cfg.height || 280;
        var legendH = cfg.legend === false ? 0 : 26;
        var pad = { l: 52, r: 14, t: 14, b: 32 + legendH };

        var svg = makeSvg(width, height);
        var iw = width - pad.l - pad.r;
        var ih = height - pad.t - pad.b;

        var all = [];
        cfg.series.forEach(function (s) { s.values.forEach(function (v) { if (isFinite(v)) all.push(v); }); });
        if (!all.length) { container.appendChild(svg); return svg; }

        var yScale = niceScale(Math.min(0, Math.min.apply(null, all)), Math.max.apply(null, all), 5);
        var Y = function (v) { return pad.t + ih - (v - yScale.min) / (yScale.max - yScale.min) * ih; };

        yScale.ticks.forEach(function (t) {
            var y = Y(t);
            svg.appendChild(el('line', { x1: pad.l, y1: y, x2: pad.l + iw, y2: y, stroke: COLORS.grid }));
            svg.appendChild(text((cfg.yFormat || fmtShort)(t), pad.l - 8, y + 4, { 'text-anchor': 'end' }));
        });

        var nCat = cfg.categories.length;
        var groupW = iw / nCat;
        var barW = Math.max(4, (groupW * 0.68) / cfg.series.length);

        cfg.categories.forEach(function (cat, ci) {
            var gx = pad.l + groupW * ci + groupW / 2;
            cfg.series.forEach(function (s, si) {
                var v = s.values[ci];
                if (!isFinite(v)) return;
                var x = gx - (cfg.series.length * barW) / 2 + si * barW;
                var y0 = Y(Math.max(0, yScale.min));
                var y = Y(v);
                svg.appendChild(el('rect', {
                    x: x + 1, y: Math.min(y, y0), width: barW - 2,
                    height: Math.max(1, Math.abs(y0 - y)),
                    fill: s.color || COLORS.primary, rx: 3, opacity: 0.9
                }));
            });
            svg.appendChild(text(cat, gx, pad.t + ih + 17, { 'text-anchor': 'middle' }));
        });

        svg.appendChild(el('line', { x1: pad.l, y1: Y(Math.max(0, yScale.min)), x2: pad.l + iw, y2: Y(Math.max(0, yScale.min)), stroke: COLORS.axis }));

        if (cfg.legend !== false) {
            var lx = pad.l, ly = height - 10;
            cfg.series.forEach(function (s) {
                svg.appendChild(el('rect', { x: lx, y: ly - 10, width: 12, height: 10, fill: s.color, rx: 2 }));
                svg.appendChild(text(s.name, lx + 18, ly - 1, { 'font-size': 11 }));
                lx += 30 + s.name.length * 6.2;
            });
        }

        container.appendChild(svg);
        register(container, cfg, bars);
        return svg;
    }

    /* ================= Donut ============================================= */

    /** cfg = { height, items:[{label,value,color}], centerLabel, centerValue, valueFormat } */
    function donut(container, cfg) {
        var width = prepare(container);
        var height = cfg.height || 280;
        var svg = makeSvg(width, height);

        var total = cfg.items.reduce(function (a, it) { return a + Math.max(0, it.value); }, 0);
        var cx = Math.min(width * 0.34, 150) + 20;
        var cy = height / 2;
        var r = Math.min(cy - 16, cx - 20, 96);
        var inner = r * 0.62;

        if (total <= 0) {
            svg.appendChild(text('Tidak ada biaya tercatat', width / 2, cy, { 'text-anchor': 'middle' }));
            container.appendChild(svg);
            return svg;
        }

        var angle = -Math.PI / 2;
        cfg.items.forEach(function (it) {
            var v = Math.max(0, it.value);
            if (v <= 0) return;
            var sweep = (v / total) * Math.PI * 2;
            var a0 = angle, a1 = angle + sweep;
            angle = a1;

            var large = sweep > Math.PI ? 1 : 0;
            var d = [
                'M', cx + r * Math.cos(a0), cy + r * Math.sin(a0),
                'A', r, r, 0, large, 1, cx + r * Math.cos(a1), cy + r * Math.sin(a1),
                'L', cx + inner * Math.cos(a1), cy + inner * Math.sin(a1),
                'A', inner, inner, 0, large, 0, cx + inner * Math.cos(a0), cy + inner * Math.sin(a0),
                'Z'
            ].join(' ');
            svg.appendChild(el('path', { d: d, fill: it.color, opacity: 0.92 }));
        });

        if (cfg.centerValue) {
            svg.appendChild(text(cfg.centerValue, cx, cy + 2, {
                'text-anchor': 'middle', fill: COLORS.textStrong, 'font-size': 17, 'font-weight': 700
            }));
        }
        if (cfg.centerLabel) {
            svg.appendChild(text(cfg.centerLabel, cx, cy + 20, { 'text-anchor': 'middle', 'font-size': 10.5 }));
        }

        // legenda di sisi kanan
        var lx = cx + r + 28;
        var ly = cy - (cfg.items.length * 24) / 2 + 12;
        cfg.items.forEach(function (it) {
            svg.appendChild(el('rect', { x: lx, y: ly - 9, width: 11, height: 11, fill: it.color, rx: 2 }));
            var pct = ((Math.max(0, it.value) / total) * 100).toFixed(1) + '%';
            svg.appendChild(text(it.label, lx + 18, ly, { 'font-size': 11.5 }));
            svg.appendChild(text((cfg.valueFormat ? cfg.valueFormat(it.value) : fmtShort(it.value)) + '  ·  ' + pct,
                lx + 18, ly + 14, { 'font-size': 10.5, fill: COLORS.text, opacity: 0.75 }));
            ly += 32;
        });

        container.appendChild(svg);
        register(container, cfg, donut);
        return svg;
    }

    /* ================= Ekspor PNG ======================================== */

    function saveBlob(blob, filename) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }

    /**
     * Rasterisasi SVG menjadi PNG lalu unduh.
     *
     * Saat halaman dibuka langsung lewat file://, sebagian versi Chrome
     * menolak membaca kembali isi canvas (SecurityError). Dalam kondisi itu
     * gambar tetap diunduh, hanya saja dalam format SVG yang setara kualitasnya
     * dan tetap bisa disisipkan ke Word maupun PowerPoint.
     */
    function toPNG(svgEl, filename, scale) {
        scale = scale || 2;
        var w = parseFloat(svgEl.getAttribute('width'));
        var h = parseFloat(svgEl.getAttribute('height'));

        var clone = svgEl.cloneNode(true);
        clone.setAttribute('xmlns', NS);
        clone.insertBefore(el('rect', { x: 0, y: 0, width: w, height: h, fill: COLORS.bg }), clone.firstChild);

        var src = new XMLSerializer().serializeToString(clone);
        var url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);

        function fallbackSvg() {
            saveBlob(new Blob([src], { type: 'image/svg+xml;charset=utf-8' }),
                filename.replace(/\.png$/i, '') + '.svg');
        }

        return new Promise(function (resolve) {
            var img = new Image();

            img.onload = function () {
                try {
                    var canvas = document.createElement('canvas');
                    canvas.width = Math.round(w * scale);
                    canvas.height = Math.round(h * scale);
                    var ctx = canvas.getContext('2d');
                    ctx.fillStyle = COLORS.bg;
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                    canvas.toBlob(function (blob) {
                        if (blob) saveBlob(blob, filename);
                        else fallbackSvg();
                        resolve();
                    }, 'image/png');
                } catch (err) {
                    fallbackSvg();
                    resolve();
                }
            };

            img.onerror = function () { fallbackSvg(); resolve(); };
            img.src = url;
        });
    }

    /* ================= Render ulang saat resize ========================== */

    function register(container, cfg, fn) {
        var existing = registry.find(function (r) { return r.container === container; });
        if (existing) { existing.cfg = cfg; existing.fn = fn; }
        else registry.push({ container: container, cfg: cfg, fn: fn });
    }

    var resizeTimer = null;
    window.addEventListener('resize', function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            registry.forEach(function (r) {
                if (document.body.contains(r.container) && r.container.offsetParent !== null) {
                    r.fn(r.container, r.cfg);
                }
            });
        }, 200);
    });

    UIP.Charts = {
        line: line,
        bars: bars,
        donut: donut,
        toPNG: toPNG,
        COLORS: COLORS,
        fmtShort: fmtShort
    };
})(window);
