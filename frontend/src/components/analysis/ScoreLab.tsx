import { useState } from 'react'

import { Scroll } from '@/components/Scroll'
import { Equation } from '@/components/Equation'
import { Lines } from '@/components/analysis/Lines'
import { Dot, Pill } from '@/components/analysis/parts'
import { Card } from '@/components/ui/card'
import { signed } from '@/lib/chart'
import { byId, lead, METRICS, TESTED, TESTED_IDS, type Metric, type Scope, type ScoreId } from '@/lib/analysis'

const GROUPS: Metric['group'][] = ['Closeness', 'Size of the error', 'Rise or fall']

export function ScoreLab({ scope }: { scope: Scope }) {
  const [id, setId] = useState<ScoreId>('mape')
  const metric = METRICS.find((m) => m.id === id)!
  const { models } = scope
  const hybrid = byId(models, 'hybrid').scores[id]!
  const ranked = [...models].sort((a, b) => {
    const [x, y] = [a.scores[id], b.scores[id]]
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1
    return metric.higher ? y - x : x - y
  })
  const best = ranked[0].scores[id]!
  const top = Math.max(...ranked.map((m) => m.scores[id] ?? 0))
  const against = (value: number | null) =>
    value == null ? '–' : metric.ratio ? signed(lead(hybrid, value, metric.higher)) : `${hybrid >= value ? '+' : '−'}${Math.abs(hybrid - value).toFixed(2)} points`

  return (
    <Card
      title="Every score, and how it is calculated"
      note="Pick a score to see its formula, the numbers that go into it for each model, and the result."
    >
      <div className="grid gap-x-8 gap-y-3 lg:grid-cols-3">
        {GROUPS.map((group) => (
          <fieldset key={group}>
            <legend className="mb-1.5 text-sm text-muted">{group}</legend>
            <div className="-ml-1 flex flex-wrap gap-1">
              {METRICS.filter((m) => m.group === group).map((m) => (
                <Pill key={m.id} on={m.id === id} onClick={() => setId(m.id)}>
                  {m.name}
                </Pill>
              ))}
            </div>
          </fieldset>
        ))}
      </div>

      <div className="mt-6 grid items-center gap-x-10 gap-y-3 rounded-xl bg-raised p-5 lg:grid-cols-2" aria-live="polite">
        <Equation label={metric.label} className="text-xl">
          {metric.formula}
        </Equation>
        <div>
          <p className="font-semibold">
            {metric.name}{' '}
            <span className="ml-1 text-sm font-normal text-muted">{metric.higher ? 'higher is better' : 'lower is better'}</span>
          </p>
          <p className="mt-1 text-muted">{metric.meaning}</p>
          <p className="mt-2 text-sm text-muted">
            {metric.group === 'Rise or fall'
              ? 'TP: rise called, price rose. FP: rise called, price fell. FN: fall called, price rose. TN: fall called, price fell.'
              : 'y is the real price, ŷ the forecast, and n the number of forecast prices.'}
          </p>
        </div>
      </div>

      <Scroll label={`${metric.name} for every model`} className="mt-6">
        <table className="w-full min-w-[680px] text-sm tabular-nums">
          <caption className="sr-only">{metric.name} for every model</caption>
          <thead className="text-muted">
            <tr className="border-b text-left">
              <th scope="col" className="py-2 pr-4 font-medium">Model</th>
              <th scope="col" className="px-4 py-2 font-medium">Numbers put into the formula</th>
              <th scope="col" className="w-[26%] px-4 py-2 font-medium">Result</th>
              <th scope="col" className="py-2 pl-4 text-right font-medium">Hybrid better by</th>
            </tr>
          </thead>
          <tbody>
            {ranked.map((m) => {
              const value = m.scores[id]
              return (
                <tr key={m.id} className={`border-b last:border-0 ${m.id === 'hybrid' ? 'font-semibold' : ''}`}>
                  <th scope="row" className="py-3 pr-4 text-left whitespace-nowrap [font-weight:inherit]">
                    <span className="inline-flex items-center gap-2">
                      <Dot id={m.id} />
                      {TESTED[m.id].name}
                    </span>
                  </th>
                  <td className="px-4 font-normal text-muted">{value == null ? 'Never calls a rise' : metric.working(m.totals, m.scores)}</td>
                  <td className="px-4">
                    <span className="flex items-center gap-3">
                      <span className="w-16 shrink-0">{value == null ? '–' : metric.format(value)}</span>
                      <span className="h-2.5 flex-1 rounded-r bg-raised">
                        <span
                          className="block h-full rounded-r"
                          style={{ width: `${(Math.max(value ?? 0, 0) / top) * 100}%`, background: TESTED[m.id].color }}
                        />
                      </span>
                    </span>
                  </td>
                  <td className="py-3 pl-4 text-right">{m.id === 'hybrid' ? (value === best ? 'Best' : '') : against(value)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Scroll>

      {metric.days && (
        <div className="mt-8">
          <h3 className="mb-3 text-sm font-medium">{metric.name} by days ahead</h3>
          <Lines
            label={`${metric.name} of every model for each of the 30 forecast days.`}
            x={Array.from({ length: 30 }, (_, i) => i + 1)}
            ticks={[1, 5, 10, 15, 20, 25, 30]}
            xText={(day) => `Day ${day}`}
            yText={metric.format}
            tickText={(value) => (id === 'mae' || id === 'rmse' ? `$${Math.round(value)}` : `${Math.round(value)}%`)}
            series={TESTED_IDS.map((model) => {
              const days = byId(models, model).days[metric.days!]
              return {
                key: model,
                name: TESTED[model].name,
                color: TESTED[model].color,
                dotted: model === 'naive',
                strong: model === 'hybrid',
                values: id === 'accuracy' ? days.map((x) => 100 - x) : days,
              }
            })}
          />
        </div>
      )}
    </Card>
  )
}
