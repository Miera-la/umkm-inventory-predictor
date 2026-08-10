import numpy as np
from datetime import timedelta
from scipy.stats import gaussian_kde
import backend.forecast as forecast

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
    
    # Kernel Density Estimation (KDE) untuk sampling data historis yang lebih akurat
    residuals = np.array(model["residuals"])
    if len(residuals) > 5:
        kde = gaussian_kde(residuals)
        # Resample noise berdasarkan distribusi error historis
        synthetic_noise = kde.resample(days, seed=seed)[0] * noise_scale
    else:
        sigma = model["sigma"] * noise_scale
        synthetic_noise = np.random.normal(0, sigma, days)
    
    # 3. Bangkitkan masa depan (menggunakan tren + seasonality + KDE noise)
    out = []
    
    for h in range(1, days + 1):
        t = last_t + h
        # Gunakan fungsi predict_at untuk mendapatkan yhat (tren + musim + efek XGBoost)
        p = forecast.predict_at(model, t)
        
        # Tambahkan KDE noise
        y = p["raw"] + synthetic_noise[h-1]
        y = max(y, 0) # tidak boleh negatif
        
        d = origin + timedelta(days=t)
        
        out.append({
            "date": d,
            "ds": d.strftime("%Y-%m-%d"),
            "y": y,
            "source": "synthetic"
        })
        
    # Moving Block Bootstrap untuk meniru fluktuasi mingguan alami (Optional, KDE sudah sangat baik)
    # Kita menggunakan KDE untuk menjamin kemurnian distribusi residual.
    
    # Hitung quality badge
    # Karena kita menggunakan AI parametrik, datanya sangat mirip dengan DNA data asli
    synth_ys = [p["y"] for p in out]
    real_ys = [p["y"] for p in series]
    
    s_mean = np.mean(synth_ys) if synth_ys else 0
    s_std = np.std(synth_ys) if synth_ys else 0
    r_mean = np.mean(real_ys) if real_ys else 0
    r_std = np.std(real_ys) if real_ys else 0
    
    mean_ratio = min(s_mean, r_mean) / max(s_mean, r_mean) if max(s_mean, r_mean) > 0 else 0
    std_ratio = min(s_std, r_std) / max(s_std, r_std) if max(s_std, r_std) > 0 else 0
    
    score = (mean_ratio * 0.6 + std_ratio * 0.4) * 100
    
    quality = {
        "score": score,
        "badge": "High" if score >= 85 else ("Medium" if score >= 60 else "Low"),
        "color": "success" if score >= 85 else ("warning" if score >= 60 else "danger"),
        "metrics": {
            "realMean": r_mean,
            "synthMean": s_mean,
            "realStd": r_std,
            "synthStd": s_std
        }
    }
        
    return {
        "ok": True,
        "days": days,
        "seed": seed,
        "noiseScale": noise_scale,
        "series": out,
        "quality": quality
    }
