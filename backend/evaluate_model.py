"""
Test the hybrid model and every baseline on the same unseen period.

Each forecast uses only prices known on its day, exactly as the API does. The bundled hybrid
model was trained on prices up to 21 January 2026 and the baselines on prices before 2026, so
every later date is new to all of them. The 80% band is widened with split conformal
calibration fitted up to the end of April, and everything is measured from May on.

Usage: python evaluate_model.py   (writes models/calibration.json and models/backtest.json)
"""
from __future__ import annotations

import argparse
import json
import time
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path

import numpy as np

from data_providers.local_csv import LocalDataProvider
from data_providers.ticker_universe import MAIN_TICKERS
from models.baselines import load_baselines
from models.dataset import HORIZON, LOOKBACK, between, build_windows
from models.gru_forecaster import CLEAR_CALL, GRUForecaster, file_digest
from models.quantiles import Q10, Q50, Q90, QUANTILES, mape, picp, pinball, probability_above

BASE_DIR = Path(__file__).resolve().parent
CALIBRATION_START, TEST_START = "2026-01-22", "2026-05-01"
NAMES = {
    "hybrid": "Hybrid GRU-Attention",
    "gru": "Vanilla GRU",
    "lstm": "Stacked LSTM",
    "knn": "KNN",
    "arima": "ARIMA",
    "naive": "No change",
}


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


def in_batches(function, inputs: np.ndarray, size: int = 256) -> np.ndarray:
    return np.concatenate([function(inputs[i : i + size]) for i in range(0, len(inputs), size)])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, default=BASE_DIR / "models")
    parser.add_argument("--stride", type=int, default=3, help="test every n-th day")
    args = parser.parse_args()

    provider = LocalDataProvider(BASE_DIR / "data_cache")
    model_path = args.models / "gru_attention_model.keras"
    forecaster = GRUForecaster(model_path, provider, lookback=LOOKBACK)
    baselines = load_baselines(args.models)

    windows = build_windows(provider, provider.tickers, args.stride)
    fit = windows.select(between(windows, CALIBRATION_START, TEST_START))
    test = windows.select(between(windows, TEST_START, None))
    raw_fit = in_batches(forecaster.predict_quantiles, fit.inputs)
    raw = in_batches(forecaster.predict_quantiles, test.inputs)
    bands = widen(raw, fit_widening(fit.targets, raw_fit))

    actual, last = test.prices(test.targets), test.prices(test.inputs[:, [-1]])
    rose = actual[:, -1] > last[:, 0]
    main_rows = np.isin(test.ticker, MAIN_TICKERS)

    scaled = {"hybrid": raw[..., Q50]}
    with ProcessPoolExecutor(mp_context=get_context("spawn")) as pool:  # ARIMA is fitted anew for every forecast
        arima = pool.map(baselines["arima"], np.array_split(test.inputs, 64))
        for name in ("lstm", "gru", "knn"):
            scaled[name] = in_batches(baselines[name], test.inputs)
        scaled["arima"] = np.concatenate(list(arima))
    scaled["naive"] = np.repeat(test.inputs[:, [-1]], HORIZON, axis=1)

    misses = {
        name: np.abs(test.prices(scaled[name]) / actual - 1)[main_rows] for name in NAMES
    }
    models = []
    for name, label in NAMES.items():
        prices = test.prices(scaled[name])
        run = forecaster.predict_quantiles if name == "hybrid" else baselines.get(name)
        timings = []
        for i in range(12 if run else 0):
            started = time.perf_counter()
            run(test.inputs[[i]])
            timings.append((time.perf_counter() - started) * 1000)
        network = forecaster.model if name == "hybrid" else getattr(run, "model", None)
        models.append(
            {
                "id": name,
                "name": label,
                "mae_normalized": round(float(np.abs(test.targets - scaled[name]).mean()), 4),
                "mape": round(mape(actual, prices), 2),
                "main_mape": round(mape(actual[main_rows], prices[main_rows]), 2),
                "direction_percent": None
                if name == "naive"
                else round(float(((prices[:, -1] > last[:, 0]) == rose).mean() * 100), 1),
                "parameters": int(network.count_params()) if network else None,
                "inference_ms": round(float(np.median(timings)), 1) if timings else None,
                "main_stocks": {
                    ticker: round(mape(actual[test.ticker == ticker], prices[test.ticker == ticker]), 2)
                    for ticker in MAIN_TICKERS
                },
                "main_horizons": (misses[name].mean(axis=0) * 100).round(2).tolist(),
                # How often the hybrid model was closer than this one, over whole forecasts.
                "hybrid_closer_percent": None
                if name == "hybrid"
                else round(
                    float((misses["hybrid"].mean(axis=1) < misses[name].mean(axis=1)).mean() * 100), 1
                ),
                "horizons": [round(mape(actual[:, d], prices[:, d]), 2) for d in range(HORIZON)],
            }
        )

    chance = probability_above(test.inputs[:, -1], *bands[:, -1].T)
    leaning = np.abs(chance - 0.5) >= CLEAR_CALL
    correct = (chance > 0.5) == rose

    # The model's expectation, and what happened, by the price's place in its range.
    position = np.clip((test.inputs[:, -1] * 5).astype(int), 0, 4)
    positions = [
        {
            "forecasts": int((position == fifth).sum()),
            "called_rise_percent": round(float((chance[position == fifth] > 0.5).mean() * 100), 1),
            "rose_percent": round(float(rose[position == fifth].mean() * 100), 1),
        }
        for fifth in range(5)
    ]

    def coverage(forecast: np.ndarray) -> float:
        return round(picp(test.targets, forecast[..., Q10], forecast[..., Q90]), 1)

    report = {
        "period": [str(test.start.min())[:10], str(test.end.max())[:10]],
        "tickers": len(np.unique(test.ticker)),
        "forecasts": len(test.inputs),
        "models": models,
        "positions": positions,
        "pinball_loss": {
            f"q{round(q * 100)}": round(pinball(test.targets, bands[..., i], q), 4)
            for i, q in enumerate(QUANTILES)
        },
        "interval": {
            "target_percent": 80,
            "raw_coverage_percent": coverage(raw),
            "calibrated_coverage_percent": coverage(bands),
        },
        "direction": {
            "rose_percent": round(float(rose.mean() * 100), 1),
            "called_rise_percent": round(float((chance > 0.5).mean() * 100), 1),
            "clear_calls": int(leaning.sum()),
            "clear_correct_percent": round(float(correct[leaning].mean() * 100), 1)
            if leaning.any()
            else None,
            "brier": round(float(np.square(chance - rose).mean()), 4),
        },
    }
    (args.models / "backtest.json").write_text(json.dumps(report, indent=2) + "\n")

    # The coverage above is out of sample; the shipped correction then uses both periods.
    widening = fit_widening(
        np.concatenate([fit.targets, test.targets]), np.concatenate([raw_fit, raw])
    )
    (args.models / "calibration.json").write_text(
        json.dumps(
            {
                "model_sha256": file_digest(model_path),
                "lookback": LOOKBACK,
                "lower": widening[:, 0].round(5).tolist(),
                "upper": widening[:, 1].round(5).tolist(),
            },
            indent=2,
        )
        + "\n"
    )
    for row in models:
        print({k: v for k, v in row.items() if k != "horizons"})
    print(json.dumps({k: v for k, v in report.items() if k != "models"}, indent=2))


if __name__ == "__main__":
    main()
