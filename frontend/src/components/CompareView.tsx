import { useEffect, useState, type FormEvent } from 'react'
import { Plus, X } from 'lucide-react'

import { FanChart } from '@/components/FanChart'
import { Section, SectionNav } from '@/components/Sections'
import { Change, DataTable, ErrorNote, HorizonPicker, LegendKey } from '@/components/shared'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { compare, errorMessage, type Comparison, type Prediction, type Tickers } from '@/lib/api'
import { money, percent } from '@/lib/format'
import { OUTLOOK } from '@/lib/outlook'

const MAX = 7
const SECTIONS = [
  ['choose', 'Choose stocks'],
  ['outlook', 'Outlook'],
  ['paths', 'Price paths'],
  ['figures', 'Figures'],
] as const

export function CompareView({ tickers }: { tickers: Tickers | null }) {
  const [edited, setEdited] = useState<string[] | null>(null)
  const selected = edited ?? tickers?.main ?? []
  const [draft, setDraft] = useState('')
  const [days, setDays] = useState(30)
  const [data, setData] = useState<Comparison | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const main = tickers?.main
  useEffect(() => {
    if (!main) return
    let current = true
    compare(main, 30)
      .then(
        (result) => current && setData(result),
        (err) => current && setError(errorMessage(err))
      )
      .finally(() => current && setLoading(false))
    return () => {
      current = false
    }
  }, [main])

  const add = (event: FormEvent) => {
    event.preventDefault()
    const symbol = draft.trim().toUpperCase()
    if (symbol && !selected.includes(symbol) && selected.length < MAX) setEdited([...selected, symbol])
    setDraft('')
  }

  const run = async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await compare(selected, days))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const shown = data && data.results.length > 0
  return (
    <div className="space-y-5">
      <SectionNav label="Compare stocks" sections={shown ? SECTIONS : SECTIONS.slice(0, 1)} />
      <Section id="choose">
        <Card>
          <div className="grid items-end gap-5 md:grid-cols-[minmax(0,1fr)_260px_auto]">
            <div>
              <label htmlFor="add" className="mb-2 block text-sm font-medium">
                Tickers ({selected.length} of {MAX})
              </label>
              <div className="flex flex-wrap gap-2">
                {selected.map((symbol) => (
                  <button
                    key={symbol}
                    type="button"
                    aria-label={`Remove ${symbol}`}
                    onClick={() => setEdited(selected.filter((s) => s !== symbol))}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-raised px-3 text-sm font-medium"
                  >
                    {symbol} <X className="size-3.5 text-muted" aria-hidden />
                  </button>
                ))}
                {selected.length < MAX && (
                  <form onSubmit={add} className="flex gap-2">
                    <Input
                      id="add"
                      list="compare-snapshots"
                      value={draft}
                      placeholder="Add ticker"
                      autoComplete="off"
                      className="w-32 uppercase placeholder:normal-case"
                      onChange={(event) => setDraft(event.target.value)}
                    />
                    <datalist id="compare-snapshots">
                      {tickers?.snapshots.map((symbol) => <option key={symbol} value={symbol} />)}
                    </datalist>
                    <Button type="submit" variant="quiet" aria-label="Add ticker" className="px-3">
                      <Plus className="size-4" aria-hidden />
                    </Button>
                  </form>
                )}
              </div>
            </div>
            <HorizonPicker value={days} onChange={setDays} />
            <Button onClick={() => void run()} disabled={loading || selected.length === 0}>
              {loading ? 'Comparing…' : 'Compare'}
            </Button>
          </div>
        </Card>
      </Section>

      {error && <ErrorNote>{error}</ErrorNote>}
      {data?.failures.map((f) => (
        <ErrorNote key={f.ticker}>
          <strong>{f.ticker}</strong>: {f.error}
        </ErrorNote>
      ))}
      {loading && !data && <Skeleton className="h-80" />}
      {shown && <Results results={data.results} stale={loading} />}
    </div>
  )
}

