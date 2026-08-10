import numpy as np
from datetime import timedelta
from scipy.stats import gaussian_kde
import backend.forecast as forecast

def day_profile(series):
    """Hitung rata-rata penjualan per hari dalam seminggu (0=Minggu..6=Sabtu)."""
    sums = [0.0] * 7
    counts = [0] * 7
    for p in series:
        dow = (p["date"].weekday() + 1) % 7  # 0=Minggu, sesuai JS
        sums[dow] += p["y"]
        counts[dow] += 1
    return [sums[i] / counts[i] if counts[i] > 0 else 0.0 for i in range(7)]

def generate(series, days, seed, noise_scale):
    # series: list of dicts: {"date": datetime.date, "y": float}
    
    if len(series) < 10:
        return {"ok": False, "reason": "Data terlalu pendek untuk diekstrak polanya (minimal 10 hari)."}
        
    try:
        model = forecast.fit(series)
    except Exception as e:
        return {"ok": False, "reason": str(e)}
        
    np.random.seed(seed)
    
    origin = model["origin"]
    last_t = model["lastT"]
    
    # --- Kernel Density Estimation (KDE) untuk sampling noise ---
    residuals = np.array(model["residuals"])
    if len(residuals) > 5:
        kde = gaussian_kde(residuals)
        synthetic_noise = kde.resample(days, seed=seed)[0] * noise_scale
    else:
        sigma = model["sigma"] * noise_scale
        synthetic_noise = np.random.normal(0, sigma, days)
    
    # --- Bangkitkan masa depan dengan tren + seasonality (XGBoost) + KDE noise ---
    out = []
    start_date = None
    end_date = None
    
    for h in range(1, days + 1):
        t = last_t + h
        p = forecast.predict_at(model, t)
        y = max(p["raw"] + synthetic_noise[h-1], 0)
        d = origin + timedelta(days=t)
        
        if start_date is None:
            start_date = d
        end_date = d
        
        out.append({
            "date": d,
            "ds": d.strftime("%Y-%m-%d"),
            "y": y,
            "source": "synthetic"
        })
    
    # --- Hitung quality metrics (format sesuai dengan yang diharapkan JS) ---
    synth_ys = [p["y"] for p in out]
    real_ys = [p["y"] for p in series]
    
    real_mean = float(np.mean(real_ys)) if real_ys else 0
    synth_mean = float(np.mean(synth_ys)) if synth_ys else 0
    real_std = float(np.std(real_ys)) if real_ys else 0
    synth_std = float(np.std(synth_ys)) if synth_ys else 0
    
    # Hitung profil mingguan (untuk grafik perbandingan pola)
    real_profile = day_profile(series)
    synth_profile = day_profile(out)
    
    # Korelasi profil hari dalam seminggu
    rp = np.array(real_profile)
    sp = np.array(synth_profile)
    if rp.std() > 0 and sp.std() > 0:
        dow_corr = float(np.corrcoef(rp, sp)[0, 1])
    else:
        dow_corr = 1.0
    
    # Selisih koefisien variasi
    real_cv = real_std / real_mean if real_mean > 0 else 0
    synth_cv = synth_std / synth_mean if synth_mean > 0 else 0
    cv_diff_pct = abs(real_cv - synth_cv) * 100
    
    # Selisih rata-rata (%)
    mean_diff_pct = ((synth_mean - real_mean) / real_mean * 100) if real_mean > 0 else 0
    
    # Verdict berdasarkan korelasi
    if dow_corr >= 0.85:
        verdict = {"tone": "success", "label": "Pola tiru sangat baik (KDE)"}
    elif dow_corr >= 0.60:
        verdict = {"tone": "warning", "label": "Pola tiru cukup baik (KDE)"}
    else:
        verdict = {"tone": "danger", "label": "Pola lemah — tambah jumlah data asli"}
    
    quality = {
        # Field lama (dipakai JS)
        "dowCorrelation": dow_corr,
        "cvDiffPct": cv_diff_pct,
        "meanDiffPct": mean_diff_pct,
        "realProfile": real_profile,
        "synthProfile": synth_profile,
        "verdict": verdict,
        "real": {"mean": real_mean, "std": real_std},
        "synthetic": {"mean": synth_mean, "std": synth_std},
        # Field tambahan (lebih deskriptif untuk KDE)
        "score": float(max(0, min(100, dow_corr * 100))),
        "badge": "High" if dow_corr >= 0.85 else ("Medium" if dow_corr >= 0.60 else "Low"),
        "color": verdict["tone"]
    }
    
    return {
        "ok": True,
        "days": days,
        "seed": seed,
        "noiseScale": noise_scale,
        "series": out,
        "quality": quality,
        # Field params yang diharapkan JS
        "params": {
            "days": days,
            "seed": seed,
            "noise_scale": noise_scale,
            "from": start_date.strftime("%Y-%m-%d") if start_date else "",
            "to": end_date.strftime("%Y-%m-%d") if end_date else ""
        }
    }
