import type { ModelId } from '@/lib/api'

/** Colour follows the model everywhere, in this fixed order. */
export const MODELS: Record<ModelId, { name: string; color: string; how: string }> = {
  hybrid: {
    name: 'Hybrid GRU-Attention',
    color: 'var(--series)',
    how: 'Reads the days in order, then weighs all 100 against each other. Gives a range, not one line.',
  },
  gru: {
    name: 'Vanilla GRU',
    color: 'var(--series-alt)',
    how: 'Reads the days in order and forecasts all 30 at once, without attention.',
  },
  lstm: {
    name: 'Stacked LSTM',
    color: 'var(--model-3)',
    how: 'Predicts one day, then feeds that guess back in 30 times, so errors add up.',
  },
  knn: {
    name: 'KNN',
    color: 'var(--model-4)',
    how: 'Finds the 20 most similar price shapes in the past and averages what came next.',
  },
  arima: {
    name: 'ARIMA',
    color: 'var(--model-5)',
    how: 'A classic statistical formula fitted to this stock’s last 100 days only.',
  },
}
