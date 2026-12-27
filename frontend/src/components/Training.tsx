import { Equation } from '@/components/Equation'
import { Lines } from '@/components/analysis/Lines'
import { Rule } from '@/components/analysis/parts'
import { Card } from '@/components/ui/card'
import type { ModelStats } from '@/lib/api'
import { brackets, guessed, n, o, sub, sum, sup, v } from '@/lib/math'

type Props = { scaled: number[]; ticker: string; training: ModelStats['training'] }

const pinball = `${v('L')}${o('=')}${sum(v('q'))}<mi>max</mi><mrow><mo>(</mo>${v('q')}${v('e')}${o(',')}${brackets(`${v('q')}${o('−')}${n(1)}`)}${v('e')}<mo>)</mo></mrow>`

/** How the hybrid model learned: its examples, what it minimises and how the error fell. */
export function Training({ scaled, ticker, training }: Props) {
  const { loss, val_loss: check, windows, tickers } = training
  const best = check.indexOf(Math.min(...check))
  const mirrored = scaled.map((x) => 1 - x)
  const last = scaled.length - 1
  const facts: [string, string][] = [
    ['Stocks', `${tickers.length}`],
    ['Examples', windows.toLocaleString('en-US')],
    ['One example', '100 days in, 30 days out'],
    ['Learned from', 'Prices before July 2025'],
    ['Checked on', 'July to December 2025'],
    ['Passes over the data', `${loss.length}, version ${best + 1} kept`],
  ]
  return (
    <Card
      title="How it learned"
      note="The six steps above use finished weights. This is how the network found them. It guesses, compares with what really happened, and moves every weight a little in the direction that lowers the miss."
    >
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        {facts.map(([name, value]) => (
          <div key={name} className="rounded-xl border p-3">
            <dt className="text-xs text-muted">{name}</dt>
            <dd className="mt-1 text-sm font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-8 grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <div className="min-w-0">
          <h3 className="font-semibold">Every price history also appears upside down</h3>
          <p className="mt-1 mb-4 text-sm text-muted">
            Most stocks rose in the learning period. A model could then simply learn “it always goes up”. In the mirrored copy
            every rise is a fall, so it must look at the shape instead. This is {ticker} today with its mirror image.
          </p>
          <Lines
            label={`Scaled prices of ${ticker} and the same prices mirrored`}
            className="h-56"
            x={scaled.map((_, i) => i - last)}
            ticks={[-last, -75, -50, -25, 0]}
            xText={(day) => (day === 0 ? 'Last close' : `${-Number(day)} days before`)}
            axisText={(day) => (day === 0 ? 'last' : `−${-Number(day)}`)}
            yText={(value) => value.toFixed(3)}
            tickText={(value) => value.toFixed(1)}
            domain={[0, 1]}
            series={[
              { key: 'real', name: 'Real', color: 'var(--series)', values: scaled, strong: true },
              { key: 'mirror', name: 'Mirrored', color: 'var(--series-alt)', values: mirrored },
            ]}
          />
        </div>
        <div className="min-w-0">
          <h3 className="font-semibold">When to stop</h3>
          <p className="mt-1 mb-4 text-sm text-muted">
            After each pass the model is checked on months it does not learn from. The version of pass {best + 1} did best there and is
            the one on this website. Learning longer lowered only the error on examples it already knew.
          </p>
          <Lines
            label={`Loss per pass. The check loss is lowest in pass ${best + 1}, ${check[best].toFixed(4)}.`}
            className="h-56"
            x={loss.map((_, i) => i + 1)}
            xText={(pass) => `Pass ${pass}`}
            axisText={String}
            yText={(value) => value.toFixed(4)}
            tickText={(value) => value.toFixed(3)}
            mark={{ at: best + 1, label: 'Kept' }}
            series={[
              { key: 'check', name: 'Loss on the check months', color: 'var(--series)', values: check, strong: true },
              { key: 'loss', name: 'Loss while learning', color: 'var(--series-alt)', values: loss },
            ]}
          />
        </div>
      </div>
      <div className="mt-8 grid gap-3 md:grid-cols-3">
        <Rule title="Mirror image" note="Applied to all 130 days of an example, input and answer alike.">
          <Equation label="Mirrored price equals 1 minus scaled price" className="text-base">
            {`${sup(sub(v('x'), v('t')), o('′'))}${o('=')}${n(1)}${o('−')}${sub(v('x'), v('t'))}`}
          </Equation>
        </Rule>
        <Rule title="What it minimises" note="The pinball loss of the three lines q = 0.1, 0.5 and 0.9, added up and averaged over the 30 days. e is the real price minus the forecast.">
          <Equation label="Loss equals the sum over q of the larger of q times e and q minus 1 times e, where e is real minus forecast" className="text-base">
            {pinball}
          </Equation>
        </Rule>
        <Rule title="Starting point" note="At first W is close to 0, so before any learning the forecast is today’s price. From there it learns only the change.">
          <Equation label="Forecast equals last price plus W times s plus b" className="text-base">
            {`${guessed}${o('=')}${sub(v('x'), n(100))}${o('+')}${v('W')}${v('s')}${o('+')}${v('b')}`}
          </Equation>
        </Rule>
      </div>
      <p className="mt-4 text-sm text-muted">
        The loss while learning is higher because a quarter of the memory cells is switched off at random then, and because those
        are other months.
      </p>
    </Card>
  )
}
