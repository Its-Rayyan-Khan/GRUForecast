import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Download } from 'lucide-react'

import { FanChart } from '@/components/FanChart'
import { Change, DataTable, ErrorNote, HorizonPicker, LegendKey, Stat } from '@/components/shared'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { errorMessage, predict, type Prediction, type Tickers } from '@/lib/api'
import { money, percent, plural, shortDate } from '@/lib/format'

const LIVE_PICKS = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'TSLA']
const OFFLINE_PICKS = ['AAPL', 'ADBE', 'ABNB', 'DIS', 'BLK', 'C']
const RUNS_KEY = 'gruforecast-runs'

type Run = { ticker: string; days: number; change: number }

function loadRuns(): Run[] {
  try {
    const runs = JSON.parse(localStorage.getItem(RUNS_KEY) ?? '[]')
    return Array.isArray(runs) ? runs : []
  } catch {
    return []
  }
}

function downloadCsv(p: Prediction) {
  const { q10, q50, q90 } = p.quantiles
  const rows = q50.map((median, i) =>
    [i + 1, p.forecast_dates?.[i] ?? '', q10[i].toFixed(2), median.toFixed(2), q90[i].toFixed(2)].join(',')
  )
  const blob = new Blob([['day,date,q10,q50,q90', ...rows].join('\n')], { type: 'text/csv' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `${p.ticker.replace(/\W/g, '-')}-forecast.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}

export function ForecastView({ tickers }: { tickers: Tickers | null }) {
  const [ticker, setTicker] = useState('AAPL')
  const [days, setDays] = useState(30)
  const [result, setResult] = useState<Prediction | null>(null)
  const [runs, setRuns] = useState(loadRuns)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const latest = useRef(0)

  const run = useCallback(async (symbol: string, horizon: number) => {
    const id = ++latest.current
    setTicker(symbol)
    setDays(horizon)
    setLoading(true)
    setError(null)
    try {
      const prediction = await predict(symbol, horizon)
      if (id !== latest.current) return
      setResult(prediction)
      setRuns((previous) => {
        const entry = { ticker: prediction.ticker, days: horizon, change: prediction.risk.end_change_percent }
        const rest = previous.filter((r) => r.ticker !== entry.ticker || r.days !== horizon)
        const next = [entry, ...rest].slice(0, 6)
        localStorage.setItem(RUNS_KEY, JSON.stringify(next))
        return next
      })
    } catch (err) {
      if (id === latest.current) setError(errorMessage(err))
    } finally {
      if (id === latest.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void run('AAPL', 30)
  }, [run])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const symbol = ticker.trim().toUpperCase()
    if (symbol) void run(symbol, days)
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
      <div className="grid gap-5 sm:max-lg:grid-cols-2">
        <Card>
          <form className="space-y-5" onSubmit={submit}>
            <div>
              <label htmlFor="ticker" className="mb-2 block text-sm font-medium">
                Ticker
              </label>
              <Input
                id="ticker"
                list="snapshots"
                value={ticker}
                autoComplete="off"
                spellCheck={false}
                className="uppercase"
                onChange={(event) => setTicker(event.target.value)}
              />
              <datalist id="snapshots">
                {tickers?.snapshots.map((symbol) => <option key={symbol} value={symbol} />)}
              </datalist>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {(tickers?.live ? LIVE_PICKS : OFFLINE_PICKS).map((symbol) => (
                  <button
                    key={symbol}
                    type="button"
                    onClick={() => void run(symbol, days)}
                    className="h-8 rounded-md bg-raised text-sm text-muted transition-colors hover:text-ink"
                  >
                    {symbol}
                  </button>
                ))}
              </div>
            </div>
            <HorizonPicker value={days} onChange={setDays} />
            <Button type="submit" className="w-full" disabled={loading || !ticker.trim()}>
              {loading ? 'Forecasting…' : 'Forecast'}
            </Button>
          </form>
        </Card>
        {runs.length > 0 && (
          <Card title="Recent forecasts">
            <ul className="-mx-2 -mt-1">
              {runs.map((r) => (
                <li key={`${r.ticker}-${r.days}`}>
                  <button
                    type="button"
                    onClick={() => void run(r.ticker, r.days)}
                    className="flex w-full items-baseline gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-raised"
                  >
                    <span className="font-medium">{r.ticker}</span>
                    <span className="text-muted">{plural(r.days, 'day')}</span>
                    <Change value={r.change} className="ml-auto" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      <div className="min-w-0 space-y-5">
        {error && <ErrorNote>{error}</ErrorNote>}
        {result ? (
          <Result prediction={result} live={tickers?.live ?? false} stale={loading} />
        ) : (
          loading && <Skeleton className="h-[560px]" />
        )}
      </div>
    </div>
  )
}

function Result({ prediction: p, live, stale }: { prediction: Prediction; live: boolean; stale: boolean }) {
  const { q10, q50, q90 } = p.quantiles
  const last = p.days_ahead - 1
  const cash = (value: number) => money(value, p.currency)
  const history = p.recent_prices.map((close, i) => {
    const before = p.recent_prices[i - 1]
    const ago = p.recent_prices.length - 1 - i
    const label = p.recent_dates ? shortDate(p.recent_dates[i]) : ago ? `${plural(ago, 'day')} before` : 'Last close'
    return [label, cash(close), before ? percent((close / before - 1) * 100, 2) : '–']
  })

  return (
    <div className={stale ? 'space-y-5 opacity-50 transition-opacity' : 'space-y-5 transition-opacity'} aria-busy={stale}>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-sm text-muted">
              <span className="font-semibold text-ink">{p.ticker}</span>, median forecast for{' '}
              {p.forecast_dates ? shortDate(p.forecast_dates[last]) : `day ${p.days_ahead}`}
            </h1>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
              <span className="text-5xl font-semibold tracking-tight">{cash(q50[last])}</span>
              <Change value={p.risk.end_change_percent} className="text-lg" />
            </p>
            <p className="mt-2 text-sm text-muted">
              Last close {cash(p.current_price)}
              {p.as_of ? `, ${shortDate(p.as_of)}` : ''}. Next day {cash(p.predicted_price)} (
              {percent(p.price_change_percent)}).
            </p>
          </div>
          <Button variant="quiet" data-export onClick={() => downloadCsv(p)}>
            <Download className="size-4" aria-hidden /> CSV
          </Button>
        </div>
        {p.data_source === 'snapshot' && (
          <p className="mt-4 rounded-lg bg-raised px-3 py-2 text-sm">
            {live
              ? 'Live prices are unavailable right now, so this uses a saved price history, not today’s market.'
              : 'Offline mode: this uses a saved price history, not today’s market. Add a Twelve Data key for live prices.'}
          </p>
        )}

        <Tabs defaultValue="chart" className="mt-4">
          <TabsList className="mb-4 border-b">
            <TabsTrigger value="chart">Chart</TabsTrigger>
            <TabsTrigger value="quantiles">Quantiles</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>
          <TabsContent value="chart">
            <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
              <LegendKey kind="ink">Close</LegendKey>
              <LegendKey kind="series">Median (Q50)</LegendKey>
              <LegendKey kind="band">80% interval (Q10 to Q90)</LegendKey>
            </div>
            <FanChart prediction={p} />
          </TabsContent>
          <TabsContent value="quantiles">
            <DataTable
              className="max-h-[420px]"
              caption={`Forecast quantiles for ${p.ticker}`}
              head={['Day', 'Q10', 'Q50', 'Q90', 'Median change']}
              rows={q50.map((median, i) => [
                p.forecast_dates ? `${i + 1} · ${shortDate(p.forecast_dates[i])}` : i + 1,
                cash(q10[i]),
                cash(median),
                cash(q90[i]),
                <Change key="change" value={(median / p.current_price - 1) * 100} />,
              ])}
            />
          </TabsContent>
          <TabsContent value="history">
            <DataTable
              className="max-h-[420px]"
              caption={`The ${history.length} closes given to the model for ${p.ticker}`}
              head={['Trading day', 'Close', 'Daily change']}
              rows={history.reverse()}
            />
          </TabsContent>
        </Tabs>
      </Card>

      <Card title={`Risk at day ${p.days_ahead}`}>
        <dl className="grid gap-5 sm:grid-cols-3">
          <Stat
            label="Value at Risk (90%)"
            value={cash(p.risk.value_at_risk)}
            note={`${p.risk.value_at_risk_percent.toFixed(1)}% per share. The model gives a 10% chance of losing more.`}
          />
          <Stat
            label="Upside to Q90"
            value={cash(p.risk.upside)}
            note={`${p.risk.upside_percent.toFixed(1)}% per share. The model gives a 10% chance of gaining more.`}
          />
          <Stat
            label="80% interval"
            value={`${cash(q10[last])} – ${cash(q90[last])}`}
            note={`${p.risk.band_width_percent.toFixed(1)}% of the last close. A wider interval means more uncertainty.`}
          />
        </dl>
      </Card>
    </div>
  )
}
