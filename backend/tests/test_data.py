from pathlib import Path

import httpx
import numpy as np
import pytest

from data_providers.base import RateLimitError, TickerNotFoundError
from data_providers.local_csv import LocalDataProvider
from data_providers.market_data import MarketData
from data_providers.twelvedata import TwelveDataProvider, to_query
from models.dataset import between, build_windows
from models.networks import build_gru, build_hybrid, build_lstm
from models.quantiles import picp, pinball, probability_above

CACHE = Path(__file__).resolve().parent.parent / "data_cache"


def live_provider(handler):
    client = httpx.Client(base_url="https://test", transport=httpx.MockTransport(handler))
    return TwelveDataProvider("key", client=client)


def prices(request):
    values = [{"datetime": "2026-01-06", "close": "11"}, {"datetime": "2026-01-05", "close": "10"}]
    return httpx.Response(200, json={"meta": {"currency": "INR"}, "values": values})


def error(code):
    return lambda request: httpx.Response(200, json={"status": "error", "code": code})


def test_live_series_is_sorted_with_dates_and_currency():
    series = live_provider(prices).fetch("tcs.ns")
    assert series.closes.tolist() == [10, 11]
    assert (series.currency, series.source, series.ticker) == ("INR", "live", "TCS.NS")


@pytest.mark.parametrize(
    ("ticker", "query"),
    [
        ("AAPL", {"symbol": "AAPL"}),
        ("TCS.NS", {"symbol": "TCS", "exchange": "NSE"}),
        ("BTC-USD", {"symbol": "BTC/USD"}),
        ("BRK-B", {"symbol": "BRK.B"}),
    ],
)
def test_ticker_translation(ticker, query):
    assert to_query(ticker) == query


def test_rate_limit_falls_back_to_the_snapshot():
    market = MarketData(live_provider(error(429)), LocalDataProvider(CACHE))
    fallback = market.fetch("AAPL")
    assert fallback.source == "snapshot" and "limit" in fallback.note
    with pytest.raises(RateLimitError):
        market.fetch("ZZZZ")


def test_unknown_live_ticker_is_not_found():
    market = MarketData(live_provider(error(404)), LocalDataProvider(CACHE))
    with pytest.raises(TickerNotFoundError):
        market.fetch("ZZZZ")


def test_repeated_requests_use_the_cache():
    calls = []

    def handler(request):
        calls.append(request)
        return prices(request)

    market = MarketData(live_provider(handler), LocalDataProvider(CACHE))
    market.fetch("AAPL")
    market.fetch("AAPL")
    assert len(calls) == 1


def test_snapshots_have_dates():
    series = LocalDataProvider(CACHE).fetch("NVDA")
    assert series.dates.is_monotonic_increasing and len(series.dates) == len(series.closes)


def test_model_sizes_match_the_report():
    assert build_hybrid().count_params() == 60442
    assert build_lstm().count_params() == 178761
    assert build_gru().output_shape == (None, 30)


def test_windows_use_only_past_prices_and_periods_do_not_overlap():
    provider = LocalDataProvider(CACHE)
    windows = build_windows(provider, ["NVDA"], stride=10)
    closes = provider.fetch("NVDA").closes
    assert windows.prices(windows.targets)[0] == pytest.approx(closes[365:395])
    assert windows.low[0, 0] == closes[:365].min()
    train = windows.select(between(windows, None, "2025-07-01"))
    later = windows.select(between(windows, "2025-07-01", None))
    assert train.end.max() < later.start.min()


def test_probability_above():
    assert probability_above(100, 90, 100, 120) == pytest.approx(0.5)
    assert probability_above(90, 90, 100, 120) == pytest.approx(0.9)
    assert probability_above(120, 90, 100, 120) == pytest.approx(0.1)


def test_metrics():
    actual = np.array([1.0, 2.0, 3.0, 4.0])
    assert picp(actual, np.full(4, 1.5), np.full(4, 3.5)) == 50
    assert pinball(np.array([2.0]), np.array([1.0]), 0.9) == pytest.approx(0.9)
