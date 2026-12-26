"""Quantile levels, Pinball Loss (report eq. 4.10 / 4.16) and evaluation metrics."""
import math

import numpy as np
from tensorflow import keras

QUANTILES = (0.1, 0.5, 0.9)
Q10, Q50, Q90 = range(3)
Z90 = 1.2815515655446004  # the 90th percentile of the standard normal distribution


@keras.utils.register_keras_serializable()
def quantile_loss(y_true, y_pred):
    """Sum of the pinball losses of Q10, Q50 and Q90 (report eq. 4.12)."""
    losses = []
    for index, q in enumerate(QUANTILES):
        errors = y_true - y_pred[:, :, index]
        losses.append(keras.ops.maximum(q * errors, (q - 1) * errors))
    return keras.ops.mean(sum(losses))


@keras.utils.register_keras_serializable()
def median_mae(y_true, y_pred):
    return keras.ops.mean(keras.ops.abs(y_true - y_pred[:, :, Q50]))


def pinball(y_true: np.ndarray, y_pred: np.ndarray, q: float) -> float:
    errors = y_true - y_pred
    return float(np.mean(np.maximum(q * errors, (q - 1) * errors)))


def mape(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    """Mean Absolute Percentage Error (report eq. 4.15)."""
    return float(np.mean(np.abs((y_true - y_pred) / y_true)) * 100)


def picp(y_true: np.ndarray, lower: np.ndarray, upper: np.ndarray) -> float:
    """Prediction Interval Coverage Probability in percent (report eq. 4.17)."""
    return float(np.mean((y_true >= lower) & (y_true <= upper)) * 100)


def probability_above(level, low, middle, high) -> np.ndarray:
    """Chance of ending above `level`, from Q10, Q50 and Q90.

    Joins two half-normal curves at the median, each matching its outer quantile.
    """
    level, low, middle, high = (np.asarray(v, dtype=float) for v in (level, low, middle, high))
    side = np.where(level > middle, high - middle, middle - low) / Z90
    z = (middle - level) / np.maximum(side, 1e-9)
    return 0.5 * (1 + np.vectorize(math.erf)(z / math.sqrt(2)))
