import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'

import { Section, SectionNav } from '@/components/Sections'
import { Change, ErrorNote, StockPicker } from '@/components/shared'
import { Equation } from '@/components/Equation'
import { Training } from '@/components/Training'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { explain, predict, type Explanation, type ModelInfo, type ModelStats, type Prediction, type Tickers } from '@/lib/api'
import { money, shortDate } from '@/lib/format'
import { brackets, guessed, n, o, over, root, sub, sum, sup, tilde, v, word } from '@/lib/math'
import { useLoad } from '@/lib/useLoad'
import { OUTLOOK } from '@/lib/outlook'

const LAYERS: Record<string, [string, string]> = {
  InputLayer: ['Input', 'The last 100 closes, scaled per ticker to 0–1'],
  GRU: ['GRU, 64 units', 'Learns local, sequential price patterns'],
  Dropout: ['Dropout, 25%', 'Regularisation, active in training only'],
  MultiHeadAttention: ['Multi-head self-attention', '4 heads weigh all 100 days against each other'],
  Add: ['Residual add', 'Adds the GRU output back to the attention output'],
  Cropping1D: ['Last price', 'Takes the last scaled close straight from the input'],
  LayerNormalization: ['Layer normalization', 'Keeps activations stable'],
  Dense: ['Dense', 'Turns the summary into 30 days × 3 numbers'],
  Reshape: ['Change per day', 'Low (Q10), expected (Q50) and high (Q90) change for each day'],
}
/** The last layer is an Add too: it puts the predicted change on top of the last price. */
const OUTPUT: [string, string] = ['Output', 'Last price plus change: low, expected and high for each day']

const low = sub(v('p'), word('low'))
const high = sub(v('p'), word('high'))
const time = (name: string) => sub(v(name), v('t'))
const MATH = {
  scale: `${time('x')}${o('=')}${over(`${time('p')}${o('−')}${low}`, `${high}${o('−')}${low}`)}`,
  memory: `${time('h')}${o('=')}${time('z')}${o('⊙')}${sub(v('h'), `${v('t')}${o('−')}${n(1)}`)}${o('+')}${brackets(`${n(1)}${o('−')}${time('z')}`)}${o('⊙')}${sub(tilde(v('h')), v('t'))}`,
  attention: `${v('A')}${o('=')}${word('softmax')}${brackets(over(`${v('Q')}${sup(v('K'), v('T'))}`, root(sub(v('d'), v('k')))))}${o(',')}<mspace width="0.6em"/>${sub(v('d'), v('k'))}${o('=')}${n(16)}`,
  output: `${sub(guessed, n(30))}${o('=')}${sub(v('x'), n(100))}${o('+')}${sum(`${v('j')}${o('=')}${n(1)}`, n(64))}${sub(v('w'), v('j'))}${sub(v('s'), v('j'))}${o('+')}${v('b')}`,
  money: `${word('price')}${o('=')}${guessed}${brackets(`${high}${o('−')}${low}`)}${o('+')}${low}`,
  odds: `${v('P')}${brackets(word('rise'))}${o('=')}${n(1)}${o('−')}${v('Φ')}${brackets(over(`${word('today')}${o('−')}${word('expected')}`, v('σ')))}`,
}

type Data = { inner: Explanation; forecast: Prediction }

const load = async (ticker: string): Promise<Data> => {
  const [inner, forecast] = await Promise.all([explain(ticker), predict(ticker, 30)])
  return { inner, forecast }
}

const argMax = (values: number[]) => values.indexOf(Math.max(...values))
/** A signed number with a real minus sign. */
const num = (value: number, digits = 3) => value.toFixed(digits).replace('-', '−')

type Props = { tickers: Tickers | null; symbol: string; onPick: (symbol: string) => void; info: ModelInfo | null; stats: ModelStats | null }

const STEPS = [
  ['overview', 'Overview'],
  ['step-1', 'Scaling'],
  ['step-2', 'GRU'],
  ['step-3', 'Attention'],
  ['step-4', 'Output'],
  ['step-5', 'Money'],
  ['step-6', 'Odds'],
  ['learning', 'Learning'],
] as const
const NETWORK = ['network', 'Full network'] as const

