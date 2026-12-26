"""Twelve Data provider for real-time daily closes."""
from __future__ import annotations

import os
import re

import httpx
import pandas as pd

from data_providers.base import (
    DataError,
    PriceSeries,
    RateLimitError,
    TickerNotFoundError,
    normalize_ticker,
)

# Yahoo-style suffixes, so TCS.NS works as well as Twelve Data's TCS + exchange=NSE.
EXCHANGE_SUFFIXES = {".NS": "NSE", ".BO": "BSE"}
CRYPTO_PAIR = re.compile(r"^([A-Z0-9]+)-(USD|EUR|GBP|INR)$")
SHARE_CLASS = re.compile(r"^([A-Z]+)-([A-Z])$")


def to_query(ticker: str) -> dict[str, str]:
    """Translate a user-facing ticker to Twelve Data query parameters."""
    for suffix, exchange in EXCHANGE_SUFFIXES.items():
        if ticker.endswith(suffix):
            return {"symbol": ticker.removesuffix(suffix), "exchange": exchange}
    if match := CRYPTO_PAIR.match(ticker):
        return {"symbol": f"{match[1]}/{match[2]}"}
    if match := SHARE_CLASS.match(ticker):
        return {"symbol": f"{match[1]}.{match[2]}"}
    return {"symbol": ticker}


class TwelveDataProvider:
    def __init__(self, api_key: str, days: int = 365, client: httpx.Client | None = None):
        self.api_key = api_key
        self.days = min(max(days, 1), 5000)
        self.client = client or httpx.Client(base_url="https://api.twelvedata.com", timeout=20)

    @classmethod
    def from_env(cls, days: int = 365) -> "TwelveDataProvider | None":
        api_key = os.getenv("TWELVE_API_SECRET_KEY", "").strip()
        return cls(api_key, days) if api_key else None

    def fetch(self, ticker: str) -> PriceSeries:
        symbol = normalize_ticker(ticker)
        try:
            response = self.client.get(
                "/time_series",
                params={**to_query(symbol), "interval": "1day", "outputsize": self.days},
                # A header, unlike a query parameter, stays out of logs and error messages.
                headers={"Authorization": f"apikey {self.api_key}"},
            )
            data = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise DataError("Twelve Data could not be reached.") from exc

        if not isinstance(data, dict) or data.get("status") == "error" or response.is_error:
            data = data if isinstance(data, dict) else {}
            code = data.get("code", response.status_code)
            if code == 429:
                raise RateLimitError("The Twelve Data request limit is reached. Try again in a minute.")
            if code in (400, 404):
                raise TickerNotFoundError(f"Twelve Data has no daily prices for {symbol}.")
            if code in (401, 403):
                raise DataError(
                    f"Twelve Data refused the request for {symbol}: the API key is invalid "
                    "or its plan does not include this symbol."
                )
            raise DataError("Twelve Data returned an error.")

        frame = pd.DataFrame(data.get("values") or [], columns=["datetime", "close"])
        frame["datetime"] = pd.to_datetime(frame["datetime"], errors="coerce")
        frame["close"] = pd.to_numeric(frame["close"], errors="coerce")
        frame = frame.dropna().query("close > 0").sort_values("datetime")
        if frame.empty:
            raise TickerNotFoundError(f"Twelve Data has no daily prices for {symbol}.")
        meta = data.get("meta") or {}
        return PriceSeries(
            symbol,
            frame["close"].to_numpy(dtype=float),
            pd.DatetimeIndex(frame["datetime"]),
            source="live",
            currency=meta.get("currency") or "USD",
        )
