import { Lines } from '@/components/analysis/Lines'
import { Dot } from '@/components/analysis/parts'
import { Card } from '@/components/ui/card'
import { byId, TESTED, TESTED_IDS, type Scope } from '@/lib/analysis'
import { percent } from '@/lib/format'

export function Errors({ scope }: { scope: Scope }) {
  const { models } = scope
  const hybrid = byId(models, 'hybrid')
  const limit = Math.ceil(Math.max(...models.flatMap((m) => m.spread.percentiles.map(Math.abs))) / 10) * 10
  const at = (value: number) => ((value + limit) / (2 * limit)) * 100
  const marks = [-limit, -limit / 2, 0, limit / 2, limit]
  const straightest = [...models].sort((a, b) => Math.abs(a.spread.mean) - Math.abs(b.spread.mean))[0]
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card
        title={
          straightest.id === 'hybrid'
            ? 'On average it leans neither high nor low'
            : 'Which way do the errors lean?'
        }
        note="The box holds the middle half of all errors, the line nine out of ten. The gap in the box is the median, the dot the average."
      >
        <ul className="space-y-4 text-sm">
          {TESTED_IDS.map((id) => {
            const { percentiles: [p5, p25, p50, p75, p95], mean } = byId(models, id).spread
            const color = TESTED[id].color
            return (
              <li key={id}>
                <span className={`flex justify-between gap-3 ${id === 'hybrid' ? 'font-semibold' : ''}`}>
                  <span className="inline-flex items-center gap-2">
                    <Dot id={id} />
                    {TESTED[id].name}
                  </span>
                  <span className="tabular-nums">
                    <span className="font-normal text-muted">average </span>
                    {percent(mean)}
                  </span>
                </span>
                <span
                  className="relative mt-1.5 block h-6"
                  role="img"
                  aria-label={`${TESTED[id].name}: half of the errors lie between ${percent(p25)} and ${percent(p75)}, nine out of ten between ${percent(p5)} and ${percent(p95)}.`}
                >
                  <span className="absolute inset-y-0 left-1/2 w-px bg-muted/50" />
                  <span className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded-full" style={{ left: `${at(p5)}%`, width: `${at(p95) - at(p5)}%`, background: color }} />
                  <span className="absolute inset-y-1 rounded" style={{ left: `${at(p25)}%`, width: `${at(p75) - at(p25)}%`, background: color }} />
                  <span className="absolute inset-y-1 w-0.5 -translate-x-1/2 bg-surface" style={{ left: `${at(p50)}%` }} />
                  <span className="absolute top-1/2 size-2.5 -translate-1/2 rounded-full bg-ink ring-2 ring-surface" style={{ left: `${at(mean)}%` }} />
                </span>
              </li>
            )
          })}
        </ul>
        <p className="mt-3 flex justify-between text-xs text-muted tabular-nums">
          {marks.map((mark) => (
            <span key={mark}>{percent(mark, 0)}</span>
          ))}
        </p>
        <p className="mt-1 flex justify-between text-sm text-muted">
          <span>Forecast too low</span>
          <span>Forecast too high</span>
        </p>
      </Card>
      <Card
        title={`${hybrid.spread.within[10].toFixed(0)} of 100 forecasts land within 10% of the real price`}
        note="How many forecasts are at most this far off. A line further up means more forecasts close to the real price."
      >
        <Lines
          label="Share of forecasts within each error limit, for every model."
          x={hybrid.spread.within.map((_, i) => i)}
          ticks={[0, 5, 10, 15, 20, 25, 30]}
          xText={(x) => `At most ${x}% off`}
          axisText={(x) => `${x}%`}
          yText={(value) => `${value.toFixed(1)}%`}
          tickText={(value) => `${value}%`}
          domain={[0, 100]}
          className="h-80"
          series={TESTED_IDS.map((id) => ({
            key: id,
            name: TESTED[id].name,
            color: TESTED[id].color,
            dotted: id === 'naive',
            strong: id === 'hybrid',
            values: byId(models, id).spread.within,
          }))}
        />
      </Card>
    </div>
  )
}
