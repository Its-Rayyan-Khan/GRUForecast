import { Equation } from '@/components/Equation'
import { Lines } from '@/components/analysis/Lines'
import { Dot, Rule } from '@/components/analysis/parts'
import { Card } from '@/components/ui/card'
import { RIVALS, TESTED, type Scope } from '@/lib/analysis'
import { percent } from '@/lib/format'
import { brackets, guessed, n, o, over, real, sub, sum, v, word } from '@/lib/math'

/** Does the 80% range hold what it promises? */
export function Ranges({ scope }: { scope: Scope }) {
  const { raw, calibrated, models } = scope.ranges
  const others = RIVALS.map((id) => models[id].score)
  const [low, high] = [Math.min(...others), Math.max(...others)]
  return (
    <Card
      title={`The price range holds: ${models.hybrid.coverage.toFixed(0)}% of real prices ended up inside it`}
      note="Share of real prices inside the hybrid model’s range, for each forecast day. The goal is 80%."
    >
      <Lines
        label={`Coverage of the price range by day, before and after calibration. Average ${models.hybrid.coverage}% after calibration.`}
        x={raw.map((_, i) => i + 1)}
        ticks={[1, 5, 10, 15, 20, 25, 30]}
        xText={(day) => `Day ${day}`}
        yText={(value) => `${value.toFixed(1)}%`}
        tickText={(value) => `${value}%`}
        domain={[50, 100]}
        reference={{ value: 80, label: 'Goal 80%' }}
        series={[
          { key: 'calibrated', name: 'Shown on this website', color: 'var(--series)', values: calibrated, strong: true },
          { key: 'raw', name: 'Straight from the network', color: 'var(--series-alt)', values: raw },
        ]}
      />
      <div className="mt-5 grid gap-3">
        <Rule title="Pinball loss: how the network learns a range" note="For the low line q is 0.1, so a real price below it costs nine times as much as one above it.">
          <Equation label="Pinball loss of q equals the larger of q times y minus y hat and q minus 1 times y minus y hat">
            {`${sub(v('L'), v('q'))}${o('=')}<mi>max</mi><mrow><mo>(</mo>${v('q')}${brackets(`${v('y')}${o('−')}${guessed}`)}${o(',')}${brackets(`${v('q')}${o('−')}${n(1)}`)}${brackets(`${v('y')}${o('−')}${guessed}`)}<mo>)</mo></mrow>`}
          </Equation>
        </Rule>
        <Rule title="Coverage" note="The share of real prices between the low line l and the high line h.">
          <Equation label="Coverage equals the share of real prices between the low and the high line">
            {`${word('Coverage')}${o('=')}${over(n(100), v('n'))}${sum(v('i'))}${o('[')}${sub(v('l'), v('i'))}${o('≤')}${real}${o('≤')}${sub(v('h'), v('i'))}${o(']')}`}
          </Equation>
        </Rule>
      </div>
      <p className="mt-4 text-sm text-muted">
        The network’s own range was too narrow, so it is widened by its misses from January to April 2026, before this test. The
        other models give no range. If one is added to them afterwards in the same way, the interval scores are close:{' '}
        {models.hybrid.score.toFixed(1)} for the hybrid model, {low.toFixed(1)} to {high.toFixed(1)} for the others (lower is better).
      </p>
    </Card>
  )
}

/** Could the lead be luck? Block bootstrap of the difference in average error. */
export function Luck({ scope }: { scope: Scope }) {
  const { luck } = scope
  const low = Math.floor(Math.min(...luck.map((l) => l.low), 0) / 5) * 5
  const high = Math.ceil(Math.max(...luck.map((l) => l.high), 0) / 5) * 5
  const at = (value: number) => ((value - low) / (high - low)) * 100
  const least = Math.min(...luck.map((l) => l.ahead_percent))
  const ahead = luck.every((l) => l.lead > 0)
  return (
    <Card
      title={ahead ? `Could it be luck? The lead held in at least ${least.toFixed(0)}% of 4,000 re-runs` : 'Could the gaps be luck?'}
      note="The test days are drawn again at random, in blocks of ten, 4,000 times. The line holds 95% of the results, the dot is the measured lead in average error."
    >
      <ul className="space-y-5 text-sm">
        {luck.map((l) => (
          <li key={l.id}>
            <span className="flex flex-wrap justify-between gap-x-3">
              <span className="inline-flex items-center gap-2 font-medium">
                <Dot id={l.id} />
                Against {TESTED[l.id].name}
              </span>
              <span className="tabular-nums">
                <span className="font-semibold">{percent(l.lead)}</span>
                <span className="text-muted">, ahead in {l.ahead_percent.toFixed(0)}% of re-runs</span>
              </span>
            </span>
            <span className="relative mt-2 block h-5" role="img" aria-label={`95% of results between ${percent(l.low)} and ${percent(l.high)}`}>
              <span className="absolute inset-y-0 w-px bg-muted/60" style={{ left: `${at(0)}%` }} />
              <span className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-series/40" style={{ left: `${at(l.low)}%`, width: `${at(l.high) - at(l.low)}%` }} />
              <span className="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-series ring-2 ring-surface" style={{ left: `${at(l.lead)}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <p className="relative mt-1 h-5 text-xs text-muted tabular-nums">
        <span className="absolute left-0">{percent(low, 0)}</span>
        <span className="absolute -translate-x-1/2" style={{ left: `${at(0)}%` }}>0%</span>
        <span className="absolute right-0">{percent(high, 0)}</span>
      </p>
      <p className="flex justify-between text-sm text-muted">
        <span>Other model closer</span>
        <span>Hybrid closer</span>
      </p>
      <div className="mt-5">
        <Rule title="Lead in one re-run" note="E is the average error over the days drawn in that re-run.">
          <Equation label="Lead equals 1 minus hybrid error over other error, times 100">
            {`${word('Lead')}${o('=')}<mrow><mo>(</mo>${n(1)}${o('−')}${over(sub(v('E'), word('hybrid')), sub(v('E'), word('other')))}<mo>)</mo></mrow>${o('×')}${n('100%')}`}
          </Equation>
        </Rule>
      </div>
      <p className="mt-4 text-sm text-muted">
        Where a line crosses zero, a different period could reverse the order. Certainty at the usual 95% level would need the
        whole line on the right side.
      </p>
    </Card>
  )
}
