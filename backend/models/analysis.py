"""
Every score on the website's Analysis page, computed from raw forecasts.

Prices are in dollars with shape (forecasts, 30). `last` is the last known close, (forecasts, 1).
"""
from __future__ import annotations

import numpy as np

WITHIN = np.arange(0, 31)  # error limits in percent for the tolerance curve
COST = 0.001  # paid on every purchase and every sale in the trading test


def totals(actual: np.ndarray, forecast: np.ndarray, last: np.ndarray) -> dict:
    """The sums and counts that every score is made of."""
    miss = forecast - actual
    share = np.abs(miss) / actual
    rose, called = actual[:, -1] > last[:, 0], forecast[:, -1] > last[:, 0]
    return {
        "prices": int(miss.size),
        "absolute": float(np.abs(miss).sum()),
        "squared": float(np.square(miss).sum()),
        "percent": float(share.sum() * 100),
        "symmetric": float((2 * np.abs(miss) / (forecast + actual)).sum() * 100),
        "variation": float(np.square(actual - actual.mean()).sum()),
        "unchanged": float(np.abs(last - actual).sum()),
        "within_5": int((share <= 0.05).sum()),
        "within_10": int((share <= 0.10).sum()),
        "true_rise": int((called & rose).sum()),
        "false_rise": int((called & ~rose).sum()),
        "missed_rise": int((~called & rose).sum()),
        "true_fall": int((~called & ~rose).sum()),
    }


def scores(t: dict) -> dict:
    """Scores from `totals`. None where a score does not exist, such as 0 divided by 0."""
    n = t["prices"]
    tp, fp, fn, tn = (t[k] for k in ("true_rise", "false_rise", "missed_rise", "true_fall"))

    def ratio(top: float, bottom: float) -> float | None:
        return top / bottom if bottom else None

    recall, specificity = ratio(tp, tp + fn), ratio(tn, tn + fp)
    called_both = (tp + fp) and (fn + tn)
    mape = t["percent"] / n
    return {
        "accuracy": 100 - mape,
        "mape": mape,
        "smape": t["symmetric"] / n,
        "mae": t["absolute"] / n,
        "rmse": (t["squared"] / n) ** 0.5,
        "r2": 1 - t["squared"] / t["variation"],
        "mase": t["absolute"] / t["unchanged"],
        "within_5": t["within_5"] / n * 100,
        "within_10": t["within_10"] / n * 100,
        "direction": (tp + tn) / (tp + fp + fn + tn) * 100,
        "precision": 100 * ratio(tp, tp + fp) if tp + fp else None,
        "recall": 100 * recall,
        "specificity": 100 * specificity,
        "balanced": 50 * (recall + specificity),
        "f1": 100 * 2 * tp / (2 * tp + fp + fn) if called_both else None,
        "mcc": (tp * tn - fp * fn) / (float(tp + fp) * (tp + fn) * (tn + fp) * (tn + fn)) ** 0.5
        if called_both
        else None,
    }


def by_day(actual: np.ndarray, forecast: np.ndarray, last: np.ndarray) -> dict:
    miss = forecast - actual
    return {
        "mape": (np.abs(miss) / actual).mean(axis=0) * 100,
        "mae": np.abs(miss).mean(axis=0),
        "rmse": np.sqrt(np.square(miss).mean(axis=0)),
        "direction": ((forecast > last) == (actual > last)).mean(axis=0) * 100,
    }


def spread(actual: np.ndarray, forecast: np.ndarray) -> dict:
    """How the errors are distributed: signed percentiles, and the share within each limit."""
    signed = (forecast / actual - 1) * 100
    size = np.abs(signed)
    return {
        "mean": signed.mean(),
        "percentiles": np.percentile(signed, [5, 25, 50, 75, 95]),
        "median_size": np.median(size),
        "p90_size": np.percentile(size, 90),
        "within": [(size <= limit).mean() * 100 for limit in WITHIN],
    }


def luck(hybrid: np.ndarray, other: np.ndarray, start: np.ndarray, block: int = 10, draws: int = 4000) -> dict:
    """
    How far the hybrid's lead in average error could move by chance (block bootstrap).

    Forecasts made on neighbouring days share most of their future, so whole runs of `block`
    test days are redrawn together, for all stocks at once.
    """
    days = np.unique(start)
    a, b = (np.array([errors[start == day].mean() for day in days]) for errors in (hybrid, other))
    rng = np.random.default_rng(0)
    first = rng.integers(0, len(days), (draws, -(-len(days) // block)))
    drawn = ((first[..., None] + np.arange(block)) % len(days)).reshape(draws, -1)[:, : len(days)]
    leads = (1 - a[drawn].mean(axis=1) / b[drawn].mean(axis=1)) * 100
    low, high = np.percentile(leads, [2.5, 97.5])
    return {
        "lead": (1 - hybrid.mean() / other.mean()) * 100,
        "low": low,
        "high": high,
        "ahead_percent": (leads > 0).mean() * 100,
    }


def held_share(opened: np.ndarray, signal: np.ndarray, days: int, horizon: int) -> np.ndarray:
    """Share invested on each day when every signal is followed for `horizon` days."""
    invested, active = np.zeros(days), np.zeros(days)
    for day, buy in zip(opened, signal):
        invested[day : day + horizon] += buy
        active[day : day + horizon] += 1
    return invested / np.maximum(active, 1)


def net_returns(closes: np.ndarray, share: np.ndarray) -> np.ndarray:
    """Daily returns of holding `share[t]` from the close of day t - 1 to that of day t."""
    moves = np.diff(closes, prepend=closes[0]) / np.concatenate([closes[:1], closes[:-1]])
    return share * moves - COST * np.abs(np.diff(share, prepend=0.0))


def performance(returns: np.ndarray) -> dict:
    value = np.cumprod(1 + returns)
    peak = np.maximum.accumulate(np.maximum(value, 1))
    return {
        "return_percent": (value[-1] - 1) * 100,
        "volatility_percent": returns.std() * 252**0.5 * 100,
        "sharpe": returns.mean() / returns.std() * 252**0.5,
        "drawdown_percent": (value / peak - 1).min() * 100,
    }
