import type { ModelId } from '@/lib/api'
import { abs, brackets, guess, mean, n, o, over, real, root, sub, sum, sup, v, word } from '@/lib/math'
import { MODELS } from '@/lib/models'

export type TestedId = ModelId | 'naive'

export type Totals = {
  prices: number
  absolute: number
  squared: number
  percent: number
  symmetric: number
  variation: number
  unchanged: number
  within_5: number
  within_10: number
  true_rise: number
  false_rise: number
  missed_rise: number
  true_fall: number
}

export type ScoreId =
  | 'accuracy' | 'mape' | 'smape' | 'mae' | 'rmse' | 'r2' | 'mase' | 'within_5' | 'within_10'
  | 'direction' | 'precision' | 'recall' | 'specificity' | 'balanced' | 'f1' | 'mcc'

type DayId = 'mape' | 'mae' | 'rmse' | 'direction'

export type Scored = {
  id: TestedId
  totals: Totals
  scores: Record<ScoreId, number | null>
  days: Record<DayId, number[]>
  spread: { mean: number; percentiles: number[]; median_size: number; p90_size: number; within: number[] }
}

export type StrategyId = ModelId | 'hold' | 'average'

export type Strategy = {
  id: StrategyId
  return_percent: number
  volatility_percent: number
  sharpe: number
  drawdown_percent: number
  invested_percent: number
  value: number[]
}

export type Scope = {
  stocks: number
  forecasts: number
  rose_percent: number
  models: Scored[]
  luck: { id: TestedId; lead: number; low: number; high: number; ahead_percent: number }[]
  /** Share of single forecasts, averaged over their 30 days, on which the hybrid model was closer. */
  closer_percent: Record<TestedId, number>
  months: { month: string; forecasts: number; mape: Record<TestedId, number> }[]
  calls: { every: number; actual: number[]; expected: Record<TestedId, number[]> }
  regimes: {
    forecasts: number
    mape: Record<TestedId, number> | null
    direction: Record<TestedId, number> | null
  }[]
  trading: { dates: string[]; strategies: Strategy[] }
  ranges: {
    raw: number[]
    calibrated: number[]
    models: Record<TestedId, { coverage: number; width: number; score: number }>
  }
}

export type Analysis = {
  period: [string, string]
  scopes: { all: Scope }
  stocks: Record<string, Record<TestedId, number>>
  regimes: { names: string[]; transition: number[][]; return_percent: number[]; volatility_percent: number[] }
  examples: {
    ticker: string
    start: string
    end: string
    last: number
    actual: number[]
    expected: Record<TestedId, number[]>
  }[]
}

export const TESTED: Record<TestedId, { name: string; color: string }> = {
  ...MODELS,
  naive: { name: 'No change', color: 'var(--muted)' },
}
export const TESTED_IDS = Object.keys(TESTED) as TestedId[]
export const RIVALS = TESTED_IDS.filter((id) => id !== 'hybrid')

const whole = (value: number) => Math.round(value).toLocaleString('en-US')
const pct = (value: number) => `${value.toFixed(1)}%`
const pct2 = (value: number) => `${value.toFixed(2)}%`
const cash = (value: number) => `$${value.toFixed(2)}`
const miss = `${guess}${o('−')}${real}`
const average = `${over(n(1), v('n'))}${sum(v('i'))}`
const [TP, FP, FN, TN] = ['TP', 'FP', 'FN', 'TN'].map(word)
const all = (t: Totals) => t.true_rise + t.false_rise + t.missed_rise + t.true_fall

export type Metric = {
  id: ScoreId
  name: string
  group: 'Size of the error' | 'Closeness' | 'Rise or fall'
  higher: boolean
  /** False where a ratio of two scores means nothing, because the score can be 0 or negative. */
  ratio: boolean
  format: (value: number) => string
  formula: string
  label: string
  meaning: string
  working: (t: Totals, s: Record<ScoreId, number | null>) => string
  days?: DayId
}