export function HowView({ tickers, symbol, onPick, info, stats }: Props) {
  const { data, error, retry, loading } = useLoad(load, symbol)
  return (
    <div className="space-y-5">
      <SectionNav label={data ? `${data.inner.ticker} forecast` : 'Calculation'} sections={data ? [...STEPS, NETWORK] : [NETWORK]} />
      <StockPicker tickers={tickers} symbol={symbol} onPick={onPick} />
      {error && <ErrorNote retry={retry}>{error}</ErrorNote>}
      {data ? (
        <div className={loading ? 'space-y-5 opacity-50' : 'space-y-5'} aria-busy={loading}>
          <Steps key={data.inner.ticker} {...data} />
        </div>
      ) : (
        loading && <Skeleton className="h-[640px]" />
      )}
      {data && stats && (
        <Section id="learning">
          <Training scaled={data.inner.scaled} ticker={data.inner.ticker} training={stats.training} />
        </Section>
      )}
      {info && (
        <Section id="network">
          <Architecture info={info} />
        </Section>
      )}
    </div>
  )
}

function Steps({ inner, forecast }: Data) {
  const { closes, dates, scaling, scaled, gru_states, gates, attention, dense, raw, calibrated, currency, ticker } = inner
  const count = closes.length
  const share = closes.map((_, day) => attention.reduce((sum, head) => sum + head[day], 0) / attention.length)
  const peak = argMax(share)
  // No day in any head gets even twice its equal share.
  const even = Math.max(...attention.flat()) * count < 2
  const [picked, setPicked] = useState<number | null>(null)
  const day = picked ?? peak
  const name = (i: number) =>
    dates ? shortDate(dates[i]) : i === count - 1 ? 'the last close' : `${count - 1 - i} days before the last close`

  const pick = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const position = Math.floor(((event.clientX - box.left) / box.width) * count)
    setPicked(Math.min(Math.max(position, 0), count - 1))
  }
  const marker = (
    <span
      className="pointer-events-none absolute inset-y-0 w-px bg-ink"
      style={{ left: `${((day + 0.5) / count) * 100}%` }}
    />
  )
  const plot = 'relative cursor-crosshair touch-pan-y'
  const cash = (value: number) => money(value, currency)
  const range = scaling.high - scaling.low
  const end = raw.length - 1
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
  const pushUp = sum(dense.contributions.filter((v) => v > 0))
  const pushDown = sum(dense.contributions.filter((v) => v < 0))
  const { chance_up_percent: up, direction } = forecast.outlook

  return (
    <>
      <Section id="overview">
        <Card
          title={`How the ${ticker} forecast is calculated`}
          note="These are the network’s real numbers. Move across a chart, or use the slider, to follow any of the 100 input days."
        >
          <input
            type="range"
            min={0}
            max={count - 1}
            value={day}
            aria-label="Input day"
            aria-valuetext={name(day)}
            onChange={(event) => setPicked(Number(event.target.value))}
            className="w-full accent-accent"
          />
          <p className="mt-1 text-sm" aria-live="polite">
            Following <span className="font-semibold">{name(day)}</span>, when {ticker} closed at {cash(closes[day])}.
          </p>
        </Card>
      </Section>

      <Step
        number={1}
        title="Scale the prices"
        note={`A $20 stock and a $700 stock must look alike to one shared model. So each price is placed between the lowest (0) and highest (1) close of the last ${scaling.days} days.`}
        math={
          <Formula
            math={MATH.scale}
            rule="scaled = (price − lowest) ÷ (highest − lowest)"
            lines={[
              `(${closes[day].toFixed(2)} − ${scaling.low.toFixed(2)}) ÷ (${scaling.high.toFixed(2)} − ${scaling.low.toFixed(2)})`,
            ]}
            result={num(scaled[day])}
          />
        }
      >
        <div className={`${plot} h-36`} onPointerMove={pick} onPointerDown={pick}>
          <PriceLine closes={closes} />
          {marker}
        </div>
      </Step>

      <Step
        number={2}
        title="GRU: remember the pattern"
        note="64 memory cells read the prices one day at a time. Two gates decide how much old memory to keep. Each row is a cell and each column a day: blue is positive, red is negative."
        math={
          <Formula
            title={`Cell ${gates.cell}, the strongest at the last close`}
            math={MATH.memory}
            rule="memory = update × old memory + (1 − update) × new idea"
            lines={[
              `update gate ${num(gates.update[day])}, reset gate ${num(gates.reset[day])}`,
              `${num(gates.update[day])} × ${num(gates.before[day])} + ${num(1 - gates.update[day])} × ${num(gates.candidate[day])}`,
            ]}
            result={num(gates.state[day])}
          />
        }
      >
        <div className={`${plot} h-44 overflow-hidden rounded-md`} onPointerMove={pick} onPointerDown={pick}>
          <StateMap states={gru_states} />
          {marker}
        </div>
      </Step>

      <Step
        number={3}
        title={even ? 'Attention: look at all days at once' : 'Attention: focus on the days that matter'}
        note={`Four heads compare all 100 days at once and share out 100% of their attention. ${
          even
            ? `For ${ticker} every day gets almost the same share, so this step works like an average over the whole period.`
            : `For ${ticker} the most goes to ${name(peak)}. This shows where the model looks, not why the price moves.`
        }`}
        math={
          <Formula
            math={MATH.attention}
            rule="attention = softmax(query × key ÷ √16)"
            lines={attention.map((head, i) => `head ${i + 1} gives this day ${(head[day] * 100).toFixed(1)}%`)}
            result={`${(share[day] * 100).toFixed(1)}% average`}
            after={`An even split would be ${(100 / count).toFixed(1)}%.`}
          />
        }
      >
        <div className={`${plot} grid grid-cols-1 gap-2`} onPointerMove={pick} onPointerDown={pick}>
          {attention.map((head, i) => (
            <Bars key={i} values={head} label={`Head ${i + 1}`} />
          ))}
          {marker}
        </div>
      </Step>

      <Step
        number={4}
        title="Second GRU and dense layer: make the forecast"
        note="A second GRU reads the attended days and ends with 64 summary numbers. Each is multiplied by a trained weight. Together they give the change from the last price: bars above the line push the day-30 expected price up, bars below push it down."
        math={
          <Formula
            math={MATH.output}
            rule="output = last price + sum of (summary × weight) + bias"
            lines={[`${num(dense.last, 4)} + ${num(pushUp, 4)} − ${num(-pushDown, 4)} + (${num(dense.bias, 4)})`]}
            result={num(dense.last + pushUp + pushDown + dense.bias, 4)}
            after="Day 30, expected, still on the 0 to 1 scale."
          />
        }
      >
        <Contributions values={dense.contributions} />
      </Step>

      <Step
        number={5}
        title="Turn the output back into money"
        note="The same layer gives a low and a high number too. Those two are moved apart by the small amount that made the range hold in testing. Then step 1 is reversed."
        math={
          <Formula
            math={MATH.money}
            rule="price = scaled × (highest − lowest) + lowest"
            lines={[`${num(calibrated[end][1], 4)} × ${range.toFixed(2)} + ${scaling.low.toFixed(2)}`]}
            result={cash(forecast.quantiles.q50[end])}
            after="Expected price on day 30."
          />
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {(['If it falls', 'Expected', 'If it rises'] as const).map((label, i) => {
            const price = [forecast.quantiles.q10, forecast.quantiles.q50, forecast.quantiles.q90][i][end]
            return (
              <dl key={label} className="rounded-xl bg-raised p-4 text-sm">
                <dt className="font-medium">{label}</dt>
                <dd className="mt-2 flex justify-between gap-2 text-muted">
                  Network <span className="text-ink tabular-nums">{num(raw[end][i])}</span>
                </dd>
                <dd className="flex justify-between gap-2 text-muted">
                  Adjusted <span className="text-ink tabular-nums">{num(calibrated[end][i])}</span>
                </dd>
                <dd className="mt-2 text-2xl font-semibold">{cash(price)}</dd>
                <dd>
                  <Change value={(price / forecast.current_price - 1) * 100} />
                </dd>
              </dl>
            )
          })}
        </div>
      </Step>

      <Step
        number={6}
        title="Work out the odds of a rise"
        note="The three prices describe a bell-shaped curve of possible outcomes on day 30. The part of the curve above today’s price is the model’s odds of a rise. Within 5 points of 50% the app says “no clear direction”."
        math={
          <Formula
            math={MATH.odds}
            rule="odds of a rise = area of the curve above today’s price"
            lines={[`today ${cash(forecast.current_price)}, expected ${cash(forecast.quantiles.q50[end])}`]}
            result={`${up.toFixed(1)}%, ${OUTLOOK[direction].label.toLowerCase()}`}
            after="Φ is the area under the bell curve. σ is the distance from the expected to the low or high price, divided by 1.28."
          />
        }
      >
        <Bell forecast={forecast} />
      </Step>
    </>
  )
}

