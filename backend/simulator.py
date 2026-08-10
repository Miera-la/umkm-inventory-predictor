import math
import random
import numpy as np

def with_defaults(params):
    margin_per_unit = max(0, params.get("sellingPrice", 15000) - params.get("unitCost", 10000))
    p = {
        "maxStock": params.get("maxStock", 120),
        "reorderPointPct": params.get("reorderPointPct", 0.5),
        "leadTimeDays": params.get("leadTimeDays", 2),
        "sellingPrice": params.get("sellingPrice", 15000),
        "unitCost": params.get("unitCost", 10000),
        "holdingCostPerUnitPerDay": params.get("holdingCostPerUnitPerDay", 500),
        "wasteRatePerDay": params.get("wasteRatePerDay", 0.02),
        "marginPerUnit": margin_per_unit
    }
    return p

def risk_label(pct):
    if pct <= 5: return {"label": "Rendah", "tone": "success"}
    if pct <= 15: return {"label": "Sedang", "tone": "warning"}
    return {"label": "Tinggi", "tone": "danger"}

def waste_label_for(pct):
    if pct <= 5: return {"label": "Minim", "tone": "success"}
    if pct <= 12: return {"label": "Wajar", "tone": "warning"}
    return {"label": "Signifikan", "tone": "danger"}

def rupiah(v):
    if not math.isfinite(v): return "-"
    abs_v = abs(v)
    if abs_v >= 1e9: return f"Rp {(v/1e9):.2f} M"
    if abs_v >= 1e6: return f"Rp {(v/1e6):.2f} jt"
    if abs_v >= 1e3: return f"Rp {(v/1e3):.1f} rb"
    return f"Rp {round(v)}"

def interpret(s):
    parts = []
    if s["stockoutProbability"] > 15:
        parts.append(f"Stok {s['stockLevel']} unit terlalu tipis — kehabisan barang terjadi pada {s['stockoutDays']} dari {s['horizon']} hari, dan potensi omzet yang hilang mencapai {rupiah(s['lostRevenue'])}. Naikkan level stok atau percepat siklus pemesanan.")
    elif s["wasteRate"] > 12:
        parts.append(f"Stok {s['stockLevel']} unit terlalu banyak — sekitar {round(s['wasteUnits'])} unit menyusut/kedaluwarsa ({s['wasteRate']:.1f}% dari barang masuk). Turunkan level stok agar modal tidak mengendap.")
    else:
        parts.append(f"Stok {s['stockLevel']} unit sudah seimbang: risiko kehabisan {s['stockoutProbability']:.1f}% dan penyusutan {s['wasteRate']:.1f}% masih dalam batas wajar.")
        
    parts.append(f"Total biaya persediaan {s['horizon']} hari: {rupiah(s['totalCost'])} (rata-rata {rupiah(s['avgDailyCost'])} per hari).")
    return " ".join(parts)

