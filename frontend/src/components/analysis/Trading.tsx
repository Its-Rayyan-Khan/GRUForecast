import { Scroll } from '@/components/Scroll'
import { Equation } from '@/components/Equation'
import { Lines } from '@/components/analysis/Lines'
import { Rule } from '@/components/analysis/parts'
import { Card } from '@/components/ui/card'
import type { Scope, StrategyId } from '@/lib/analysis'
import { percent, shortDate } from '@/lib/format'
import { mean, n, o, over, root, sub, v, word } from '@/lib/math'
import { MODELS } from '@/lib/models'

const STRATEGIES: Record<StrategyId, { name: string; color: string }> = {
  ...MODELS,
  hold: { name: 'Buy and hold', color: 'var(--ink)' },
  average: { name: 'Moving averages', color: 'var(--muted)' },
}

export function Trading({ scope }: { scope: Scope }) {
  const { dates, strategies } = scope.trading
  const ranked = [...strategies].sort((a, b) => b.return_percent - a.return_percent)
  const hybrid = strategies.find((s) => s.id === 'hybrid')!
  const hold = strategies.find((s) => s.id === 'hold')!
  const calmest = strategies.every((s) => s.drawdown_percent <= hybrid.drawdown_percent)
  const first = ranked[0].id === 'hybrid'
  return (
    <Card
      title={
        first
          ? `Following its calls turned $100 into $${(100 + hybrid.return_percent).toFixed(0)}, buying and holding gave $${(100 + hold.return_percent).toFixed(0)}`
          : `Following its calls gave ${percent(hybrid.return_percent)}${calmest ? ' with the smallest setback on the way' : ''}`
      }
      note={`Simulation on ${scope.stocks} stocks with equal weights. If a model expects a rise, the stock is held for 30 days, otherwise the money stays in cash. A new call comes every third day, and all running calls get an equal share. Each trade costs 0.1%.`}
    >
      <Lines
        label={`Value of $100 for every strategy. At the end: ${ranked.map((s) => `${STRATEGIES[s.id].name} ${percent(s.return_percent)}`).join(', ')}.`}
        x={dates}
        xText={(date) => shortDate(String(date))}
        yText={(value) => `$${value.toFixed(1)}`}
        tickText={(value) => `$${Math.round(value)}`}
        reference={{ value: 100 }}
        className="h-[clamp(280px,44vh,400px)]"
        series={(Object.keys(STRATEGIES) as StrategyId[]).map((id) => ({
          key: id,
          ...STRATEGIES[id],
          dotted: id === 'average',
          strong: id === 'hybrid',
          values: strategies.find((s) => s.id === id)!.value,
        }))}
      />
      <Scroll label="Trading results per strategy" className="mt-6">
        <table className="w-full min-w-[620px] text-sm tabular-nums">
          <caption className="sr-only">Trading results per strategy</caption>
          <thead className="text-muted">
            <tr className="border-b">
              {['Strategy', 'Return', 'Sharpe ratio', 'Largest setback', 'Volatility, a year', 'Time invested'].map((head, i) => (
                <th key={head} scope="col" className={`py-2 font-medium ${i ? 'pl-4 text-right' : 'text-left'}`}>{head}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ranked.map((s) => (
              <tr key={s.id} className={`border-b last:border-0 ${s.id === 'hybrid' ? 'font-semibold' : ''}`}>
                <th scope="row" className="py-2.5 text-left [font-weight:inherit]">
                  <span className="inline-flex items-center gap-2">
                    <span className="size-2.5 rounded-full" style={{ background: STRATEGIES[s.id].color }} aria-hidden />
                    {STRATEGIES[s.id].name}
                  </span>
                </th>
                <td className="text-right">{percent(s.return_percent)}</td>
                <td className="text-right">{s.sharpe.toFixed(2).replace('-', '−')}</td>
                <td className="text-right">{percent(s.drawdown_percent)}</td>
                <td className="text-right">{s.volatility_percent.toFixed(1)}%</td>
                <td className="text-right">{s.invested_percent.toFixed(0)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Scroll>
      <div className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        <Rule title="Sharpe ratio" note="Average daily return per unit of ups and downs, scaled to a year of 252 trading days. Higher is better.">
          <Equation label="Sharpe equals mean daily return divided by its standard deviation, times the square root of 252">
            {`${v('S')}${o('=')}${over(mean(v('r')), sub(v('σ'), v('r')))}${root(n(252))}`}
          </Equation>
        </Rule>
        <Rule title="Largest setback" note="The deepest fall from an earlier peak. V is the value on day t.">
          <Equation label="Drawdown equals the lowest value over time of V t divided by its earlier peak, minus 1">
            {`${v('D')}${o('=')}<munder><mi>min</mi>${v('t')}</munder><mrow><mo>(</mo>${over(sub(v('V'), v('t')), `<munder><mi>max</mi><mrow>${v('u')}${o('≤')}${v('t')}</mrow></munder>${sub(v('V'), v('u'))}`)}${o('−')}${n(1)}<mo>)</mo></mrow>`}
          </Equation>
        </Rule>
        <Rule title="Moving averages" note="A classic rule for comparison: hold a stock while its 12-day average is above its 21-day average.">
          <Equation label="Hold if the 12 day average is above the 21 day average">
            {`${word('hold if')}<mspace width="0.4em"/>${sub(v('M'), n(12))}${o('>')}${sub(v('M'), n(21))}`}
          </Equation>
        </Rule>
      </div>
      <p className="mt-4 max-w-[90ch] text-sm text-muted">
        This is one period of {dates.length} trading days. The hybrid model held stocks only {hybrid.invested_percent.toFixed(0)}% of the time,
        {hybrid.return_percent < hold.return_percent
          ? ` so it took less risk, but earned less than buying and holding (${percent(hold.return_percent)}) while prices rose.`
          : ' so in a strong rally it would earn less than buying and holding.'}{' '}
        Past results do not promise future ones.
      </p>
    </Card>
  )
}
