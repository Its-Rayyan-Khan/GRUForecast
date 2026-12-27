import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { LegendKey } from '@/components/shared'
import { TipBox, TipRow } from '@/components/analysis/parts'
import { AXIS } from '@/lib/chart'

export type Series = { key: string; name: string; color: string; values: number[]; dotted?: boolean; strong?: boolean }

type Props = {
  label: string
  series: Series[]
  x: (string | number)[]
  ticks?: (string | number)[]
  xText: (value: string | number) => string
  axisText?: (value: string | number) => string
  yText: (value: number) => string
  tickText?: (value: number) => string
  domain?: [number | 'auto', number | 'auto']
  reference?: { value: number; label?: string }
  /** Marks one place on the x axis. */
  mark?: { at: string | number; label: string }
  className?: string
}

/** The line chart used across the Analysis page, with a legend and one tooltip for all lines. */
export function Lines({ label, series, x, ticks, xText, axisText = xText, yText, tickText = yText, domain, reference, mark, className = 'h-72' }: Props) {
  const rows = x.map((at, i) => ({ at, ...Object.fromEntries(series.map((s) => [s.key, s.values[i]])) }))
  return (
    <div>
      {series.length > 1 && (
        <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
          {series.map((s) => (
            <LegendKey key={s.key} color={s.color} dotted={s.dotted}>
              {s.name}
            </LegendKey>
          ))}
        </div>
      )}
      <div className={className} role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 20, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="at" ticks={ticks} tickFormatter={axisText} {...AXIS} axisLine={{ stroke: 'var(--line)' }} tickMargin={8} minTickGap={24} />
            <YAxis domain={domain ?? ['auto', 'auto']} tickFormatter={tickText} {...AXIS} axisLine={false} width={52} />
            <Tooltip
              cursor={{ stroke: 'var(--muted)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                const row = active ? (payload?.[0]?.payload as Record<string, number> | undefined) : undefined
                return row ? (
                  <TipBox title={xText(row.at)}>
                    {series.map((s) => (
                      <TipRow key={s.key} color={s.color} name={s.name} value={yText(row[s.key])} />
                    ))}
                  </TipBox>
                ) : null
              }}
            />
            {reference && (
              <ReferenceLine
                y={reference.value}
                stroke="var(--muted)"
                strokeOpacity={0.7}
                label={reference.label ? { value: reference.label, position: 'insideTopRight', fill: 'var(--muted)', fontSize: 12 } : undefined}
              />
            )}
            {mark && (
              <ReferenceLine
                x={mark.at}
                stroke="var(--muted)"
                strokeDasharray="3 4"
                label={{ value: mark.label, position: 'insideTopLeft', fill: 'var(--muted)', fontSize: 12 }}
              />
            )}
            {[...series].reverse().map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                stroke={s.color}
                strokeWidth={s.strong ? 3 : 1.75}
                strokeDasharray={s.dotted ? '1 6' : undefined}
                strokeLinecap="round"
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
