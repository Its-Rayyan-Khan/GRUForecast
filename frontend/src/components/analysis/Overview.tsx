import { Equation } from '@/components/Equation'
import { Dot, Rule } from '@/components/analysis/parts'
import { Card } from '@/components/ui/card'
import { signed, tint } from '@/lib/chart'
import { byId, lead, METRICS, place, RIVALS, TESTED, type Metric, type Scope, type ScoreId, type TestedId } from '@/lib/analysis'
import { percent, shortDate } from '@/lib/format'
import { n, o, over, word } from '@/lib/math'

const metric = (id: ScoreId) => METRICS.find((m) => m.id === id)!
const ORDER = ['Best', '2nd', '3rd', '4th', '5th', '6th']

export function Headline({ scope, period }: { scope: Scope; period: [string, string] }) {
  const { models, trading } = scope
  const hybrid = byId(models, 'hybrid')
  const accuracy = hybrid.scores.accuracy!
  const rank = place(models, metric('accuracy'), 'hybrid')
  const all = models.map((m) => m.scores.accuracy!)
  const spread = Math.max(...all) - Math.min(...all)
  const which = scope.stocks === 7 ? 'the 7 main stocks' : `all ${scope.stocks} stocks`
  const run = trading.strategies.find((s) => s.id === 'hybrid')!
  const hold = trading.strategies.find((s) => s.id === 'hold')!

  const tile = (id: ScoreId) => {
    const m = metric(id)
    const position = place(models, m, 'hybrid')
    const rivals = models
      .filter((x) => x.id !== 'hybrid' && x.scores[id] != null)
      .sort((a, b) => (m.higher ? b.scores[id]! - a.scores[id]! : a.scores[id]! - b.scores[id]!))
    return {
      label: m.name,
      value: m.format(hybrid.scores[id]!),
      first: position === 0,
      rank: `${ORDER[position]} of ${models.length}`,
      note: `${position ? 'Best' : 'Next'}: ${TESTED[rivals[0].id].name}, ${m.format(rivals[0].scores[id]!)}`,
    }
  }
  const tiles = [
    tile('mape'),
    tile('mae'),
    tile('direction'),
    tile('precision'),
    {
      label: 'Trading test',
      value: percent(run.return_percent),
      first: trading.strategies.every((s) => s.id === 'hybrid' || s.return_percent < run.return_percent),
      rank: `after ${trading.dates.length} days`,
      note: `Buy and hold: ${percent(hold.return_percent)}`,
    },
  ]

  return (
    <Card>
      <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
        <div>
          <p className="text-sm font-medium text-muted">
            {scope.forecasts.toLocaleString('en-US')} forecasts, {shortDate(period[0])} to {shortDate(period[1])}, {period[1].slice(0, 4)}
          </p>
          <h1 className="mt-2 max-w-[22ch] text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            {accuracy.toFixed(1)}% accurate on {which}
            {rank === 0 && ', ahead of every other model'}
          </h1>
          <p className="mt-3 max-w-[62ch] text-muted">
            Accuracy is 100% minus the average error over all 30 forecast days. Every score on this page is calculated from the
            models’ own forecasts of days that none of them had seen.
            {rank > 0 &&
              ` Here all six methods are within ${spread.toFixed(1)} points of each other${
                place(models, metric('precision'), 'hybrid') === 0 ? ', and the hybrid model stands out by its reliable rise calls' : ''
              }.`}
          </p>
        </div>
        <Ladder scope={scope} />
      </div>
      <dl className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border p-4 max-lg:last:col-span-2">
            <dt className="text-sm text-muted">{t.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{t.value}</dd>
            <dd className={`mt-1 text-sm font-medium ${t.first ? 'text-up' : 'text-muted'}`}>{t.rank}</dd>
            <dd className="text-sm text-muted">{t.note}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

/** Accuracy of every model on a scale that starts at the weakest one. */
function Ladder({ scope }: { scope: Scope }) {
  const ranked = [...scope.models].sort((a, b) => b.scores.accuracy! - a.scores.accuracy!)
  const top = ranked[0].scores.accuracy!
  const floor = Math.floor(ranked[ranked.length - 1].scores.accuracy!) - 1
  return (
    <figure className="w-full max-w-sm">
      <ul className="space-y-2 text-sm">
        {ranked.map((m) => (
          <li key={m.id} className={`grid grid-cols-[10.5rem_1fr_3.5rem] items-center gap-3 ${m.id === 'hybrid' ? 'font-semibold' : 'text-muted'}`}>
            <span className="truncate">{TESTED[m.id].name}</span>
            <span className="relative h-2.5 rounded-full bg-raised">
              <span
                className="absolute top-1/2 size-3 -translate-1/2 rounded-full ring-2 ring-surface"
                style={{ left: `${((m.scores.accuracy! - floor) / (Math.ceil(top) - floor)) * 100}%`, background: TESTED[m.id].color }}
              />
            </span>
            <span className="text-right tabular-nums">{m.scores.accuracy!.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
      <figcaption className="mt-2 grid grid-cols-[10.5rem_1fr_3.5rem] gap-3 text-xs text-muted">
        <span />
        <span className="flex justify-between tabular-nums">
          <span>{floor}%</span>
          <span>{Math.ceil(top)}%</span>
        </span>
      </figcaption>
    </figure>
  )
}

type Row = { name: string; cells: (number | null)[] }

export function Improvement({ scope }: { scope: Scope }) {
  const hybrid = byId(scope.models, 'hybrid')
  const compare = (name: string, value: (id: TestedId) => number | null, higher: boolean): Row => ({
    name,
    cells: RIVALS.map((id) => {
      const other = value(id)
      return other ? lead(value('hybrid')!, other, higher) : null
    }),
  })
  const score = (m: Metric) => compare(m.name, (id) => byId(scope.models, id).scores[m.id], m.higher)
  const size = (name: string, key: 'median_size' | 'p90_size') =>
    compare(name, (id) => byId(scope.models, id).spread[key], false)
  const rows: Row[] = [
    ...(['accuracy', 'mape', 'smape', 'mae', 'rmse'] as const).map((id) => score(metric(id))),
    size('Median error', 'median_size'),
    size('Error in bad cases', 'p90_size'),
    ...(['within_5', 'within_10', 'direction', 'precision', 'balanced', 'f1'] as const).map((id) => score(metric(id))),
  ]
  const cells = rows.flatMap((r) => r.cells).filter((c) => c != null)
  const ahead = cells.filter((c) => c > 0).length
  const strongest = 25
  return (
    <Card
      title={`How much better is the hybrid model? Ahead in ${ahead} of ${cells.length} comparisons`}
      note="Each cell compares the hybrid model with the model above it. Blue and + means that the hybrid model is better by that much, orange and − that it is worse."
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] table-fixed border-separate border-spacing-1 text-sm tabular-nums">
          <caption className="sr-only">Improvement of the hybrid model over each other model, per score</caption>
          <thead>
            <tr>
              <th scope="col" className="w-44 text-left font-medium text-muted">Score</th>
              <th scope="col" className="px-2 pb-1 text-right font-medium">Hybrid scores</th>
              {RIVALS.map((id) => (
                <th key={id} scope="col" className="px-2 pb-1 text-right font-medium text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Dot id={id} />
                    {TESTED[id].name}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const m = METRICS.find((x) => x.name === row.name)
              const own = m
                ? m.format(hybrid.scores[m.id]!)
                : `${(row.name === 'Median error' ? hybrid.spread.median_size : hybrid.spread.p90_size).toFixed(2)}%`
              return (
                <tr key={row.name}>
                  <th scope="row" className="text-left font-medium">{row.name}</th>
                  <td className="px-2 text-right">{own}</td>
                  {row.cells.map((cell, i) => (
                    <td
                      key={RIVALS[i]}
                      className="rounded-md px-2 py-1.5 text-right font-medium"
                      style={{ background: cell == null ? undefined : tint(cell, strongest) }}
                    >
                      {cell == null ? '–' : signed(cell)}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-6 grid gap-3 md:grid-cols-2">
        <Rule title="When lower is better (errors)" note={`Example, MAPE against ${TESTED.gru.name}: 1 − ${hybrid.scores.mape!.toFixed(2)} ÷ ${byId(scope.models, 'gru').scores.mape!.toFixed(2)}.`}>
          <Equation label="Improvement equals 1 minus hybrid over other model, times 100">
            {`${word('Better by')}${o('=')}<mrow><mo>(</mo>${n(1)}${o('−')}${over(word('hybrid'), word('other'))}<mo>)</mo></mrow>${o('×')}${n('100%')}`}
          </Equation>
        </Rule>
        <Rule title="When higher is better (accuracy, direction)" note={`Example, direction against ${TESTED.gru.name}: ${hybrid.scores.direction!.toFixed(1)} ÷ ${byId(scope.models, 'gru').scores.direction!.toFixed(1)} − 1.`}>
          <Equation label="Improvement equals hybrid over other model minus 1, times 100">
            {`${word('Better by')}${o('=')}<mrow><mo>(</mo>${over(word('hybrid'), word('other'))}${o('−')}${n(1)}<mo>)</mo></mrow>${o('×')}${n('100%')}`}
          </Equation>
        </Rule>
      </div>
      <p className="mt-4 max-w-[90ch] text-sm text-muted">
        Median error is the middle miss when all are sorted by size. “Error in bad cases” is the miss that only 1 in 10
        forecasts exceeds. F1 rewards saying “rise” nearly always, which the GRU does.
      </p>
    </Card>
  )
}
