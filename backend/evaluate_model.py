"""
Test the hybrid model and every baseline on the same unseen period.

Each forecast uses only prices known on its day, exactly as the API does. All networks learned
from prices before July 2025. The design of the hybrid model was chosen on July 2025 to April
2026, so May 2026 on is new to every model. The 80% band is widened with split conformal
calibration fitted up to the end of April, and everything is measured from May on.

Usage: python evaluate_model.py
Writes models/calibration.json, models/backtest.json and models/analysis.json.
"""
from __future__ import annotations

import argparse
import json
import os
import time
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context
from pathlib import Path

import numpy as np

from data_providers.local_csv import LocalDataProvider
from data_providers.ticker_universe import MAIN_TICKERS
from models import analysis
from models.baselines import load_baselines
from models.dataset import HORIZON, LOOKBACK, between, build_windows
from models.gru_forecaster import CLEAR_CALL, GRUForecaster, file_digest
from models.quantiles import Q10, Q50, Q90, QUANTILES, mape, picp, pinball, probability_above
from models.regimes import NAMES as REGIMES
from models.regimes import WINDOW, RegimeModel, observations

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


def medians(baselines: dict, inputs: np.ndarray, hybrid: np.ndarray) -> dict[str, np.ndarray]:
    """The expected path of every model, still on the 0 to 1 scale."""
    paths = {"hybrid": hybrid[..., Q50]}
    with ProcessPoolExecutor(mp_context=get_context("spawn")) as pool:  # ARIMA is fitted anew for every forecast
        arima = pool.map(baselines["arima"], np.array_split(inputs, 64))
        for name in ("lstm", "gru", "knn"):
            paths[name] = in_batches(baselines[name], inputs)
        paths["arima"] = np.concatenate(list(arima))
    return paths | {"naive": np.repeat(inputs[:, [-1]], HORIZON, axis=1)}


def rounded(value, digits: int = 3):
    """Plain JSON types, with every number rounded."""
    if isinstance(value, dict):
        return {key: rounded(item, digits) for key, item in value.items()}
    if isinstance(value, (list, tuple, np.ndarray)):
        return [rounded(item, digits) for item in value]
    if isinstance(value, (float, np.floating)):
        return round(float(value), digits)
    return value.item() if isinstance(value, np.generic) else value


def trade(provider, tickers: list[str], test, calls: dict[str, np.ndarray]) -> dict:
    """
    Follow each model's rise calls: hold a stock for 30 days when it expects a rise, else cash.

    A new call comes every few days, so each stock's money is split evenly over the calls that are
    still running. All stocks get the same weight.
    """
    first = test.start.min()
    returns: dict[str, list] = {name: [] for name in (*calls, "hold", "average")}
    shares: dict[str, list] = {name: [] for name in returns}
    for ticker in tickers:
        series = provider.fetch(ticker)
        dates, rows = series.dates.values, test.ticker == ticker
        opened = np.searchsorted(dates, test.start[rows])
        held = {
            name: analysis.held_share(opened, call[rows], len(dates), HORIZON) for name, call in calls.items()
        }
        fast, slow = (
            np.convolve(series.closes, np.ones(n) / n)[: len(dates)] for n in (12, 21)
        )
        held["hold"] = np.ones(len(dates))
        held["average"] = np.concatenate([[0], (fast > slow)[:-1]]).astype(float)
        begin = np.searchsorted(dates, first)
        for name, share in held.items():
            share[:begin] = 0
            returns[name].append(analysis.net_returns(series.closes, share)[begin:])
            shares[name].append(share[begin:].mean())
        days = dates[begin:]
    portfolios = {name: np.mean(paths, axis=0) for name, paths in returns.items()}
    return {
        "dates": [str(day)[:10] for day in days],
        "strategies": [
            {
                "id": name,
                **analysis.performance(path),
                "invested_percent": float(np.mean(shares[name]) * 100),
                "value": np.cumprod(1 + path) * 100,
            }
            for name, path in portfolios.items()
        ],
    }


