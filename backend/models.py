from pydantic import BaseModel
from typing import List, Optional
from datetime import date

class DataPoint(BaseModel):
    ds: str
    y: float

class ForecastRequest(BaseModel):
    series: List[DataPoint]
    horizon: int = 30

class ForecastResultPoint(BaseModel):
    date: date
    ds: str
    horizon: int
    yhat: float
    lower: float
    upper: float
    trend: float
    seasonal: float

class SyntheticRequest(BaseModel):
    series: List[DataPoint]
    days: int = 90
    seed: int = 20260809
    noise_scale: float = 1.0

class SimulatorParams(BaseModel):
    maxStock: float
    reorderPointPct: float
    leadTimeDays: float
    sellingPrice: float
    unitCost: float
    holdingCostPerUnitPerDay: float
    wasteRatePerDay: float

class SimulateRequest(BaseModel):
    forecast: List[dict] # {ds: str, yhat: float}
    params: SimulatorParams

class BacktestAugmentedRequest(BaseModel):
    """Request untuk uji banding: data asli vs data asli + sintetis."""
    series: List[DataPoint]           # data asli (sudah dibersihkan)
    synthetic_series: List[DataPoint] # data sintetis yang akan ditambahkan sebagai extra_train
