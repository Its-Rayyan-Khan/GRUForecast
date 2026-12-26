"""Forecast routes."""
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from data_providers.base import DataError
from models.gru_forecaster import GRUForecaster
from routes.dependencies import get_forecaster

router = APIRouter()
Forecaster = Annotated[GRUForecaster, Depends(get_forecaster)]
MAX_COMPARE = 7  # the free Twelve Data plan allows 8 requests a minute


class PredictionRequest(BaseModel):
    ticker: str = Field(min_length=1, max_length=30, examples=["AAPL"])
    days_ahead: int = Field(default=1, ge=1, le=30)


class CompareRequest(BaseModel):
    tickers: list[Annotated[str, Field(min_length=1, max_length=30)]] = Field(
        min_length=1, max_length=MAX_COMPARE, examples=[["NVDA", "TSLA"]]
    )
    days_ahead: int = Field(default=30, ge=1, le=30)


class Quantiles(BaseModel):
    q10: list[float]
    q50: list[float]
    q90: list[float]


class Risk(BaseModel):
    end_price: float
    end_change_percent: float
    value_at_risk: float
    value_at_risk_percent: float
    upside: float
    upside_percent: float
    band_width_percent: float


class Outlook(BaseModel):
    direction: Literal["up", "down", "unclear"]
    chance_up_percent: float


class PredictionResponse(BaseModel):
    ticker: str
    currency: str
    data_source: str
    data_note: str | None
    as_of: str | None
    current_price: float
    predicted_price: float
    price_change: float
    price_change_percent: float
    days_ahead: int
    predictions: list[float]
    quantiles: Quantiles
    forecast_dates: list[str] | None
    recent_prices: list[float]
    recent_dates: list[str] | None
    outlook: Outlook
    risk: Risk
    calibrated: bool
    timestamp: str


class CompareFailure(BaseModel):
    ticker: str
    error: str


class CompareResponse(BaseModel):
    results: list[PredictionResponse]
    failures: list[CompareFailure]


# Plain `def` routes run in a thread pool, so inference does not block the server.
@router.post("/predict", response_model=PredictionResponse)
def predict(request: PredictionRequest, forecaster: Forecaster):
    """Q10, Q50 and Q90 forecast for one ticker, up to 30 trading days ahead."""
    return forecaster.forecast(request.ticker, request.days_ahead)


@router.get("/predict", response_model=PredictionResponse)
def quick_predict(
    forecaster: Forecaster,
    ticker: Annotated[str, Query(min_length=1, max_length=30)],
    days_ahead: Annotated[int, Query(ge=1, le=30)] = 1,
):
    """The same forecast as POST /predict, for a browser or curl."""
    return forecaster.forecast(ticker, days_ahead)


@router.post("/compare", response_model=CompareResponse)
def compare(request: CompareRequest, forecaster: Forecaster):
    """Cross-asset comparison (report sections 5.2.3 and 5.2.4)."""
    results, failures = [], []
    for ticker in dict.fromkeys(t.strip().upper() for t in request.tickers):
        try:
            results.append(forecaster.forecast(ticker, request.days_ahead))
        except DataError as exc:
            failures.append({"ticker": ticker, "error": str(exc)})
    return {"results": results, "failures": failures}