def simulate(forecast, params):
    # Simulasi Environment (Digital Twin)
    p = with_defaults(params)
    S = max(0, round(p["maxStock"]))
    reorder_point = round(S * p["reorderPointPct"])
    lead_time = max(0, round(p["leadTimeDays"]))

    stock = S
    pending = []
    total_supplied = S

    days = []
    acc = {
        "holding": 0, "stockout": 0, "waste": 0,
        "demand": 0, "sold": 0, "short": 0, "wasteUnits": 0,
        "revenue": 0, "lostRevenue": 0, "stockoutDays": 0, "orders": 0, "stockSum": 0
    }

    for i, f in enumerate(forecast):
        day = i + 1
        
        # 1. Terima barang masuk (Environment State Transition)
        received = 0
        new_pending = []
        for o in pending:
            if o["arriveDay"] == day:
                received += o["qty"]
            elif o["arriveDay"] > day:
                new_pending.append(o)
        pending = new_pending
        
        stock += received
        total_supplied += received
        opening_stock = stock

        # 2. Permintaan pelanggan
        demand = max(0, round(f["yhat"]))
        sold = min(stock, demand)
        short = demand - sold
        stock -= sold

        # 3. Barang basi/kedaluwarsa
        waste = stock * p["wasteRatePerDay"]
        stock -= waste

        # 4. Hitung biaya harian
        holding_cost = stock * p["holdingCostPerUnitPerDay"]
        stockout_cost = short * p["marginPerUnit"]
        waste_cost = waste * p["unitCost"]
        daily_cost = holding_cost + stockout_cost + waste_cost

        # 5. Keputusan order
        on_order = sum(o["qty"] for o in pending)
        position = stock + on_order
        ordered = 0
        if position <= reorder_point:
            ordered = max(0, round(S - position))
            if ordered > 0:
                pending.append({"arriveDay": day + lead_time, "qty": ordered})
                acc["orders"] += 1

        acc["holding"] += holding_cost
        acc["stockout"] += stockout_cost
        acc["waste"] += waste_cost
        acc["demand"] += demand
        acc["sold"] += sold
        acc["short"] += short
        acc["wasteUnits"] += waste
        acc["revenue"] += sold * p["sellingPrice"]
        acc["lostRevenue"] += short * p["sellingPrice"]
        acc["stockSum"] += stock
        if short > 0: acc["stockoutDays"] += 1

        days.append({
            "day": day,
            "ds": f["ds"],
            "openingStock": opening_stock,
            "received": received,
            "demand": demand,
            "sold": sold,
            "shortage": short,
            "waste": waste,
            "closingStock": stock,
            "ordered": ordered,
            "holdingCost": holding_cost,
            "stockoutCost": stockout_cost,
            "wasteCost": waste_cost,
            "dailyCost": daily_cost,
            "status": "stockout" if short > 0 else ("overstock" if stock > S * 0.8 else "normal")
        })

    n = len(forecast) or 1
    total_cost = acc["holding"] + acc["stockout"] + acc["waste"]

    summary = {
        "stockLevel": S,
        "reorderPoint": reorder_point,
        "leadTimeDays": lead_time,
        "horizon": n,
        "totalHoldingCost": acc["holding"],
        "totalStockoutCost": acc["stockout"],
        "totalWasteCost": acc["waste"],
        "totalCost": total_cost,
        "avgDailyCost": total_cost / n,
        "costPerUnitSold": (total_cost / acc["sold"]) if acc["sold"] > 0 else math.nan,
        "stockoutDays": acc["stockoutDays"],
        "stockoutProbability": (acc["stockoutDays"] / n) * 100,
        "unitsShort": acc["short"],
        "serviceLevel": (acc["sold"] / acc["demand"]) * 100 if acc["demand"] > 0 else 100,
        "wasteUnits": acc["wasteUnits"],
        "wasteRate": (acc["wasteUnits"] / total_supplied) * 100 if total_supplied > 0 else 0,
        "totalDemand": acc["demand"],
        "totalSold": acc["sold"],
        "revenue": acc["revenue"],
        "lostRevenue": acc["lostRevenue"],
        "grossProfit": acc["sold"] * p["marginPerUnit"] - total_cost,
        "avgStock": acc["stockSum"] / n,
        "ordersPlaced": acc["orders"],
        "totalSupplied": total_supplied
    }

    summary["risk"] = risk_label(summary["stockoutProbability"])
    summary["wasteLabel"] = waste_label_for(summary["wasteRate"])
    summary["interpretation"] = interpret(summary)

    return {"days": days, "summary": summary, "params": p}


