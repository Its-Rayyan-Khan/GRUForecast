import type { ReactNode } from 'react'
import { Check } from 'lucide-react'

import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { ModelStats, TestedModel } from '@/lib/api'
import { shortDate } from '@/lib/format'
import { MODELS } from '@/lib/models'

const color = (id: TestedModel['id']) => (id === 'naive' ? 'var(--muted)' : MODELS[id].color)

export function WhyView({ stats }: { stats: ModelStats | null }) {
  if (!stats) return <Skeleton className="h-[640px]" />
  const { backtest } = stats
  const { models, interval, direction, period } = backtest
  const hybrid = models.find((m) => m.id === 'hybrid')!
  const others = models.filter((m) => m.id !== 'hybrid').sort((a, b) => b.main_mape - a.main_mape)
  const ahead = others.filter((m) => m.main_mape > hybrid.main_mape)
  const networks = models.filter((m) => m.parameters).sort((a, b) => a.parameters! - b.parameters!)
  const largest = networks[networks.length - 1].parameters!
  const less = (m: TestedModel) => (1 - hybrid.main_mape / m.main_mape) * 100
  const widest = Math.max(...others.map((m) => Math.abs(less(m))))

  return (
    <div className="space-y-5">
      <Card>
        <h1 className="max-w-[24ch] text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
          {ahead.length === others.length
            ? 'Across the 7 main stocks, the hybrid model is the most accurate'
            : `Across the 7 main stocks, the hybrid model beats ${ahead.length} of ${others.length} other methods`}
        </h1>
        <p className="mt-3 max-w-[70ch] text-muted">
          Its forecasts missed the real price by {hybrid.main_mape.toFixed(1)}% on average. The bars show how much
          smaller that error is than each other method’s, tested from {shortDate(period[0])} to {shortDate(period[1])} on
          prices no model had seen.
        </p>
        <ul className="mt-8 space-y-5">
          {others.map((m) => (
            <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-2 sm:grid-cols-[150px_minmax(0,1fr)_150px] sm:items-center">
              <span>
                vs {m.name}
                <span className="block text-sm text-muted">missed by {m.main_mape.toFixed(1)}%</span>
              </span>
              <span className="order-last col-span-2 h-3 rounded-full bg-raised sm:order-none sm:col-span-1">
                <span
                  className="block h-full rounded-full bg-series"
                  style={{ width: `${(Math.max(less(m), 0) / widest) * 100}%` }}
                />
              </span>
              <span className="text-right text-lg font-semibold whitespace-nowrap tabular-nums">
                {Math.abs(less(m)).toFixed(1)}% {less(m) >= 0 ? 'less' : 'more'} error
              </span>
            </li>
          ))}
        </ul>
      </Card>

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

      <StockGrid models={[hybrid, ...models.filter((m) => m.id !== 'hybrid')]} />

      <Card title="Scoreboard" note="The winner in every test we ran, including those the hybrid model does not win.">
        <ul className="divide-y">
          <Score test="Error on the 7 main stocks" models={models} value={(m) => m.main_mape} unit="%" />
          <Score test={`Error on all ${backtest.tickers} stocks`} models={models} value={(m) => m.mape} unit="%" />
          <Score
            test="Rise or fall called right"
            models={models}
            value={(m) => m.direction_percent}
            unit="%"
            higher
            extra={`Always saying “rise” scores ${direction.rose_percent}%.`}
          />
          <Score test="Smallest neural network" models={models} value={(m) => m.parameters} />
        </ul>
        <p className="mt-5 max-w-[80ch] text-sm text-muted">
          The gaps are small, and the test periods overlap, so another year could rank the models differently. The hybrid
          model also learned from more recent prices (to January 2026) than the GRU, LSTM and KNN (to June 2025).
        </p>
      </Card>
    </div>
  )
}

function StockGrid({ models }: { models: TestedModel[] }) {
  const stocks = Object.keys(models[0].main_stocks)
  const best = (stock: string) => Math.min(...models.map((m) => m.main_stocks[stock]))
  const wins = stocks.filter((s) => models[0].main_stocks[s] === best(s)).length
  return (
    <Card
      title={`Stock by stock: the hybrid model is the closest on ${wins} of ${stocks.length}`}
      note="Average error for each stock. The highlighted number is the smallest in its row."
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <caption className="sr-only">Average error per stock and model</caption>
          <thead className="text-muted">
            <tr>
              <th scope="col" className="py-2 pr-3 text-left font-medium">
                Stock
              </th>
              {models.map((m) => (
                <th key={m.id} scope="col" className={`px-2 py-2 text-right font-medium ${m.id === 'hybrid' ? 'text-ink' : ''}`}>
                  {m.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stocks.map((stock) => (
              <tr key={stock} className="border-t">
                <th scope="row" className="py-2 pr-3 text-left font-medium">
                  {stock}
                </th>
                {models.map((m) => {
                  const value = m.main_stocks[stock]
                  return (
                    <td key={m.id} className="py-1.5 pl-2 text-right">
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
  const show = (m: TestedModel) => `${value(m)!.toLocaleString('en-US')}${unit}`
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
