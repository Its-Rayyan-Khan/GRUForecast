"""
Train GRUForecast (report Algorithm 1): one global GRU-Attention model for all tickers,
per-ticker Min-Max scaling, 100-day inputs, 30-day targets, Pinball Loss, Adam.

Settings are environment variables; see ML_MODEL.md. After training, run
evaluate_model.py to refresh the interval calibration and the backtest.
"""
from __future__ import annotations

import json
import os
import time
from pathlib import Path

import numpy as np
from dotenv import load_dotenv
from tensorflow import keras

from data_providers.base import DataError
from data_providers.ticker_universe import LARGE_CAP_50, load_sp500_tickers
from data_providers.twelvedata import TwelveDataProvider
from models.quantiles import (
    Q10,
    Q50,
    Q90,
    QUANTILES,
    mape,
    median_mae,
    picp,
    pinball,
    quantile_loss,
)

BASE_DIR = Path(__file__).resolve().parent
CACHE_DIR = BASE_DIR / "data_cache"


def build_model(sequence_length: int, horizon: int) -> keras.Model:
    """The network of report figure 4.2: 60,442 parameters for 100 inputs and 30 days."""
    layers = keras.layers
    inputs = layers.Input(shape=(sequence_length, 1))
    x = layers.GRU(64, return_sequences=True)(inputs)
    x = layers.Dropout(0.25)(x)
    attention = layers.MultiHeadAttention(num_heads=4, key_dim=16)(x, x)
    x = layers.Add()([x, attention])
    x = layers.LayerNormalization()(x)
    x = layers.GRU(64)(x)
    x = layers.Dropout(0.25)(x)
    x = layers.Dense(horizon * len(QUANTILES))(x)
    outputs = layers.Reshape((horizon, len(QUANTILES)))(x)

    model = keras.Model(inputs=inputs, outputs=outputs, name="gruforecast")
    model.compile(
        optimizer=keras.optimizers.Adam(learning_rate=1e-3),
        loss=quantile_loss,
        metrics=[median_mae],
    )
    return model


def build_sequences(series: np.ndarray, sequence_length: int, horizon: int):
    """Overlapping sliding windows (report section 4.6.4)."""
    windows = np.lib.stride_tricks.sliding_window_view(series, sequence_length + horizon)
    return windows[:, :sequence_length], windows[:, sequence_length:]


def load_series(ticker: str, days: int, use_cache: bool, provider, delay: float) -> np.ndarray:
    path = CACHE_DIR / f"{ticker}.csv"
    if use_cache and path.exists():
        return np.loadtxt(path, delimiter=",", skiprows=1)[-days:, 1]
    if provider is None:
        raise DataError("not cached, and TWELVE_API_SECRET_KEY is not set")
    try:
        closes = provider.fetch(ticker).closes
    finally:
        time.sleep(delay)  # stay inside the request quota
    CACHE_DIR.mkdir(exist_ok=True)
    rows = np.column_stack([np.arange(len(closes)), closes])
    np.savetxt(path, rows, delimiter=",", header="index,close", comments="", fmt=["%d", "%.6g"])
    return closes


def split_samples(positions: np.ndarray, horizon: int, mode: str, seed: int):
    """Boolean training and validation masks, 85% / 15%."""
    if mode == "chronological":
        # Validate on the latest windows only, with a gap so that targets never overlap.
        cut = np.quantile(positions, 0.85)
        return positions < cut - horizon, positions >= cut
    if mode != "random":
        raise ValueError("TRAIN_SPLIT must be 'random' or 'chronological'")
    train = np.zeros(len(positions), dtype=bool)
    order = np.random.default_rng(seed).permutation(len(positions))
    train[order[: int(len(positions) * 0.85)]] = True
    return train, ~train


