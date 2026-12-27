"""
What does each part of the hybrid model add? Trains it again with one part removed at a time.

Every version is trained three times from different random starts and scored on the two
periods before the final test, July to December 2025 and 22 January to April 2026, so the
test period stays unseen. Writes models/designs.json, which the website shows.

Usage: python compare_designs.py                    trains all versions, about two hours on one core
       python compare_designs.py attention 1        trains one version from one random start
       python compare_designs.py --collect          joins the parts in models/designs/ into one file
"""
from __future__ import annotations

import json
import sys

import numpy as np

from data_providers.local_csv import LocalDataProvider
from models.dataset import Windows, between, build_windows
from train_model import BASE_DIR, TEST_START, VALIDATION_START, train_hybrid

VERSIONS = {
    "full": {},
    "attention": {"attention": False},
    "from_last": {"from_last": False},
    "mirror": {"mirror": False},
}
SEEDS = (1, 2, 3)
PERIODS = {"2025": (VALIDATION_START, TEST_START), "2026": ("2026-01-22", "2026-05-01")}
PARTS = BASE_DIR / "models" / "designs"


def score(windows: Windows, scaled: np.ndarray) -> dict:
    """Average error and direction of the expected price, as in the final test."""
    expected, actual = windows.prices(scaled), windows.prices(windows.targets)
    last = windows.prices(windows.inputs[:, [-1]])
    called, rose = expected[:, -1] > last[:, 0], actual[:, -1] > last[:, 0]
    return {
        "mape": round(float((np.abs(expected / actual - 1)).mean() * 100), 3),
        "direction": round(float((called == rose).mean() * 100), 1),
        "called_rise": round(float(called.mean() * 100), 1),
    }


def run(version: str, seed: int) -> None:
    provider = LocalDataProvider(BASE_DIR / "data_cache")
    windows = build_windows(provider, provider.tickers, 3)
    model, history, _ = train_hybrid(
        windows.select(between(windows, None, VALIDATION_START)),
        windows.select(between(windows, VALIDATION_START, TEST_START)),
        14,
        seed,
        **VERSIONS[version],
    )
    result = {"seed": seed, "parameters": model.count_params(), "best_epoch": int(np.argmin(history["val_loss"])) + 1}
    for name, (start, end) in PERIODS.items():
        part = windows.select(between(windows, start, end))
        scaled = np.sort(model.predict(part.inputs[..., None], batch_size=256, verbose=0), axis=-1)[..., 1]
        repeat = np.repeat(part.inputs[:, [-1]], scaled.shape[1], axis=1)
        result[name] = {**score(part, scaled), "forecasts": len(part.start), "no_change": score(part, repeat)["mape"]}
    PARTS.mkdir(exist_ok=True)
    (PARTS / f"{version}-{seed}.json").write_text(json.dumps(result))
    print(version, result, flush=True)


def collect() -> None:
    runs = {v: [json.loads((PARTS / f"{v}-{seed}.json").read_text()) for seed in SEEDS] for v in VERSIONS}
    (BASE_DIR / "models" / "designs.json").write_text(json.dumps(runs) + "\n")


if __name__ == "__main__":
    if sys.argv[1:] == ["--collect"]:
        collect()
    elif len(sys.argv) == 3:
        run(sys.argv[1], int(sys.argv[2]))
    else:
        for version in VERSIONS:
            for seed in SEEDS:
                run(version, seed)
        collect()
