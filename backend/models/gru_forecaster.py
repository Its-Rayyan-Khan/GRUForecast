"""
GRUForecast inference: hybrid GRU + Multi-Head Attention with quantile regression.

One forward pass maps the last 100 closes to the Q10, Q50 and Q90 prices of each of
the next 30 trading days (report eq. 4.13).
"""
from __future__ import annotations

import hashlib
import json
import logging
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Protocol

import numpy as np
import pandas as pd
from tensorflow import keras

from data_providers.base import InsufficientDataError, PriceSeries
from models.quantiles import Q10, Q50, Q90, QUANTILES

logger = logging.getLogger(__name__)

HISTORY_DAYS = 100


class StockDataProvider(Protocol):
    def fetch(self, ticker: str) -> PriceSeries: ...


def file_digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def min_max(closes: np.ndarray) -> tuple[float, float]:
    """Offset and range of the per-ticker Min-Max scaling (report eq. 3.7)."""
    low, span = float(closes.min()), float(np.ptp(closes))
    if span <= 0:
        raise InsufficientDataError("The price history is flat, so it cannot be normalised.")
    return low, span


class GRUForecaster:
    def __init__(
        self,
        model_path: Path,
        data_provider: StockDataProvider,
        calibration_path: Path | None = None,
        lookback: int = 365,
    ):
        self.model = keras.models.load_model(model_path, compile=False)
        self.sequence_length = int(self.model.input_shape[1])
        self.horizon = int(self.model.output_shape[1])
        self.lookback = lookback
        self.data_provider = data_provider
        self._lock = threading.Lock()
        self.widening = self._load_calibration(model_path, calibration_path)
        self.predict_quantiles(np.zeros((1, self.sequence_length)))  # warm up

    def _load_calibration(self, model_path: Path, path: Path | None) -> np.ndarray:
        """Per-day band widening (horizon, 2), in units of the scaled price."""
        none = np.zeros((self.horizon, 2))
        self.calibrated = False
        if path is None or not path.exists():
            return none
        data = json.loads(path.read_text())
        if data["model_sha256"] != file_digest(model_path) or data["lookback"] != self.lookback:
            logger.warning("Ignoring %s: run evaluate_model.py for this model and lookback.", path)
            return none
        self.calibrated = True
        return np.column_stack([data["lower"], data["upper"]])

    def predict_quantiles(self, scaled: np.ndarray) -> np.ndarray:
        """(batch, sequence_length) scaled closes -> (batch, horizon, 3) raw quantiles."""
        batch = np.asarray(scaled, dtype=np.float32)[..., None]
        with self._lock:
            output = np.asarray(self.model(batch, training=False), dtype=float)
        return np.sort(output, axis=-1)  # quantiles may never cross

    def _load_inputs(self, ticker: str) -> tuple[PriceSeries, np.ndarray, np.ndarray, float, float]:
        """The series, its closes, the scaled model input, and the scaling."""
        series = self.data_provider.fetch(ticker)
        closes = series.closes[-self.lookback :]
        if len(closes) < self.sequence_length:
            raise InsufficientDataError(
                f"{series.ticker} has {len(closes)} daily closes; "
                f"the model needs at least {self.sequence_length}."
            )

        low, span = min_max(closes)
        return series, closes, (closes[-self.sequence_length :] - low) / span, low, span

    def explain(self, ticker: str) -> dict:
        """What the first GRU and the attention heads compute for the current input."""
        series, closes, scaled, _, _ = self._load_inputs(ticker)
        layers = keras.layers
        gru = next(x for x in self.model.layers if isinstance(x, layers.GRU))
        attention = next(x for x in self.model.layers if isinstance(x, layers.MultiHeadAttention))
        with self._lock:
            states = gru(scaled.astype(np.float32)[None, :, None])
            _, scores = attention(states, states, return_attention_scores=True)
        dates = series.dates
        return {
            "ticker": series.ticker,
            "currency": series.currency,
            "closes": closes[-self.sequence_length :].tolist(),
            "dates": None
            if dates is None
            else [d.strftime("%Y-%m-%d") for d in dates[-self.sequence_length :]],
            # (units, days)
            "gru_states": np.asarray(states)[0].T.astype(float).round(4).tolist(),
            # (heads, days): the share of attention each day receives, summing to 1 per head
            "attention": np.asarray(scores)[0].mean(axis=1).astype(float).round(6).tolist(),
        }

    def forecast(self, ticker: str, days_ahead: int) -> dict:
        if not 1 <= days_ahead <= self.horizon:
            raise ValueError(f"days_ahead must be between 1 and {self.horizon}")

        series, closes, scaled, low, span = self._load_inputs(ticker)
        quantiles = self.predict_quantiles(scaled[None])[0]
        quantiles[:, Q10] -= self.widening[:, 0]
        quantiles[:, Q90] += self.widening[:, 1]
        prices = np.maximum(quantiles * span + low, 0.01)[:days_ahead]
        if not np.isfinite(prices).all():
            raise RuntimeError("The model returned non-finite prices.")

        current = float(closes[-1])
        median = prices[:, Q50]
        change = float(median[0] - current)
        history_dates = forecast_dates = None
        if series.dates is not None:
            history_dates = [d.strftime("%Y-%m-%d") for d in series.dates[-HISTORY_DAYS:]]
            future = pd.bdate_range(series.dates[-1] + pd.Timedelta(days=1), periods=days_ahead)
            forecast_dates = [d.strftime("%Y-%m-%d") for d in future]

        end = prices[-1]
        return {
            "ticker": series.ticker,
            "currency": series.currency,
            "data_source": series.source,
            "as_of": history_dates[-1] if history_dates else None,
            "current_price": current,
            "predicted_price": float(median[0]),
            "price_change": change,
            "price_change_percent": change / current * 100,
            "days_ahead": days_ahead,
            "predictions": median.tolist(),
            "quantiles": {
                "q10": prices[:, Q10].tolist(),
                "q50": median.tolist(),
                "q90": prices[:, Q90].tolist(),
            },
            "forecast_dates": forecast_dates,
            "recent_prices": closes[-HISTORY_DAYS:].tolist(),
            "recent_dates": history_dates,
            "risk": {
                "end_price": float(end[Q50]),
                "end_change_percent": float((end[Q50] / current - 1) * 100),
                # Value-at-Risk: loss per share exceeded with 10% probability.
                "value_at_risk": max(current - float(end[Q10]), 0.0),
                "value_at_risk_percent": max((1 - float(end[Q10]) / current) * 100, 0.0),
                "upside": max(float(end[Q90]) - current, 0.0),
                "upside_percent": max((float(end[Q90]) / current - 1) * 100, 0.0),
                "band_width_percent": float((end[Q90] - end[Q10]) / current * 100),
            },
            "calibrated": self.calibrated,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

    def info(self) -> dict:
        return {
            "name": "GRUForecast",
            "architecture": "Hybrid GRU + Multi-Head Attention with quantile regression",
            "parameters": int(self.model.count_params()),
            "sequence_length": self.sequence_length,
            "horizon": self.horizon,
            "quantiles": list(QUANTILES),
            "layers": [
                {
                    "name": layer.name,
                    "type": layer.__class__.__name__,
                    "output_shape": list(layer.output.shape[1:]),
                    "parameters": int(layer.count_params()),
                }
                for layer in self.model.layers
            ],
        }
