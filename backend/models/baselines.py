"""
Median forecasts of the comparison models, all from the same input.

Every function takes scaled closes (batch, 100) and returns scaled forecasts (batch, 30).
"""
from __future__ import annotations

import threading
import warnings
from pathlib import Path

import numpy as np
from tensorflow import keras

from models.networks import compiled

HORIZON = 30


def forecast_arima(windows: np.ndarray) -> np.ndarray:
    """ARIMA(1, 1, 1), fitted to each window on its own."""
    from statsmodels.tsa.arima.model import ARIMA

    paths = []
    for window in windows:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            paths.append(ARIMA(window, order=(1, 1, 1)).fit().forecast(HORIZON))
    return np.array(paths)


class NearestNeighbours:
    """Averages what followed the most similar price shapes in the training data."""

    def __init__(self, library: np.ndarray, neighbours: int = 20):
        library = library.astype(np.float32)
        moves = library - library[:, [-HORIZON - 1]]
        self.shapes, self.futures = moves[:, :-HORIZON], moves[:, -HORIZON:]
        self.neighbours = neighbours

    def __call__(self, windows: np.ndarray) -> np.ndarray:
        last = windows[:, [-1]]
        paths = []
        for shape in windows - last:
            distance = np.square(self.shapes - shape).sum(axis=1)
            paths.append(self.futures[np.argsort(distance)[: self.neighbours]].mean(axis=0))
        return np.array(paths) + last


class NeuralBaseline:
    def __init__(self, model: keras.Model):
        self.model = model
        self._predict = compiled(model)
        self._lock = threading.Lock()

    def _run(self, windows: np.ndarray) -> np.ndarray:
        with self._lock:
            return self._predict(windows.astype(np.float32)[..., None]).numpy()

    def __call__(self, windows: np.ndarray) -> np.ndarray:
        if self.model.output_shape[-1] == HORIZON:
            return self._run(windows)
        window, path = windows, []
        for _ in range(HORIZON):  # one-day model: feed each forecast back in
            step = self._run(window)
            path.append(step)
            window = np.concatenate([window[:, 1:], step], axis=1)
        return np.concatenate(path, axis=1)


def load_baselines(directory: Path) -> dict:
    def network(name: str) -> NeuralBaseline:
        return NeuralBaseline(keras.models.load_model(directory / f"{name}.keras", compile=False))

    return {
        "lstm": network("lstm_model"),
        "gru": network("gru_model"),
        "knn": NearestNeighbours(np.load(directory / "knn_library.npy")),
        "arima": forecast_arima,
    }
