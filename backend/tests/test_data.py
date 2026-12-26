from pathlib import Path

import httpx
import numpy as np
import pytest

from data_providers.base import RateLimitError, TickerNotFoundError
from data_providers.local_csv import LocalDataProvider
from data_providers.market_data import MarketData
from data_providers.twelvedata import TwelveDataProvider, to_query
from models.quantiles import picp, pinball
from train_model import build_model, build_sequences, split_samples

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
    assert market.fetch("AAPL").source == "snapshot"
    with pytest.raises(RateLimitError):
        market.fetch("MSFT")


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


def test_training_windows_and_model_size():
    X, y = build_sequences(np.arange(200.0), 100, 30)
    assert X.shape == (71, 100) and y.shape == (71, 30)
    assert y[0, 0] == X[0, -1] + 1
    assert build_model(100, 30).count_params() == 60442


def test_chronological_split_never_shares_target_days():
    positions = np.tile(np.arange(600), 3)
    train, val = split_samples(positions, 30, "chronological", seed=0)
    assert positions[train].max() + 30 <= positions[val].min()


def test_metrics():
    actual = np.array([1.0, 2.0, 3.0, 4.0])
    assert picp(actual, np.full(4, 1.5), np.full(4, 3.5)) == 50
    assert pinball(np.array([2.0]), np.array([1.0]), 0.9) == pytest.approx(0.9)
