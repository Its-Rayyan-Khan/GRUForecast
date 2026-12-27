import { useState } from 'react'
import { CartesianGrid, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'

import { ModelPills, TipBox, TipRow } from '@/components/analysis/parts'
import { Card } from '@/components/ui/card'
import { AXIS } from '@/lib/chart'
import { TESTED, type Analysis, type TestedId } from '@/lib/analysis'

const MAIN = ['NVDA', 'META', 'GOOGL', 'AMZN', 'INTC', 'AMD', 'TSLA']

export function StockMap({ stocks }: { stocks: Analysis['stocks'] }) {
  const [rival, setRival] = useState<TestedId>('gru')
  const points = Object.entries(stocks).map(([ticker, errors]) => ({ ticker, x: errors[rival], y: errors.hybrid }))
  const closer = points.filter((p) => p.y < p.x)
  const wins = [...closer].sort((a, b) => b.x - b.y - (a.x - a.y)).slice(0, 5)
  const other = [...points].sort((a, b) => a.x - a.y - (b.x - b.y))[0]
  const top = Math.ceil(Math.max(...Object.values(stocks).flatMap((s) => Object.values(s))) / 4) * 4
  const ticks = Array.from({ length: top / 4 + 1 }, (_, i) => i * 4)
  const main = points.filter((p) => MAIN.includes(p.ticker))
  const rest = points.filter((p) => !MAIN.includes(p.ticker))
  return (
    <Card
      title={`Stock by stock: closer than the ${TESTED[rival].name === 'No change' ? '“no change” rule' : TESTED[rival].name} on ${closer.length} of ${points.length} stocks`}
      note="Each dot is one stock, placed by the average error of both models. Below the diagonal line the hybrid model is closer. Blue dots are the 7 main stocks."
    >
      <ModelPills value={rival} onChange={setRival} />
      <div className="mt-4 grid grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
        <div className="h-[clamp(320px,52vh,460px)]" role="img" aria-label={`Hybrid error against ${TESTED[rival].name} error for ${points.length} stocks. The hybrid model is closer on ${closer.length}.`}>
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 8, right: 12, bottom: 20, left: 4 }}>
              <CartesianGrid stroke="var(--grid)" />
              <XAxis type="number" dataKey="x" domain={[0, top]} ticks={ticks} tickFormatter={(value: number) => `${value}%`} {...AXIS} axisLine={{ stroke: 'var(--line)' }} label={{ value: `${TESTED[rival].name} error`, position: 'insideBottom', offset: -14, fill: 'var(--muted)', fontSize: 12 }} />
              <YAxis type="number" dataKey="y" domain={[0, top]} ticks={ticks} tickFormatter={(value: number) => `${value}%`} {...AXIS} axisLine={false} width={52} label={{ value: 'Hybrid error', angle: -90, position: 'insideLeft', offset: 8, fill: 'var(--muted)', fontSize: 12 }} />
              <ReferenceLine segment={[{ x: 0, y: 0 }, { x: top, y: top }]} stroke="var(--muted)" strokeOpacity={0.7} />
              <Tooltip
                cursor={false}
                content={({ active, payload }) => {
                  const row = active ? payload?.[0]?.payload : null
                  return row ? (
                    <TipBox title={row.ticker}>
                      <TipRow color="var(--series)" name="Hybrid" value={`${row.y.toFixed(2)}%`} />
                      <TipRow color={TESTED[rival].color} name={TESTED[rival].name} value={`${row.x.toFixed(2)}%`} />
                    </TipBox>
                  ) : null
                }}
              />
              <Scatter data={rest} fill="var(--muted)" fillOpacity={0.55} stroke="var(--surface)" isAnimationActive={false} />
              <Scatter data={main} fill="var(--series)" stroke="var(--surface)" isAnimationActive={false} label={{ dataKey: 'ticker', position: 'bottom', fill: 'var(--ink)', fontSize: 12 }} />
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <div className="self-center">
          <h3 className="text-sm font-medium">Largest gains against {TESTED[rival].name}</h3>
          <ul className="mt-3 divide-y text-sm">
            {wins.map((p) => (
              <li key={p.ticker} className="flex items-baseline justify-between gap-3 py-2.5 tabular-nums">
                <span className="font-medium">{p.ticker}</span>
                <span className="text-muted">
                  {p.x.toFixed(1)}% → <span className="font-semibold text-ink">{p.y.toFixed(1)}%</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-sm text-muted">
            On the other {points.length - closer.length} stocks the hybrid model is behind, most on {other.ticker}: {other.x.toFixed(1)}% against{' '}
            {other.y.toFixed(1)}%.
          </p>
        </div>
      </div>
    </Card>
  )
}
