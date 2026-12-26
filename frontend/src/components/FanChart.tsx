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
import { axisMoney, money, percent, shortDate } from '@/lib/format'

type Point = {
  day: number
  date?: string
  close?: number
  expected?: number
  high?: number
  low?: number
  upper?: [number, number]
  lower?: [number, number]
}

function toPoints(p: Prediction, historyDays: number): Point[] {
  const closes = p.recent_prices.slice(-historyDays)
  const dates = p.recent_dates?.slice(-historyDays)
  const points: Point[] = closes.map((close, i) => ({ day: i - closes.length + 1, date: dates?.[i], close }))
  const now = p.current_price
  // Both paths open from the last known close.
  Object.assign(points[points.length - 1], { expected: now, high: now, low: now, upper: [now, now], lower: [now, now] })
  p.quantiles.q50.forEach((expected, i) => {
    const [low, high] = [p.quantiles.q10[i], p.quantiles.q90[i]]
    points.push({
      day: i + 1,
      date: p.forecast_dates?.[i],
      expected,
      high,
      low,
      upper: [Math.max(now, low), Math.max(now, high)],
      lower: [Math.min(now, low), Math.min(now, high)],
    })
  })
  return points
}

function PointTooltip({ point, prediction }: { point?: Point; prediction: Prediction }) {
  if (!point) return null
  const { currency, current_price: now } = prediction
  const rows: [string, number, string][] =
    point.day <= 0
      ? [['Close', point.close!, 'var(--ink)']]
      : [
          ['If it rises', point.high!, 'var(--up)'],
          ['Expected', point.expected!, 'var(--ink)'],
          ['If it falls', point.low!, 'var(--down)'],
        ]
  return (
    <div className="rounded-lg border bg-surface px-3 py-2 text-sm shadow-lg">
      <p className="mb-1 text-muted">
        {point.day === 0 ? 'Last close' : point.day > 0 ? `Day ${point.day}` : `${-point.day} days before`}
        {point.date && `, ${shortDate(point.date)}`}
      </p>
      {rows.map(([label, value, color]) => (
        <p key={label} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: color }} aria-hidden />
          <span className="mr-4 text-muted">{label}</span>
          <span className="ml-auto font-medium tabular-nums">
            {money(value, currency)}
            {point.day > 0 && ` (${percent((value / now - 1) * 100)})`}
          </span>
        </p>
      ))}
    </div>
  )
}

type Props = { prediction: Prediction; historyDays?: number; compact?: boolean }

export function FanChart({ prediction, historyDays = 60, compact = false }: Props) {
  const points = toPoints(prediction, historyDays)
  const { currency, days_ahead: days, ticker, quantiles, current_price: now, outlook } = prediction
  const first = points[0].day
  const ticks = compact ? [first, 0, days] : [first, Math.round(first / 2), 0, ...(days >= 5 ? [days] : [])]
  const byDay = new Map(points.map((point) => [point.day, point]))
  const tickLabel = (day: number) => {
    const date = byDay.get(day)?.date
    if (date) return shortDate(date)
    return day === 0 ? 'Last close' : day > 0 ? `+${day}d` : `−${-day}d`
  }
  const end = (values: number[]) => values[days - 1]
  const expectedColor = { up: 'var(--up)', down: 'var(--down)', unclear: 'var(--muted)' }[outlook.direction]
  const change = (value: number) => percent((value / now - 1) * 100)
  const still = { dot: false, isAnimationActive: false }
  const dotted = { ...still, strokeWidth: 2.5, strokeDasharray: '1 6', strokeLinecap: 'round' as const }

  // The percentage at the end of each path; nudged apart when the paths end close together.
  const endLabel = (value: number, color: string, shift: number) =>
    function EndLabel(props: { index?: number; x?: number | string; y?: number | string }) {
      if (compact || props.index !== points.length - 1) return <g />
      return (
        <text x={Number(props.x) + 8} y={Number(props.y) + 4 + shift} fill={color} fontSize={13} fontWeight={600}>
          {change(value)}
        </text>
      )
    }

  return (
    <div
      role="img"
      aria-label={`${ticker}: last close ${money(now, currency)}. By day ${days}, ${change(end(quantiles.q90))} if it rises, ${change(end(quantiles.q50))} expected, ${change(end(quantiles.q10))} if it falls.`}
      className={compact ? 'h-44' : 'h-[clamp(300px,46vh,460px)]'}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={points} margin={{ top: 12, right: compact ? 12 : 64, bottom: 0, left: 0 }}>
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
            width={compact ? 52 : 56}
          />
          <Tooltip
            cursor={{ stroke: 'var(--muted)', strokeWidth: 1 }}
            content={({ active, payload }) =>
              active ? <PointTooltip point={payload?.[0]?.payload} prediction={prediction} /> : null
            }
          />
          <Area dataKey="upper" stroke="none" fill="var(--up)" fillOpacity={0.14} isAnimationActive={false} activeDot={false} />
          <Area dataKey="lower" stroke="none" fill="var(--down)" fillOpacity={0.14} isAnimationActive={false} activeDot={false} />
          <ReferenceLine y={now} stroke="var(--muted)" strokeOpacity={0.6} />
          <Line dataKey="close" stroke="var(--ink)" strokeWidth={2} {...still} />
          <Line dataKey="high" stroke="var(--up)" {...dotted} label={endLabel(end(quantiles.q90), 'var(--up)', -6)} />
          <Line dataKey="low" stroke="var(--down)" {...dotted} label={endLabel(end(quantiles.q10), 'var(--down)', 6)} />
          <Line dataKey="expected" stroke={expectedColor} strokeWidth={2} {...still} label={endLabel(end(quantiles.q50), 'var(--ink)', 0)} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
