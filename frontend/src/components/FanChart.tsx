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
  usePlotArea,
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

/** Round axis values that enclose every price on the chart. */
function priceTicks(points: Point[], steps: number): number[] {
  const prices = points.flatMap((p) => [p.close, p.low, p.high].filter((v) => v != null))
  const [low, high] = [Math.min(...prices), Math.max(...prices)]
  const rough = (high - low) / steps || 1
  const size = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((n) => n * size).find((n) => n >= rough)!
  const from = Math.floor(low / step)
  return Array.from({ length: Math.ceil(high / step) - from + 1 }, (_, i) => (from + i) * step)
}

type LabelProps = { prediction: Prediction; firstDay: number; low: number; high: number }

/** Today's price on the line, and the three forecast prices where their paths end. */
function PriceLabels({ prediction, firstDay, low, high }: LabelProps) {
  const area = usePlotArea()
  if (!area) return null
  const { currency, current_price: now, quantiles, days_ahead: days } = prediction
  const y = (price: number) => area.y + ((high - price) / (high - low)) * area.height
  const right = area.x + area.width
  const today = area.x + (-firstDay / (days - firstDay)) * area.width

  const ends = [
    { name: 'Rise (Q90)', price: quantiles.q90[days - 1], color: 'var(--up)' },
    { name: 'Expected (Q50)', price: quantiles.q50[days - 1], color: 'var(--ink)' },
    { name: 'Fall (Q10)', price: quantiles.q10[days - 1], color: 'var(--down)' },
  ]
  // Keep the three labels apart and inside the plot when the paths end close together.
  const gap = 50
  const middle = Math.min(Math.max(y(ends[1].price), area.y + gap + 18), area.y + area.height - gap - 30)
  const at = [Math.min(y(ends[0].price), middle - gap), middle, Math.max(y(ends[2].price), middle + gap)]
  at[0] = Math.max(at[0], area.y + 14)
  at[2] = Math.min(at[2], area.y + area.height - 24)

  return (
    <g className="tabular-nums" aria-hidden>
      <circle cx={today} cy={y(now)} r={4.5} fill="var(--ink)" stroke="var(--surface)" strokeWidth={2} />
      <g fontSize={12} textAnchor="middle">
        <text x={today} y={area.y - 30} fill="var(--muted)">
          Current price
        </text>
        <text x={today} y={area.y - 12} fill="var(--ink)" fontSize={15} fontWeight={600}>
          {money(now, currency)}
        </text>
      </g>
      <line x1={today} x2={today} y1={area.y - 5} y2={y(now) - 6} stroke="var(--muted)" strokeOpacity={0.5} />
      {ends.map(({ name, price, color }, i) => (
        <g key={name} fill={color} fontSize={12}>
          <text x={right + 10} y={at[i] - 10}>
            {name}
          </text>
          <text x={right + 10} y={at[i] + 7} fontSize={15} fontWeight={600}>
            {percent((price / now - 1) * 100)}
          </text>
          <text x={right + 10} y={at[i] + 22}>
            {money(price, currency)}
          </text>
        </g>
      ))}
    </g>
  )
}

type Props = { prediction: Prediction; historyDays?: number; compact?: boolean }

/** 63 trading days of history are three months. */
export function FanChart({ prediction, historyDays = 63, compact = false }: Props) {
  const points = toPoints(prediction, historyDays)
  const { currency, days_ahead: days, ticker, quantiles, current_price: now, outlook } = prediction
  const first = points[0].day
  const prices = priceTicks(points, compact ? 3 : 5)
  const ticks = compact ? [first, 0, days] : [first, -42, -21, 0, ...(days >= 14 ? [days] : [])]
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

  return (
    <div
      role="img"
      aria-label={`${ticker}: last close ${money(now, currency)}. By day ${days}, ${change(end(quantiles.q90))} if it rises, ${change(end(quantiles.q50))} expected, ${change(end(quantiles.q10))} if it falls.`}
      className={compact ? 'h-44' : 'h-[clamp(340px,54vh,520px)]'}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={points} margin={{ top: compact ? 12 : 48, right: compact ? 12 : 100, bottom: 0, left: 0 }}>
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
            domain={[prices[0], prices[prices.length - 1]]}
            ticks={prices}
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
          <Line dataKey="high" stroke="var(--up)" {...dotted} />
          <Line dataKey="low" stroke="var(--down)" {...dotted} />
          <Line dataKey="expected" stroke={expectedColor} strokeWidth={2} {...still} />
          {!compact && <PriceLabels prediction={prediction} firstDay={first} low={prices[0]} high={prices[prices.length - 1]} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