export const METRICS: Metric[] = [
  {
    id: 'accuracy', name: 'Accuracy', group: 'Closeness', higher: true, ratio: true, format: pct2, days: 'mape',
    formula: `${word('Accuracy')}${o('=')}${n(100)}${o('−')}${word('MAPE')}`,
    label: 'Accuracy equals 100 minus MAPE',
    meaning: 'How close the forecast price is to the real price on average, over all 30 days. 100% would be a perfect forecast.',
    working: (_, s) => `100 − ${s.mape!.toFixed(2)}`,
  },
  {
    id: 'mape', name: 'MAPE', group: 'Size of the error', higher: false, ratio: true, format: pct2, days: 'mape',
    formula: `${word('MAPE')}${o('=')}${over(n(100), v('n'))}${sum(v('i'))}${abs(over(miss, real))}`,
    label: 'MAPE equals 100 over n times the sum of the absolute error divided by the real price',
    meaning: 'Mean absolute percentage error. Every miss counts as a share of the real price, so a $20 stock and a $600 stock weigh the same.',
    working: (t) => `${whole(t.percent)}% ÷ ${whole(t.prices)}`,
  },
  {
    id: 'smape', name: 'sMAPE', group: 'Size of the error', higher: false, ratio: true, format: pct2,
    formula: `${word('sMAPE')}${o('=')}${over(n(100), v('n'))}${sum(v('i'))}${over(`${n(2)}${abs(miss)}`, `${guess}${o('+')}${real}`)}`,
    label: 'Symmetric MAPE equals 100 over n times the sum of twice the absolute error divided by forecast plus real price',
    meaning: 'Symmetric MAPE. It divides by the middle of forecast and real price, so guessing too high and too low are punished alike.',
    working: (t) => `${whole(t.symmetric)}% ÷ ${whole(t.prices)}`,
  },
  {
    id: 'mae', name: 'MAE', group: 'Size of the error', higher: false, ratio: true, format: cash, days: 'mae',
    formula: `${word('MAE')}${o('=')}${average}${abs(miss)}`,
    label: 'MAE equals one over n times the sum of the absolute errors',
    meaning: 'Mean absolute error: the average miss in dollars. Expensive stocks weigh more here than cheap ones.',
    working: (t) => `$${whole(t.absolute)} ÷ ${whole(t.prices)}`,
  },
  {
    id: 'rmse', name: 'RMSE', group: 'Size of the error', higher: false, ratio: true, format: cash, days: 'rmse',
    formula: `${word('RMSE')}${o('=')}${root(`${average}${sup(brackets(miss), n(2))}`)}`,
    label: 'RMSE equals the square root of the mean squared error',
    meaning: 'Root mean squared error. Squaring makes one large miss count far more than many small ones.',
    working: (t) => `√(${whole(t.squared)} ÷ ${whole(t.prices)})`,
  },
  {
    id: 'mase', name: 'MASE', group: 'Size of the error', higher: false, ratio: true, format: (x) => x.toFixed(3),
    formula: `${word('MASE')}${o('=')}${over(`${sum(v('i'))}${abs(miss)}`, `${sum(v('i'))}${abs(`${sub(v('y'), word('last'))}${o('−')}${real}`)}`)}`,
    label: 'MASE equals the sum of absolute errors divided by the sum of absolute errors of repeating the last price',
    meaning: 'Mean absolute scaled error. It compares the miss with that of simply repeating the last price. Below 1 means the model adds something.',
    working: (t) => `${whole(t.absolute)} ÷ ${whole(t.unchanged)}`,
  },
  {
    id: 'r2', name: 'R²', group: 'Closeness', higher: true, ratio: true, format: (x) => x.toFixed(3),
    formula: `${sup(v('R'), n(2))}${o('=')}${n(1)}${o('−')}${over(`${sum(v('i'))}${sup(brackets(`${real}${o('−')}${guess}`), n(2))}`, `${sum(v('i'))}${sup(brackets(`${real}${o('−')}${mean(v('y'))}`), n(2))}`)}`,
    label: 'R squared equals 1 minus the squared errors divided by the total squared variation',
    meaning: 'Share of the variation in prices that the forecast explains. It is high for every model, because stocks sit at very different price levels.',
    working: (t) => `1 − ${whole(t.squared)} ÷ ${whole(t.variation)}`,
  },
  {
    id: 'within_5', name: 'Within 5%', group: 'Closeness', higher: true, ratio: true, format: pct,
    formula: `${sub(v('A'), n('5%'))}${o('=')}${over(n(100), v('n'))}${sum(v('i'))}${o('[')}${abs(over(miss, real))}${o('≤')}${n('0.05')}${o(']')}`,
    label: 'The share of forecasts whose error is at most 5 percent',
    meaning: 'How many forecast prices landed at most 5% away from the real price.',
    working: (t) => `${whole(t.within_5)} ÷ ${whole(t.prices)}`,
  },
  {
    id: 'within_10', name: 'Within 10%', group: 'Closeness', higher: true, ratio: true, format: pct,
    formula: `${sub(v('A'), n('10%'))}${o('=')}${over(n(100), v('n'))}${sum(v('i'))}${o('[')}${abs(over(miss, real))}${o('≤')}${n('0.10')}${o(']')}`,
    label: 'The share of forecasts whose error is at most 10 percent',
    meaning: 'How many forecast prices landed at most 10% away from the real price.',
    working: (t) => `${whole(t.within_10)} ÷ ${whole(t.prices)}`,
  },
  {
    id: 'direction', name: 'Direction', group: 'Rise or fall', higher: true, ratio: true, format: pct, days: 'direction',
    formula: `${word('Direction')}${o('=')}${over(`${TP}${o('+')}${TN}`, `${TP}${o('+')}${FP}${o('+')}${FN}${o('+')}${TN}`)}`,
    label: 'Correct rises plus correct falls, divided by all calls',
    meaning: 'How often the model was right about whether the price would be higher or lower after 30 trading days.',
    working: (t) => `(${t.true_rise} + ${t.true_fall}) ÷ ${whole(all(t))}`,
  },
  {
    id: 'precision', name: 'Precision', group: 'Rise or fall', higher: true, ratio: true, format: pct,
    formula: `${word('Precision')}${o('=')}${over(TP, `${TP}${o('+')}${FP}`)}`,
    label: 'Correct rises divided by all rises called',
    meaning: 'When the model says “rise”, how often is that right? It shows how far a buy signal can be trusted.',
    working: (t) => `${t.true_rise} ÷ (${t.true_rise} + ${t.false_rise})`,
  },
  {
    id: 'recall', name: 'Recall', group: 'Rise or fall', higher: true, ratio: true, format: pct,
    formula: `${word('Recall')}${o('=')}${over(TP, `${TP}${o('+')}${FN}`)}`,
    label: 'Correct rises divided by all real rises',
    meaning: 'Of all real rises, how many did the model call? A model that always says “rise” scores 100% here, so read it together with specificity.',
    working: (t) => `${t.true_rise} ÷ (${t.true_rise} + ${t.missed_rise})`,
  },
  {
    id: 'specificity', name: 'Specificity', group: 'Rise or fall', higher: true, ratio: true, format: pct,
    formula: `${word('Specificity')}${o('=')}${over(TN, `${TN}${o('+')}${FP}`)}`,
    label: 'Correct falls divided by all real falls',
    meaning: 'Of all real falls, how many did the model call? “No change” never calls a rise, so it scores 100% without any skill.',
    working: (t) => `${t.true_fall} ÷ (${t.true_fall} + ${t.false_rise})`,
  },
  {
    id: 'balanced', name: 'Balanced accuracy', group: 'Rise or fall', higher: true, ratio: true, format: pct,
    formula: `${word('Balanced')}${o('=')}${over(`${word('Recall')}${o('+')}${word('Specificity')}`, n(2))}`,
    label: 'The average of recall and specificity',
    meaning: 'The average of recall and specificity. Always giving the same answer scores exactly 50%, so only real skill lifts it.',
    working: (_, s) => `(${s.recall!.toFixed(1)} + ${s.specificity!.toFixed(1)}) ÷ 2`,
  },
  {
    id: 'f1', name: 'F1 score', group: 'Rise or fall', higher: true, ratio: true, format: pct,
    formula: `${sub(v('F'), n(1))}${o('=')}${over(`${n(2)}${TP}`, `${n(2)}${TP}${o('+')}${FP}${o('+')}${FN}`)}`,
    label: 'Twice the correct rises, divided by twice the correct rises plus false rises plus missed rises',
    meaning: 'Joins precision and recall into one number. It ignores correct falls, so it favours models that say “rise” most of the time.',
    working: (t) => `2 × ${t.true_rise} ÷ (2 × ${t.true_rise} + ${t.false_rise} + ${t.missed_rise})`,
  },
  {
    id: 'mcc', name: 'MCC', group: 'Rise or fall', higher: true, ratio: false, format: (x) => x.toFixed(3).replace('-', '−'),
    formula: `${word('MCC')}${o('=')}${over(
      `${TP}${o('·')}${TN}${o('−')}${FP}${o('·')}${FN}`,
      root(`${brackets(`${TP}${o('+')}${FP}`)}${brackets(`${TP}${o('+')}${FN}`)}${brackets(`${TN}${o('+')}${FP}`)}${brackets(`${TN}${o('+')}${FN}`)}`)
    )}`,
    label: 'Matthews correlation coefficient',
    meaning: 'Matthews correlation: the fairest single score for rise or fall, as it uses all four counts. 1 is perfect, 0 is a coin toss.',
    working: (t) => `(${t.true_rise} × ${t.true_fall} − ${t.false_rise} × ${t.missed_rise}) ÷ √…`,
  },
]

