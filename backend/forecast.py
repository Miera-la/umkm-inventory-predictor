import numpy as np
import pandas as pd
from datetime import datetime, timedelta
import math
import xgboost as xgb

Z95 = 1.959964

def day_diff(d1, d2):
    return (d2 - d1).days

def build_spec(ts):
    n = len(ts)
    t0 = ts[0]
    span = max(1, ts[-1] - ts[0])
    
    weekly_order = 0
    if n >= 28:
        weekly_order = 3
    elif n >= 14:
        weekly_order = 2
    elif n >= 10:
        weekly_order = 1
        
    yearly_order = 4 if span >= 720 else 0
    
    return {"t0": t0, "span": span, "weeklyOrder": weekly_order, "yearlyOrder": yearly_order}

def features(t, spec):
    x = [1.0, (t - spec["t0"]) / spec["span"]]
    for i in range(1, spec["weeklyOrder"] + 1):
        ang = 2 * math.pi * i * t / 7
        x.extend([math.cos(ang), math.sin(ang)])
    for i in range(1, spec["yearlyOrder"] + 1):
        ang = 2 * math.pi * i * t / 365.25
        x.extend([math.cos(ang), math.sin(ang)])
    return x

def xgb_features(t, origin):
    d = origin + timedelta(days=int(t))
    return [
        t,
        d.weekday(),
        d.day,
        d.month,
        1 if d.weekday() >= 5 else 0
    ]

def describe_components(model):
    beta = model["beta"]
    spec = model["spec"]
    slope_per_day = beta[1] / spec["span"]
    
    names = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
    sums = [0.0]*7
    counts = [0]*7
    
    if spec["weeklyOrder"] > 0:
        for t in range(int(model["lastT"] - 27), int(model["lastT"]) + 1):
            x = features(t, spec)
            s = 0.0
            for i in range(2, len(x)):
                s += beta[i] * x[i]
            d = model["origin"] + timedelta(days=t)
            dow = (d.weekday() + 1) % 7
            sums[dow] += s
            counts[dow] += 1
            
    weekly = []
    for i, nm in enumerate(names):
        eff = sums[i] / counts[i] if counts[i] > 0 else 0
        pct = (eff / model["meanY"]) * 100 if model["meanY"] > 0 else 0
        weekly.append({"day": nm, "effect": eff, "pct": pct})
        
    sorted_weekly = sorted(weekly, key=lambda w: w["effect"], reverse=True)
    
    return {
        "slopePerDay": slope_per_day,
        "slopePer30": slope_per_day * 30,
        "trendLabel": "flat" if abs(slope_per_day) < 0.01 else ("naik" if slope_per_day > 0 else "turun"),
        "weekly": weekly,
        "bestDay": sorted_weekly[0] if sorted_weekly else None,
        "worstDay": sorted_weekly[-1] if sorted_weekly else None,
        "hasWeekly": spec["weeklyOrder"] > 0,
        "noiseSd": model["sigma"],
        "noisePct": (model["sigma"] / model["meanY"]) * 100 if model["meanY"] > 0 else 0
    }

def fit(series):
    if len(series) < 10:
        raise ValueError("Butuh minimal 10 hari data untuk melatih model XGBoost.")
        
    origin = series[0]["date"]
    ts = [day_diff(origin, p["date"]) for p in series]
    ys = [p["y"] for p in series]
    spec = build_spec(ts)
    
    # 1. Base Linear Model (untuk mengekstrak tren & musiman)
    X = np.array([features(t, spec) for t in ts])
    n, k = X.shape
    
    if n <= k:
        raise ValueError("Data terlalu pendek untuk jumlah komponen model.")
        
    A = X.T @ X + np.eye(k) * 1e-8 * n
    Xty = X.T @ ys
    Ainv = np.linalg.inv(A)
    beta = Ainv @ Xty
    base_fitted = X @ beta
    base_residuals = ys - base_fitted
    
    # 2. XGBoost Regressor (untuk memprediksi residual non-linear)
    X_xgb = np.array([xgb_features(t, origin) for t in ts])
    xgb_model = xgb.XGBRegressor(
        n_estimators=50,
        max_depth=3,
        learning_rate=0.1,
        objective='reg:squarederror',
        random_state=42
    )
    xgb_model.fit(X_xgb, base_residuals)
    
    xgb_fitted = xgb_model.predict(X_xgb)
    
    # Gabungan model = Linear + XGBoost
    fitted = base_fitted + xgb_fitted
    residuals = ys - fitted
    
    rss = np.sum(residuals**2)
    # Penalti Degree of Freedom untuk XGBoost (asumsi 3 fitur aktif)
    dof = max(1, n - k - 3)
    sigma2 = rss / dof
    
    meanY = np.mean(ys)
    tss = np.sum((ys - meanY)**2)
    
    model = {
        "origin": origin,
        "spec": spec,
        "beta": beta.tolist(),
        "Ainv": Ainv.tolist(),
        "xgb": xgb_model,
        "sigma": math.sqrt(sigma2),
        "sigma2": sigma2,
        "n": n,
        "k": k,
        "r2": 1 - rss/tss if tss > 0 else 0,
        "meanY": meanY,
        "maxY": max(ys),
        "lastT": ts[-1],
        "lastDate": series[-1]["date"],
        "residuals": residuals.tolist(),
        "fitted": fitted.tolist(),
        "trainTs": ts
    }
    
    model["components"] = describe_components(model)
    return model

