import pytest


def test_forecast_has_ordered_quantiles_for_every_day(client):
    response = client.post("/api/predict", json={"ticker": "aapl", "days_ahead": 30})
    assert response.status_code == 200
    body = response.json()
    q = body["quantiles"]
    assert body["ticker"] == "AAPL"
    assert body["data_source"] == "snapshot"
    assert len(q["q10"]) == len(q["q50"]) == len(q["q90"]) == 30
    assert all(0 < a <= b <= c for a, b, c in zip(q["q10"], q["q50"], q["q90"]))
    assert body["predictions"] == q["q50"]
    assert body["predicted_price"] == q["q50"][0]
    assert body["recent_prices"][-1] == body["current_price"]
    assert body["calibrated"] is True


def test_value_at_risk_is_the_distance_to_q10(client):
    body = client.get("/api/predict", params={"ticker": "AAPL", "days_ahead": 14}).json()
    expected = max(body["current_price"] - body["quantiles"]["q10"][-1], 0)
    assert body["risk"]["value_at_risk"] == pytest.approx(expected)


def test_shorter_horizon_is_a_prefix_of_the_longer_one(client):
    """The model is multi-horizon, so forecasts are not fed back recursively."""
    short = client.get("/api/predict", params={"ticker": "ABBV", "days_ahead": 5}).json()
    full = client.get("/api/predict", params={"ticker": "ABBV", "days_ahead": 30}).json()
    assert full["predictions"][:5] == pytest.approx(short["predictions"])


@pytest.mark.parametrize(
    ("ticker", "days", "status"),
    [
        ("ZZZZ", 5, 404),
        ("../../main", 5, 422),
        ("   ", 5, 422),
        ("AAPL", 0, 422),
        ("AAPL", 31, 422),
    ],
)
def test_bad_requests(client, ticker, days, status):
    response = client.post("/api/predict", json={"ticker": ticker, "days_ahead": days})
    assert response.status_code == status


def test_compare_reports_failures_separately(client):
    body = client.post(
        "/api/compare", json={"tickers": ["AAPL", "aapl", "BRK-B", "ZZZZ"], "days_ahead": 7}
    ).json()
    assert [r["ticker"] for r in body["results"]] == ["AAPL", "BRK.B"]
    assert [f["ticker"] for f in body["failures"]] == ["ZZZZ"]


def test_model_matches_the_report(client):
    info = client.get("/api/model-info").json()
    assert info["parameters"] == 60442
    assert (info["sequence_length"], info["horizon"]) == (100, 30)
    assert info["quantiles"] == [0.1, 0.5, 0.9]


def test_outlook_agrees_with_the_forecast(client):
    for ticker in ("NVDA", "META", "GOOGL", "AMZN", "INTC", "AMD", "TSLA"):
        body = client.get("/api/predict", params={"ticker": ticker, "days_ahead": 30}).json()
        outlook, change = body["outlook"], body["risk"]["end_change_percent"]
        assert (outlook["chance_up_percent"] > 50) == (change > 0)
        clear = abs(outlook["chance_up_percent"] - 50) >= 5
        assert outlook["direction"] == (("up" if change > 0 else "down") if clear else "unclear")


def test_explained_numbers_add_up_to_the_forecast(client):
    body = client.get("/api/explain", params={"ticker": "NVDA"}).json()
    forecast = client.get("/api/predict", params={"ticker": "NVDA", "days_ahead": 30}).json()
    assert (len(body["gru_states"]), len(body["gru_states"][0])) == (64, 100)
    assert [sum(head) for head in body["attention"]] == pytest.approx([1] * 4, abs=1e-3)

    gates = body["gates"]
    for day in (0, 50, 99):
        update = gates["update"][day]
        state = update * gates["before"][day] + (1 - update) * gates["candidate"][day]
        assert state == pytest.approx(gates["state"][day], abs=1e-3)

    dense, (low, high) = body["dense"], (body["scaling"]["low"], body["scaling"]["high"])
    assert dense["last"] == body["scaled"][-1]
    total = dense["last"] + sum(dense["contributions"]) + dense["bias"]
    assert total == pytest.approx(body["raw"][-1][1], abs=1e-3)
    prices = [value * (high - low) + low for value in body["calibrated"][-1]]
    expected = [forecast["quantiles"][q][-1] for q in ("q10", "q50", "q90")]
    assert prices == pytest.approx(expected, rel=1e-3)


def test_reasons_cover_the_whole_input(client):
    body = client.get("/api/reasons", params={"ticker": "NVDA"}).json()
    explained = client.get("/api/explain", params={"ticker": "NVDA"}).json()
    assert body["range"]["position_percent"] == pytest.approx(explained["scaled"][-1] * 100, abs=0.1)
    assert len(body["periods"]) == 5
    assert all(len(period["effects"]) == 30 for period in body["periods"])
    assert body["periods"][-1]["end"] == explained["dates"][-1]


def test_all_five_models_forecast_30_days(client):
    body = client.get("/api/models", params={"ticker": "TSLA"}).json()
    forecast = client.get("/api/predict", params={"ticker": "TSLA", "days_ahead": 30}).json()
    assert set(body["paths"]) == {"hybrid", "gru", "lstm", "knn", "arima"}
    assert all(len(path) == 30 and min(path) > 0 for path in body["paths"].values())
    assert body["paths"]["hybrid"] == pytest.approx(forecast["predictions"], abs=1e-3)


def test_stats_tickers_and_health(client):
    stats = client.get("/api/model-stats").json()
    assert set(stats) == {"backtest", "training", "designs"}
    assert len(stats["training"]["loss"]) == len(stats["training"]["val_loss"])
    assert set(stats["designs"]) == {"full", "attention", "from_last", "mirror"}
    assert all([run["seed"] for run in runs] == [1, 2, 3] for runs in stats["designs"].values())
    assert all(len(m["horizons"]) == 30 for m in stats["backtest"]["models"])
    tickers = client.get("/api/tickers").json()
    assert tickers["live"] is False and set(tickers["main"]) <= set(tickers["snapshots"])
    assert client.get("/health").json()["status"] == "healthy"
