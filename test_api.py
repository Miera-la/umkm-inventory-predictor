import requests
from datetime import datetime, timedelta
import random

# Generate dummy dataset
data = []
d = datetime(2025, 1, 1)
for i in range(40):
    val = 100 + i*2 + random.randint(-10, 10) + (20 if d.weekday() >= 5 else 0)
    data.append({"ds": d.strftime("%Y-%m-%d"), "y": val})
    d += timedelta(days=1)

print("Testing Forecast API...")
r = requests.post("http://127.0.0.1:8000/api/forecast", json={"series": data, "horizon": 7})
print(r.status_code)
if r.status_code != 200: print(r.text)

print("Testing Synthetic API...")
r2 = requests.post("http://127.0.0.1:8000/api/synthetic", json={"series": data, "days": 30, "seed": 42, "noise_scale": 1.0})
print(r2.status_code)

print("Testing Simulate API...")
p = {
    "maxStock": 150, "reorderPointPct": 0.5, "leadTimeDays": 2, 
    "sellingPrice": 15000, "unitCost": 10000, 
    "holdingCostPerUnitPerDay": 50, "wasteRatePerDay": 0.05
}
fc = [{"ds": "2025-02-10", "yhat": 150}, {"ds": "2025-02-11", "yhat": 160}]
r3 = requests.post("http://127.0.0.1:8000/api/simulate", json={"forecast": fc, "params": p})
print(r3.status_code)
