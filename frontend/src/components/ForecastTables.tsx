import type { ReactNode } from 'react'

import { Change } from '@/components/shared'
import type { Prediction } from '@/lib/api'
import { COMPANIES } from '@/lib/companies'
import { money, percent, plural, shortDate } from '@/lib/format'

const MONTHS_3 = 63 // trading days

/** Arrows and figures each keep their own edge, so they line up from row to row. */
const Aligned = ({ value }: { value: number }) => <Change value={value} className="max-sm:[&>svg]:hidden sm:w-[4.75rem] sm:justify-between" />

function Table({ caption, head, children }: { caption: string; head: string[]; children: ReactNode }) {
  return (
    <div className="scroll-slim max-h-[460px] overflow-y-auto pr-3 sm:pr-5">
      <table className="w-full table-fixed text-sm tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 z-[1] bg-surface text-muted">
          <tr>
            {head.map((name, i) => (
              <th
                key={name}
                scope="col"
                className={`border-b py-2.5 font-medium ${i ? 'text-right' : 'w-[22%] text-left max-sm:w-[24%]'}`}
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

const ROW = 'border-b last:border-0'
const CELL = 'py-2.5 text-right'

export function DayTable({ prediction: p }: { prediction: Prediction }) {
  const { q10, q50, q90 } = p.quantiles
  return (
    <Table caption={`Daily forecast for ${p.ticker}`} head={['Day', 'If it falls', 'Expected', 'If it rises']}>
      {q50.map((expected, i) => (
        <tr key={i} className={ROW}>
          <th scope="row" className="py-2.5 text-left font-normal">
            <span className="inline-block w-7 text-muted">{i + 1}</span>
            {p.forecast_dates && <span className="whitespace-nowrap max-sm:block">{shortDate(p.forecast_dates[i])}</span>}
          </th>
          {[q10[i], expected, q90[i]].map((value, k) => (
            <td key={k} className={CELL}>
              <span className="inline-flex flex-col items-end gap-x-4 sm:flex-row">
                <span>{money(value, p.currency)}</span>
                <Aligned value={(value / p.current_price - 1) * 100} />
              </span>
            </td>
          ))}
        </tr>
      ))}
    </Table>
  )
}

export function HistoryTable({ prediction: p }: { prediction: Prediction }) {
  const cash = (value: number) => money(value, p.currency)
  const all = p.recent_prices.map((close, i) => {
    const ago = p.recent_prices.length - 1 - i
    return {
      close,
      before: p.recent_prices[i - 1],
      day: p.recent_dates ? shortDate(p.recent_dates[i]) : ago ? `${plural(ago, 'day')} before` : 'Last close',
    }
  })
  const rows = all.slice(-MONTHS_3)
  const [first, last] = [rows[0], rows[rows.length - 1]]
  const high = rows.reduce((a, b) => (b.close > a.close ? b : a))
  const low = rows.reduce((a, b) => (b.close < a.close ? b : a))
  const total = (last.close / first.close - 1) * 100
  const flat = Number(total.toFixed(1)) === 0
  const facts = [
    { name: '3 months ago', ...first },
    { name: 'Latest close', ...last },
    { name: 'Highest close', ...high },
    { name: 'Lowest close', ...low },
  ]
  return (
    <>
      <div className="mb-4 grid gap-x-10 gap-y-5 rounded-xl bg-raised p-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-center">
        <div>
          <p className="text-sm text-muted">Overall change in 3 months</p>
          <Change value={total} className="mt-1 text-3xl font-semibold tracking-tight" />
          <p className="mt-1 text-sm">
            {COMPANIES[p.ticker] ?? p.ticker}{' '}
            {flat
              ? 'ended where it started'
              : `${total > 0 ? 'gained' : 'lost'} ${cash(Math.abs(last.close - first.close))} a share, or ${percent(total).slice(1)}`}
            .
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          {facts.map((fact) => (
            <div key={fact.name}>
              <dt className="text-sm text-muted">{fact.name}</dt>
              <dd className="mt-0.5 font-semibold tabular-nums">{cash(fact.close)}</dd>
              <dd className="text-sm text-muted">{fact.day}</dd>
            </div>
          ))}
        </dl>
      </div>
      <Table
        caption={`${p.ticker} closing prices over the last 3 months`}
        head={['Trading day', 'Close', 'Daily change', `Since ${first.day}`]}
      >
        {[...rows].reverse().map((row) => (
          <tr key={row.day} className={ROW}>
            <th scope="row" className="py-2.5 text-left font-normal">{row.day}</th>
            <td className={CELL}>{cash(row.close)}</td>
            <td className={CELL}>{row.before ? <Aligned value={(row.close / row.before - 1) * 100} /> : '–'}</td>
            <td className={CELL}>
              <Aligned value={(row.close / first.close - 1) * 100} />
            </td>
          </tr>
        ))}
      </Table>
    </>
  )
}
