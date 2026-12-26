import { useEffect, useRef, useState, type FormEvent, type PointerEvent, type ReactNode } from 'react'

import { FanChart } from '@/components/FanChart'
import { ErrorNote } from '@/components/shared'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  errorMessage,
  explain,
  predict,
  type Explanation,
  type Prediction,
  type Tickers,
} from '@/lib/api'
import { money, shortDate } from '@/lib/format'

type Data = { inner: Explanation; forecast: Prediction }

const argMax = (values: number[]) => values.indexOf(Math.max(...values))

export function InsideModel({ tickers }: { tickers: Tickers | null }) {
  const [ticker, setTicker] = useState('AAPL')
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [symbol, setSymbol] = useState('AAPL')

  useEffect(() => {
    let current = true
    Promise.all([explain(symbol), predict(symbol, 30)]).then(
      ([inner, forecast]) => {
        if (!current) return
        setData({ inner, forecast })
        setPicked(null)
        setError(null)
      },
      (err) => {
        if (current) setError(errorMessage(err))
      }
    )
    return () => {
      current = false
    }
  }, [symbol])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (ticker.trim()) setSymbol(ticker.trim().toUpperCase())
  }

  return (
    <Card
      title="Inside the model"
      note="Follow one stock through the network. Move across a chart, or use the slider, to inspect any of the 100 input days."
    >
      <form onSubmit={submit} className="mb-6 flex max-w-xs gap-2">
        <Input
          aria-label="Ticker to inspect"
          list="inside-snapshots"
          value={ticker}
          autoComplete="off"
          className="uppercase"
          onChange={(event) => setTicker(event.target.value)}
        />
        <datalist id="inside-snapshots">
          {tickers?.snapshots.map((symbol) => <option key={symbol} value={symbol} />)}
        </datalist>
        <Button type="submit" variant="quiet">
          Inspect
        </Button>
      </form>
      {error && (
        <div className="mb-5">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      {data ? <Stages data={data} picked={picked} onPick={setPicked} /> : !error && <Skeleton className="h-[640px]" />}
    </Card>
  )
}

function Stages({ data, picked, onPick }: { data: Data; picked: number | null; onPick: (day: number) => void }) {
  const { closes, dates, gru_states, attention, ticker, currency } = data.inner
  const count = closes.length
  const share = closes.map((_, day) => attention.reduce((sum, head) => sum + head[day], 0) / attention.length)
  const peak = argMax(share)
  const day = picked ?? peak
  const name = (i: number) =>
    dates ? shortDate(dates[i]) : i === count - 1 ? 'the last close' : `${count - 1 - i} days before the last close`

  const pick = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const position = Math.floor(((event.clientX - box.left) / box.width) * count)
    onPick(Math.min(Math.max(position, 0), count - 1))
  }
  const marker = (
    <span
      className="pointer-events-none absolute inset-y-0 w-px bg-ink"
      style={{ left: `${((day + 0.5) / count) * 100}%` }}
    />
  )
  const plot = 'relative cursor-crosshair touch-pan-y'

  return (
    <div className="space-y-7">
      <Stage number={1} title="Input: 100 closing prices" note={`The scaled prices of ${ticker} enter one day at a time.`}>
        <div className={`${plot} h-32`} onPointerMove={pick} onPointerDown={pick}>
          <PriceLine closes={closes} />
          {marker}
        </div>
      </Stage>

      <Stage
        number={2}
        title="GRU: 64 memory cells"
        note="Each row is one cell and each column one day. Blue is positive, red is negative, and stronger colour means a larger value."
      >
        <div className={`${plot} h-44 overflow-hidden rounded-md`} onPointerMove={pick} onPointerDown={pick}>
          <StateMap states={gru_states} />
          {marker}
        </div>
      </Stage>

      <Stage
        number={3}
        title="Attention: which days matter"
        note={`Each row is one attention head; each bar is the share of attention a day receives. For ${ticker} the most goes to ${name(peak)}.`}
      >
        <div className={`${plot} grid grid-cols-1 gap-2`} onPointerMove={pick} onPointerDown={pick}>
          {attention.map((head, i) => (
            <Bars key={i} values={head} label={`Head ${i + 1}`} />
          ))}
          {marker}
        </div>
      </Stage>

      <div>
        <input
          type="range"
          min={0}
          max={count - 1}
          value={day}
          aria-label="Input day"
          aria-valuetext={name(day)}
          onChange={(event) => onPick(Number(event.target.value))}
          className="w-full accent-accent"
        />
        <p className="mt-1 text-sm" aria-live="polite">
          <span className="font-medium">{name(day).replace(/^t/, 'T')}</span>
          <span className="text-muted">
            : closed at {money(closes[day], currency)} and receives {(share[day] * 100).toFixed(1)}% of the
            attention. An even split would be {(100 / count).toFixed(1)}%.
          </span>
        </p>
      </div>

      <Stage
        number={4}
        title="Output: 30 days of Q10, Q50 and Q90"
        note="A second GRU sums up the attended sequence, and a dense layer turns that into the forecast. The line is the median and the band is the calibrated 80% interval."
      >
        <FanChart prediction={data.forecast} historyDays={100} />
      </Stage>
    </div>
  )
}

type StageProps = { number: number; title: string; note: string; children: ReactNode }

function Stage({ number, title, note, children }: StageProps) {
  return (
    <section>
      <h3 className="text-sm font-semibold">
        {number}. {title}
      </h3>
      <p className="mt-0.5 mb-3 max-w-[80ch] text-sm text-muted">{note}</p>
      {children}
    </section>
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
