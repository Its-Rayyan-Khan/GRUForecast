import type { ReactNode } from 'react'
import { Check, Minus } from 'lucide-react'

import { Lines } from '@/components/analysis/Lines'
import { ErrorNote } from '@/components/shared'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { byId, compareErrors, lead, TESTED, TESTED_IDS, type Analysis, type Scope, type ScoreId } from '@/lib/analysis'
import { getAnalysis, type ModelId, type ModelStats, type TestedModel } from '@/lib/api'
import { shortDate } from '@/lib/format'
import { MODELS } from '@/lib/models'
import { useLoad } from '@/lib/useLoad'

const color = (id: TestedModel['id']) => (id === 'naive' ? 'var(--muted)' : MODELS[id].color)

export function WhyView({ stats }: { stats: ModelStats | null }) {
  const { data: analysis, error } = useLoad(getAnalysis, 'analysis')
  if (error) return <ErrorNote>{error}</ErrorNote>
  if (!stats || !analysis) return <Skeleton className="h-[640px]" />
  const { backtest } = stats
  const { models, interval, direction } = backtest
  const { all } = analysis.scopes
  const networks = models.filter((m) => m.parameters).sort((a, b) => a.parameters! - b.parameters!)
  const largest = networks[networks.length - 1].parameters!
  const score = (id: ScoreId) => (m: TestedModel) => byId(all.models, m.id).scores[id]
  const trade = (key: 'sharpe' | 'drawdown_percent') => (m: TestedModel) =>
    all.trading.strategies.find((s) => s.id === m.id)?.[key] ?? null

  return (
    <div className="space-y-5">
      <ErrorGaps models={models} scope={all} period={analysis.period} />

      <Design />

      <Horizon models={models} />

      <RiseCalls scope={all} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="It does more with less" note="Trained weights in each neural network. Fewer means a smaller, lighter model.">
          <ul className="space-y-4">
            {networks.map((m) => (
              <li key={m.id}>
                <span className="flex justify-between gap-3">
                  {m.name}
                  <span className="font-semibold tabular-nums">{m.parameters!.toLocaleString('en-US')}</span>
                </span>
                <span className="mt-1.5 block h-3 rounded-full bg-raised">
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${(m.parameters! / largest) * 100}%`, background: color(m.id) }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="It is the only one that shows the risk" note="The others draw one line. The hybrid model also says how far the price could rise or fall.">
          <div className="flex flex-wrap items-center gap-6">
            <p className="text-6xl font-semibold tracking-tight tabular-nums">
              {Math.round(interval.calibrated_coverage_percent)}%
            </p>
            <p className="max-w-[34ch] flex-1 basis-48 text-muted">
              of the time, the real price ended up inside the range it gave. The goal was 80%.
            </p>
          </div>
          <div className="mt-6 grid grid-cols-20 gap-1.5" aria-hidden>
            {Array.from({ length: 100 }, (_, i) => (
              <span
                key={i}
                className={`aspect-square rounded-full ${i < Math.round(interval.calibrated_coverage_percent) ? 'bg-series' : 'bg-raised'}`}
              />
            ))}
          </div>
        </Card>
      </div>

      <StockGrid stocks={analysis.stocks} />

      <Card title="Scoreboard" note={`Results on all ${all.stocks} stocks, including the tests that the hybrid model does not win.`}>
        <ul className="divide-y">
          <Score test="Rise calls that came true" models={models} value={score('precision')} unit="%" higher />
          <Score test="Rises and falls found, balanced" models={models} value={score('balanced')} unit="%" higher />
          <Score test="Smallest setback in the trading test" models={models} value={trade('drawdown_percent')} unit="%" higher />
          <Score test="Return for the risk taken (Sharpe)" models={models} value={trade('sharpe')} higher />
          <Score
            test="Rise or fall called right"
            models={models}
            value={(m) => m.direction_percent}
            unit="%"
            higher
            extra={`Always saying “rise” scores ${direction.rose_percent}%.`}
          />
          <Score test="Average error over all 30 days" models={models} value={(m) => m.mape} unit="%" />
          <Score test="Average error after 30 days" models={models} value={(m) => m.horizons[29]} unit="%" />
          <Score test="Smallest neural network" models={models} value={(m) => m.parameters} />
        </ul>
        <p className="mt-5 max-w-[80ch] text-sm text-muted">
          The gaps are small, and the test periods overlap, so another year could rank the models differently. All models
          learned from prices up to June 2025, but the hybrid model saw all {all.stocks} stocks and mirrored copies of
          their prices, the GRU, LSTM and KNN 51 stocks. Part of the differences may come from that and not from its design.
        </p>
      </Card>
    </div>
  )
}

/** How often a rise call came true, against always saying "rise". */
function RiseCalls({ scope }: { scope: Scope }) {
  const value = (id: TestedModel['id']) => byId(scope.models, id).scores.precision!
  const ranked = [...IDS].sort((a, b) => value(b) - value(a))
  const hybrid = value('hybrid')
  const rows = [
    ...ranked.map((id) => ({ id, name: MODELS[id].name, value: value(id), color: MODELS[id].color })),
    { id: 'always', name: 'Always saying “rise”', value: scope.rose_percent, color: 'var(--muted)' },
  ]
  const clear = ranked[0] === 'hybrid' && hybrid - value(ranked[1]) >= 1
  return (
    <Card
      title={clear ? 'Its rise calls are the most reliable' : 'How reliable are its rise calls?'}
      note={`When the hybrid model says that a price will be higher after 30 days, it is right ${hybrid.toFixed(1)}% of the time.`}
    >
      <ul className="space-y-4">
        {rows.map((r) => (
          <li key={r.id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[180px_minmax(0,1fr)_60px] ${r.id === 'hybrid' ? 'font-semibold' : ''}`}>
            <span>{r.name}</span>
            <span className="order-last col-span-2 h-3 rounded-full bg-raised sm:order-none sm:col-span-1">
              <span className="block h-full rounded-full" style={{ width: `${r.value}%`, background: r.color }} />
            </span>
            <span className="text-right tabular-nums">{r.value.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Average error against each other method: blue to the right is better, orange to the left is worse. */
function ErrorGaps({ models, scope, period }: { models: TestedModel[]; scope: Scope; period: [string, string] }) {
  const hybrid = models.find((m) => m.id === 'hybrid')!
  const rows = models
    .filter((m) => m.id !== 'hybrid')
    .map((m) => ({ ...m, gain: lead(hybrid.mape, m.mape, false) }))
    .sort((a, b) => b.gain - a.gain)
  const widest = Math.max(...rows.map((m) => Math.abs(m.gain)))
  const errors = models.map((m) => m.mape)
  const first = hybrid.mape === Math.min(...errors)
  return (
    <Card>
      <h1 className="max-w-[24ch] text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        {first
          ? `Across all ${scope.stocks} stocks, it has the lowest average error`
          : `How close does it get across all ${scope.stocks} stocks?`}
      </h1>
      <p className="mt-3 max-w-[70ch] text-muted">
        The hybrid model misses the real price by {hybrid.mape.toFixed(2)}% on average, over{' '}
        {scope.forecasts.toLocaleString('en-US')} forecasts from {shortDate(period[0])} to {shortDate(period[1])} on prices
        no model had seen. The race is close: all {models.length} methods are within{' '}
        {(Math.max(...errors) - Math.min(...errors)).toFixed(1)} points. Bars to the right show how much lower its error is
        than the other method’s{rows.some((m) => m.gain < 0) && ', bars to the left how much higher'}.
      </p>
      <ul className="mt-8 space-y-4">
        {rows.map((m) => {
          const size = (Math.abs(m.gain) / widest) * 50
          return (
            <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[180px_minmax(0,1fr)_120px]">
              <span>
                vs {m.name}
                <span className="block text-sm text-muted">missed by {m.mape.toFixed(2)}%</span>
              </span>
              <span className="relative order-last col-span-2 h-3 rounded-full bg-raised sm:order-none sm:col-span-1">
                <span
                  className={`absolute inset-y-0 ${m.gain >= 0 ? 'rounded-r-full bg-series' : 'rounded-l-full bg-series-alt'}`}
                  style={{ left: `${m.gain >= 0 ? 50 : 50 - size}%`, width: `${size}%` }}
                />
                <span className="absolute -inset-y-1 left-1/2 w-px bg-muted" />
              </span>
              <span className="text-right font-semibold whitespace-nowrap tabular-nums">{compareErrors(hybrid.mape, m.mape)}</span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

const PARTS = [
  {
    title: '1. Memory',
    text: 'A GRU layer reads the 100 past prices in order. At each day it decides what to keep and what to forget, so it carries the trend forward without storing every small move.',
  },
  {
    title: '2. Attention',
    text: 'Four attention heads then compare every day with every other day, so old days are not faded out. After training they share their attention almost evenly, which gives the model a view of the whole period.',
  },
  {
    title: '3. A range, not a guess',
    text: 'A second GRU layer sums this up, and the last layer writes a low, expected and high price for all 30 days in one step. No forecast is fed back in, so mistakes do not pile up.',
  },
]

const ABILITIES: { name: string; has: ModelId[] }[] = [
  { name: 'Learns patterns from many stocks', has: ['hybrid', 'gru', 'lstm', 'knn'] },
  { name: 'Remembers the order of events', has: ['hybrid', 'gru', 'lstm', 'arima'] },
  { name: 'Forecasts all 30 days in one step', has: ['hybrid', 'gru', 'knn'] },
  { name: 'Weighs any past day directly (attention)', has: ['hybrid'] },
  { name: 'Shows a range of outcomes here', has: ['hybrid'] },
]
const IDS = Object.keys(MODELS) as ModelId[]

function Design() {
  return (
    <Card
      title="What makes it different"
      note="It adds attention and a price range to the memory that the GRU and LSTM already have."
    >
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-3">
        {PARTS.map((part) => (
          <div key={part.title} className="border-t-2 border-series pt-4">
            <h3 className="font-semibold">{part.title}</h3>
            <p className="mt-1.5 text-muted">{part.text}</p>
          </div>
        ))}
      </div>
      <div className="mt-8 overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <caption className="sr-only">What each model can do</caption>
          <thead className="text-muted">
            <tr>
              <th scope="col" className="py-2 pr-3 text-left font-medium">
                Ability
              </th>
              {IDS.map((id) => (
                <th key={id} scope="col" className={`px-2 py-2 font-medium ${id === 'hybrid' ? 'text-ink' : ''}`}>
                  {MODELS[id].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ABILITIES.map(({ name, has }) => (
              <tr key={name} className="border-t">
                <th scope="row" className="py-3 pr-3 text-left font-normal">
                  {name}
                </th>
                {IDS.map((id) => (
                  <td key={id} className={`px-2 ${id === 'hybrid' ? 'bg-series/10' : ''}`}>
                    {has.includes(id) ? (
                      <Check className="mx-auto size-4 text-series" aria-label="Yes" />
                    ) : (
                      <Minus className="mx-auto size-4 text-muted opacity-60" aria-label="No" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

/** Error of every model minus that of repeating the last price, because the errors themselves nearly overlap. */
function Horizon({ models }: { models: TestedModel[] }) {
  const at = (id: TestedModel['id']) => models.find((m) => m.id === id)!.horizons
  const gap = (id: ModelId) => at(id).map((error, i) => error - at('naive')[i])
  const hybrid = at('hybrid')
  const learners = (['gru', 'lstm', 'knn'] as const).map(at)
  const days = hybrid.map((_, i) => i)
  const from = days.findIndex((i) => days.slice(i).every((k) => learners.every((errors) => hybrid[k] < errors[k])))
  const [first, last] = [gap('hybrid')[0], gap('hybrid')[29]]
  const signedPoints = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)}`
  const title = last < first ? 'It gets stronger the further ahead it looks' : 'Error by forecast day'
  return (
    <Card
      title={title}
      note="Average error of each model minus the error of repeating the last price, in percentage points, for each forecast day. Lower is better."
    >
      <Lines
        label={`${title}. After 30 days: ${IDS.map((id) => `${MODELS[id].name} ${signedPoints(gap(id)[29])}`).join(', ')} points.`}
        x={days.map((i) => i + 1)}
        ticks={[1, 5, 10, 15, 20, 25, 30]}
        xText={(day) => `Day ${day}`}
        yText={signedPoints}
        tickText={(value) => signedPoints(value).replace(/0$/, '')}
        reference={{ value: 0 }}
        className="h-[clamp(260px,40vh,380px)]"
        series={IDS.map((id) => ({ key: id, ...MODELS[id], values: gap(id), strong: id === 'hybrid' }))}
      />
      <p className="mt-4 max-w-[90ch] text-muted">
        Compared with repeating the last price, the hybrid model’s error is {signedPoints(first)} points on day 1 and{' '}
        {signedPoints(last)} points after 30 days.{' '}
        {from >= 0 && `${from ? `From day ${from + 1} on` : 'On every day'} it is closer than the GRU, LSTM and KNN.`}
      </p>
    </Card>
  )
}

function StockGrid({ stocks }: { stocks: Analysis['stocks'] }) {
  const tickers = Object.keys(stocks)
  const best = (stock: string) => Math.min(...Object.values(stocks[stock]))
  const wins = TESTED_IDS.map((id) => ({ id, count: tickers.filter((s) => stocks[s][id] === best(s)).length })).sort(
    (a, b) => b.count - a.count
  )
  const own = wins.find((w) => w.id === 'hybrid')!.count
  return (
    <Card
      title={`Stock by stock: the hybrid model is the closest on ${own} of ${tickers.length}${wins[0].id === 'hybrid' && wins[1].count < own ? ', more than any other' : ''}`}
      note="On how many stocks each method has the smallest average error. The table below shows every stock."
    >
      <ul className="grid gap-x-10 gap-y-3 md:grid-cols-2">
        {wins.map((w) => (
          <li key={w.id} className={`text-sm ${w.id === 'hybrid' ? 'font-semibold' : ''}`}>
            <span className="flex justify-between gap-3">
              {TESTED[w.id].name}
              <span className="tabular-nums">{w.count}</span>
            </span>
            <span className="mt-1.5 block h-3 rounded-full bg-raised">
              <span className="block h-full rounded-full" style={{ width: `${(w.count / wins[0].count) * 100}%`, background: TESTED[w.id].color }} />
            </span>
          </li>
        ))}
      </ul>
      <div className="scroll-slim mt-7 max-h-[420px] overflow-auto pr-3 sm:pr-5" tabIndex={0} role="region" aria-label="Average error of every stock">
        <table className="w-full min-w-[620px] table-fixed text-sm tabular-nums">
          <caption className="sr-only">Average error per stock and model. The smallest in each row is highlighted.</caption>
          <thead className="sticky top-0 z-[1] bg-surface text-muted">
            <tr>
              <th scope="col" className="w-20 border-b py-2 text-left font-medium">
                Stock
              </th>
              {TESTED_IDS.map((id) => (
                <th key={id} scope="col" className={`border-b py-2 pr-2 text-right font-medium ${id === 'hybrid' ? 'w-40 text-ink' : ''}`}>
                  {TESTED[id].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tickers.map((stock) => (
              <tr key={stock} className="border-b last:border-0">
                <th scope="row" className="py-1.5 text-left font-medium">
                  {stock}
                </th>
                {TESTED_IDS.map((id) => {
                  const value = stocks[stock][id]
                  return (
                    <td key={id} className="py-1 text-right">
                      <span className={`inline-block rounded-lg px-2 py-1 ${value === best(stock) ? 'bg-series/25 font-semibold' : 'text-muted'}`}>
                        {value.toFixed(1)}%
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

type ScoreProps = {
  test: string
  models: TestedModel[]
  value: (m: TestedModel) => number | null
  unit?: string
  higher?: boolean
  extra?: ReactNode
}

function Score({ test, models, value, unit = '', higher, extra }: ScoreProps) {
  const ranked = models
    .filter((m) => value(m) != null)
    .sort((a, b) => (higher ? value(b)! - value(a)! : value(a)! - value(b)!))
  const show = (m: TestedModel) => `${value(m)!.toLocaleString('en-US', { maximumFractionDigits: 2 }).replace('-', '−')}${unit}`
  const winner = ranked[0]
  const place = ranked.findIndex((m) => m.id === 'hybrid') + 1
  return (
    <li className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-3">
      <span className="font-medium">{test}</span>
      <span className="flex items-center gap-2">
        <span className="size-2.5 rounded-full" style={{ background: color(winner.id) }} aria-hidden />
        {winner.name}, {show(winner)}
      </span>
      <span className="text-sm text-muted">
        {place === 1 ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-up">
            <Check className="size-4" aria-hidden /> Hybrid wins
          </span>
        ) : (
          `Hybrid is number ${place} of ${ranked.length}, ${show(ranked[place - 1])}`
        )}
        {extra && <span className="block">{extra}</span>}
      </span>
    </li>
  )
}
