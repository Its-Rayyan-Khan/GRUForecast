"""
Train the hybrid model and its neural baselines on the same data (report Algorithm 1).

One global model per architecture, per-ticker Min-Max scaling, 100-day inputs, 30-day
targets, Adam. The split is by date, so nothing from the validation or test period is seen.

Usage: python train_model.py lstm gru   (then python evaluate_model.py)
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from tensorflow import keras

from data_providers.local_csv import LocalDataProvider
from data_providers.ticker_universe import TRAINING_TICKERS
from models.dataset import HORIZON, between, build_windows
from models.networks import build_gru, build_hybrid, build_lstm
from models.quantiles import quantile_loss

BASE_DIR = Path(__file__).resolve().parent
VALIDATION_START, TEST_START = "2025-07-01", "2026-01-01"
NETWORKS = {
    "hybrid": (build_hybrid, quantile_loss, "gru_attention_model"),
    "lstm": (build_lstm, "mse", "lstm_model"),
    "gru": (build_gru, "mse", "gru_model"),
}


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
    args.output.mkdir(parents=True, exist_ok=True)

    library = np.concatenate([train.inputs, train.targets], axis=1)[::7]
    np.save(args.output / "knn_library.npy", library.astype(np.float16))

    for name in args.networks:
        build, loss, filename = NETWORKS[name]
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
        clean = build()  # without optimizer state, a third of the file size
        clean.set_weights(model.get_weights())
        clean.save(args.output / f"{filename}.keras")
        (args.output / f"training_{name}.json").write_text(
            json.dumps(
                {
                    "parameters": clean.count_params(),
                    "tickers": tickers,
                    "windows": len(train.inputs),
                    "train_until": VALIDATION_START,
                    "loss": [round(v, 5) for v in history["loss"]],
                    "val_loss": [round(v, 5) for v in history["val_loss"]],
                }
            )
            + "\n"
        )
        print(f"{name}: best validation loss {min(history['val_loss']):.5f}")


if __name__ == "__main__":
    main()
