"""Point-in-time training windows: each is scaled only with prices known on its day."""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd

LOOKBACK, STEPS, HORIZON = 365, 100, 30


@dataclass
class Windows:
    inputs: np.ndarray  # (n, 100) scaled closes
    targets: np.ndarray  # (n, 30) scaled future closes
    low: np.ndarray  # (n, 1) price offset of the scaling
    span: np.ndarray  # (n, 1) price range of the scaling
    start: np.ndarray  # first target date
    end: np.ndarray  # last target date
    ticker: np.ndarray

    def select(self, mask: np.ndarray) -> "Windows":
        return Windows(*(getattr(self, name)[mask] for name in self.__dataclass_fields__))

    def prices(self, scaled: np.ndarray) -> np.ndarray:
        return scaled * self.span + self.low


def build_windows(provider, tickers: list[str], stride: int = 1) -> Windows:
    columns: list[list] = [[] for _ in range(7)]
    for ticker in tickers:
        series = provider.fetch(ticker)
        closes, dates = series.closes, series.dates.values
        for origin in range(LOOKBACK, len(closes) - HORIZON + 1, stride):
            history = closes[origin - LOOKBACK : origin]
            low, span = history.min(), np.ptp(history)
            row = (
                (history[-STEPS:] - low) / span,
                (closes[origin : origin + HORIZON] - low) / span,
                [low],
                [span],
                dates[origin],
                dates[origin + HORIZON - 1],
                ticker,
            )
            for column, value in zip(columns, row):
                column.append(value)
    return Windows(*(np.array(column) for column in columns))


def between(windows: Windows, start: str | None, end: str | None) -> np.ndarray:
    """Windows whose targets all fall inside [start, end)."""
    mask = np.ones(len(windows.start), dtype=bool)
    if start:
        mask &= windows.start >= np.datetime64(pd.Timestamp(start))
    if end:
        mask &= windows.end < np.datetime64(pd.Timestamp(end))
    return mask