def main() -> None:
    load_dotenv(BASE_DIR / ".env")
    env = os.getenv
    sequence_length = int(env("SEQUENCE_LENGTH", "100"))
    horizon = int(env("TRAIN_HORIZON", "30"))
    days = int(env("TRAIN_DAYS", "730"))
    epochs = int(env("TRAIN_EPOCHS", "20"))
    batch_size = int(env("TRAIN_BATCH_SIZE", "64"))
    min_price = float(env("TRAIN_MIN_PRICE", "5"))
    seed = int(env("TRAIN_SEED", "42"))
    split = env("TRAIN_SPLIT", "random")
    use_cache = env("TRAIN_USE_CACHE", "true").lower() == "true"
    delay = float(env("TRAIN_REQUEST_DELAY", "8"))
    output_dir = Path(env("TRAIN_OUTPUT_DIR", str(BASE_DIR / "models")))

    universe = env("TRAIN_UNIVERSE", "large_cap_50")
    if universe == "large_cap_50":
        tickers = LARGE_CAP_50
    elif universe == "cached":
        tickers = sorted(path.stem for path in CACHE_DIR.glob("*.csv"))
    elif universe == "sp500":
        tickers = load_sp500_tickers()
    else:
        raise SystemExit("TRAIN_UNIVERSE must be large_cap_50, sp500 or cached")
    tickers = tickers[: int(env("TRAIN_MAX_TICKERS", "500"))]

    keras.utils.set_random_seed(seed)
    provider = TwelveDataProvider.from_env(days=days)

    inputs, targets, lows, spans, positions = [], [], [], [], []
    trained, skipped = [], {}
    for ticker in tickers:
        try:
            closes = load_series(ticker, days, use_cache, provider, delay)
        except DataError as exc:
            skipped[ticker] = str(exc)
            print(f"{ticker}: skipped, {exc}")
            continue
        if len(closes) < sequence_length + horizon + 10:
            skipped[ticker] = "short history"
            continue
        low, span = float(closes.min()), float(np.ptp(closes))
        if low < min_price or span <= 0:
            skipped[ticker] = "low or flat price"
            continue
        X, y = build_sequences((closes - low) / span, sequence_length, horizon)
        inputs.append(X)
        targets.append(y)
        lows.append(np.full(len(X), low))
        spans.append(np.full(len(X), span))
        positions.append(np.arange(len(X)))
        trained.append(ticker)

    if not trained:
        raise SystemExit("No training data. Set TWELVE_API_SECRET_KEY or TRAIN_UNIVERSE=cached.")

    X = np.concatenate(inputs).astype("float32")[..., None]
    y = np.concatenate(targets).astype("float32")
    low, span = np.concatenate(lows)[:, None], np.concatenate(spans)[:, None]
    train, val = split_samples(np.concatenate(positions), horizon, split, seed)
    print(f"{len(trained)} tickers, {train.sum()} training and {val.sum()} validation windows")

    model = build_model(sequence_length, horizon)
    model.fit(
        X[train],
        y[train],
        validation_data=(X[val], y[val]),
        epochs=epochs,
        batch_size=batch_size,
        callbacks=[
            keras.callbacks.ReduceLROnPlateau(factor=0.5, patience=3, min_lr=1e-5),
            keras.callbacks.EarlyStopping(patience=5, restore_best_weights=True),
        ],
        verbose=2,
    )

    forecast = model.predict(X[val], batch_size=512, verbose=0)
    if not np.isfinite(forecast).all():
        raise SystemExit("The model produced non-finite forecasts; nothing was saved.")
    actual = y[val]
    prices = actual * span[val] + low[val]
    median = forecast[..., Q50] * span[val] + low[val]
    per_quantile = [pinball(actual, forecast[..., i], q) for i, q in enumerate(QUANTILES)]
    metrics = {
        "parameters": model.count_params(),
        "split": split,
        "val_loss": sum(per_quantile),
        "val_mae": float(np.abs(actual - forecast[..., Q50]).mean()),
        "val_mae_usd": float(np.abs(prices - median).mean()),
        "val_mape_percent": mape(prices, median),
        "val_picp_percent": picp(actual, forecast[..., Q10], forecast[..., Q90]),
        "val_pinball": dict(zip(("q10", "q50", "q90"), per_quantile)),
        "sequence_length": sequence_length,
        "horizon": horizon,
        "days": days,
        "num_samples": len(X),
        "trained_tickers": trained,
        "skipped_tickers": sorted(skipped),
        "skipped_reasons": skipped,
    }

    output_dir.mkdir(parents=True, exist_ok=True)
    model.save(output_dir / "gru_attention_model.keras")
    (output_dir / "training_metrics.json").write_text(json.dumps(metrics, indent=2) + "\n")
    print(json.dumps({k: v for k, v in metrics.items() if k.startswith("val")}, indent=2))
    print(f"Saved to {output_dir}. Now run: python evaluate_model.py")


if __name__ == "__main__":
    main()
