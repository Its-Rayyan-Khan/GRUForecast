import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import type { Prediction } from '@/lib/api'
import { axisMoney, money, shortDate } from '@/lib/format'

type Point = { day: number; date?: string; close?: number; q50?: number; band?: [number, number] }

function toPoints(p: Prediction, historyDays: number): Point[] {
  const closes = p.recent_prices.slice(-historyDays)
  const dates = p.recent_dates?.slice(-historyDays)
  const points: Point[] = closes.map((close, i) => ({
    day: i - closes.length + 1,
    date: dates?.[i],
    close,
  }))
  // The fan opens from the last known close.
  Object.assign(points[points.length - 1], { q50: p.current_price, band: [p.current_price, p.current_price] })
  p.quantiles.q50.forEach((q50, i) =>
    points.push({
      day: i + 1,
      date: p.forecast_dates?.[i],
      q50,
      band: [p.quantiles.q10[i], p.quantiles.q90[i]],
    })
  )
  return points
}

const dayName = (day: number) => (day === 0 ? 'Last close' : day > 0 ? `Day ${day}` : `${-day} days before`)

function PointTooltip({ point, currency }: { point?: Point; currency: string }) {
  if (!point) return null
  const rows: [string, number][] =
    point.day <= 0
      ? [['Close', point.close!]]
      : [
          ['Q90', point.band![1]],
          ['Q50 (median)', point.q50!],
          ['Q10', point.band![0]],
        ]
  return (
    <div className="rounded-lg border bg-surface px-3 py-2 text-sm shadow-lg">
      <p className="mb-1 text-muted">
        {dayName(point.day)}
        {point.date && `, ${shortDate(point.date)}`}
      </p>
      {rows.map(([label, value]) => (
        <p key={label} className="flex justify-between gap-6">
          <span className="text-muted">{label}</span>
          <span className="font-medium tabular-nums">{money(value, currency)}</span>
        </p>
      ))}
    </div>
  )
}

type Props = { prediction: Prediction; historyDays?: number; compact?: boolean }

export function FanChart({ prediction, historyDays = 60, compact = false }: Props) {
  const points = toPoints(prediction, historyDays)
  const { currency, days_ahead: days, ticker, quantiles } = prediction
  const first = points[0].day
  const ticks = compact ? [first, 0, days] : [first, Math.round(first / 2), 0, ...(days >= 5 ? [days] : [])]
  const byDay = new Map(points.map((point) => [point.day, point]))
  const tickLabel = (day: number) => {
    const date = byDay.get(day)?.date
    if (date) return shortDate(date)
    return day === 0 ? 'Last close' : day > 0 ? `+${day}d` : `−${-day}d`
  }

  return (
    <div
      role="img"
      aria-label={`${ticker}: last close ${money(prediction.current_price, currency)}. Day ${days} median ${money(quantiles.q50[days - 1], currency)}, 80% interval ${money(quantiles.q10[days - 1], currency)} to ${money(quantiles.q90[days - 1], currency)}.`}
      className={compact ? 'h-44' : 'h-[clamp(260px,42vh,420px)]'}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={points} margin={{ top: 8, right: 24, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis
            dataKey="day"
            type="number"
            domain={[first, days]}
            ticks={ticks}
            tickFormatter={tickLabel}
            interval="preserveStartEnd"
            tick={{ fill: 'var(--muted)', fontSize: 12 }}
            tickLine={false}
            axisLine={{ stroke: 'var(--line)' }}
            tickMargin={8}
          />
          <YAxis
            domain={['auto', 'auto']}
            tickCount={compact ? 4 : 6}
            tickFormatter={(value: number) => axisMoney(value, currency)}
            tick={{ fill: 'var(--muted)', fontSize: 12 }}
            tickLine={false}
            axisLine={false}
            width={compact ? 52 : 64}
          />
          <Tooltip
            cursor={{ stroke: 'var(--muted)', strokeWidth: 1 }}
            content={({ active, payload }) =>
              active ? <PointTooltip point={payload?.[0]?.payload} currency={currency} /> : null
            }
          />
          {!compact && <ReferenceLine x={0} stroke="var(--line)" />}
          <Area dataKey="band" stroke="none" fill="var(--series)" fillOpacity={0.2} isAnimationActive={false} activeDot={false} />
          <Line dataKey="close" stroke="var(--ink)" strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line
            dataKey="q50"
            stroke="var(--series)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
