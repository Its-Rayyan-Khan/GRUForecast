import json
from pathlib import Path

import numpy as np
import pytest

from data_providers.local_csv import LocalDataProvider
from models import analysis
from models.regimes import RegimeModel, observations

BACKEND = Path(__file__).resolve().parent.parent


@pytest.fixture(scope="module")
def saved():
    return json.loads((BACKEND / "models" / "analysis.json").read_text())


def test_scores_of_a_small_example():
    actual = np.array([[100.0, 110.0], [100.0, 80.0], [100.0, 120.0], [100.0, 90.0]])
    forecast = np.array([[100.0, 121.0], [100.0, 88.0], [100.0, 90.0], [100.0, 105.0]])
    last = np.full((4, 1), 100.0)
    totals = analysis.totals(actual, forecast, last)
    scores = analysis.scores(totals)
    assert [totals[k] for k in ("true_rise", "false_rise", "missed_rise", "true_fall")] == [1, 1, 1, 1]
    assert scores["mae"] == pytest.approx((11 + 8 + 30 + 15) / 8)
    assert scores["rmse"] == pytest.approx(((121 + 64 + 900 + 225) / 8) ** 0.5)
    assert scores["mape"] == pytest.approx((10 + 10 + 25 + 100 / 6) / 8)
    assert scores["accuracy"] == pytest.approx(100 - scores["mape"])
    assert scores["direction"] == scores["precision"] == scores["recall"] == scores["f1"] == 50
    assert scores["mcc"] == 0


def test_a_model_that_never_calls_a_rise_has_no_precision():
    actual, last = np.array([[110.0], [90.0]]), np.full((2, 1), 100.0)
    scores = analysis.scores(analysis.totals(actual, np.full((2, 1), 100.0), last))
    assert scores["precision"] is None and scores["mcc"] is None
    assert scores["balanced"] == 50


def test_trading_starts_at_the_known_close_and_pays_for_trades():
    share = analysis.held_share(np.array([1]), np.array([1.0]), days=4, horizon=2)
    assert share.tolist() == [0, 1, 1, 0]
    returns = analysis.net_returns(np.array([100.0, 110.0, 121.0, 60.0]), share)
    cost = analysis.COST
    assert returns == pytest.approx([0, 0.1 - cost, 0.1, -cost])
    assert analysis.performance(np.array([0.1, -0.5, 0.2]))["drawdown_percent"] == pytest.approx(-50)


def test_regimes_never_look_ahead():
    closes = LocalDataProvider(BACKEND / "data_cache").fetch("NVDA").closes
    seen = observations(closes)
    model = RegimeModel([seen[:600]], rounds=3)
    assert model.transition.sum(axis=1) == pytest.approx(np.ones(4))
    assert model.filter(seen[:700]) == pytest.approx(model.filter(seen)[:700])


def test_every_saved_score_follows_from_its_sums(saved):
    for scope in saved["scopes"].values():
        for model in scope["models"]:
            again = analysis.scores(model["totals"])
            for name, value in model["scores"].items():
                assert value == (None if again[name] is None else pytest.approx(again[name], abs=1e-3)), name


def test_analysis_agrees_with_the_backtest(client, saved):
    assert client.get("/api/analysis").json() == saved
    backtest = client.get("/api/model-stats").json()["backtest"]
    for model in backtest["models"]:
        main, every = (
            next(m["scores"] for m in saved["scopes"][name]["models"] if m["id"] == model["id"])
            for name in ("main", "all")
        )
        assert main["mape"] == pytest.approx(model["main_mape"], abs=0.0011)
        assert every["mape"] == pytest.approx(model["mape"], abs=0.0011)
        if model["direction_percent"]:
            assert main["direction"] == pytest.approx(model["main_direction_percent"], abs=0.06)
            assert every["direction"] == pytest.approx(model["direction_percent"], abs=0.06)


def test_months_and_stocks_add_up_to_the_average(saved):
    scope = saved["scopes"]["all"]
    assert sum(m["forecasts"] for m in scope["months"]) == scope["forecasts"]
    for model in scope["models"]:
        name, mape = model["id"], model["scores"]["mape"]
        months = sum(m["mape"][name] * m["forecasts"] for m in scope["months"]) / scope["forecasts"]
        assert months == pytest.approx(mape, abs=0.002)
        assert np.mean([s[name] for s in saved["stocks"].values()]) == pytest.approx(mape, abs=0.002)


def test_website_copy_matches_the_backend(saved):
    website = BACKEND.parent / "frontend" / "public" / "saved" / "analysis.json"
    assert json.loads(website.read_text()) == saved
