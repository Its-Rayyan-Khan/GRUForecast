import type { ReactNode } from 'react'
import { Check, Minus } from 'lucide-react'

import { Scroll } from '@/components/Scroll'
import { Lines } from '@/components/analysis/Lines'
import { LeadByDay, MarginFormulas } from '@/components/analysis/Margins'
import { Equation } from '@/components/Equation'
import { Dot, Rule } from '@/components/analysis/parts'
import { Section, SectionNav } from '@/components/Sections'
import { ErrorNote } from '@/components/shared'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { byId, compareErrors, lead, margins, TESTED, TESTED_IDS, type Analysis, type Scope, type ScoreId } from '@/lib/analysis'
import { getAnalysis, type DesignId, type DesignRun, type ModelId, type ModelStats, type TestedModel } from '@/lib/api'
import { shortDate } from '@/lib/format'
import { guessed, n, o, sub, sup, v } from '@/lib/math'
import { MODELS } from '@/lib/models'
import { signed } from '@/lib/chart'
import { useLoad } from '@/lib/useLoad'

const color = (id: TestedModel['id']) => (id === 'naive' ? 'var(--muted)' : MODELS[id].color)

const SECTIONS = [
  ['summary', 'Summary'],
  ['rivals', 'Model by model'],
  ['design', 'Design'],
  ['parts', 'Parts'],
  ['days', 'Error by day'],
  ['lead', 'Lead by day'],
  ['rises', 'Rise calls'],
  ['size', 'Size and risk'],
  ['stocks', 'Stocks'],
  ['scoreboard', 'Scoreboard'],
] as const

