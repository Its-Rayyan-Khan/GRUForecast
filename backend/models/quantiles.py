"""Quantile levels, Pinball Loss (report eq. 4.10 / 4.16) and evaluation metrics."""
import numpy as np
from tensorflow import keras

QUANTILES = (0.1, 0.5, 0.9)
Q10, Q50, Q90 = range(3)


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
