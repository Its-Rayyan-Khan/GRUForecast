import { useState } from 'react'

import { Scroll } from '@/components/Scroll'
import { Equation } from '@/components/Equation'
import { Lines } from '@/components/analysis/Lines'
import { Dot, ModelPills, Rule } from '@/components/analysis/parts'
import { Card } from '@/components/ui/card'
import { byId, lead, margins, METRICS, RIVALS, TESTED, TESTED_IDS, type Analysis, type Metric, type Scope, type TestedId } from '@/lib/analysis'
import { signed, tint } from '@/lib/chart'
import { n, o, over, sub, v, word } from '@/lib/math'

type Props = { scope: Scope; stocks: Analysis['stocks'] }

const GROUPS: Metric['group'][] = ['Closeness', 'Size of the error', 'Rise or fall']
const monthName = (month: string, style: 'short' | 'long' = 'short') =>
  new Date(`${month}-01T00:00:00`).toLocaleDateString('en-US', { month: style })
const minus = (text: string) => text.replace('-', '−')

/** Every margin over every other method in one table. */
export function MarginTable({ scope, stocks }: Props) {
  const rows = margins(scope, stocks)
  const own = byId(scope.models, 'hybrid').scores.mape!
  const total = scope.stocks
  return (
    <Scroll label="How far the hybrid model is ahead of each other method" className="scroll-slim pb-1">
      <table className="w-full min-w-[820px] text-sm tabular-nums">
        <caption className="sr-only">How far the hybrid model is ahead of each other method</caption>
        <thead className="text-muted">
          <tr>
            {['Hybrid against', 'Better by', 'Its error', 'Gap', 'On day 30', 'In bad cases', 'Closer on', 'Lead held in'].map((head, i) => (
              <th key={head} scope="col" className={`border-b px-3 py-2 font-medium whitespace-nowrap first:pl-0 last:pr-0 ${i ? 'text-right' : 'text-left'}`}>
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id} className="border-b last:border-0">
              <th scope="row" className="py-3 pr-3 text-left font-medium whitespace-nowrap">
                <span className="inline-flex items-center gap-2">
                  <Dot id={m.id} />
                  {TESTED[m.id].name}
                </span>
              </th>
              <td className="px-3 text-right">
                <span className="inline-block rounded-md px-2 py-1 font-semibold" style={{ background: tint(m.lead, 5) }}>{signed(m.lead)}</span>
              </td>
              <td className="px-3 text-right">{m.error.toFixed(2)}%</td>
              <td className="px-3 text-right whitespace-nowrap">{minus(m.points.toFixed(2))} points</td>
              <td className="px-3 text-right">{signed(m.late)}</td>
              <td className="px-3 text-right">{signed(m.worst)}</td>
              <td className="px-3 text-right whitespace-nowrap">{m.stocks} of {total} stocks</td>
              <td className="pl-3 text-right whitespace-nowrap">{m.certain.toFixed(0)}% of re-runs</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 max-w-[95ch] text-sm text-muted">
        The hybrid model’s own error is {own.toFixed(2)}%. Gap is the difference in percentage points, “better by” the same gap
        as a share of the other model’s error. Bad cases are the misses that only 1 in 10 forecasts exceeds. Re-runs draw the
        test days again at random, 4,000 times.
      </p>
    </Scroll>
  )
}

/** The margin worked out step by step, with real numbers. */
export function MarginFormulas({ scope, id }: { scope: Scope; id: TestedId }) {
  const [own, other] = [byId(scope.models, 'hybrid').scores.mape!, byId(scope.models, id).scores.mape!]
  const name = TESTED[id].name
  const E = (who: string) => sub(v('E'), word(who))
  return (
    <div className="grid gap-3 md:grid-cols-3">
      <Rule title="1. Gap in percentage points" note={`${other.toFixed(2)} − ${own.toFixed(2)} = ${minus((other - own).toFixed(2))} points.`}>
        <Equation label="Gap equals the error of the other model minus the error of the hybrid model" className="text-base">
          {`${word('Gap')}${o('=')}${E('other')}${o('−')}${E('hybrid')}`}
        </Equation>
      </Rule>
      <Rule title="2. Margin in percent" note={`${minus((other - own).toFixed(2))} ÷ ${other.toFixed(2)} × 100% = ${signed(lead(own, other, false))} against ${name}.`}>
        <Equation label="Margin equals the gap divided by the error of the other model, times 100" className="text-base">
          {`${word('Margin')}${o('=')}${over(`${E('other')}${o('−')}${E('hybrid')}`, E('other'))}${o('×')}${n('100%')}`}
        </Equation>
      </Rule>
      <Rule title="3. What it means on a $100 stock" note={`$${other.toFixed(2)} average miss with ${name}, $${own.toFixed(2)} with the hybrid model.`}>
        <Equation label="Average miss equals price times error" className="text-base">
          {`${word('Miss')}${o('=')}${word('price')}${o('×')}${v('E')}`}
        </Equation>
      </Rule>
    </div>
  )
}

/** One rival at a time: every score side by side with the size of the gap. */
function EveryScore({ scope }: { scope: Scope }) {
  const [id, setId] = useState<TestedId>('gru')
  const [hybrid, other] = [byId(scope.models, 'hybrid').scores, byId(scope.models, id).scores]
  const rows = METRICS.map((m) => {
    const [a, b] = [hybrid[m.id], other[m.id]]
    const better = a != null && b != null ? (m.higher ? a - b : b - a) : null
    return { m, a, b, better, share: better != null && m.ratio && b ? lead(a!, b, m.higher) : null }
  })
  // One missing or zero score cannot set the scale: bars stop at 25%.
  const widest = 25
  const ahead = rows.filter((r) => r.better != null && r.better > 0).length
  const judged = rows.filter((r) => r.better != null).length
  return (
    <Card
      title={`By how much is it better? Ahead of ${TESTED[id].name} in ${ahead} of ${judged} scores`}
      note="Every score side by side. Plus, or blue to the right, means that the hybrid model is better. Minus, or orange to the left, means that the other one is."
    >
      <ModelPills value={id} onChange={setId} />
      <Scroll label={`All scores of the hybrid model and ${TESTED[id].name}, and the margin between them`} className="mt-5">
        <table className="w-full table-fixed text-sm sm:min-w-[700px] tabular-nums">
          <caption className="sr-only">All scores of the hybrid model and {TESTED[id].name}, and the margin between them</caption>
          <thead className="text-muted">
            <tr>
              <th scope="col" className="w-[36%] border-b py-2 text-left font-medium sm:w-40">Score</th>
              <th scope="col" className="border-b py-2 text-right font-medium sm:w-24">Hybrid</th>
              <th scope="col" className="border-b py-2 text-right font-medium sm:w-32">{TESTED[id].name}</th>
              <th scope="col" className="border-b px-6 py-2 text-center font-medium max-sm:hidden">Margin</th>
              <th scope="col" className="border-b py-2 text-right font-medium sm:w-24">Better by</th>
            </tr>
          </thead>
          {GROUPS.map((group) => (
            <tbody key={group}>
              <tr>
                <th colSpan={4} scope="rowgroup" className="pt-4 pb-1 text-left text-xs font-medium text-muted">{group}</th>
                <td className="max-sm:hidden" />
              </tr>
              {rows.filter((r) => r.m.group === group).map(({ m, a, b, better, share }) => {
                const size = share == null ? 0 : Math.min(Math.abs(share) / widest, 1) * 50
                return (
                  <tr key={m.id} className="border-b">
                    <th scope="row" className="py-2 text-left font-medium">{m.name}</th>
                    <td className="text-right">{a == null ? '–' : m.format(a)}</td>
                    <td className="text-right text-muted">{b == null ? '–' : m.format(b)}</td>
                    <td className="px-6 max-sm:hidden">
                      <span className="relative block h-3 rounded-full bg-raised" aria-hidden>
                        {better != null && (
                          <span
                            className={`absolute inset-y-0 ${better >= 0 ? 'rounded-r-full bg-series' : 'rounded-l-full bg-series-alt'}`}
                            style={{ left: `${better >= 0 ? 50 : 50 - size}%`, width: `${size}%` }}
                          />
                        )}
                        <span className="absolute -inset-y-1 left-1/2 w-px bg-muted" />
                      </span>
                    </td>
                    <td className="text-right font-semibold">{share == null ? '–' : share > 100 ? 'over 100%' : signed(share)}</td>
                  </tr>
                )
              })}
            </tbody>
          ))}
        </table>
      </Scroll>
      <p className="mt-4 max-w-[90ch] text-sm text-muted">
        <span className="max-sm:hidden">A full bar stands for {widest}% or more. </span>
        Accuracy moves little in percent because it is close to 100% for every model, so
        the error scores show the same gap more clearly. MCC can be zero or negative, so a margin in percent has no meaning.
      </p>
      <div className="mt-5">
        <MarginFormulas scope={scope} id={id} />
      </div>
    </Card>
  )
}

/** The lead over each other method on each of the 30 forecast days. */
export function LeadByDay({ scope }: { scope: Scope }) {
  const own = byId(scope.models, 'hybrid').days.mape
  const series = RIVALS.map((id) => ({
    key: id,
    name: `Against ${TESTED[id].name}`,
    color: TESTED[id].color,
    dotted: id === 'naive',
    values: byId(scope.models, id).days.mape.map((error, i) => lead(own[i], error, false)),
  }))
  const days = own.map((_, i) => i)
  const everyDay = days.filter((i) => series.every((s) => s.values[i] > 0)).length
  const last = series.map((s) => s.values[29])
  return (
    <Card
      title={`The margin on each forecast day: ahead of all five on ${everyDay} of 30 days`}
      note="How much lower the hybrid model’s average error is, in percent. Above the zero line it is ahead of that model."
    >
      <Lines
        label={`Lead of the hybrid model per forecast day. On day 30: ${series.map((s) => `${s.name} ${signed(s.values[29])}`).join(', ')}.`}
        series={series}
        x={days.map((i) => i + 1)}
        ticks={[1, 5, 10, 15, 20, 25, 30]}
        xText={(day) => `Day ${day}`}
        yText={(value) => signed(value)}
        tickText={(value) => signed(value, 0)}
        reference={{ value: 0 }}
      />
      <p className="mt-4 max-w-[90ch] text-sm text-muted">
        After 30 days its error is {Math.min(...last).toFixed(1)}% to {Math.max(...last).toFixed(1)}% lower than that of the
        other methods. On the first days nobody gains much over repeating the last price, because one day moves a price very little.
      </p>
    </Card>
  )
}

/** Average error per month, to show whether one lucky month explains the lead. */
export function LeadByMonth({ scope }: { scope: Scope }) {
  const { months } = scope
  const first = (m: (typeof months)[number]) => TESTED_IDS.every((id) => m.mape.hybrid <= m.mape[id])
  const won = months.filter(first)
  const lost = months.filter((m) => !first(m)).map((m) => monthName(m.month, 'long'))
  return (
    <Card
      title={`Month by month: the lowest error in ${won.length} of ${months.length} months`}
      note="Average error of all forecasts that start in a month. The lowest of each month is highlighted."
    >
      <Scroll label="Average error per month and model">
        <table className="w-full min-w-[640px] table-fixed border-separate border-spacing-1 text-sm tabular-nums">
          <caption className="sr-only">Average error per month and model</caption>
          <thead className="text-muted">
            <tr>
              <th scope="col" className="w-44 text-left font-medium">Model</th>
              {months.map((m) => (
                <th key={m.month} scope="col" className="pb-1 text-right font-medium">
                  <span className="px-2">{monthName(m.month)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TESTED_IDS.map((id) => (
              <tr key={id} className={id === 'hybrid' ? 'font-semibold' : ''}>
                <th scope="row" className="text-left [font-weight:inherit]">
                  <span className="inline-flex items-center gap-2"><Dot id={id} />{TESTED[id].name}</span>
                </th>
                {months.map((m) => {
                  const best = Math.min(...TESTED_IDS.map((x) => m.mape[x])) === m.mape[id]
                  return (
                    <td key={m.month} className={`rounded-md px-2 py-1.5 text-right ${best ? 'bg-series/25 font-semibold' : ''}`}>
                      {m.mape[id].toFixed(2)}%
                    </td>
                  )
                })}
              </tr>
            ))}
            <tr className="text-muted">
              <th scope="row" className="pt-1 text-left font-normal">Forecasts</th>
              {months.map((m) => <td key={m.month} className="px-2 pt-1 text-right">{m.forecasts}</td>)}
            </tr>
          </tbody>
        </table>
      </Scroll>
      <p className="mt-4 max-w-[90ch] text-sm text-muted">
        One lucky month does not explain the lead.{lost.length > 0 && ` In ${lost.join(' and ')} another model was closer.`} Forecasts that
        start late in a month reach into the next one.
      </p>
    </Card>
  )
}

/** Why the average is better although single forecasts are close to a draw. */
export function WhereItComesFrom({ scope }: { scope: Scope }) {
  const closer = RIVALS.map((id) => scope.closer_percent[id])
  const spread = (id: TestedId) => byId(scope.models, id).spread
  const columns: { name: string; value: (id: TestedId) => number; digits: number }[] = [
    ...[5, 10, 15, 20].map((limit) => ({ name: `Miss over ${limit}%`, value: (id: TestedId) => 100 - spread(id).within[limit], digits: 1 })),
    { name: 'Typical miss', value: (id) => spread(id).median_size, digits: 2 },
    { name: 'Bad miss', value: (id) => spread(id).p90_size, digits: 2 },
  ]
  return (
    <Card
      title="Where the lead comes from: fewer large misses"
      note={`On a single forecast the hybrid model is the closer one ${Math.min(...closer).toFixed(0)}% to ${Math.max(...closer).toFixed(0)}% of the time, close to a draw. Its average is better because it goes badly wrong less often.`}
    >
      <Scroll label="Share of large misses, typical miss and bad miss of every model">
        <table className="w-full min-w-[720px] table-fixed border-separate border-spacing-1 text-sm tabular-nums">
          <caption className="sr-only">Share of large misses, typical miss and bad miss of every model</caption>
          <thead className="text-muted">
            <tr>
              <th scope="col" className="w-44 text-left font-medium">Model</th>
              {columns.map((c) => <th key={c.name} scope="col" className="px-2 pb-1 text-right font-medium">{c.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {TESTED_IDS.map((id) => (
              <tr key={id} className={id === 'hybrid' ? 'font-semibold' : ''}>
                <th scope="row" className="text-left [font-weight:inherit]">
                  <span className="inline-flex items-center gap-2"><Dot id={id} />{TESTED[id].name}</span>
                </th>
                {columns.map((c) => {
                  const best = Math.min(...TESTED_IDS.map(c.value)) === c.value(id)
                  return (
                    <td key={c.name} className={`rounded-md px-2 py-1.5 text-right ${best ? 'bg-series/25 font-semibold' : ''}`}>
                      {c.value(id).toFixed(c.digits)}%
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
      <p className="mt-4 max-w-[90ch] text-sm text-muted">
        The first four columns are shares of all forecast prices. Half of all misses are smaller than the typical miss, and 9 in
        10 are smaller than the bad miss. Lower is better everywhere, and the lowest is highlighted.
      </p>
    </Card>
  )
}

export function Margins({ scope, stocks }: Props) {
  return (
    <div className="space-y-5">
      <EveryScore scope={scope} />
      <Card title="The margin over every other method" note={`Average error over all 30 forecast days, on all ${scope.stocks} stocks.`}>
        <MarginTable scope={scope} stocks={stocks} />
      </Card>
      <LeadByDay scope={scope} />
      <LeadByMonth scope={scope} />
      <WhereItComesFrom scope={scope} />
    </div>
  )
}