def optimize(forecast, params, steps=70):
    p = with_defaults(params)
    avg_demand = sum(f["yhat"] for f in forecast) / (len(forecast) or 1)

    lo = max(1, round(avg_demand * 0.5))
    hi = max(lo + 10, round(avg_demand * 12))
    step = max(1, round((hi - lo) / steps))

    actions = list(range(lo, hi + 1, step))
    
    # 1. Base Curve (Deterministic, untuk plotting UI)
    curve_dict = {}
    curve = []
    for S in actions:
        p_trial = dict(p)
        p_trial["maxStock"] = S
        trial = simulate(forecast, p_trial)
        s = trial["summary"]
        row = {
            "stock": S,
            "totalCost": s["totalCost"],
            "holding": s["totalHoldingCost"],
            "stockout": s["totalStockoutCost"],
            "waste": s["totalWasteCost"],
            "stockoutProbability": s["stockoutProbability"],
            "wasteUnits": s["wasteUnits"],
            "serviceLevel": s["serviceLevel"]
        }
        curve.append(row)
        curve_dict[S] = row

    # 2. Reinforcement Learning (Q-Learning) over Monte Carlo Environment
    # AI Agen berlatih ribuan kali untuk mencari aksi (maxStock) yang paling tangguh 
    # terhadap ketidakpastian permintaan pasar (fluktuasi stokastik).
    q_table = {a: 0.0 for a in actions}
    episodes = len(actions) * 20
    epsilon = 0.3
    alpha = 0.1
    sigma = avg_demand * 0.25 # Asumsi ketidakpastian 25% dari rata-rata
    
    np.random.seed(42)
    random.seed(42)
    
    for episode in range(episodes):
        # Epsilon-Greedy Action Selection
        if random.random() < epsilon:
            a = random.choice(actions)
        else:
            a = max(actions, key=lambda k: q_table[k])
            
        # Monte Carlo Environment Step
        mc_forecast = []
        for f in forecast:
            # Memasukkan elemen stokastik ke dalam prediksi untuk simulasi yang realistis
            noisy_yhat = max(0, f["yhat"] + np.random.normal(0, sigma))
            mc_forecast.append({**f, "yhat": noisy_yhat})
            
        p_trial = dict(p)
        p_trial["maxStock"] = a
        
        # Interaksi Agen dengan Digital Twin
        trial_mc = simulate(mc_forecast, p_trial)
        
        # Reward Function (Penalty): Negatif dari total biaya
        reward = -trial_mc["summary"]["totalCost"]
        
        # Update Q-Value (Bellman Equation sederhana tanpa diskon gamma karena horizon statis)
        q_table[a] = q_table[a] + alpha * (reward - q_table[a])
        
    # Pilih aksi terbaik dari Q-Table yang sudah matang
    best_action = max(actions, key=lambda k: q_table[k])
    best = curve_dict[best_action]

    return {"best": best, "curve": curve, "range": {"lo": lo, "hi": hi, "step": step, "avgDemand": avg_demand}}

def compare(forecast, params, scenarios):
    results = []
    for sc in scenarios:
        p_trial = dict(params)
        p_trial["maxStock"] = sc["stock"]
        run = simulate(forecast, p_trial)
        results.append({
            "name": sc["name"],
            "stock": run["summary"]["stockLevel"],
            "summary": run["summary"],
            "days": run["days"]
        })
    return results

def recommend(optimal, forecast_components):
    s = optimal["summary"]
    actions = [
        f"Jaga level stok di sekitar {s['stockLevel']} unit (Rekomendasi dari agen Q-Learning).",
        f"Pesan ulang saat stok menyentuh {s['reorderPoint']} unit (pesanan datang {s['leadTimeDays']} hari kemudian).",
        "Tinjau ulang tiap bulan dengan data penjualan terbaru agar angkanya menyesuaikan."
    ]

    if forecast_components and forecast_components.get("hasWeekly"):
        best = forecast_components.get("bestDay")
        worst = forecast_components.get("worstDay")
        if best and worst and abs(best["pct"]) > 5:
            pct_b = f"+{round(best['pct'])}" if best['pct'] >= 0 else f"{round(best['pct'])}"
            pct_w = f"{round(worst['pct'])}"
            actions.append(f"Permintaan tertinggi jatuh pada hari {best['day']} ({pct_b}%) dan terendah pada {worst['day']} ({pct_w}%). Siapkan stok lebih di hari ramai, dan jadwalkan promo di hari sepi.")

    if forecast_components and abs(forecast_components.get("slopePer30", 0)) > 1:
        slope = abs(forecast_components["slopePer30"])
        trend_lbl = forecast_components["trendLabel"]
        msg = "antisipasi kebutuhan stok yang terus bertambah." if forecast_components["slopePerDay"] > 0 else "hindari menumpuk stok berlebih."
        actions.append(f"Tren penjualan {trend_lbl} sekitar {slope:.1f} unit per 30 hari — {msg}")

    return actions
