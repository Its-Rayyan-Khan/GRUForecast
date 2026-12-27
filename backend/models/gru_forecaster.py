"""
Inference: hybrid GRU + Multi-Head Attention with quantile regression.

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
from models.networks import compiled
from models.quantiles import Q10, Q50, Q90, QUANTILES, probability_above

logger = logging.getLogger(__name__)

HISTORY_DAYS = 100
BLOCK_DAYS = 20  # about one month of trading
CLEAR_CALL = 0.05  # closer than this to 50:50, the outlook is "unclear"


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
        grus = [x for x in self.model.layers if isinstance(x, keras.layers.GRU)]
        self._attention = next(
            x for x in self.model.layers if isinstance(x, keras.layers.MultiHeadAttention)
        )
        self._gru = grus[0]
        self._dense = next(x for x in self.model.layers if isinstance(x, keras.layers.Dense))
        self._memories = keras.Model(self.model.input, [gru.output for gru in grus])
        self._predict = compiled(self.model)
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
            output = self._predict(batch).numpy().astype(float)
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

    def _gates(self, scaled: np.ndarray, states: np.ndarray, cell: int) -> dict:
        """One cell's gates for every day, from the GRU equations and the trained weights."""
        kernel, recurrent, bias = (np.asarray(w) for w in self._gru.cell.get_weights())
        units = states.shape[1]
        before = np.vstack([np.zeros(units), states[:-1]])

        def part(index: int) -> tuple[np.ndarray, np.ndarray]:
            column = index * units + cell
            return (
                scaled * kernel[0, column] + bias[0, column],
                before @ recurrent[:, column] + bias[1, column],
            )

        update, reset = (1 / (1 + np.exp(-sum(part(i)))) for i in (0, 1))
        from_price, from_memory = part(2)
        candidate = np.tanh(from_price + reset * from_memory)
        series = {
            "update": update,
            "reset": reset,
            "candidate": candidate,
            "before": before[:, cell],
            "state": states[:, cell],
        }
        return {"cell": cell + 1} | {k: v.round(4).tolist() for k, v in series.items()}

    def explain(self, ticker: str) -> dict:
        """Every intermediate number between the closing prices and the forecast."""
        series, closes, scaled, low, span = self._load_inputs(ticker)
        with self._lock:
            memory, summary = self._memories(scaled.astype(np.float32)[None, :, None])
            _, scores = self._attention(memory, memory, return_attention_scores=True)
        states, summary = np.asarray(memory, dtype=float)[0], np.asarray(summary, dtype=float)[0]

        raw = self.predict_quantiles(scaled[None])[0]
        weights, biases = (np.asarray(w, dtype=float) for w in self._dense.get_weights())
        # The dense output that became the median of the last day. It is a change from the last price.
        outputs = (summary @ weights + biases)[-len(QUANTILES) :]
        column = len(biases) - len(QUANTILES) + int(np.argsort(outputs)[Q50])
        dates = series.dates
        return {
            "ticker": series.ticker,
            "currency": series.currency,
            "closes": closes[-self.sequence_length :].tolist(),
            "dates": None
            if dates is None
            else [d.strftime("%Y-%m-%d") for d in dates[-self.sequence_length :]],
            "scaling": {"low": low, "high": low + span, "days": len(closes)},
            "scaled": scaled.round(5).tolist(),
            # (units, days)
            "gru_states": states.T.round(3).tolist(),
            "gates": self._gates(scaled, states, int(np.abs(states[-1]).argmax())),
            # (heads, days): the share of attention each day receives, summing to 1 per head
            "attention": np.asarray(scores)[0].mean(axis=1).astype(float).round(6).tolist(),
            "dense": {
                "contributions": (summary * weights[:, column]).round(5).tolist(),
                "bias": round(float(biases[column]), 5),
                "last": round(float(scaled[-1]), 5),
            },
            # (days, 3) scaled quantiles, before and after calibration
            "raw": raw.round(5).tolist(),
            "calibrated": self._widen(raw).round(5).tolist(),
        }

    def reasons(self, ticker: str) -> dict:
        """What this forecast rests on: the price's place in its range, and each period."""
        series, closes, scaled, low, span = self._load_inputs(ticker)
        current = float(closes[-1])

        # Replace one period at a time with a straight line and see how the forecast moves.
        blocks = [(start, start + BLOCK_DAYS) for start in range(0, len(scaled), BLOCK_DAYS)]
        variants = [scaled]
        for start, end in blocks:
            smooth = scaled.copy()
            last = min(end, len(scaled) - 1)
            before = scaled[start - 1] if start else scaled[last]
            smooth[start : last + 1] = np.linspace(before, scaled[last], last - start + 2)[1:]
            variants.append(smooth)
        expected = self.predict_quantiles(np.array(variants))[..., Q50] * span + low
        effects = (expected[0] - expected[1:]) / current * 100

        recent = closes[-self.sequence_length :]
        moves = np.diff(recent) / recent[:-1] * 100
        dates = series.dates[-self.sequence_length :] if series.dates is not None else None

        def day(index: int) -> str | None:
            return None if dates is None else dates[index].strftime("%Y-%m-%d")

        def change(days: int) -> float:
            return round(float(current / closes[-days - 1] - 1) * 100, 2)

        largest = int(np.abs(moves).argmax())
        return {
            "ticker": series.ticker,
            "range": {
                "low": low,
                "high": low + span,
                "days": len(closes),
                "position_percent": round(float(scaled[-1]) * 100, 1),
            },
            "periods": [
                {
                    "start": day(start),
                    "end": day(end - 1),
                    "price_change_percent": round(
                        float(recent[end - 1] / recent[max(start - 1, 0)] - 1) * 100, 2
                    ),
                    # Percentage points this period adds to the expected change of each day.
                    "effects": effect.round(2).tolist(),
                }
                for (start, end), effect in zip(blocks, effects)
            ],
            "changes": {"week": change(5), "month": change(21), "quarter": change(63)},
            "daily_move_percent": round(float(np.abs(moves).mean()), 2),
            "largest_move": {"date": day(largest + 1), "percent": round(float(moves[largest]), 2)},
        }

    def compare_models(self, ticker: str, baselines: dict) -> dict:
        """The expected price path of every model for the same input."""
        series, closes, scaled, low, span = self._load_inputs(ticker)
        paths = {"hybrid": self.predict_quantiles(scaled[None])[0, :, Q50]}
        paths |= {name: model(scaled[None])[0] for name, model in baselines.items()}
        return {
            "ticker": series.ticker,
            "currency": series.currency,
            "current_price": float(closes[-1]),
            "recent_prices": closes[-HISTORY_DAYS:].tolist(),
            "paths": {
                name: np.maximum(path * span + low, 0.01).round(4).tolist()
                for name, path in paths.items()
            },
        }

    def _widen(self, quantiles: np.ndarray) -> np.ndarray:
        result = quantiles.copy()
        result[:, Q10] -= self.widening[:, 0]
        result[:, Q90] += self.widening[:, 1]
        return result

    def forecast(self, ticker: str, days_ahead: int) -> dict:
        if not 1 <= days_ahead <= self.horizon:
            raise ValueError(f"days_ahead must be between 1 and {self.horizon}")

        series, closes, scaled, low, span = self._load_inputs(ticker)
        quantiles = self._widen(self.predict_quantiles(scaled[None])[0])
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
        chance_up = round(float(probability_above(current, *end)) * 100, 1)
        clear = abs(chance_up - 50) >= CLEAR_CALL * 100
        return {
            "ticker": series.ticker,
            "currency": series.currency,
            "data_source": series.source,
            "data_note": series.note,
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
            "outlook": {
                "direction": ("up" if chance_up > 50 else "down") if clear else "unclear",
                "chance_up_percent": chance_up,
            },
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
            "name": "Hybrid GRU-Attention",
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
