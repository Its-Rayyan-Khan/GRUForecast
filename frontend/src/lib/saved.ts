import type { Analysis } from '@/lib/analysis'
import type { Comparison, Direction, Explanation, ModelInfo, ModelPaths, ModelStats, Prediction, Reasons, Tickers } from '@/lib/api'

/** Forecasts saved by backend/export_saved.py, for a website without a backend. */
export class SavedError extends Error {}

/** The stock is not among the saved ones, so loading again cannot help. */
export class NotSavedError extends SavedError {}

const files: Record<string, Promise<unknown>> = {}

function load<T>(name: string): Promise<T> {
  files[name] ??= fetch(`${import.meta.env.BASE_URL}saved/${name}.json`)
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response.json()
    })
    .catch(() => {
      // Forget the failure, so that the next request tries again.
      delete files[name]
      throw new SavedError('The saved forecasts did not load. Check your internet connection.')
    })
  return files[name] as Promise<T>
}

async function pick<T>(name: string, ticker: string): Promise<T> {
  const all = await load<Record<string, T>>(name)
  const found = all[ticker.trim().toUpperCase()]
  if (found) return found
  throw new NotSavedError(
    `${ticker.toUpperCase()} is not on this website, which holds ${Object.keys(all).join(', ')}. The full app takes any stock with a Twelve Data key.`
  )
}

type SavedForecast = Prediction & { chances: number[] }

/** The first `days` of a saved 30-day forecast, with the same figures as gru_forecaster.py. */
async function predict(ticker: string, days: number): Promise<Prediction> {
  const { chances, ...p } = await pick<SavedForecast>('forecasts', ticker)
  const cut = <T>(values: T[]) => values.slice(0, days)
  const quantiles = { q10: cut(p.quantiles.q10), q50: cut(p.quantiles.q50), q90: cut(p.quantiles.q90) }
  const last = days - 1
  const now = p.current_price
  const [low, middle, high] = [quantiles.q10[last], quantiles.q50[last], quantiles.q90[last]]
  const up = chances[last]
  const direction: Direction = Math.abs(up - 50) < 5 ? 'unclear' : up > 50 ? 'up' : 'down'
  return {
    ...p,
    days_ahead: days,
    quantiles,
    predictions: quantiles.q50,
    forecast_dates: p.forecast_dates && cut(p.forecast_dates),
    outlook: { direction, chance_up_percent: up },
    risk: {
      end_price: middle,
      end_change_percent: (middle / now - 1) * 100,
      value_at_risk: Math.max(now - low, 0),
      value_at_risk_percent: Math.max((1 - low / now) * 100, 0),
      upside: Math.max(high - now, 0),
      upside_percent: Math.max((high / now - 1) * 100, 0),
      band_width_percent: ((high - low) / now) * 100,
    },
  }
}

async function compare(tickers: string[], days: number): Promise<Comparison> {
  const outcome: Comparison = { results: [], failures: [] }
  for (const ticker of tickers) {
    try {
      outcome.results.push(await predict(ticker, days))
    } catch (error) {
      outcome.failures.push({ ticker, error: error instanceof Error ? error.message : 'No forecast.' })
    }
  }
  return outcome
}

export const saved = {
  predict,
  compare,
  getTickers: () => load<Tickers>('tickers'),
  explain: (ticker: string) => pick<Explanation>('explain', ticker),
  getReasons: (ticker: string) => pick<Reasons>('reasons', ticker),
  compareModels: (ticker: string) => pick<ModelPaths>('models', ticker),
  getAnalysis: () => load<Analysis>('analysis'),
  getModel: () => load<{ info: ModelInfo; stats: ModelStats }>('model'),
}
