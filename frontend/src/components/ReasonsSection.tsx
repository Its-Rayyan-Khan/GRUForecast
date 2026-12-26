import type { ReactNode } from 'react'

import { Change, Stat } from '@/components/shared'
import { Skeleton } from '@/components/ui/skeleton'
import { getReasons, type ModelStats, type Prediction, type Reasons } from '@/lib/api'
import { money, percent, plural, shortDate } from '@/lib/format'
import { useLoad } from '@/lib/useLoad'

const VERDICT = {
  up: 'Why the model expects a rise',
  down: 'Why the model expects a fall',
  unclear: 'Why the model sees no clear direction',
}

type Props = { prediction: Prediction; stats: ModelStats | null }

/** What the forecast rests on, measured from the model itself. */
export function ReasonsSection({ prediction: p, stats }: Props) {
  const { data, error } = useLoad(getReasons, p.ticker)
  if (error) return null
  if (!data || data.ticker !== p.ticker) return <Skeleton className="mt-8 h-96" />
  return (
    <section className="mt-8 border-t pt-7">
      <h2 className="text-xl font-semibold tracking-tight">{VERDICT[p.outlook.direction]}</h2>
      <div className="mt-6 grid gap-x-12 gap-y-9 lg:grid-cols-2">
        <Position p={p} reasons={data} stats={stats} />
        <Periods p={p} reasons={data} />
      </div>
      <Details p={p} reasons={data} />
    </section>
  )
}

function Reason({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      {children}
    </div>
  )
}

function Position({ p, reasons, stats }: { p: Prediction; reasons: Reasons; stats: ModelStats | null }) {
  const { low, high, days, position_percent: position } = reasons.range
  const cash = (value: number) => money(value, p.currency)
  const past = stats?.backtest.positions[Math.min(Math.floor(position / 20), 4)]
  const usual = !past ? null : past.called_rise_percent > 75 ? 'up' : past.called_rise_percent < 25 ? 'down' : 'mixed'
  const place =
    position < 20 ? 'near the bottom' : position < 40 ? 'in the lower part' : position <= 60 ? 'near the middle' : position <= 80 ? 'in the upper part' : 'near the top'
  const { direction } = p.outlook

  return (
    <Reason title={`What it saw: a price ${place} of its range`}>
      <div className="mt-5" aria-hidden>
        <div className="relative h-1.5 rounded-full bg-raised">
          <span
            className="absolute top-1/2 size-4 -translate-1/2 rounded-full border-[3px] border-surface bg-ink"
            style={{ left: `${Math.min(Math.max(position, 2), 98)}%` }}
          />
        </div>
        <p className="mt-2.5 flex justify-between text-sm text-muted tabular-nums">
          <span>{cash(low)} low</span>
          <span>{cash(high)} high</span>
        </p>
      </div>
      <p className="mt-4 text-muted">
        At {cash(p.current_price)}, {p.ticker} is {Math.round(position)}% of the way from its low to its high over the last {days} trading days. This is the strongest influence on the model:{' '}
        {usual === 'up' && 'from low in a range, it usually expects a recovery.'}
        {usual === 'down' && 'from high in a range, it usually expects the price to slip back.'}
        {usual === 'mixed' && 'from here it has no strong habit, so smaller signals decide.'}
        {usual === null && 'it leans up from low in a range and down from high in one.'}
        {(usual === 'up' || usual === 'down') && direction !== usual && ' This forecast does not follow that habit.'}
      </p>
      {past && (
        <p className="mt-3 text-muted">
          <span className="font-medium text-ink">How often is that right?</span> We tested {past.forecasts} forecasts that
          started from a similar place. The model expected a rise in {Math.round(past.called_rise_percent)}% of them. The
          price really was higher after 30 days in {Math.round(past.rose_percent)}%.
        </p>
      )}
    </Reason>
  )
}

