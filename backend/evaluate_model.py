"""
Backtest the deployed pipeline and calibrate its 80% prediction interval.

Every forecast origin uses only prices known on that day, exactly as the API does. The
bands are widened with split conformal calibration (conformalized quantile regression):
the correction is fitted on early origins and its coverage is measured on later ones,
with a gap of one horizon so that the two never share a target day.

Usage: python evaluate_model.py   (writes models/calibration.json and models/backtest.json)
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from data_providers.local_csv import LocalDataProvider
from models.gru_forecaster import GRUForecaster, file_digest, min_max
from models.quantiles import Q10, Q50, Q90, QUANTILES, mape, picp, pinball

BASE_DIR = Path(__file__).resolve().parent
MODELS_DIR = BASE_DIR / "models"
MODEL_PATH = MODELS_DIR / "gru_attention_model.keras"
LOOKBACK = 365
STRIDE = 3


def fit_widening(actual: np.ndarray, forecast: np.ndarray) -> np.ndarray:
    """Per-day widening (horizon, 2) that puts 10% of the actuals beyond each side."""
    misses = np.stack([forecast[..., Q10] - actual, actual - forecast[..., Q90]], axis=-1)
    level = min(0.9 * (1 + 1 / len(actual)), 1.0)
    return np.maximum(np.quantile(misses, level, axis=0), 0)


def widen(forecast: np.ndarray, widening: np.ndarray) -> np.ndarray:
    result = forecast.copy()
    result[..., Q10] -= widening[:, 0]
    result[..., Q90] += widening[:, 1]
    return result


def main() -> None:
    provider = LocalDataProvider(BASE_DIR / "data_cache")
    forecaster = GRUForecaster(MODEL_PATH, provider, lookback=LOOKBACK)
    steps, horizon = forecaster.sequence_length, forecaster.horizon

    training = json.loads((MODELS_DIR / "training_metrics.json").read_text())
    if "trained_tickers" in training:
        not_trained = set(provider.tickers) - set(training["trained_tickers"])
    else:  # metrics written by the original training run list only what was skipped
        not_trained = set(provider.tickers) & set(training["skipped_tickers"])

    inputs, targets, lows, spans, last, origins, unseen = [], [], [], [], [], [], []
    for ticker in provider.tickers:
        closes = provider.fetch(ticker).closes
        for origin in range(LOOKBACK, len(closes) - horizon + 1, STRIDE):
            low, span = min_max(closes[origin - LOOKBACK : origin])
            inputs.append((closes[origin - steps : origin] - low) / span)
            targets.append(closes[origin : origin + horizon])
            lows.append(low)
            spans.append(span)
            last.append(closes[origin - 1])
            origins.append(origin)
            unseen.append(ticker in not_trained)

    prices = np.array(targets)
    low, span, last = (np.array(v)[:, None] for v in (lows, spans, last))
    origins, unseen = np.array(origins), np.array(unseen)
    actual = (prices - low) / span
    batches = np.array_split(np.array(inputs), max(len(inputs) // 512, 1))
    raw = np.concatenate([forecaster.predict_quantiles(batch) for batch in batches])

    middle = (origins.min() + origins.max()) // 2
    fit, test = origins < middle - horizon // 2, origins >= middle + horizon // 2
    bands = widen(raw, fit_widening(actual[fit], raw[fit]))
    median = raw[..., Q50] * span + low
    naive = np.broadcast_to(last, prices.shape)

    def coverage(forecast: np.ndarray, rows: np.ndarray) -> float:
        return round(picp(actual[rows], forecast[rows][..., Q10], forecast[rows][..., Q90]), 1)

    def errors(rows: np.ndarray) -> dict:
        return {
            "mae_usd": round(float(np.abs(prices - median)[rows].mean()), 2),
            "mape_percent": round(mape(prices[rows], median[rows]), 2),
            "naive_mape_percent": round(mape(prices[rows], naive[rows]), 2),
        }

    everything = np.ones(len(prices), dtype=bool)
    report = {
        "tickers": len(provider.tickers),
        "forecasts": len(prices),
        **errors(everything),
        "mae_normalized": round(float(np.abs(actual - raw[..., Q50]).mean()), 4),
        "pinball_loss": {
            f"q{round(q * 100)}": round(pinball(actual, raw[..., i], q), 4)
            for i, q in enumerate(QUANTILES)
        },
        "interval": {
            "target_percent": 80,
            "raw_coverage_percent": coverage(raw, test),
            "calibrated_coverage_percent": coverage(bands, test),
            "test_forecasts": int(test.sum()),
        },
        "seen_tickers": {"count": len(provider.tickers) - len(not_trained), **errors(~unseen)},
        "unseen_tickers": {"count": len(not_trained), **(errors(unseen) if unseen.any() else {})},
        "horizons": [
            {
                "day": day + 1,
                "mape": round(mape(prices[:, day], median[:, day]), 2),
                "naive_mape": round(mape(prices[:, day], naive[:, day]), 2),
            }
            for day in range(horizon)
        ],
    }
    (MODELS_DIR / "backtest.json").write_text(json.dumps(report, indent=2) + "\n")

    # The coverage above is out of sample; the shipped correction then uses every origin.
    widening = fit_widening(actual, raw)
    (MODELS_DIR / "calibration.json").write_text(
        json.dumps(
            {
                "model_sha256": file_digest(MODEL_PATH),
                "lookback": LOOKBACK,
                "lower": widening[:, 0].round(5).tolist(),
                "upper": widening[:, 1].round(5).tolist(),
            },
            indent=2,
        )
        + "\n"
    )
    print(json.dumps({k: v for k, v in report.items() if k != "horizons"}, indent=2))


if __name__ == "__main__":
    main()
