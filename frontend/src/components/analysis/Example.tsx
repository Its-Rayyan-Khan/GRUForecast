import { useState } from 'react'

import { Scroll } from '@/components/Scroll'
import { Lines } from '@/components/analysis/Lines'
import { Dot } from '@/components/analysis/parts'
import { Card } from '@/components/ui/card'
import { TESTED, TESTED_IDS, type Analysis } from '@/lib/analysis'
import { COMPANIES } from '@/lib/companies'
import { money, percent, shortDate } from '@/lib/format'

const STEPS = [
  { title: 'Learn', text: 'The networks and KNN learn only from prices before the test. All stop at 30 June 2025. The hybrid model’s design was chosen on July 2025 to April 2026.' },
  { title: 'Adjust the range', text: 'From 22 January to 30 April 2026 the width of the price range is set. The forecasts themselves do not change.' },
  { title: 'Forecast', text: 'From May 2026, every third trading day, each model gets the same 100 closes of each stock and forecasts the next 30.' },
  { title: 'Score', text: 'When the 30 days have passed, the forecast is compared with the real closes. No forecast is left out.' },
]

const miss = (guess: number[], real: number[]) =>
  (real.reduce((sum, price, i) => sum + Math.abs(guess[i] / price - 1), 0) / real.length) * 100

export function Example({ examples, average }: { examples: Analysis['examples']; average: number }) {
  // Open on the most typical forecast: the one whose error is nearest to the average.
  const gap = (e: Analysis['examples'][number]) => Math.abs(miss(e.expected.hybrid, e.actual) - average)
  const [ticker, setTicker] = useState(() => [...examples].sort((a, b) => gap(a) - gap(b))[0].ticker)
  const { last, actual, expected, start, end } = examples.find((e) => e.ticker === ticker)!
  const real = actual[29]
  const rows = TESTED_IDS.map((id) => {
    const guess = expected[id][29]
    return { id, guess, miss: guess - real, share: Math.abs(guess / real - 1) * 100, average: miss(expected[id], actual) }
  })
  return (
    <Card title="How the test works" note="Every model takes the same exam, with questions from a time that none of them had seen.">
      <ol className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((step, i) => (
          <li key={step.title} className="border-t-2 border-series pt-3">
            <p className="font-semibold">{i + 1}. {step.title}</p>
            <p className="mt-1 text-sm text-muted">{step.text}</p>
          </li>
        ))}
      </ol>
      <h3 className="mt-9 font-semibold">
        One forecast, worked out by hand: {ticker}, {shortDate(start)} to {shortDate(end)}
      </h3>
      <p className="mt-1 mb-3 max-w-[80ch] text-sm text-muted">
        These are the last forecasts of the test. The page opens on the most typical one, where the hybrid model’s error is nearest
        to its average. The last known close was {money(last)}, and after 30 trading days the price was {money(real)}.
      </p>
      <label className="mb-5 flex flex-wrap items-center gap-3 text-sm font-medium">
        Stock
        <select
          value={ticker}
          onChange={(event) => setTicker(event.target.value)}
          className="h-10 max-w-full min-w-0 rounded-lg border bg-page px-3 text-sm text-ink"
        >
          {examples.map((e) => (
            <option key={e.ticker} value={e.ticker}>
              {COMPANIES[e.ticker] ? `${e.ticker}, ${COMPANIES[e.ticker]}` : e.ticker}
            </option>
          ))}
        </select>
        <span className="font-normal text-muted">Any of the {examples.length} stocks</span>
      </label>
      <div className="grid grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Lines
          label={`Forecast paths of every model for ${ticker} against the real price.`}
          x={actual.map((_, i) => i + 1)}
          ticks={[1, 5, 10, 15, 20, 25, 30]}
          xText={(day) => `Day ${day}`}
          yText={(value) => money(value)}
          tickText={(value) => `$${Math.round(value)}`}
          className="h-80"
          series={[
            { key: 'real', name: 'Real price', color: 'var(--ink)', values: actual, strong: true },
            ...TESTED_IDS.map((id) => ({ key: id, name: TESTED[id].name, color: TESTED[id].color, values: expected[id], dotted: id === 'naive', strong: id === 'hybrid' })),
          ]}
        />
        <Scroll label="Error of each model on day 30 of this forecast" className="self-center">
          <table className="w-full min-w-[480px] text-sm tabular-nums">
            <caption className="sr-only">Error of each model on day 30 of this forecast</caption>
            <thead className="text-muted">
              <tr className="border-b">
                {['Model', 'Day 30', 'Miss in $', 'Miss in %', '30 days', 'Direction'].map((head, i) => (
                  <th key={head} scope="col" className={`py-2 font-medium whitespace-nowrap ${i ? 'pl-3 text-right' : 'text-left'}`}>{head}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={`border-b last:border-0 ${r.id === 'hybrid' ? 'font-semibold' : ''}`}>
                  <th scope="row" className="py-2.5 text-left whitespace-nowrap [font-weight:inherit]">
                    <span className="inline-flex items-center gap-2"><Dot id={r.id} />{TESTED[r.id].name}</span>
                  </th>
                  <td className="pl-3 text-right">{money(r.guess)}</td>
                  <td className="pl-3 text-right">{r.miss >= 0 ? '+' : '−'}{Math.abs(r.miss).toFixed(2)}</td>
                  <td className="pl-3 text-right">{r.share.toFixed(2)}%</td>
                  <td className="pl-3 text-right">{r.average.toFixed(1)}%</td>
                  <td className="pl-3 text-right">{r.guess > last === real > last ? 'Right' : 'Wrong'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm text-muted">
            Hybrid on day 30: {rows[0].guess.toFixed(2)} − {real.toFixed(2)} = {percent(rows[0].miss, 2).replace('%', '')} dollars. Without the sign and divided by{' '}
            {real.toFixed(2)}, that is a miss of {rows[0].share.toFixed(2)}%. The column “30 days” averages the misses of all 30 days, and MAPE is the average over all days, dates and stocks.
          </p>
        </Scroll>
      </div>
    </Card>
  )
}
