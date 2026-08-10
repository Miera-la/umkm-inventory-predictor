from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from datetime import datetime
import os

import backend.models as models
import backend.forecast as forecast
import backend.synthetic as synthetic
import backend.simulator as simulator

app = FastAPI(title="UMKM Inventory Predictor API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Endpoint khusus untuk file HTML utama (karena kita akan serve folder saat ini)
@app.get("/")
def read_root():
    return FileResponse("index.html")

@app.get("/app.html")
def read_app():
    return FileResponse("app.html")

@app.post("/api/forecast")
def api_forecast(req: models.ForecastRequest):
    # Convert string dates to datetime.date
    series = []
    for p in req.series:
        try:
            d = datetime.strptime(p.ds, "%Y-%m-%d").date()
            series.append({"date": d, "y": p.y})
        except ValueError:
            pass # ignore invalid dates
            
    model = forecast.fit(series)
    fc = forecast.forecast_model(model, req.horizon)
    bt = forecast.backtest(series)
    
    return {
        "model": model,
        "forecast": fc,
        "backtest": bt,
        "components": model["components"]
    }

@app.post("/api/synthetic")
def api_synthetic(req: models.SyntheticRequest):
    series = []
    for p in req.series:
        try:
            d = datetime.strptime(p.ds, "%Y-%m-%d").date()
            series.append({"date": d, "y": p.y})
        except ValueError:
            pass
            
    res = synthetic.generate(series, req.days, req.seed, req.noise_scale)
    return res

@app.post("/api/simulate")
def api_simulate(req: models.SimulateRequest):
    # For full optimize and simulate, return optimizeResult, simRun, optimalRun, scenarios, actions
    
    # We will simulate multiple scenarios
    p_dict = req.params.model_dump()
    forecast_list = req.forecast
    
    opt_res = simulator.optimize(forecast_list, p_dict)
    best = opt_res["best"]
    
    stock_input = p_dict["maxStock"]
    
    sim_run = simulator.simulate(forecast_list, p_dict)
    
    p_optimal = dict(p_dict)
    p_optimal["maxStock"] = best["stock"]
    optimal_run = simulator.simulate(forecast_list, p_optimal)
    
    levels = [
        {"name": "Konservatif", "stock": max(1, round(best["stock"] * 0.6))},
        {"name": "Optimal", "stock": best["stock"]},
        {"name": "Agresif", "stock": round(best["stock"] * 1.5)}
    ]
    if not any(l["stock"] == stock_input for l in levels):
        levels.append({"name": "Pilihan Anda", "stock": stock_input})
        
    scenarios = simulator.compare(forecast_list, p_dict, levels)
    
    # Need components to generate actions. We assume client can pass it, or we skip.
    # We'll just generate actions without components for now to keep it simple, or frontend can adapt.
    actions = simulator.recommend(optimal_run, {})
    
    return {
        "optimizeResult": opt_res,
        "simRun": sim_run,
        "optimalRun": optimal_run,
        "scenarios": scenarios,
        "actions": actions
    }

@app.post("/api/backtest-augmented")
def api_backtest_augmented(req: models.BacktestAugmentedRequest):
    """
    Uji banding: latih model dengan data asli saja, lalu latih lagi
    dengan data asli + sintetis. Keduanya diuji pada periode test yang sama
    (seluruhnya data asli), agar perbandingannya adil.
    """
    # Parse data asli
    real_series = []
    for p in req.series:
        try:
            d = datetime.strptime(p.ds, "%Y-%m-%d").date()
            real_series.append({"date": d, "y": p.y})
        except ValueError:
            pass

    # Parse data sintetis
    synth_series = []
    for p in req.synthetic_series:
        try:
            d = datetime.strptime(p.ds, "%Y-%m-%d").date()
            synth_series.append({"date": d, "y": p.y})
        except ValueError:
            pass

    if len(real_series) < 28:
        return {
            "realOnly": {"ok": False, "reason": "Data asli terlalu pendek (minimal 28 hari)."},
            "augmented": {"ok": False, "reason": "Data asli terlalu pendek."}
        }

    # Backtesting 1: hanya data asli
    bt_real = forecast.backtest(real_series)

    # Backtesting 2: data asli + sintetis sebagai extra_train
    # Gunakan test set yang sama (periode terakhir dari data asli)
    bt_augmented = forecast.backtest(real_series, extra_train=synth_series)

    return {
        "realOnly": bt_real,
        "augmented": bt_augmented
    }


app.mount('/', StaticFiles(directory='.'), name='static')