/** How much better the hybrid model is, in percent. Below zero, the other one is better. */
export const lead = (hybrid: number, other: number, higher: boolean) =>
  higher ? (hybrid / other - 1) * 100 : (1 - hybrid / other) * 100

export const byId = (models: Scored[], id: TestedId) => models.find((m) => m.id === id)!

/** The same as a phrase, for average errors: "1.1% lower than its own". */
export const compareErrors = (hybrid: number, other: number) => {
  const size = Math.abs(lead(hybrid, other, false)).toFixed(1)
  return Number(size) === 0 ? 'the same' : `${size}% ${hybrid < other ? 'lower' : 'higher'}`
}

/** 0 for the best model. Models without the score come last. */
export function place(models: Scored[], metric: Metric, id: TestedId) {
  const own = byId(models, id).scores[metric.id]
  if (own == null) return models.length - 1
  return models.filter((m) => {
    const value = m.scores[metric.id]
    return value != null && (metric.higher ? value > own : value < own)
  }).length
}

export type Margin = {
  id: TestedId
  error: number
  /** How far the hybrid model's average error is below this one, in percentage points and in percent. */
  points: number
  lead: number
  low: number
  high: number
  certain: number
  /** Stocks and single forecasts on which the hybrid model is the closer of the two. */
  stocks: number
  closer: number
  /** The same lead on forecast day 30 and in the worst tenth of the forecasts. */
  late: number
  worst: number
}

/** The hybrid model against each other method, the widest lead first. */
export function margins(scope: Scope, stocks: Analysis['stocks']): Margin[] {
  const hybrid = byId(scope.models, 'hybrid')
  const each = Object.values(stocks)
  return RIVALS.map((id) => {
    const other = byId(scope.models, id)
    const luck = scope.luck.find((l) => l.id === id)!
    return {
      id,
      error: other.scores.mape!,
      points: other.scores.mape! - hybrid.scores.mape!,
      lead: luck.lead,
      low: luck.low,
      high: luck.high,
      certain: luck.ahead_percent,
      stocks: each.filter((s) => s.hybrid < s[id]).length,
      closer: scope.closer_percent[id],
      late: lead(hybrid.days.mape[29], other.days.mape[29], false),
      worst: lead(hybrid.spread.p90_size, other.spread.p90_size, false),
    }
  }).sort((a, b) => b.lead - a.lead)
}