function Results({ results, stale }: { results: Prediction[]; stale: boolean }) {
  const days = results[0].days_ahead
  const sorted = [...results].sort((a, b) => b.risk.end_change_percent - a.risk.end_change_percent)
  return (
    <div className={stale ? 'space-y-5 opacity-50' : 'space-y-5'} aria-busy={stale}>
      <Section id="outlook">
        <Card
          title={`Which way each stock leans over ${days === 1 ? 'the next day' : `${days} days`}`}
          note="Green is the possible rise, red the possible fall, and the dot is the expected change. Sorted by expected change."
        >
          <RangePlot results={sorted} />
        </Card>
      </Section>
      <Section id="paths">
        <Card title="Price paths">
          <div className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
            <LegendKey color="var(--ink)">Past price</LegendKey>
            <LegendKey color="var(--up)" dotted>
              If it rises
            </LegendKey>
            <LegendKey color="var(--down)" dotted>
              If it falls
            </LegendKey>
          </div>
          <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3">
            {sorted.map((p) => (
              <figure key={p.ticker} className="min-w-0">
                <figcaption className="mb-2 flex items-baseline justify-between text-sm">
                  <span className="font-semibold">{p.ticker}</span>
                  <Outlook p={p} />
                </figcaption>
                <FanChart prediction={p} historyDays={30} compact />
              </figure>
            ))}
          </div>
        </Card>
      </Section>
      <Section id="figures">
        <Card title="Figures">
          <DataTable
            caption="Outlook per stock"
            head={['Stock', 'Outlook', 'Last close', 'If it falls', 'Expected', 'If it rises', 'Model’s odds of a rise']}
            rows={sorted.map((p) => {
              const change = (value: number) => <Change value={(value / p.current_price - 1) * 100} />
              return [
                p.ticker,
                <Outlook key="outlook" p={p} />,
                money(p.current_price, p.currency),
                change(p.quantiles.q10[days - 1]),
                change(p.quantiles.q50[days - 1]),
                change(p.quantiles.q90[days - 1]),
                `${Math.round(p.outlook.chance_up_percent)}%`,
              ]
            })}
          />
        </Card>
      </Section>
    </div>
  )
}

function Outlook({ p }: { p: Prediction }) {
  const { label, text, Icon } = OUTLOOK[p.outlook.direction]
  return (
    <span className={`inline-flex items-center gap-1 font-medium ${text}`}>
      <Icon className="size-[1em]" aria-hidden /> {label}
    </span>
  )
}

function RangePlot({ results }: { results: Prediction[] }) {
  const rows = results.map((p) => {
    const change = (value: number) => (value / p.current_price - 1) * 100
    const end = p.days_ahead - 1
    return {
      ticker: p.ticker,
      low: change(p.quantiles.q10[end]),
      mid: p.risk.end_change_percent,
      high: change(p.quantiles.q90[end]),
    }
  })
  const extent = Math.max(...rows.flatMap((r) => [Math.abs(r.low), Math.abs(r.high)]))
  const step = [1, 2, 5, 10, 20, 50, 100].find((s) => extent / s <= 4) ?? 200
  const max = Math.ceil(extent / step) * step
  const ticks = Array.from({ length: (2 * max) / step + 1 }, (_, i) => i * step - max)
  const x = (value: number) => `${((value + max) / (2 * max)) * 100}%`

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-4 px-1 text-sm">
      {rows.map((r) => (
        <div key={r.ticker} className="group contents">
          <span className="self-center font-medium">{r.ticker}</span>
          <div
            className="relative mx-3 h-11 rounded group-hover:bg-raised/50"
            tabIndex={0}
            role="img"
            aria-label={`${r.ticker}: expected ${percent(r.mid)}, range ${percent(r.low)} to ${percent(r.high)}`}
          >
            {ticks.map((t) => (
              <span
                key={t}
                className={t === 0 ? 'absolute inset-y-0 w-px bg-muted' : 'absolute inset-y-0 w-px bg-line'}
                style={{ left: x(t) }}
              />
            ))}
            <span
              className="absolute top-1/2 h-3 -translate-y-1/2 rounded-l-full bg-down"
              style={{ left: x(Math.min(r.low, 0)), right: `calc(100% - ${x(Math.min(r.high, 0))})` }}
            />
            <span
              className="absolute top-1/2 h-3 -translate-y-1/2 rounded-r-full bg-up"
              style={{ left: x(Math.max(r.low, 0)), right: `calc(100% - ${x(Math.max(r.high, 0))})` }}
            />
            <span
              className="absolute top-1/2 size-3 -translate-1/2 rounded-full bg-ink ring-2 ring-surface"
              style={{ left: x(r.mid) }}
            />
            <span className="pointer-events-none absolute -top-7 left-1/2 z-10 hidden -translate-x-1/2 rounded-md border bg-surface px-2 py-1 whitespace-nowrap tabular-nums shadow-lg group-focus-within:block group-hover:block">
              {percent(r.low)} to {percent(r.high)}
            </span>
          </div>
          <Change value={r.mid} className="justify-end self-center" />
        </div>
      ))}
      <span />
      <div className="relative mx-3 mt-1 h-5 text-xs text-muted tabular-nums">
        {ticks.map((t) => (
          <span key={t} className="absolute -translate-x-1/2" style={{ left: x(t) }}>
            {t === 0 ? '0%' : percent(t, 0)}
          </span>
        ))}
      </div>
      <span />
    </div>
  )
}
