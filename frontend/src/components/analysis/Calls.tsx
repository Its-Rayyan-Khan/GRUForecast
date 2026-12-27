import { useState } from 'react'
import { CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from 'recharts'

import { Dot, ModelPills, TipBox, TipRow } from '@/components/analysis/parts'
import { Card } from '@/components/ui/card'
import { AXIS } from '@/lib/chart'
import { byId, TESTED, TESTED_IDS, type Scope, type TestedId } from '@/lib/analysis'
import { percent } from '@/lib/format'

const CALLERS = TESTED_IDS.filter((id) => id !== 'naive')

export function Calls({ scope }: { scope: Scope }) {
  const [id, setId] = useState<TestedId>('hybrid')
  const { calls, models } = scope
  const { totals: t, scores } = byId(models, id)
  const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value))
  const wide = 45
  const points = calls.actual.map((actual, i) => ({ actual, expected: calls.expected[id][i], x: clamp(actual, wide), y: clamp(calls.expected[id][i], wide) }))
  const tall = Math.ceil((Math.max(...CALLERS.flatMap((c) => calls.expected[c].map(Math.abs)), 10) + 1) / 5) * 5
  const height = Math.min(tall, 30)
  const corners = [
    { place: 'top-2 right-3 text-right', name: 'Rise called, rose', count: t.true_rise, good: true },
    { place: 'top-2 left-3', name: 'Rise called, fell', count: t.false_rise },
    { place: 'bottom-2 right-3 text-right', name: 'Fall called, rose', count: t.missed_rise },
    { place: 'bottom-2 left-3', name: 'Fall called, fell', count: t.true_fall, good: true },
  ]
  const best = [...models].sort((a, b) => b.scores.direction! - a.scores.direction!)[0]
  return (
    <Card
      title={
        best.id === 'hybrid'
          ? `It calls rise or fall right ${scores && byId(models, 'hybrid').scores.direction!.toFixed(0)} times out of 100, more often than any other model`
          : 'Rise or fall: which calls came true?'
      }
      note={`Each dot is one forecast${calls.every > 1 ? ` (every ${calls.every}th is drawn, all are counted)` : ''}. Dots in the blue corners are right about the direction after 30 days.`}
    >
      <ModelPills ids={CALLERS} value={id} onChange={setId} />
      <div className="mt-4 grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="relative h-[clamp(320px,52vh,460px)]" role="img" aria-label={`${TESTED[id].name}: ${corners.map((c) => `${c.name} ${c.count}`).join(', ')}.`}>
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 4, right: 4, bottom: 20, left: 0 }}>
              <CartesianGrid stroke="var(--grid)" />
              <ReferenceArea x1={0} x2={wide} y1={0} y2={height} fill="var(--series)" fillOpacity={0.09} stroke="none" />
              <ReferenceArea x1={-wide} x2={0} y1={-height} y2={0} fill="var(--series)" fillOpacity={0.09} stroke="none" />
              <XAxis type="number" dataKey="x" domain={[-wide, wide]} ticks={[-40, -20, 0, 20, 40]} tickFormatter={(value: number) => percent(value, 0)} {...AXIS} axisLine={{ stroke: 'var(--line)' }} label={{ value: 'Real change after 30 days', position: 'insideBottom', offset: -14, fill: 'var(--muted)', fontSize: 12 }} />
              <YAxis type="number" dataKey="y" domain={[-height, height]} allowDataOverflow tickFormatter={(value: number) => percent(value, 0)} {...AXIS} axisLine={false} width={52} />
              <ReferenceLine x={0} stroke="var(--muted)" strokeOpacity={0.6} />
              <ReferenceLine y={0} stroke="var(--muted)" strokeOpacity={0.6} />
              <Tooltip
                cursor={false}
                content={({ active, payload }) => {
                  const row = active ? payload?.[0]?.payload : null
                  return row ? (
                    <TipBox title="After 30 days">
                      <TipRow color={TESTED[id].color} name="Forecast" value={percent(row.expected)} />
                      <TipRow color="var(--ink)" name="Real" value={percent(row.actual)} />
                    </TipBox>
                  ) : null
                }}
              />
              <Scatter data={points} fill={TESTED[id].color} fillOpacity={0.6} stroke="var(--surface)" strokeWidth={1} isAnimationActive={false} />
            </ScatterChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute top-1 right-1 bottom-[50px] left-[52px] text-sm">
            {corners.map((c) => (
              <p key={c.name} className={`absolute ${c.place}`}>
                <span className="block text-lg leading-tight font-semibold tabular-nums">{c.count.toLocaleString('en-US')}</span>
                <span className="text-muted">{c.name}</span>
              </p>
            ))}
          </div>
        </div>
        <div>
          <h3 className="text-sm font-medium">Confusion matrix of every model</h3>
          <p className="mt-1 text-sm text-muted">Share of all calls. The two blue cells are the correct ones.</p>
          <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-5 sm:grid-cols-3 lg:grid-cols-2">
            {CALLERS.map((model) => (
              <Matrix key={model} id={model} scope={scope} />
            ))}
          </div>
        </div>
      </div>
      <p className="mt-6 max-w-[90ch] text-sm text-muted">
        The price really rose in {scope.rose_percent.toFixed(1)}% of these forecasts, so always saying “
        {scope.rose_percent > 50 ? 'rise' : 'fall'}” would be right in {Math.max(scope.rose_percent, 100 - scope.rose_percent).toFixed(1)}%. The hybrid model is careful: it calls a rise less
        often than the GRU, LSTM and KNN, which makes its rise calls more reliable ({byId(models, 'hybrid').scores.precision!.toFixed(0)}% right)
        but also means that it misses some rises.
      </p>
    </Card>
  )
}

function Matrix({ id, scope }: { id: TestedId; scope: Scope }) {
  const { totals: t, scores } = byId(scope.models, id)
  const all = t.true_rise + t.false_rise + t.missed_rise + t.true_fall
  const cell = (count: number, name: string, good = false) => {
    const share = (count / all) * 100
    return (
      <div
        title={`${name}: ${count.toLocaleString('en-US')}`}
        className="rounded-md px-2 py-1.5"
        style={{ background: `color-mix(in oklab, var(${good ? '--series' : '--muted'}) ${Math.round(8 + share * 0.7)}%, transparent)` }}
      >
        <span className="block font-semibold tabular-nums">{share.toFixed(0)}%</span>
        <span className="block text-xs">{name}</span>
      </div>
    )
  }
  return (
    <div className="text-sm">
      <p className="mb-1.5 flex items-center gap-1.5 font-medium">
        <Dot id={id} />
        <span className="truncate">{TESTED[id].name}</span>
      </p>
      <div className="grid grid-cols-2 gap-1">
        {cell(t.true_rise, 'True rise', true)}
        {cell(t.false_rise, 'False rise')}
        {cell(t.missed_rise, 'Missed rise')}
        {cell(t.true_fall, 'True fall', true)}
      </div>
      <p className="mt-1 text-muted">MCC {scores.mcc!.toFixed(2).replace('-', '−')}</p>
    </div>
  )
}