type StepProps = { number: number; title: string; note: string; math: ReactNode; children: ReactNode }

function Step({ number, title, note, math, children }: StepProps) {
  return (
    <Section id={`step-${number}`}>
      <Card>
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div>
            <h2 className="font-semibold">
              {number}. {title}
            </h2>
            <p className="mt-1 mb-4 text-sm text-muted">{note}</p>
            {math}
          </div>
          <div className="self-center">{children}</div>
        </div>
      </Card>
    </Section>
  )
}

type FormulaProps = { title?: string; math: string; rule: string; lines: string[]; result: string; after?: string }

function Formula({ title, math, rule, lines, result, after }: FormulaProps) {
  return (
    <div className="rounded-lg bg-raised p-4 text-sm tabular-nums">
      {title && <p className="mb-1 text-muted">{title}</p>}
      <Equation label={rule} className="mb-2 text-base">{math}</Equation>
      <p className="font-medium">{rule}</p>
      {lines.map((line) => (
        <p key={line} className="mt-1 text-muted">
          {line}
        </p>
      ))}
      <p className="mt-1 text-xl font-semibold">= {result}</p>
      {after && <p className="mt-1 text-muted">{after}</p>}
    </div>
  )
}

function PriceLine({ closes }: { closes: number[] }) {
  const low = Math.min(...closes)
  const span = Math.max(...closes) - low || 1
  const points = closes.map((close, i) => `${i + 0.5},${96 - ((close - low) / span) * 92}`).join(' ')
  return (
    <svg viewBox={`0 0 ${closes.length} 100`} preserveAspectRatio="none" className="size-full border-b" aria-hidden>
      <polyline
        points={points}
        fill="none"
        stroke="var(--ink)"
        strokeWidth={2}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

function Contributions({ values }: { values: number[] }) {
  const sorted = [...values].sort((a, b) => b - a)
  const top = Math.max(...values.map(Math.abs)) || 1
  return (
    <div
      role="img"
      aria-label={`${values.filter((v) => v > 0).length} of ${values.length} summary numbers push the price up`}
      className="flex h-44 gap-0.5"
    >
      {sorted.map((value, i) => (
        <span key={i} className="relative flex-1">
          <span
            className={`absolute inset-x-0 ${value >= 0 ? 'bottom-1/2 rounded-t-[2px] bg-up' : 'top-1/2 rounded-b-[2px] bg-down'}`}
            style={{ height: `${(Math.abs(value) / top) * 50}%` }}
          />
        </span>
      ))}
    </div>
  )
}

/** The outcome curve on the last day: two half-bells joined at the expected price. */
function Bell({ forecast }: { forecast: Prediction }) {
  const { q10, q50, q90 } = forecast.quantiles
  const end = q50.length - 1
  const [low, middle, high, now] = [q10[end], q50[end], q90[end], forecast.current_price]
  const left = (middle - low) / 1.28155
  const right = (high - middle) / 1.28155
  const from = Math.min(middle - 3 * left, now)
  const to = Math.max(middle + 3 * right, now)
  const x = (price: number) => ((price - from) / (to - from)) * 100
  const y = (price: number) => 100 - 92 * Math.exp(-0.5 * ((price - middle) / (price < middle ? left : right)) ** 2)
  const area = (a: number, b: number) => {
    const steps = Array.from({ length: 81 }, (_, i) => a + ((b - a) * i) / 80)
    return `M${x(a)},100 ${steps.map((p) => `L${x(p)},${y(p)}`).join(' ')} L${x(b)},100Z`
  }
  const up = Math.round(forecast.outlook.chance_up_percent)
  return (
    <figure>
      <div className="relative h-48 border-b">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="size-full" aria-hidden>
          <path d={area(from, now)} fill="var(--down)" opacity={0.75} />
          <path d={area(now, to)} fill="var(--up)" opacity={0.75} />
        </svg>
        <span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${x(now)}%` }} />
      </div>
      <figcaption className="mt-2 flex flex-wrap justify-between gap-x-6 text-sm">
        <span className="font-medium text-down">{100 - up}% below</span>
        <span className="text-muted">The line is today’s price, {money(now, forecast.currency)}</span>
        <span className="font-medium text-up">{up}% above</span>
      </figcaption>
    </figure>
  )
}

const FLOW: [string, string, string][] = [
  ['Input', '100 × 1', '100 scaled closes'],
  ['GRU', '100 × 64', '64 memory cells per day'],
  ['Attention', '100 × 64', '4 heads, added to the GRU'],
  ['Second GRU', '64', 'One summary of all days'],
  ['Dense', '30 × 3', 'Low, expected, high change'],
  ['Add last price', '30 × 3', 'The finished forecast'],
]

/** How the size of the data changes on its way through the network. */
function Flow() {
  return (
    <figure>
      <ol className="grid gap-x-7 gap-y-3 sm:grid-cols-2 md:grid-cols-6">
        {FLOW.map(([name, shape, text], i) => (
          <li key={name} className={`relative rounded-xl p-4 ${i === 0 || i === FLOW.length - 1 ? 'bg-series/15' : 'bg-raised'}`}>
            <p className="text-sm font-medium">{name}</p>
            <p className="mt-1 text-lg font-semibold whitespace-nowrap tabular-nums">{shape}</p>
            <p className="mt-1 text-sm text-muted">{text}</p>
            {i > 0 && <span className="absolute top-1/2 -left-5 hidden -translate-y-1/2 text-muted md:block" aria-hidden>→</span>}
          </li>
        ))}
      </ol>
      <figcaption className="mt-3 text-sm text-muted">
        <span className="mx-[8.333%] hidden h-4 rounded-b-xl border-x-2 border-b-2 border-series/60 md:block" aria-hidden />
        <span className="block md:mt-2 md:text-center">The last price skips all layers and goes straight from the input to the final step.</span>
      </figcaption>
    </figure>
  )
}

function Architecture({ info }: { info: ModelInfo }) {
  return (
    <Card
      title="The full network"
      note={`${info.parameters.toLocaleString('en-US')} trained weights, read from the loaded model. Training penalises a wrong low, expected or high number differently (pinball loss), which is how it learns a range instead of a single price.`}
    >
      <Flow />
      <h3 className="mt-9 mb-4 text-sm font-medium">Layer by layer, with the number of weights</h3>
      <ol>
        {info.layers.map((layer, i) => {
          const output = i === info.layers.length - 1 && layer.type === 'Add'
          const [name, purpose] = output ? OUTPUT : (LAYERS[layer.type] ?? [layer.type, ''])
          const minor = layer.type === 'Dropout'
          return (
            <li key={layer.name} className="relative border-l-2 pb-4 pl-5 last:border-transparent last:pb-0">
              <span
                className={`absolute top-1.5 -left-[7px] size-3 rounded-full ring-4 ring-surface ${minor ? 'bg-line' : 'bg-series'}`}
                aria-hidden
              />
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className={minor ? 'text-muted' : 'font-medium'}>{name}</span>
                {layer.parameters > 0 && (
                  <span className="text-muted tabular-nums">{layer.parameters.toLocaleString('en-US')}</span>
                )}
              </div>
              {!minor && <p className="text-sm text-muted">{purpose}</p>}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

/** Diverging heatmap: cells are ordered by their average, so similar ones sit together. */
function StateMap({ states }: { states: number[][] }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!context) return
    const mean = (row: number[]) => row.reduce((a, b) => a + b, 0) / row.length
    const rows = [...states].sort((a, b) => mean(b) - mean(a))
    const strongest = Math.max(...rows.flat().map(Math.abs)) || 1
    const image = context.createImageData(rows[0].length, rows.length)
    rows.flat().forEach((value, i) => {
      const [r, g, b] = value >= 0 ? [51, 140, 237] : [236, 70, 71]
      image.data.set([r, g, b, 255 * Math.sqrt(Math.abs(value) / strongest)], i * 4)
    })
    context.putImageData(image, 0, 0)
  }, [states])

  return (
    <canvas
      ref={canvas}
      width={states[0].length}
      height={states.length}
      role="img"
      aria-label="Heatmap of the GRU cell values over the input days"
      className="size-full bg-raised [image-rendering:pixelated]"
    />
  )
}

function Bars({ values, label }: { values: number[]; label: string }) {
  const top = Math.max(...values)
  return (
    <div role="img" aria-label={`${label}: attention per input day`}>
      <p className="text-xs text-muted">
        {label}, peak {(top * 100).toFixed(1)}%
      </p>
      <div className="mt-1 flex h-10 items-end gap-px border-b">
        {values.map((value, i) => (
          <span key={i} className="flex-1 rounded-t-[1px] bg-series" style={{ height: `${(value / top) * 100}%` }} />
        ))}
      </div>
    </div>
  )
}