function Periods({ p, reasons }: { p: Prediction; reasons: Reasons }) {
  const effects = reasons.periods.map((period) => period.effects[p.days_ahead - 1])
  const expected = (p.quantiles.q50[p.days_ahead - 1] / p.current_price - 1) * 100
  const largest = Math.max(...effects.map(Math.abs))
  const main = effects.findIndex((effect) => Math.abs(effect) === largest)
  const when = (period: Reasons['periods'][number], i: number) =>
    period.start && period.end
      ? `${shortDate(period.start)} to ${shortDate(period.end)}`
      : `${(reasons.periods.length - i) * 20} to ${(reasons.periods.length - 1 - i) * 20} days ago`

  return (
    <Reason title="Which months shaped the forecast">
      <p className="mt-1 text-sm text-muted">
        How much each period’s ups and downs move the expected {percent(expected)}, in percentage points
      </p>
      <ul className="mt-4 space-y-3 text-sm">
        {reasons.periods.map((period, i) => {
          const effect = effects[i]
          const width = largest ? (Math.abs(effect) / largest) * 50 : 0
          return (
            <li key={i} className="grid grid-cols-[8.5rem_minmax(0,1fr)_3rem] items-center gap-3">
              <span className={i === main ? 'font-medium' : 'text-muted'}>{when(period, i)}</span>
              <span className="relative h-2.5" aria-hidden>
                <span className="absolute inset-y-[-3px] left-1/2 w-px bg-line" />
                <span
                  className={`absolute inset-y-0 rounded-sm ${effect >= 0 ? 'bg-up' : 'bg-down'}`}
                  style={{ width: `${width}%`, left: effect >= 0 ? '50%' : `${50 - width}%` }}
                />
              </span>
              <span className="text-right tabular-nums">{percent(effect, 2).replace('%', '')}</span>
            </li>
          )
        })}
      </ul>
      <p className="mt-4 text-muted">
        {largest < 0.1
          ? 'No single month matters much here. The forecast comes almost entirely from where the price sits in its range.'
          : `${when(reasons.periods[main], main)} counts most. The price moved ${percent(reasons.periods[main].price_change_percent)} in that time, and its swings ${effects[main] > 0 ? 'lift' : 'lower'} the forecast by ${largest.toFixed(2)} points. The rest comes mainly from where the price sits in its range.`}
      </p>
    </Reason>
  )
}

function Details({ p, reasons }: { p: Prediction; reasons: Reasons }) {
  const { changes, daily_move_percent: daily, largest_move: jump, range } = reasons
  const last = p.days_ahead - 1
  const gain = p.quantiles.q90[last] / p.current_price - 1
  const loss = 1 - p.quantiles.q10[last] / p.current_price
  const cash = (value: number) => money(value, p.currency)
  return (
    <div className="mt-9 border-t pt-7">
      <h2 className="text-xl font-semibold tracking-tight">More detail</h2>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Past week" value={<Change value={changes.week} />} />
        <Stat label="Past month" value={<Change value={changes.month} />} />
        <Stat label="Past 3 months" value={<Change value={changes.quarter} />} />
        <Stat label="Typical daily move" value={`${daily.toFixed(1)}%`} note="up or down" />
        <Stat
          label="Largest one-day move"
          value={<Change value={jump.percent} />}
          note={jump.date ? shortDate(jump.date) : undefined}
        />
        <Stat
          label="Possible gain to loss"
          value={gain > 0 && loss > 0 ? `${(gain / loss).toFixed(1)} to 1` : gain > 0 ? 'Gain only' : 'Loss only'}
          note="high path against low path"
        />
      </dl>
      <div className="mt-6 max-w-[90ch] space-y-3 text-muted">
        <p>
          <span className="font-medium text-ink">Why the range is this wide.</span> After{' '}
          {plural(p.days_ahead, 'trading day')} the model’s range runs from {cash(p.quantiles.q10[last])} to{' '}
          {cash(p.quantiles.q90[last])}. It measures everything against the stock’s own range over the last {range.days} trading days, which
          spans {cash(range.high - range.low)}, so a stock that has swung widely gets a wider forecast.
        </p>
        <p>
          <span className="font-medium text-ink">What it cannot see.</span> The model reads closing prices only. News,
          earnings, interest rates and trading volume are not part of this forecast, and any of them can overturn it.
        </p>
      </div>
    </div>
  )
}