def predict_at(model, t):
    # 1. Prediksi Linear
    x_lin = np.array(features(t, model["spec"]))
    beta = np.array(model["beta"])
    Ainv = np.array(model["Ainv"])
    base_yhat = np.dot(x_lin, beta)
    
    # 2. Prediksi XGBoost Residual
    x_xgb = np.array([xgb_features(t, model["origin"])])
    xgb_yhat = model["xgb"].predict(x_xgb)[0]
    
    # Gabungkan
    yhat = base_yhat + xgb_yhat
    
    trend = beta[0] * x_lin[0] + beta[1] * x_lin[1]
    seasonal = np.dot(beta[2:], x_lin[2:]) if len(x_lin) > 2 else 0
    
    qf = np.dot(x_lin, np.dot(Ainv, x_lin))
    se = math.sqrt(model["sigma2"] * (1 + qf))
    
    cap = max(model["maxY"] * 3, model["meanY"] * 4, 1)
    
    def clamp(v, lo, hi):
        return max(lo, min(v, hi))
        
    return {
        "t": t,
        "yhat": clamp(yhat, 0, cap),
        "raw": yhat,
        "lower": clamp(yhat - Z95 * se, 0, cap),
        "upper": clamp(yhat + Z95 * se, 0, cap),
        "trend": trend,
        "seasonal": seasonal,
        "se": se
    }

def forecast_model(model, horizon):
    out = []
    for h in range(1, horizon + 1):
        t = model["lastT"] + h
        p = predict_at(model, t)
        d = model["origin"] + timedelta(days=t)
        out.append({
            "date": d.strftime("%Y-%m-%d"),
            "ds": d.strftime("%Y-%m-%d"),
            "horizon": h,
            "yhat": p["yhat"],
            "lower": p["lower"],
            "upper": p["upper"],
            "trend": p["trend"],
            "seasonal": p["seasonal"]
        })
    return out

def metrics(actual, predicted):
    actual = np.array(actual)
    predicted = np.array(predicted)
    n = len(actual)
    
    errors = actual - predicted
    mae = np.mean(np.abs(errors)) if n > 0 else math.nan
    rmse = math.sqrt(np.mean(errors**2)) if n > 0 else math.nan
    
    mask = np.abs(actual) > 1e-9
    mape = np.mean(np.abs(errors[mask] / actual[mask])) * 100 if np.sum(mask) > 0 else math.nan
    
    return {
        "n": n,
        "mae": float(mae),
        "rmse": float(rmse),
        "mape": float(mape)
    }

def quality_badge(mape):
    if not math.isfinite(mape):
        return {"label": "Tidak tersedia", "tone": "muted", "icon": "•"}
    if mape < 10:
        return {"label": "Good", "tone": "success", "icon": "🟢"}
    if mape < 20:
        return {"label": "Fair", "tone": "warning", "icon": "🟡"}
    return {"label": "Needs Improvement", "tone": "danger", "icon": "🔴"}

def backtest(series, extra_train=None):
    n = len(series)
    test_size = min(30, max(7, round(n * 0.2)))
    train_size = n - test_size
    
    if train_size < 21:
        return {"ok": False, "reason": "Data terlalu pendek untuk backtesting (butuh minimal 28 hari)."}
        
    train = series[:train_size]
    test = series[train_size:]
    
    if extra_train and len(extra_train) > 0:
        train = sorted(extra_train + train, key=lambda x: x["date"])
        
    try:
        m = fit(train)
    except Exception as e:
        return {"ok": False, "reason": str(e)}
        
    actual = [p["y"] for p in test]
    predicted = [predict_at(m, day_diff(m["origin"], p["date"]))["yhat"] for p in test]
    
    res = metrics(actual, predicted)
    
    lookup = {p["date"].strftime("%Y-%m-%d"): p["y"] for p in series}
    naive_pred = []
    for p in test:
        prev_date = p["date"] - timedelta(days=7)
        prev_ds = prev_date.strftime("%Y-%m-%d")
        naive_pred.append(lookup.get(prev_ds, m["meanY"]))
        
    naive = metrics(actual, naive_pred)
    
    skill = (1 - res["mae"] / naive["mae"]) * 100 if (math.isfinite(naive["mae"]) and naive["mae"] > 0) else math.nan
    
    return {
        "ok": True,
        "trainSize": len(train),
        "realTrainSize": train_size,
        "testSize": test_size,
        "testStart": test[0]["date"].strftime("%Y-%m-%d"),
        "testEnd": test[-1]["date"].strftime("%Y-%m-%d"),
        "mae": res["mae"],
        "rmse": res["rmse"],
        "mape": res["mape"],
        "baseline": naive,
        "skill": float(skill),
        "badge": quality_badge(res["mape"]),
        "detail": [
            {"ds": test[i]["date"].strftime("%Y-%m-%d"), "actual": actual[i], "predicted": predicted[i]}
            for i in range(len(test))
        ]
    }
