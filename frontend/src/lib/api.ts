import axios from 'axios'

export type Prediction = {
  ticker: string
  currency: string
  data_source: 'live' | 'snapshot'
  as_of: string | null
  current_price: number
  predicted_price: number
  price_change: number
  price_change_percent: number
  days_ahead: number
  predictions: number[]
  quantiles: { q10: number[]; q50: number[]; q90: number[] }
  forecast_dates: string[] | null
  recent_prices: number[]
  recent_dates: string[] | null
  risk: {
    end_price: number
    end_change_percent: number
    value_at_risk: number
    value_at_risk_percent: number
    upside: number
    upside_percent: number
    band_width_percent: number
  }
  calibrated: boolean
  timestamp: string
}

export type Comparison = {
  results: Prediction[]
  failures: { ticker: string; error: string }[]
}

export type Tickers = { live: boolean; snapshots: string[] }

export type ModelInfo = {
  parameters: number
  sequence_length: number
  horizon: number
  layers: { name: string; type: string; output_shape: (number | null)[]; parameters: number }[]
}

export type Explanation = {
  ticker: string
  currency: string
  closes: number[]
  dates: string[] | null
  gru_states: number[][]
  attention: number[][]
}

type Errors = { mae_usd: number; mape_percent: number; naive_mape_percent: number }

export type ModelStats = {
  report: {
    source: string
    overall: {
      validation_quantile_loss: number
      validation_mae_normalized: number
      mae_usd: number
      mape_percent: number
      parameters: number
    }
    models: {
      name: string
      mae: number
      mape: number
      parameters: string | null
      inference_ms: number | null
    }[]
    horizons: { day: number; mae: number; mape: number }[]
    quantiles: { name: string; pinball_loss: number; coverage: number | null }[]
  }
  backtest:
    | (Errors & {
        tickers: number
        forecasts: number
        interval: { raw_coverage_percent: number; calibrated_coverage_percent: number }
        unseen_tickers: { count: number } & Partial<Errors>
        horizons: { day: number; mape: number; naive_mape: number }[]
      })
    | null
}

// VITE_API_BASE points a separately hosted frontend at its backend.
const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE?.trim() || '/api',
  timeout: 60_000,
})

export const predict = (ticker: string, days_ahead: number) =>
  http.post<Prediction>('/predict', { ticker, days_ahead }).then((r) => r.data)

export const compare = (tickers: string[], days_ahead: number) =>
  http.post<Comparison>('/compare', { tickers, days_ahead }).then((r) => r.data)

export const getTickers = () => http.get<Tickers>('/tickers').then((r) => r.data)

export const explain = (ticker: string) =>
  http.get<Explanation>('/explain', { params: { ticker } }).then((r) => r.data)

export const getModel = async () => {
  const [info, stats] = await Promise.all([
    http.get<ModelInfo>('/model-info'),
    http.get<ModelStats>('/model-stats'),
  ])
  return { info: info.data, stats: stats.data }
}

export function errorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail: unknown = error.response?.data?.detail
    if (typeof detail === 'string') return detail
    if (error.response?.status === 422) return 'Check the ticker symbol and try again.'
    if (error.code === 'ECONNABORTED') return 'The forecast took too long. Try again.'
    if (!error.response || error.response.status >= 500)
      return 'The forecasting server is not responding. Check that the backend is running on port 8000.'
  }
  return 'Something went wrong. Try again.'
}
