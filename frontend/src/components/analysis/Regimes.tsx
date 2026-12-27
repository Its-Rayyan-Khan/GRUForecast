import { useState } from 'react'

import { Scroll } from '@/components/Scroll'
import { Equation } from '@/components/Equation'
import { Dot, Pill, Rule } from '@/components/analysis/parts'
import { Card } from '@/components/ui/card'
import { TESTED, TESTED_IDS, type Analysis, type Scope } from '@/lib/analysis'
import { percent } from '@/lib/format'
import { o, sub, v } from '@/lib/math'

export function Regimes({ scope, regimes }: { scope: Scope; regimes: Analysis['regimes'] }) {
  const [view, setView] = useState<'mape' | 'direction'>('mape')
  const higher = view === 'direction'
  const used = scope.regimes.map((r, i) => ({ ...r, name: regimes.names[i] })).filter((r) => r.forecasts > 0)
  const ahead = used.filter((r) => {
    const values = TESTED_IDS.map((id) => r[view]![id])
    return r[view]!.hybrid === (higher ? Math.max(...values) : Math.min(...values))
  }).length
  return (
    <Card
      title={
        ahead
          ? `Best in ${ahead === used.length ? `all ${ahead}` : `${ahead} of the ${used.length}`} market moods${higher ? ' at calling rise or fall' : ' by average error'}`
          : 'How does the market’s mood change the result?'
      }
      note="A hidden Markov model sorts every stock and day into one of four moods, from the return and the volatility of the last 20 days. It was fitted on prices before the test and never looks ahead."
    >
      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div>
          <h3 className="text-sm font-medium">Chance of tomorrow’s mood, given today’s</h3>
          <Scroll label="Transition probabilities between market moods, in percent" className="mt-3">
            <table className="w-full min-w-[420px] table-fixed border-separate border-spacing-1 text-sm tabular-nums">
              <caption className="sr-only">Transition probabilities between market moods, in percent</caption>
              <thead className="text-xs text-muted">
                <tr>
                  <th scope="col" className="w-24 text-left font-normal">Today</th>
                  {regimes.names.map((name) => (
                    <th key={name} scope="col" className="pb-1 font-normal">{name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {regimes.transition.map((row, i) => (
                  <tr key={regimes.names[i]}>
                    <th scope="row" className="text-left font-medium">{regimes.names[i]}</th>
                    {row.map((value, j) => (
                      <td
                        key={j}
                        className="h-11 rounded-md text-center font-medium"
                        style={{ background: `color-mix(in oklab, var(--series) ${Math.round(5 + Math.sqrt(value / 100) * 50)}%, transparent)` }}
                      >
                        {value < 1 ? value.toFixed(1) : value.toFixed(0)}%
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroll>
          <table className="mt-4 w-full text-sm tabular-nums">
            <caption className="sr-only">Typical return and volatility per mood</caption>
            <thead className="text-muted">
              <tr className="border-b">
                <th scope="col" className="py-2 text-left font-medium">Mood</th>
                <th scope="col" className="py-2 text-right font-medium">Return, 20 days</th>
                <th scope="col" className="py-2 text-right font-medium">Volatility, a year</th>
              </tr>
            </thead>
            <tbody>
              {regimes.names.map((name, i) => (
                <tr key={name} className="border-b last:border-0">
                  <th scope="row" className="py-2 text-left font-medium">{name}</th>
                  <td className="text-right">{percent(regimes.return_percent[i])}</td>
                  <td className="text-right">{regimes.volatility_percent[i].toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">Result by the mood on the day of the forecast</h3>
            <div className="flex gap-1">
              <Pill on={view === 'mape'} onClick={() => setView('mape')}>Average error</Pill>
              <Pill on={view === 'direction'} onClick={() => setView('direction')}>Direction right</Pill>
            </div>
          </div>
          <Scroll label="Scores per mood and model" className="mt-3">
            <table className="w-full min-w-[440px] border-separate border-spacing-1 text-sm tabular-nums">
              <caption className="sr-only">Scores per mood and model</caption>
              <thead className="text-muted">
                <tr>
                  <th scope="col" className="text-left font-medium">Model</th>
                  {used.map((r) => (
                    <th key={r.name} scope="col" className="pb-1 font-medium">
                      {r.name}
                      <span className="block text-xs font-normal">{r.forecasts.toLocaleString('en-US')} forecasts</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {TESTED_IDS.map((id) => (
                  <tr key={id}>
                    <th scope="row" className={`text-left whitespace-nowrap ${id === 'hybrid' ? 'font-semibold' : 'font-normal'}`}>
                      <span className="inline-flex items-center gap-2">
                        <Dot id={id} />
                        {TESTED[id].name}
                      </span>
                    </th>
                    {used.map((r) => {
                      const values = TESTED_IDS.map((x) => r[view]![x])
                      const [low, high] = [Math.min(...values), Math.max(...values)]
                      const value = r[view]![id]
                      const good = (higher ? value - low : high - value) / (high - low || 1)
                      return (
                        <td
                          key={r.name}
                          className={`h-10 rounded-md text-center ${good === 1 ? 'font-semibold' : ''}`}
                          style={{ background: `color-mix(in oklab, var(--series) ${Math.round(good * 40)}%, transparent)` }}
                        >
                          {value.toFixed(1)}%
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroll>
          <p className="mt-2 text-sm text-muted">Darker is better within each column. The best value is bold.</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <Rule title="Moving between moods" note="The chance of mood j tomorrow depends only on today’s mood i.">
              <Equation label="a i j equals the probability of state j tomorrow given state i today">
                {`${sub(v('a'), `${v('i')}${v('j')}`)}${o('=')}${v('P')}<mrow><mo>(</mo>${sub(v('s'), `${v('t')}${o('+')}<mn>1</mn>`)}${o('=')}${v('j')}${o('|')}${sub(v('s'), v('t'))}${o('=')}${v('i')}<mo>)</mo></mrow>`}
              </Equation>
            </Rule>
            <Rule title="Reading today’s mood" note="Yesterday’s belief moves one step on, then today’s return and volatility x update it.">
              <Equation label="alpha t of j is proportional to the likelihood of x t in state j times the sum over i of alpha t minus 1 of i times a i j">
                {`${sub(v('α'), v('t'))}<mrow><mo>(</mo>${v('j')}<mo>)</mo></mrow>${o('∝')}${sub(v('b'), v('j'))}<mrow><mo>(</mo>${sub(v('x'), v('t'))}<mo>)</mo></mrow><munder><mo>∑</mo>${v('i')}</munder>${sub(v('α'), `${v('t')}${o('−')}<mn>1</mn>`)}<mrow><mo>(</mo>${v('i')}<mo>)</mo></mrow>${sub(v('a'), `${v('i')}${v('j')}`)}`}
              </Equation>
            </Rule>
          </div>
        </div>
      </div>
    </Card>
  )
}
