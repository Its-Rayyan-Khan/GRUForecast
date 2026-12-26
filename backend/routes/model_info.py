"""Model and data information routes."""
import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from data_providers.market_data import MarketData
from models.gru_forecaster import GRUForecaster
from routes.dependencies import get_forecaster, get_market_data

router = APIRouter()
MODELS_DIR = Path(__file__).resolve().parent.parent / "models"


@lru_cache
def _load(name: str) -> dict | None:
    path = MODELS_DIR / name
    return json.loads(path.read_text()) if path.exists() else None


@router.get("/model-info")
def get_model_info(forecaster: Annotated[GRUForecaster, Depends(get_forecaster)]):
    """Architecture of the loaded model, layer by layer."""
    return forecaster.info()


@router.get("/explain")
def explain(
    forecaster: Annotated[GRUForecaster, Depends(get_forecaster)],
    ticker: Annotated[str, Query(min_length=1, max_length=30)],
):
    """GRU states and attention weights for one ticker's current input."""
    return forecaster.explain(ticker)


@router.get("/model-stats")
def get_model_stats():
    """Results published in the project report, and the backtest of this deployment."""
    return {"report": _load("report_results.json"), "backtest": _load("backtest.json")}


@router.get("/tickers")
def get_tickers(market: Annotated[MarketData, Depends(get_market_data)]):
    """Tickers that work offline, and whether live data is configured."""
    return {"live": market.live is not None, "snapshots": market.snapshots.tickers}
