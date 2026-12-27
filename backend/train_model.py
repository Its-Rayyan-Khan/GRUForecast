"""
Train the hybrid model and its neural baselines.

One global model per architecture, per-ticker Min-Max scaling, 100-day inputs, 30-day
targets, Adam. The split is by date, so nothing from the validation or test period is seen.

The hybrid model learns from every saved stock and also from each window turned upside down,
so that a rising training period does not teach it to always expect a rise. The baselines
use the training stocks as they are.

Usage: python train_model.py lstm gru   (then python evaluate_model.py)
"""
from __future__ import annotations

import argparse
import json
from dataclasses import replace
from pathlib import Path

import numpy as np
from tensorflow import keras

from data_providers.local_csv import LocalDataProvider
from data_providers.ticker_universe import TRAINING_TICKERS
from models.dataset import HORIZON, Windows, between, build_windows
from models.networks import build_gru, build_hybrid, build_lstm
from models.quantiles import quantile_loss

BASE_DIR = Path(__file__).resolve().parent
VALIDATION_START, TEST_START = "2025-07-01", "2026-01-01"
NETWORKS = {
    "hybrid": (build_hybrid, quantile_loss, "gru_attention_model"),
    "lstm": (build_lstm, "mse", "lstm_model"),
    "gru": (build_gru, "mse", "gru_model"),
}
HYBRID_SEED, HYBRID_WINDOWS = 2, 20_000


def mirrored(windows: Windows) -> tuple[Windows, np.ndarray]:
    """The windows followed by their upside-down copies, and the price range relative to the price."""
    flipped = replace(windows, inputs=1 - windows.inputs, targets=1 - windows.targets)
    both = Windows(
        *(np.concatenate([getattr(w, f) for w in (windows, flipped)]) for f in Windows.__dataclass_fields__)
    )
    relative = (windows.span / windows.prices(windows.inputs[:, [-1]]))[:, 0]
    return both, np.concatenate([relative, relative])


def train_hybrid(
    train: Windows, val: Windows, epochs: int, seed: int = HYBRID_SEED, mirror: bool = True, **design: bool
) -> tuple[keras.Model, dict, int]:
    keras.utils.set_random_seed(seed)
    (train, weight), (val, val_weight) = mirrored(train), mirrored(val)
    if not mirror:  # the first half holds the windows as they are
        half, val_half = np.arange(len(weight) // 2), np.arange(len(val_weight) // 2)
        train, weight, val, val_weight = train.select(half), weight[half], val.select(val_half), val_weight[val_half]
    chosen = np.random.default_rng(seed).permutation(len(train.inputs))[:HYBRID_WINDOWS]
    train, weight = train.select(chosen), weight[chosen]
    model = build_hybrid(**design)
    model.compile(optimizer=keras.optimizers.Adam(3e-4), loss=quantile_loss)
    # quantile_loss returns one number per batch, so the weights only scale each batch by its
    # average; they do not weigh single windows.
    history = model.fit(
        train.inputs[..., None],
        train.targets,
        sample_weight=weight / weight.mean(),
        validation_data=(val.inputs[..., None], val.targets, val_weight / val_weight.mean()),
        epochs=min(epochs, 14),
        batch_size=64,
        callbacks=[
            keras.callbacks.ReduceLROnPlateau(factor=0.5, patience=2, min_lr=1e-5),
            keras.callbacks.EarlyStopping(patience=5, restore_best_weights=True),
        ],
        verbose=2,
    ).history
    return model, history, len(train.inputs)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("networks", nargs="+", help="hybrid, lstm or gru; replaces its model file")
    parser.add_argument("--epochs", type=int, default=25)
    parser.add_argument("--stride", type=int, default=3, help="use every n-th window")
    parser.add_argument("--output", type=Path, default=BASE_DIR / "models")
    args = parser.parse_args()
    if unknown := set(args.networks) - set(NETWORKS):
        parser.error(f"unknown network: {', '.join(unknown)}")

    keras.utils.set_random_seed(42)
    provider = LocalDataProvider(BASE_DIR / "data_cache")
    tickers = [t for t in TRAINING_TICKERS if t in provider.files]
    windows = build_windows(provider, tickers, args.stride)
    train = windows.select(between(windows, None, VALIDATION_START))
    val = windows.select(between(windows, VALIDATION_START, TEST_START))
    print(f"{len(tickers)} tickers, {len(train.inputs)} training, {len(val.inputs)} validation windows")

    def save(name: str, model: keras.Model, history: dict, used: list[str], count: int) -> None:
        build, _, filename = NETWORKS[name]
        clean = build()  # without optimizer state, a third of the file size
        clean.set_weights(model.get_weights())
        clean.save(args.output / f"{filename}.keras")
        (args.output / f"training_{name}.json").write_text(
            json.dumps(
                {
                    "parameters": clean.count_params(),
                    "tickers": used,
                    "windows": count,
                    "train_until": VALIDATION_START,
                    "loss": [round(v, 5) for v in history["loss"]],
                    "val_loss": [round(v, 5) for v in history["val_loss"]],
                }
            )
            + "\n"
        )
        print(f"{name}: best validation loss {min(history['val_loss']):.5f}")

    args.output.mkdir(parents=True, exist_ok=True)

    library = np.concatenate([train.inputs, train.targets], axis=1)[::7]
    np.save(args.output / "knn_library.npy", library.astype(np.float16))

    for name in args.networks:
        if name == "hybrid":
            every = build_windows(provider, provider.tickers, args.stride)
            model, history, count = train_hybrid(
                every.select(between(every, None, VALIDATION_START)),
                every.select(between(every, VALIDATION_START, TEST_START)),
                args.epochs,
            )
            save(name, model, history, provider.tickers, count)
            continue
        build, loss, _ = NETWORKS[name]
        model = build()
        model.compile(optimizer=keras.optimizers.Adam(1e-3), loss=loss)
        days = 1 if model.output_shape[1] == 1 else HORIZON
        history = model.fit(
            train.inputs[..., None],
            train.targets[:, :days],
            validation_data=(val.inputs[..., None], val.targets[:, :days]),
            epochs=args.epochs,
            batch_size=64,
            callbacks=[
                keras.callbacks.ReduceLROnPlateau(factor=0.5, patience=3, min_lr=1e-5),
                keras.callbacks.EarlyStopping(patience=6, restore_best_weights=True),
            ],
            verbose=2,
        ).history
        save(name, model, history, tickers, len(train.inputs))


if __name__ == "__main__":
    main()
