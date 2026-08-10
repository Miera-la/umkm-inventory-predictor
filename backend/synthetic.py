import math
import random
import statistics
from datetime import datetime, timedelta
import backend.forecast as forecast_module

def dow_profile(series):
    sums = [0.0]*7
    counts = [0]*7
    for p in series:
        # JS Sunday=0, Python Monday=0. We want Sunday=0
        d = (p["date"].weekday() + 1) % 7
        sums[d] += p["y"]
        counts[d] += 1
    return [sums[i]/counts[i] if counts[i] > 0 else 0 for i in range(7)]

def correlation(a, b):
    n = min(len(a), len(b))
    if n < 2: return math.nan
    
    ma = sum(a)/n
    mb = sum(b)/n
    num = 0.0
    da = 0.0
    db = 0.0
    for i in range(n):
        x = a[i] - ma
        y = b[i] - mb
        num += x * y
        da += x * x
        db += y * y
    
    if da > 0 and db > 0:
        return num / math.sqrt(da * db)
    return math.nan

def generate(real_series, days, seed=20260809, noise_scale=1.0):
    if len(real_series) < 14:
        raise ValueError("Butuh minimal 14 hari data asli sebelum membuat data sintetis.")
        
    # We use the raw real_series (assuming it's cleaned)
    model = forecast_module.fit(real_series)
    
    random.seed(seed)
    
    first_date = real_series[0]["date"]
    cap = max(model["maxY"] * 2, model["meanY"] * 3, 1)
    
    out = []
    # Generate backwards
    for i in range(days, 0, -1):
        t = -i
        base = forecast_module.predict_at(model, t)
        noise = random.gauss(0, 1) * model["sigma"] * noise_scale
        value = base["raw"] + noise
        
        value = round(max(0, min(value, cap)))
        d = first_date - timedelta(days=i)
        
        out.append({
            "date": d,
            "ds": d.strftime("%Y-%m-%d"),
            "y": value,
            "synthetic": True
        })
        
    # Calculate quality metrics
    real_profile = dow_profile(real_series)
    synth_profile = dow_profile(out)
    dow_corr = correlation(real_profile, synth_profile)
    if math.isnan(dow_corr):
        dow_corr = 0.0

    real_y = [p["y"] for p in real_series]
    synth_y = [p["y"] for p in out]

    real_mean = sum(real_y)/len(real_y) if len(real_y) > 0 else 0
    synth_mean = sum(synth_y)/len(synth_y) if len(synth_y) > 0 else 0
    
    real_std = statistics.stdev(real_y) if len(real_y) > 1 else 0
    synth_std = statistics.stdev(synth_y) if len(synth_y) > 1 else 0

    real_cv = real_std / real_mean if real_mean != 0 else 0
    synth_cv = synth_std / synth_mean if synth_mean != 0 else 0

    cv_diff_pct = (synth_cv - real_cv) * 100
    mean_diff_pct = (synth_mean - real_mean) / real_mean * 100 if real_mean != 0 else 0

    if dow_corr > 0.8:
        verdict = {"tone": "success", "label": "Kualitas Sangat Baik"}
    elif dow_corr > 0.5:
        verdict = {"tone": "warning", "label": "Kualitas Cukup"}
    else:
        verdict = {"tone": "danger", "label": "Pola Kurang Mirip"}

    return {
        "series": out,
        "model": model,
        "params": {
            "seed": seed,
            "days": days,
            "slopePerDay": model["components"]["slopePerDay"],
            "noiseSd": model["sigma"],
            "weeklyOrder": model["spec"]["weeklyOrder"],
            "from": out[0]["ds"] if out else None,
            "to": out[-1]["ds"] if out else None
        },
        "quality": {
            "dowCorrelation": dow_corr,
            "cvDiffPct": cv_diff_pct,
            "meanDiffPct": mean_diff_pct,
            "synthetic": {"mean": synth_mean},
            "real": {"mean": real_mean},
            "verdict": verdict,
            "realProfile": real_profile,
            "synthProfile": synth_profile
        }
    }
