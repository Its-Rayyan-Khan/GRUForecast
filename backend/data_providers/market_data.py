"""Live data with an in-memory cache and an offline fallback (report section 4.8.4)."""
from __future__ import annotations

import logging
import threading
import time
from dataclasses import replace

from data_providers.base import DataError, PriceSeries, TickerNotFoundError, normalize_ticker
from data_providers.local_csv import LocalDataProvider
from data_providers.twelvedata import TwelveDataProvider

logger = logging.getLogger(__name__)


class MarketData:
    def __init__(
        self,
        live: TwelveDataProvider | None,
        snapshots: LocalDataProvider,
        ttl_seconds: float = 900,
    ):
        self.live = live
        self.snapshots = snapshots
        self.ttl_seconds = ttl_seconds
        self._cache: dict[str, tuple[float, PriceSeries]] = {}
        self._lock = threading.Lock()

    def fetch(self, ticker: str) -> PriceSeries:
        symbol = normalize_ticker(ticker)
        if self.live is None:
            return self.snapshots.fetch(symbol)

        with self._lock:
            entry = self._cache.get(symbol)
        if entry and time.monotonic() - entry[0] < self.ttl_seconds:
            return entry[1]

        try:
            series = self.live.fetch(symbol)
        except TickerNotFoundError:
            raise
        except DataError as error:
            if entry:  # slightly old live prices beat an old snapshot
                return entry[1]
            try:
                series = self.snapshots.fetch(symbol)
            except TickerNotFoundError:
                raise error from None
            logger.warning("Live data failed for %s (%s); using the snapshot.", symbol, error)
            return replace(series, note=str(error))

        with self._lock:
            if len(self._cache) >= 500:
                self._cache.pop(next(iter(self._cache)))
            self._cache[symbol] = (time.monotonic(), series)
        return series