export function WhyView({ stats }: { stats: ModelStats | null }) {
  const { data: analysis, error, retry } = useLoad(getAnalysis, 'analysis')
  if (error) return <ErrorNote retry={retry}>{error}</ErrorNote>
  if (!stats || !analysis) return <Skeleton className="h-[640px]" />
  const { backtest } = stats
  const { models, interval, direction } = backtest
  const { all } = analysis.scopes
  const networks = models.filter((m) => m.parameters).sort((a, b) => a.parameters! - b.parameters!)
  const largest = networks[networks.length - 1].parameters!
  const score = (id: ScoreId) => (m: TestedModel) => byId(all.models, m.id).scores[id]
  const trade = (key: 'sharpe' | 'drawdown_percent') => (m: TestedModel) =>
    all.trading.strategies.find((s) => s.id === m.id)?.[key] ?? null

  return (
    <div className="space-y-5">
      <SectionNav label={`All ${all.stocks} stocks`} sections={SECTIONS} />
      <Section id="summary">
        <ErrorGaps models={models} scope={all} period={analysis.period} />
      </Section>

      <Section id="rivals">
        <HeadToHead scope={all} stocks={analysis.stocks} />
      </Section>

      <Section id="design">
        <Design />
      </Section>

      <Section id="parts">
        <Parts designs={stats.designs} />
      </Section>

      <Section id="days">
        <Horizon models={models} />
      </Section>

      <Section id="lead">
        <LeadByDay scope={all} />
      </Section>

      <Section id="rises">
        <RiseCalls scope={all} />
      </Section>

      <Section id="size">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card title="It does more with less" note="Trained weights in each neural network. Fewer means a smaller, lighter model.">
            <ul className="space-y-4">
              {networks.map((m) => (
                <li key={m.id}>
                  <span className="flex justify-between gap-3">
                    {m.name}
                    <span className="font-semibold tabular-nums">{m.parameters!.toLocaleString('en-US')}</span>
                  </span>
                  <span className="mt-1.5 block h-3 rounded-full bg-raised">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${(m.parameters! / largest) * 100}%`, background: color(m.id) }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          </Card>
          <Card title="It is the only one that shows the risk" note="The others draw one line. The hybrid model also says how far the price could rise or fall.">
            <div className="flex flex-wrap items-center gap-6">
              <p className="text-6xl font-semibold tracking-tight tabular-nums">
                {Math.round(interval.calibrated_coverage_percent)}%
              </p>
              <p className="max-w-[34ch] flex-1 basis-48 text-muted">
                of the time, the real price ended up inside the range it gave. The goal was 80%.
              </p>
            </div>
            <div className="mt-6 grid grid-cols-20 gap-1.5" aria-hidden>
              {Array.from({ length: 100 }, (_, i) => (
                <span
                  key={i}
                  className={`aspect-square rounded-full ${i < Math.round(interval.calibrated_coverage_percent) ? 'bg-series' : 'bg-raised'}`}
                />
              ))}
            </div>
          </Card>
        </div>
      </Section>

      <Section id="stocks">
        <StockGrid stocks={analysis.stocks} />
      </Section>

      <Section id="scoreboard">
        <Card title="Scoreboard" note={`Results on all ${all.stocks} stocks, including the tests that the hybrid model does not win.`}>
          <ul className="divide-y">
            <Score test="Rise calls that came true" models={models} value={score('precision')} unit="%" higher />
            <Score test="Rises and falls found, balanced" models={models} value={score('balanced')} unit="%" higher />
            <Score test="Smallest setback in the trading test" models={models} value={trade('drawdown_percent')} unit="%" higher />
            <Score test="Return for the risk taken (Sharpe)" models={models} value={trade('sharpe')} higher />
            <Score
              test="Rise or fall called right"
              models={models}
              value={(m) => m.direction_percent}
              unit="%"
              higher
              extra={`Always saying “rise” scores ${direction.rose_percent}%.`}
            />
            <Score test="Average error over all 30 days" models={models} value={(m) => m.mape} unit="%" />
            <Score test="Average error after 30 days" models={models} value={(m) => m.horizons[29]} unit="%" />
            <Score test="Smallest neural network" models={models} value={(m) => m.parameters} />
          </ul>
          <p className="mt-5 max-w-[80ch] text-sm text-muted">
            The gaps are small, and the test periods overlap, so another year could rank the models differently. All models
            learned from prices up to June 2025, but the hybrid model saw all {all.stocks} stocks and mirrored copies of
            their prices, the GRU, LSTM and KNN 51 stocks. Part of the differences may come from that and not from its design.
          </p>
        </Card>
      </Section>
    </div>
  )
}

/** One card per rival: the margin, how safe it is and on how many stocks it holds. */
function HeadToHead({ scope, stocks }: { scope: Scope; stocks: Analysis['stocks'] }) {
  const rows = margins(scope, stocks)
  return (
    <Card
      title="By how much is it better, model by model"
      note="The large number shows how much lower the hybrid model’s average error is than the other one’s."
    >
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {rows.map((m) => (
          <li key={m.id} className="rounded-xl border p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <Dot id={m.id} />
              {TESTED[m.id].name}
            </p>
            <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{signed(m.lead)}</p>
            <p className="text-sm text-muted tabular-nums">
              {m.error.toFixed(2)}% → {(m.error - m.points).toFixed(2)}%
            </p>
            <dl className="mt-4 space-y-3 text-sm tabular-nums">
              <Share name="Stocks won" value={`${m.stocks} of ${scope.stocks}`} share={(m.stocks / scope.stocks) * 100} />
              <Share name="Re-runs won" value={`${m.certain.toFixed(0)}%`} share={m.certain} />
              <div className="flex justify-between gap-2">
                <dt className="text-muted">On day 30</dt>
                <dd className="font-medium">{signed(m.late)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">In bad cases</dt>
                <dd className="font-medium">{signed(m.worst)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
      <div className="mt-6">
        <MarginFormulas scope={scope} id={rows[0].id} />
      </div>
      <p className="mt-4 max-w-[95ch] text-sm text-muted">
        Stocks won are those with the smaller error of the two. A re-run draws the test days again at random, 4,000 times in all. The more often the lead holds, the less it looks like
        luck. Bad cases are the misses that only 1 in 10 forecasts exceeds.
      </p>
    </Card>
  )
}

function Share({ name, value, share }: { name: string; value: string; share: number }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-2">
      <dt className="text-muted">{name}</dt>
      <dd className="text-right font-medium whitespace-nowrap">{value}</dd>
      <dd className="relative mt-1.5 h-1.5 w-full rounded-full bg-raised" aria-hidden>
        <span className="block h-full rounded-full bg-series" style={{ width: `${share}%` }} />
        <span className="absolute -inset-y-0.5 left-1/2 w-px bg-muted" />
      </dd>
    </div>
  )
}

const VERSIONS: { id: DesignId; name: string; text: string }[] = [
  { id: 'full', name: 'Full hybrid model', text: 'The design on this website' },
  { id: 'from_last', name: 'Without the last price link', text: 'It must predict the price itself, not the change' },
  { id: 'mirror', name: 'Without mirrored prices', text: 'It learns from the real prices only' },
  { id: 'attention', name: 'Without attention', text: 'The two GRU layers follow each other directly' },
]
const WITH: Record<DesignId, string> = {
  full: '',
  from_last: 'starting from today’s price',
  mirror: 'mirrored prices',
  attention: 'attention',
}
const SPANS = [
  { key: '2025', name: 'July to December 2025' },
  { key: '2026', name: 'January to April 2026' },
] as const

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

/** The model trained again with one part removed at a time. */
function Parts({ designs }: { designs: Record<DesignId, DesignRun[]> }) {
  const mean = (id: DesignId, key: '2025' | '2026') => average(designs[id].map((r) => r[key].mape))
  const both = (id: DesignId) => (mean(id, '2025') + mean(id, '2026')) / 2
  const cost = (id: DesignId) => lead(both('full'), both(id), false)
  const removed = VERSIONS.slice(1)
  const helps = removed.filter((version) => cost(version.id) >= 1).sort((a, b) => cost(b.id) - cost(a.id))
  const single = (id: DesignId) => designs[id].map((r) => (r['2025'].mape + r['2026'].mape) / 2)
  const unsure = helps.filter((version) => Math.min(...single(version.id)) <= Math.max(...single('full')))
  const repeats = SPANS.map(({ key }) => {
    const naive = designs.full[0][key].no_change
    return { naive, own: mean('full', key), gap: mean('full', key) - naive }
  })
  return (
    <Card
      title="What does each part add?"
      note={`To find out, the model was trained again with one part removed, ${designs.full.length} times each from different random starts. All were scored on the months before the final test, so that the test stays fair.`}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Rule title="Start from today’s price" note="Δ is the only thing the network predicts. Without any learning it already equals “no change”, so all its weights can work on the movement.">
          <Equation label="Forecast of day d equals last price plus the predicted change of day d">
            {`${sub(guessed, v('d'))}${o('=')}${sub(v('x'), n(100))}${o('+')}${sub(o('Δ'), v('d'))}`}
          </Equation>
        </Rule>
        <Rule title="Mirrored prices" note="Each history can also appear upside down, so rises and falls are equally common while it learns.">
          <Equation label="Mirrored price equals 1 minus price">{`${sup(sub(v('x'), v('t')), o('′'))}${o('=')}${n(1)}${o('−')}${sub(v('x'), v('t'))}`}</Equation>
        </Rule>
      </div>
      <div className="mt-7 grid gap-x-10 gap-y-8 lg:grid-cols-2">
        {SPANS.map(({ key, name }) => {
          const all = VERSIONS.flatMap(({ id }) => designs[id].map((r) => r[key].mape))
          const repeat = designs.full[0][key].no_change
          const [low, high] = [Math.min(...all, repeat), Math.max(...all, repeat)]
          const pad = (high - low) * 0.08
          const at = (value: number) => ((value - low + pad) / (high - low + 2 * pad)) * 100
          return (
            <div key={key} className="min-w-0">
              <h3 className="text-sm font-medium">{name}</h3>
              <p className="text-sm text-muted">Average error, {designs.full[0][key].forecasts.toLocaleString('en-US')} forecasts. Further left is better.</p>
              <ul className="relative mt-4 space-y-4">
                {VERSIONS.map(({ id, name, text }) => (
                  <li key={id}>
                    <span className="flex justify-between gap-3 text-sm">
                      <span className={id === 'full' ? 'font-semibold' : ''}>{name}</span>
                      <span className="font-semibold tabular-nums">{mean(id, key).toFixed(2)}%</span>
                    </span>
                    <span className="text-xs text-muted">{text}</span>
                    <span className="relative mt-1.5 block h-4 rounded-full bg-raised" role="img" aria-label={`Single runs: ${designs[id].map((r) => `${r[key].mape.toFixed(2)}%`).join(', ')}`}>
                      <span className="absolute inset-y-0 w-px bg-muted" style={{ left: `${at(repeat)}%` }} />
                      {designs[id].map((r) => (
                        <span
                          key={r.seed}
                          className={`absolute top-1/2 size-2.5 -translate-1/2 rounded-full ring-2 ring-raised ${id === 'full' ? 'bg-series' : 'bg-series-alt'}`}
                          style={{ left: `${at(r[key].mape)}%` }}
                          title={`Run ${r.seed}: ${r[key].mape.toFixed(2)}%`}
                        />
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted">
                Each dot is one training run, the number is their average. The thin line is repeating the last price, {repeat.toFixed(2)}%.
              </p>
            </div>
          )
        })}
      </div>
      <Scroll label="Effect of each part on error and direction" className="mt-7">
        <table className="w-full min-w-[620px] text-sm tabular-nums">
          <caption className="sr-only">Effect of each part on error and direction</caption>
          <thead className="text-muted">
            <tr>
              {['Version', 'Weights', 'Average error', 'Full model better by', 'Direction right', 'Says “rise”'].map((head, i) => (
                <th key={head} scope="col" className={`border-b px-3 py-2 font-medium first:pl-0 last:pr-0 ${i ? 'text-right' : 'text-left'}`}>{head}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {VERSIONS.map(({ id, name }) => {
              const runs = designs[id].flatMap((r) => [r['2025'], r['2026']])
              return (
                <tr key={id} className={`border-b last:border-0 ${id === 'full' ? 'font-semibold' : ''}`}>
                  <th scope="row" className="py-2 pr-3 text-left [font-weight:inherit]">{name}</th>
                  <td className="px-3 text-right">{designs[id][0].parameters.toLocaleString('en-US')}</td>
                  <td className="px-3 text-right">{both(id).toFixed(2)}%</td>
                  <td className="px-3 text-right">{id === 'full' ? '–' : signed(cost(id))}</td>
                  <td className="px-3 text-right">{average(runs.map((r) => r.direction)).toFixed(1)}%</td>
                  <td className="pl-3 text-right">{average(runs.map((r) => r.called_rise)).toFixed(0)}% of the time</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Scroll>
      <div className="mt-5 max-w-[95ch] space-y-3 text-muted">
        {helps.length > 0 && (
          <p>
            <span className="font-medium text-ink">What helps.</span>{' '}
            The error is lower with {helps.map((version) => `${WITH[version.id]} (${cost(version.id).toFixed(1)}%)`).join(' and with ')} than without.
            {unsure.length > 0 && ` The effect of ${unsure.map((version) => WITH[version.id]).join(' and ')} is small: single runs with and without it overlap.`}
          </p>
        )}
        <p>
          <span className="font-medium text-ink">Attention.</span>{' '}
          {Math.abs(cost('attention')) < 1
            ? `With and without it the error is practically the same (${signed(cost('attention'))}). It shares its weight almost evenly over the 100 days, so on this data the lead comes from the way the model learns, not from attention.`
            : `The error is ${compareErrors(both('full'), both('attention'))} with attention than without it.`}
        </p>
        {repeats.every((r) => r.gap > 0) && (
          <p>
            <span className="font-medium text-ink">A fair warning.</span> In these earlier months, repeating the last price was
            slightly closer than the full model ({repeats.map((r) => `${r.naive.toFixed(2)}% against ${r.own.toFixed(2)}%`).join(', and ')}). In
            the final test the order was the other way round. The lead over “no change” is therefore the least certain one.
          </p>
        )}
      </div>
    </Card>
  )
}

/** How often a rise call came true, against always saying "rise". */
function RiseCalls({ scope }: { scope: Scope }) {
  const value = (id: TestedModel['id']) => byId(scope.models, id).scores.precision!
  const ranked = [...IDS].sort((a, b) => value(b) - value(a))
  const hybrid = value('hybrid')
  const rows = [
    ...ranked.map((id) => ({ id, name: MODELS[id].name, value: value(id), color: MODELS[id].color })),
    { id: 'always', name: 'Always saying “rise”', value: scope.rose_percent, color: 'var(--muted)' },
  ]
  const clear = ranked[0] === 'hybrid' && hybrid - value(ranked[1]) >= 1
  return (
    <Card
      title={clear ? 'Its rise calls are the most reliable' : 'How reliable are its rise calls?'}
      note={`When the hybrid model says that a price will be higher after 30 days, it is right ${hybrid.toFixed(1)}% of the time.`}
    >
      <ul className="space-y-4">
        {rows.map((r) => (
          <li key={r.id} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[180px_minmax(0,1fr)_60px] ${r.id === 'hybrid' ? 'font-semibold' : ''}`}>
            <span>{r.name}</span>
            <span className="order-last col-span-2 h-3 rounded-full bg-raised sm:order-none sm:col-span-1">
              <span className="block h-full rounded-full" style={{ width: `${r.value}%`, background: r.color }} />
            </span>
            <span className="text-right tabular-nums">{r.value.toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

/** Average error against each other method: blue to the right is better, orange to the left is worse. */
function ErrorGaps({ models, scope, period }: { models: TestedModel[]; scope: Scope; period: [string, string] }) {
  const hybrid = models.find((m) => m.id === 'hybrid')!
  const rows = models
    .filter((m) => m.id !== 'hybrid')
    .map((m) => ({ ...m, gain: lead(hybrid.mape, m.mape, false) }))
    .sort((a, b) => b.gain - a.gain)
  const widest = Math.max(...rows.map((m) => Math.abs(m.gain)))
  const errors = models.map((m) => m.mape)
  const first = hybrid.mape === Math.min(...errors)
  return (
    <Card>
      <h1 className="max-w-[24ch] text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        {first
          ? `Across all ${scope.stocks} stocks, it has the lowest average error`
          : `How close does it get across all ${scope.stocks} stocks?`}
      </h1>
      <p className="mt-3 max-w-[70ch] text-muted">
        The hybrid model misses the real price by {hybrid.mape.toFixed(2)}% on average, over{' '}
        {scope.forecasts.toLocaleString('en-US')} forecasts from {shortDate(period[0])} to {shortDate(period[1])} on prices
        no model had seen. The race is close: all {models.length} methods are within{' '}
        {(Math.max(...errors) - Math.min(...errors)).toFixed(1)} points. Bars to the right show how much lower its error is
        than the other method’s{rows.some((m) => m.gain < 0) && ', bars to the left how much higher'}.
      </p>
      <ul className="mt-8 space-y-4">
        {rows.map((m) => {
          const size = (Math.abs(m.gain) / widest) * 50
          return (
            <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[180px_minmax(0,1fr)_120px]">
              <span>
                vs {m.name}
                <span className="block text-sm text-muted">missed by {m.mape.toFixed(2)}%</span>
              </span>
              <span className="relative order-last col-span-2 h-3 rounded-full bg-raised sm:order-none sm:col-span-1">
                <span
                  className={`absolute inset-y-0 ${m.gain >= 0 ? 'rounded-r-full bg-series' : 'rounded-l-full bg-series-alt'}`}
                  style={{ left: `${m.gain >= 0 ? 50 : 50 - size}%`, width: `${size}%` }}
                />
                <span className="absolute -inset-y-1 left-1/2 w-px bg-muted" />
              </span>
              <span className="text-right font-semibold whitespace-nowrap tabular-nums">{compareErrors(hybrid.mape, m.mape)}</span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

const PARTS = [
  {
    title: '1. Memory',
    text: 'A GRU layer reads the 100 past prices in order. At each day it decides what to keep and what to forget, so it carries the trend forward without storing every small move.',
  },
  {
    title: '2. Attention',
    text: 'Four attention heads then compare every day with every other day, so old days are not faded out. After training they share their attention almost evenly, which gives the model a view of the whole period.',
  },
  {
    title: '3. A range, not a guess',
    text: 'A second GRU layer sums this up, and the last layer writes a low, expected and high price for all 30 days in one step. No forecast is fed back in, so mistakes do not pile up.',
  },
]

const ABILITIES: { name: string; has: ModelId[] }[] = [
  { name: 'Learns patterns from many stocks', has: ['hybrid', 'gru', 'lstm', 'knn'] },
  { name: 'Remembers the order of events', has: ['hybrid', 'gru', 'lstm', 'arima'] },
  { name: 'Forecasts all 30 days in one step', has: ['hybrid', 'gru', 'knn'] },
  { name: 'Weighs any past day directly (attention)', has: ['hybrid'] },
  { name: 'Shows a range of outcomes here', has: ['hybrid'] },
]
const IDS = Object.keys(MODELS) as ModelId[]

function Design() {
  return (
    <Card
      title="What makes it different"
      note="It adds attention and a price range to the memory that the GRU and LSTM already have."
    >
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-3">
        {PARTS.map((part) => (
          <div key={part.title} className="border-t-2 border-series pt-4">
            <h3 className="font-semibold">{part.title}</h3>
            <p className="mt-1.5 text-muted">{part.text}</p>
          </div>
        ))}
      </div>
      <Scroll label="What each model can do" className="mt-8">
        <table className="w-full min-w-[560px] text-sm">
          <caption className="sr-only">What each model can do</caption>
          <thead className="text-muted">
            <tr>
              <th scope="col" className="py-2 pr-3 text-left font-medium">
                Ability
              </th>
              {IDS.map((id) => (
                <th key={id} scope="col" className={`px-2 py-2 font-medium ${id === 'hybrid' ? 'text-ink' : ''}`}>
                  {MODELS[id].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ABILITIES.map(({ name, has }) => (
              <tr key={name} className="border-t">
                <th scope="row" className="py-3 pr-3 text-left font-normal">
                  {name}
                </th>
                {IDS.map((id) => (
                  <td key={id} className={`px-2 ${id === 'hybrid' ? 'bg-series/10' : ''}`}>
                    {has.includes(id) ? (
                      <Check className="mx-auto size-4 text-series" aria-label="Yes" />
                    ) : (
                      <Minus className="mx-auto size-4 text-muted opacity-60" aria-label="No" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
    </Card>
  )
}

/** Error of every model minus that of repeating the last price, because the errors themselves nearly overlap. */
function Horizon({ models }: { models: TestedModel[] }) {
  const at = (id: TestedModel['id']) => models.find((m) => m.id === id)!.horizons
  const gap = (id: ModelId) => at(id).map((error, i) => error - at('naive')[i])
  const hybrid = at('hybrid')
  const learners = (['gru', 'lstm', 'knn'] as const).map(at)
  const days = hybrid.map((_, i) => i)
  const from = days.findIndex((i) => days.slice(i).every((k) => learners.every((errors) => hybrid[k] < errors[k])))
  const [first, last] = [gap('hybrid')[0], gap('hybrid')[29]]
  const signedPoints = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)}`
  const title = last < first ? 'It gets stronger the further ahead it looks' : 'Error by forecast day'
  return (
    <Card
      title={title}
      note="Average error of each model minus the error of repeating the last price, in percentage points, for each forecast day. Lower is better."
    >
      <Lines
        label={`${title}. After 30 days: ${IDS.map((id) => `${MODELS[id].name} ${signedPoints(gap(id)[29])}`).join(', ')} points.`}
        x={days.map((i) => i + 1)}
        ticks={[1, 5, 10, 15, 20, 25, 30]}
        xText={(day) => `Day ${day}`}
        yText={signedPoints}
        tickText={(value) => signedPoints(value).replace(/0$/, '')}
        reference={{ value: 0 }}
        className="h-[clamp(260px,40vh,380px)]"
        series={IDS.map((id) => ({ key: id, ...MODELS[id], values: gap(id), strong: id === 'hybrid' }))}
      />
      <p className="mt-4 max-w-[90ch] text-muted">
        Compared with repeating the last price, the hybrid model’s error is {signedPoints(first)} points on day 1 and{' '}
        {signedPoints(last)} points after 30 days.{' '}
        {from >= 0 && `${from ? `From day ${from + 1} on` : 'On every day'} it is closer than the GRU, LSTM and KNN.`}
      </p>
    </Card>
  )
}

function StockGrid({ stocks }: { stocks: Analysis['stocks'] }) {
  const tickers = Object.keys(stocks)
  const best = (stock: string) => Math.min(...Object.values(stocks[stock]))
  const wins = TESTED_IDS.map((id) => ({ id, count: tickers.filter((s) => stocks[s][id] === best(s)).length })).sort(
    (a, b) => b.count - a.count
  )
  const own = wins.find((w) => w.id === 'hybrid')!.count
  return (
    <Card
      title={`Stock by stock: the hybrid model is the closest on ${own} of ${tickers.length}${wins[0].id === 'hybrid' && wins[1].count < own ? ', more than any other' : ''}`}
      note="On how many stocks each method has the smallest average error. The table below shows every stock."
    >
      <ul className="grid gap-x-10 gap-y-3 md:grid-cols-2">
        {wins.map((w) => (
          <li key={w.id} className={`text-sm ${w.id === 'hybrid' ? 'font-semibold' : ''}`}>
            <span className="flex justify-between gap-3">
              {TESTED[w.id].name}
              <span className="tabular-nums">{w.count}</span>
            </span>
            <span className="mt-1.5 block h-3 rounded-full bg-raised">
              <span className="block h-full rounded-full" style={{ width: `${(w.count / wins[0].count) * 100}%`, background: TESTED[w.id].color }} />
            </span>
          </li>
        ))}
      </ul>
      <div className="scroll-slim mt-7 max-h-[420px] overflow-auto pr-3 sm:pr-5" tabIndex={0} role="region" aria-label="Average error of every stock">
        <table className="w-full min-w-[620px] table-fixed text-sm tabular-nums">
          <caption className="sr-only">Average error per stock and model. The smallest in each row is highlighted.</caption>
          <thead className="sticky top-0 z-[1] bg-surface text-muted">
            <tr>
              <th scope="col" className="w-20 border-b py-2 text-left font-medium">
                Stock
              </th>
              {TESTED_IDS.map((id) => (
                <th key={id} scope="col" className={`border-b py-2 pr-2 text-right font-medium ${id === 'hybrid' ? 'w-40 text-ink' : ''}`}>
                  {TESTED[id].name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tickers.map((stock) => (
              <tr key={stock} className="border-b last:border-0">
                <th scope="row" className="py-1.5 text-left font-medium">
                  {stock}
                </th>
                {TESTED_IDS.map((id) => {
                  const value = stocks[stock][id]
                  return (
                    <td key={id} className="py-1 text-right">
                      <span className={`inline-block rounded-lg px-2 py-1 ${value === best(stock) ? 'bg-series/25 font-semibold' : 'text-muted'}`}>
                        {value.toFixed(1)}%
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

type ScoreProps = {
  test: string
  models: TestedModel[]
  value: (m: TestedModel) => number | null
  unit?: string
  higher?: boolean
  extra?: ReactNode
}

function Score({ test, models, value, unit = '', higher, extra }: ScoreProps) {
  const ranked = models
    .filter((m) => value(m) != null)
    .sort((a, b) => (higher ? value(b)! - value(a)! : value(a)! - value(b)!))
  const show = (m: TestedModel) => `${value(m)!.toLocaleString('en-US', { maximumFractionDigits: 2 }).replace('-', '−')}${unit}`
  const winner = ranked[0]
  const place = ranked.findIndex((m) => m.id === 'hybrid') + 1
  return (
    <li className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-3">
      <span className="font-medium">{test}</span>
      <span className="flex items-center gap-2">
        <span className="size-2.5 rounded-full" style={{ background: color(winner.id) }} aria-hidden />
        {winner.name}, {show(winner)}
      </span>
      <span className="text-sm text-muted">
        {place === 1 ? (
          <span className="inline-flex items-center gap-1.5 font-medium text-up">
            <Check className="size-4" aria-hidden /> Hybrid wins
          </span>
        ) : (
          `Hybrid is number ${place} of ${ranked.length}, ${show(ranked[place - 1])}`
        )}
        {extra && <span className="block">{extra}</span>}
      </span>
    </li>
  )
}
