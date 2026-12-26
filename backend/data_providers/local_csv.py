"""Offline price snapshots in data_cache/ (date and daily close)."""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from data_providers.base import PriceSeries, TickerNotFoundError, normalize_ticker


class LocalDataProvider:
    def __init__(self, cache_dir: Path):
        self.files = {path.stem.upper(): path for path in sorted(Path(cache_dir).glob("*.csv"))}

    @property
    def tickers(self) -> list[str]:
        return list(self.files)

    def fetch(self, ticker: str) -> PriceSeries:
        symbol = normalize_ticker(ticker)
        path = self.files.get(symbol) or self.files.get(symbol.replace("-", "."))
        if path is None:
            raise TickerNotFoundError(
                f"No offline snapshot for {symbol}. Set TWELVE_API_SECRET_KEY in backend/.env "
                "to use live data for any ticker."
            )
        frame = pd.read_csv(path, parse_dates=["date"]).dropna().sort_values("date")
        return PriceSeries(
            path.stem.upper(),
            frame["close"].to_numpy(dtype=float),
            pd.DatetimeIndex(frame["date"]),
            source="snapshot",
        )
