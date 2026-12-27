import axios from 'axios'

import type { Analysis } from '@/lib/analysis'
import { NotSavedError, saved, SavedError } from '@/lib/saved'

export type Direction = 'up' | 'down' | 'unclear'

export type Prediction = {
  ticker: string
  currency: string
  data_source: 'live' | 'snapshot'
  data_note: string | null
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
  outlook: { direction: Direction; chance_up_percent: number }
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

export type Tickers = { live: boolean; snapshots: string[]; main: string[] }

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
  scaling: { low: number; high: number; days: number }
  scaled: number[]
  gru_states: number[][]
  gates: {
    cell: number
    update: number[]
    reset: number[]
    candidate: number[]
    before: number[]
    state: number[]
  }
  attention: number[][]
  /** `last` is the last scaled close: the network adds its change to it. */
  dense: { contributions: number[]; bias: number; last: number }
  raw: number[][]
  calibrated: number[][]
}

export type Reasons = {
  ticker: string
  range: { low: number; high: number; days: number; position_percent: number }
  periods: { start: string | null; end: string | null; price_change_percent: number; effects: number[] }[]
  changes: { week: number; month: number; quarter: number }
  daily_move_percent: number
  largest_move: { date: string | null; percent: number }
}

export type ModelId = 'hybrid' | 'gru' | 'lstm' | 'knn' | 'arima'

export type ModelPaths = {
  ticker: string
  currency: string
  current_price: number
  recent_prices: number[]
  paths: Record<ModelId, number[]>
}

export type TestedModel = {
  id: ModelId | 'naive'
  name: string
  mae_normalized: number
  mape: number
  main_mape: number
  main_stocks: Record<string, number>
  direction_percent: number | null
  main_direction_percent: number | null
  parameters: number | null
  inference_ms: number | null
  horizons: number[]
  main_horizons: number[]
  hybrid_closer_percent: number | null
}

export type ModelStats = {
  backtest: {
    period: [string, string]
    tickers: number
    forecasts: number
    models: TestedModel[]
    positions: { forecasts: number; called_rise_percent: number; rose_percent: number }[]
    interval: { raw_coverage_percent: number; calibrated_coverage_percent: number }
    direction: { rose_percent: number; clear_calls: number; clear_correct_percent: number | null }
  }
  training: { parameters: number; tickers: string[]; windows: number; train_until: string; loss: number[]; val_loss: number[] }
  designs: Record<DesignId, DesignRun[]>
}

/** The full hybrid model, and versions of it with one part removed. */
export type DesignId = 'full' | 'attention' | 'from_last' | 'mirror'
type DesignScore = { mape: number; direction: number; called_rise: number; forecasts: number; no_change: number }
export type DesignRun = { seed: number; parameters: number; best_epoch: number; '2025': DesignScore; '2026': DesignScore }

// VITE_API_BASE points a separately hosted frontend at its backend.
const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE?.trim() || '/api',
  timeout: 60_000,
})

const server = {
  predict: (ticker: string, days_ahead: number) =>
    http.post<Prediction>('/predict', { ticker, days_ahead }).then((r) => r.data),
  compare: (tickers: string[], days_ahead: number) =>
    http.post<Comparison>('/compare', { tickers, days_ahead }).then((r) => r.data),
  getTickers: () => http.get<Tickers>('/tickers').then((r) => r.data),
  explain: (ticker: string) => http.get<Explanation>('/explain', { params: { ticker } }).then((r) => r.data),
  getReasons: (ticker: string) => http.get<Reasons>('/reasons', { params: { ticker } }).then((r) => r.data),
  compareModels: (ticker: string) => http.get<ModelPaths>('/models', { params: { ticker } }).then((r) => r.data),
  getAnalysis: () => http.get<Analysis>('/analysis').then((r) => r.data),
  getModel: async () => {
    const [info, stats] = await Promise.all([
      http.get<ModelInfo>('/model-info'),
      http.get<ModelStats>('/model-stats'),
    ])
    return { info: info.data, stats: stats.data }
  },
}

// A host with only the website answers 404: use the saved forecasts there. Any other
// failure means that the backend is down, and the server calls then report it.
// vercel.json sets VITE_SAVED, because it is known there that no backend exists.
const savedOnly = import.meta.env.VITE_SAVED === 'true' && !import.meta.env.VITE_API_BASE
const source: Promise<typeof server> = savedOnly
  ? Promise.resolve(saved)
  : http.get('/tickers').then(
      () => server,
      (error) => (axios.isAxiosError(error) && error.response?.status === 404 ? saved : server)
    )

export const predict = async (ticker: string, days: number) => (await source).predict(ticker, days)
export const compare = async (tickers: string[], days: number) => (await source).compare(tickers, days)
export const getTickers = async () => (await source).getTickers()
export const explain = async (ticker: string) => (await source).explain(ticker)
export const getReasons = async (ticker: string) => (await source).getReasons(ticker)
export const compareModels = async (ticker: string) => (await source).compareModels(ticker)
export const getAnalysis = async () => (await source).getAnalysis()
export const getModel = async () => (await source).getModel()

/** Whether the same request may work later. A wrong or unknown ticker stays wrong. */
export function canRetry(error: unknown): boolean {
  if (error instanceof NotSavedError) return false
  const status = axios.isAxiosError(error) ? error.response?.status : undefined
  return status !== 404 && status !== 422
}

export function errorMessage(error: unknown): string {
  if (error instanceof SavedError) return error.message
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
