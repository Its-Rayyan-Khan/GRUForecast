"""Hidden Markov model of market regimes: uptrend, sideways, downtrend and turbulent."""
from __future__ import annotations

import numpy as np

WINDOW = 20  # trading days behind each observation
NAMES = ("Uptrend", "Sideways", "Downtrend", "Turbulent")


def observations(closes: np.ndarray) -> np.ndarray:
    """(days - WINDOW, 2): the return and the log of the volatility of the last WINDOW days."""
    moves = np.diff(np.log(closes))
    windows = np.lib.stride_tricks.sliding_window_view(moves, WINDOW)
    return np.stack([windows.sum(axis=1), np.log(windows.std(axis=1))], axis=1)


class RegimeModel:
    """Gaussian hidden Markov model with diagonal covariances, fitted with Baum-Welch."""

    def __init__(self, sequences: list[np.ndarray], states: int = len(NAMES), rounds: int = 60):
        pooled = np.concatenate(sequences)
        # Start from equal slices of the returns, plus one state for the most volatile days.
        wild = pooled[:, 1] > np.quantile(pooled[:, 1], 0.9)
        order = np.full(len(pooled), states - 1)
        calm = pooled[~wild, 0]
        edges = np.quantile(calm, np.linspace(0, 1, states)[1:-1])
        order[~wild] = states - 2 - np.searchsorted(edges, calm)
        self.start = np.full(states, 1 / states)
        self.transition = np.full((states, states), 0.05 / (states - 1))
        np.fill_diagonal(self.transition, 0.95)
        self.mean = np.stack([pooled[order == s].mean(axis=0) for s in range(states)])
        self.variance = np.stack([pooled[order == s].var(axis=0) for s in range(states)])
        for _ in range(rounds):
            self._step(sequences, pooled)

    def _likelihood(self, x: np.ndarray) -> np.ndarray:
        gaps = np.square(x[:, None] - self.mean) / self.variance + np.log(2 * np.pi * self.variance)
        logs = -0.5 * gaps.sum(axis=2)
        return np.exp(logs - logs.max(axis=1, keepdims=True)) + 1e-300

    def filter(self, x: np.ndarray) -> np.ndarray:
        """P(state on day t | days up to t), so it never looks ahead."""
        likelihood = self._likelihood(x)
        belief = np.empty_like(likelihood)
        previous = self.start
        for t, row in enumerate(likelihood):
            previous = previous * row
            previous = previous / previous.sum()
            belief[t] = previous
            previous = previous @ self.transition
        return belief

    def _step(self, sequences: list[np.ndarray], pooled: np.ndarray) -> None:
        posteriors, moves = [], np.zeros_like(self.transition)
        for x in sequences:
            belief = self.filter(x)
            smooth = belief.copy()
            for t in range(len(x) - 2, -1, -1):
                ahead = belief[t] @ self.transition
                joint = belief[t][:, None] * self.transition * (smooth[t + 1] / ahead)
                moves += joint
                smooth[t] = joint.sum(axis=1)
            posteriors.append(smooth)
        self.start = np.mean([p[0] for p in posteriors], axis=0) + 1e-9
        self.start /= self.start.sum()
        self.transition = moves / moves.sum(axis=1, keepdims=True)
        weight = np.concatenate(posteriors)
        total = weight.sum(axis=0)[:, None]
        self.mean = weight.T @ pooled / total
        self.variance = weight.T @ np.square(pooled) / total - np.square(self.mean) + 1e-9
