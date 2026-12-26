"""Shared types for the market data providers."""
from __future__ import annotations

import re
from dataclasses import dataclass

import numpy as np
import pandas as pd

TICKER_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9.\-/&]{0,19}$")


class DataError(Exception):
    """Market data could not be provided."""


class InvalidTickerError(DataError):
    """The symbol is malformed."""


class TickerNotFoundError(DataError):
    """The provider does not know the symbol."""


class InsufficientDataError(DataError):
    """There is not enough usable history for a forecast."""


class RateLimitError(DataError):
    """The provider's request quota is used up."""


@dataclass(frozen=True)
class PriceSeries:
    ticker: str
    closes: np.ndarray  # ascending by date
    dates: pd.DatetimeIndex | None  # None when the source has no dates
    source: str  # "live" or "snapshot"
    currency: str = "USD"
    note: str | None = None  # why live data was not used, if it was tried


def normalize_ticker(raw: str) -> str:
    ticker = raw.strip().upper()
    if not TICKER_PATTERN.match(ticker):
        raise InvalidTickerError(f"'{raw.strip()[:30]}' is not a valid ticker symbol.")
    return ticker
