"""Model and data information routes."""
import json
from functools import lru_cache
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from data_providers.market_data import MarketData
from data_providers.ticker_universe import MAIN_TICKERS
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
    """Every intermediate number of one ticker's forecast."""
    return forecaster.explain(ticker)


@router.get("/reasons")
def reasons(
    forecaster: Annotated[GRUForecaster, Depends(get_forecaster)],
    ticker: Annotated[str, Query(min_length=1, max_length=30)],
):
    """What one ticker's forecast rests on."""
    return forecaster.reasons(ticker)


@router.get("/models")
def compare_models(
    request: Request,
    forecaster: Annotated[GRUForecaster, Depends(get_forecaster)],
    ticker: Annotated[str, Query(min_length=1, max_length=30)],
):
    """30-day forecasts of the hybrid model and the four baselines for one ticker."""
    return forecaster.compare_models(ticker, request.app.state.baselines)


@router.get("/model-stats")
def get_model_stats():
    """The main results of testing every model on the same unseen period, and how the hybrid model was trained."""
    return {
        "backtest": _load("backtest.json"),
        "training": _load("training_hybrid.json"),
        "designs": _load("designs.json"),
    }


@router.get("/analysis")
def get_analysis():
    """Every score of that test, with the sums behind it."""
    return _load("analysis.json")


@router.get("/tickers")
def get_tickers(market: Annotated[MarketData, Depends(get_market_data)]):
    """Featured tickers, tickers that work offline, and whether live data is configured."""
    return {"live": market.live is not None, "snapshots": market.snapshots.tickers, "main": MAIN_TICKERS}