def analyse(provider, fit, test, scaled, scaled_fit, raw, widening) -> dict:
    """Everything on the Analysis page, for the 7 main stocks and for all stocks."""
    actual, last = test.prices(test.targets), test.prices(test.inputs[:, [-1]])
    prices = {name: test.prices(path) for name, path in scaled.items()}
    errors = {name: np.abs(path / actual - 1) * 100 for name, path in prices.items()}
    miss = {name: error.mean(axis=1) for name, error in errors.items()}  # one per forecast
    months = test.start.astype("datetime64[M]")  # of the first forecast day
    rose = actual[:, -1] > last[:, 0]
    calls = {name: path[:, -1] > last[:, 0] for name, path in prices.items()}

    # Regimes: fitted on prices before the test, then read with days up to each forecast only.
    history = {ticker: provider.fetch(ticker) for ticker in provider.tickers}
    seen = {t: observations(s.closes) for t, s in history.items()}
    limit = np.datetime64(TEST_START)
    regimes = RegimeModel(
        [seen[t][: np.searchsorted(s.dates.values, limit) - WINDOW] for t, s in history.items()], rounds=25
    )
    regime = np.empty(len(test.start), dtype=int)
    for ticker, series in history.items():
        rows = test.ticker == ticker
        states = regimes.filter(seen[ticker]).argmax(axis=1)
        regime[rows] = states[np.searchsorted(series.dates.values, test.start[rows]) - 1 - WINDOW]

    # Every model gets a range the same way, from its own misses before the test.
    ranges = {"hybrid": widen(raw, widening)}
    for name in ("gru", "lstm", "knn", "arima", "naive"):
        lines, lines_fit = (np.repeat(path[..., None], 3, axis=2) for path in (scaled[name], scaled_fit[name]))
        ranges[name] = widen(lines, fit_widening(fit.targets, lines_fit))

    def scope(mask: np.ndarray, tickers: list[str]) -> dict:
        y, close = actual[mask], last[mask]
        models = []
        for name in NAMES:
            path = prices[name][mask]
            counts = analysis.totals(y, path, close)
            models.append(
                {
                    "id": name,
                    "totals": counts,
                    "scores": analysis.scores(counts),
                    "days": analysis.by_day(y, path, close),
                    "spread": analysis.spread(y, path),
                }
            )
        relative = (test.span / actual)[mask]
        targets = test.targets[mask]

        def inside(band: np.ndarray) -> np.ndarray:
            return ((targets >= band[mask][..., Q10]) & (targets <= band[mask][..., Q90])).mean(axis=0) * 100

        def range_score(band: np.ndarray) -> dict:
            low, high = band[mask][..., Q10], band[mask][..., Q90]
            outside = np.maximum(low - targets, 0) + np.maximum(targets - high, 0)
            return {
                "coverage": inside(band).mean(),
                "width": ((high - low) * relative).mean() * 100,
                "score": ((high - low + 10 * outside) * relative).mean() * 100,
            }

        thin = max(1, round(mask.sum() / 320))
        change = {name: (path[mask][::thin, -1] / close[::thin, 0] - 1) * 100 for name, path in prices.items()}
        return {
            "stocks": len(tickers),
            "forecasts": int(mask.sum()),
            "rose_percent": rose[mask].mean() * 100,
            "models": models,
            "luck": [
                {"id": name, **analysis.luck(errors["hybrid"][mask], errors[name][mask], test.start[mask])}
                for name in NAMES
                if name != "hybrid"
            ],
            "closer_percent": {n: (miss["hybrid"] < miss[n])[mask].mean() * 100 for n in NAMES if n != "hybrid"},
            "months": [
                {
                    "month": str(month),
                    "forecasts": int((mask & (months == month)).sum()),
                    "mape": {n: errors[n][mask & (months == month)].mean() for n in NAMES},
                }
                for month in np.unique(months[mask])
            ],
            "calls": {
                "every": thin,
                "actual": (y[::thin, -1] / close[::thin, 0] - 1) * 100,
                "expected": change,
            },
            "regimes": [
                {
                    "forecasts": int((mask & (regime == state)).sum()),
                    "mape": {n: errors[n][mask & (regime == state)].mean() for n in NAMES},
                    "direction": {
                        n: (calls[n] == rose)[mask & (regime == state)].mean() * 100 for n in NAMES
                    },
                }
                if (mask & (regime == state)).any()
                else {"forecasts": 0, "mape": None, "direction": None}
                for state in range(len(REGIMES))
            ],
            "trading": trade(provider, tickers, test, {n: calls[n] for n in NAMES if n != "naive"}),
            "ranges": {
                "raw": inside(raw),
                "calibrated": inside(ranges["hybrid"]),
                "models": {name: range_score(band) for name, band in ranges.items()},
            },
        }

    everything = np.ones(len(test.start), dtype=bool)
    examples = [np.flatnonzero(test.ticker == ticker)[-1] for ticker in provider.tickers]
    return rounded(
        {
            "period": [str(test.start.min())[:10], str(test.end.max())[:10]],
            "scopes": {
                "main": scope(np.isin(test.ticker, MAIN_TICKERS), MAIN_TICKERS),
                "all": scope(everything, provider.tickers),
            },
            "stocks": {
                ticker: {name: errors[name][test.ticker == ticker].mean() for name in NAMES}
                for ticker in provider.tickers
            },
            "regimes": {
                "names": REGIMES,
                "transition": regimes.transition * 100,
                "return_percent": np.expm1(regimes.mean[:, 0]) * 100,
                "volatility_percent": np.exp(regimes.mean[:, 1]) * 252**0.5 * 100,
            },
            "examples": [
                {
                    "ticker": ticker,
                    "start": str(test.start[row])[:10],
                    "end": str(test.end[row])[:10],
                    "last": last[row, 0],
                    "actual": actual[row],
                    "expected": {name: path[row] for name, path in prices.items()},
                }
                for ticker, row in zip(provider.tickers, examples)
            ],
        }
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, default=BASE_DIR / "models")
    parser.add_argument("--stride", type=int, default=3, help="test every n-th day")
    args = parser.parse_args()
    # The ARIMA workers fill every core themselves, so each may use one thread only.
    os.environ.update({f"{name}_NUM_THREADS": "1" for name in ("OMP", "OPENBLAS", "MKL")})

    provider = LocalDataProvider(BASE_DIR / "data_cache")
    model_path = args.models / "gru_attention_model.keras"
    forecaster = GRUForecaster(model_path, provider, lookback=LOOKBACK)
    baselines = load_baselines(args.models)

    windows = build_windows(provider, provider.tickers, args.stride)
    fit = windows.select(between(windows, CALIBRATION_START, TEST_START))
    test = windows.select(between(windows, TEST_START, None))
    raw_fit = in_batches(forecaster.predict_quantiles, fit.inputs)
    raw = in_batches(forecaster.predict_quantiles, test.inputs)
    widening = fit_widening(fit.targets, raw_fit)
    bands = widen(raw, widening)

    actual, last = test.prices(test.targets), test.prices(test.inputs[:, [-1]])
    rose = actual[:, -1] > last[:, 0]
    main_rows = np.isin(test.ticker, MAIN_TICKERS)

    scaled = medians(baselines, test.inputs, raw)
    scaled_fit = medians(baselines, fit.inputs, raw_fit)

    def direction(name: str, prices: np.ndarray, rows: np.ndarray) -> float | None:
        if name == "naive":  # it never says rise or fall
            return None
        return round(float(((prices[:, -1] > last[:, 0]) == rose)[rows].mean() * 100), 1)

    everything = np.ones(len(rose), dtype=bool)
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
                "mape": round(mape(actual, prices), 3),
                "main_mape": round(mape(actual[main_rows], prices[main_rows]), 3),
                "direction_percent": direction(name, prices, everything),
                "main_direction_percent": direction(name, prices, main_rows),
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
    details = analyse(provider, fit, test, scaled, scaled_fit, raw, widening)
    (args.models / "analysis.json").write_text(json.dumps(details, separators=(",", ":")) + "\n")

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
