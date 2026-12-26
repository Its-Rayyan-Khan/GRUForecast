import { useCallback, useState } from 'react'
import { ArrowDown, ArrowUp, Download, Info, Minus } from 'lucide-react'

import { FanChart } from '@/components/FanChart'
import { ChanceBar, Change, DataTable, ErrorNote, HorizonPicker, StockPicker } from '@/components/shared'
import { ReasonsSection } from '@/components/ReasonsSection'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { predict, type ModelStats, type Prediction, type Tickers } from '@/lib/api'
import { COMPANIES, logoOf } from '@/lib/companies'
import { money, percent, plural, shortDate } from '@/lib/format'
import { useLoad } from '@/lib/useLoad'
import { OUTLOOK } from '@/lib/outlook'
import { cn } from '@/lib/utils'

const STAKE = 1000
const MONTHS_3 = 63 // trading days

function downloadCsv(p: Prediction) {
  const { q10, q50, q90 } = p.quantiles
  const rows = q50.map((expected, i) =>
    [i + 1, p.forecast_dates?.[i] ?? '', q10[i].toFixed(2), expected.toFixed(2), q90[i].toFixed(2)].join(',')
  )
  const blob = new Blob([['day,date,low,expected,high', ...rows].join('\n')], { type: 'text/csv' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = `${p.ticker.replace(/\W/g, '-')}-forecast.csv`
  link.click()
  URL.revokeObjectURL(link.href)
}

type Props = {
  tickers: Tickers | null
  stats: ModelStats | null
  symbol: string
  onPick: (symbol: string) => void
}

export function ForecastView({ tickers, stats, symbol, onPick }: Props) {
  const [days, setDays] = useState(30)
  const load = useCallback((ticker: string) => predict(ticker, days), [days])
  const { data, error, loading } = useLoad(load, symbol)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <StockPicker tickers={tickers} symbol={symbol} onPick={onPick} />
        <div className="w-full sm:w-64">
          <HorizonPicker value={days} onChange={setDays} />
        </div>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {data ? (
        <Result prediction={data} stale={loading || Boolean(error)} stats={stats} />
      ) : (
        loading && <Skeleton className="h-[640px]" />
      )}
    </div>
  )
}

type ResultProps = { prediction: Prediction; stale: boolean; stats: ModelStats | null }

function Result({ prediction: p, stale, stats }: ResultProps) {
  const { q10, q50, q90 } = p.quantiles
  const last = p.days_ahead - 1
  const cash = (value: number) => money(value, p.currency)
  const change = (value: number) => (value / p.current_price - 1) * 100
  const { label, text, Icon } = OUTLOOK[p.outlook.direction]
  const right = stats?.backtest.direction.clear_correct_percent
  const history = p.recent_prices.map((close, i) => {
    const before = p.recent_prices[i - 1]
    const ago = p.recent_prices.length - 1 - i
    const day = p.recent_dates ? shortDate(p.recent_dates[i]) : ago ? `${plural(ago, 'day')} before` : 'Last close'
    return [day, cash(close), before ? <Change key="change" value={(close / before - 1) * 100} /> : '–']
  })

  return (
    <div className={stale ? 'space-y-5 opacity-50 transition-opacity' : 'space-y-5 transition-opacity'} aria-busy={stale}>
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex items-center gap-4">
            {logoOf(p.ticker) && (
              <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-white p-1.5 ring-1 ring-line">
                <img src={logoOf(p.ticker)} alt="" className="max-h-full w-full object-contain" />
              </span>
            )}
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-balance sm:text-2xl">
                {COMPANIES[p.ticker] ?? p.ticker}
              </h1>
              <p className="text-sm text-muted">
                {p.ticker}, last 3 months and the next {plural(p.days_ahead, 'trading day')}
              </p>
            </div>
          </div>
          <p className="flex items-center gap-2 text-sm text-muted">
            <span className={cn('size-2 rounded-full', p.data_source === 'live' ? 'bg-up' : 'bg-muted')} aria-hidden />
            {p.data_source === 'live' ? 'Live from the market' : 'Saved copy'}
            {p.as_of && `, latest close ${shortDate(p.as_of)}`}
          </p>
        </div>
        <Tabs defaultValue="chart">
          <div className="mb-4 flex items-end justify-between gap-3 border-b">
            <TabsList>
              <TabsTrigger value="chart">Chart</TabsTrigger>
              <TabsTrigger value="days">Day by day</TabsTrigger>
              <TabsTrigger value="history">3-month history</TabsTrigger>
            </TabsList>
            <Button variant="quiet" className="mb-2" data-export onClick={() => downloadCsv(p)}>
              <Download className="size-4" aria-hidden /> <span className="max-sm:sr-only">CSV</span>
            </Button>
          </div>
          <TabsContent value="chart">
            <FanChart prediction={p} />
          </TabsContent>
          <TabsContent value="days">
            <DataTable
              className="max-h-[460px]"
              caption={`Daily forecast for ${p.ticker}`}
              head={['Day', 'If it falls', 'Change', 'Expected', 'Change ', 'If it rises', 'Change  ']}
              rows={q50.map((expected, i) => [
                p.forecast_dates ? `${i + 1} · ${shortDate(p.forecast_dates[i])}` : i + 1,
                ...[q10[i], expected, q90[i]].flatMap((value, k) => [
                  cash(value),
                  <Change key={k} value={change(value)} />,
                ]),
              ])}
            />
          </TabsContent>
          <TabsContent value="history">
            <DataTable
              className="max-h-[460px]"
              caption={`${p.ticker} closing prices over the last 3 months`}
              head={['Trading day', 'Close', 'Daily change']}
              rows={history.slice(-MONTHS_3).reverse()}
            />
          </TabsContent>
        </Tabs>
      </Card>
      <Card>
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <h2 className="text-sm text-muted">
              <span className="font-semibold text-ink">{p.ticker}</span> by{' '}
              {p.forecast_dates ? shortDate(p.forecast_dates[last]) : `day ${p.days_ahead}`}, last close{' '}
              {cash(p.current_price)}
              {p.as_of && ` on ${shortDate(p.as_of)}`}
            </h2>
            <p className={`mt-2 mb-4 flex items-center gap-2.5 text-2xl sm:text-3xl font-semibold tracking-tight ${text}`}>
              <Icon className="size-7 shrink-0" aria-hidden />
              {label}
            </p>
            <ChanceBar up={p.outlook.chance_up_percent} />
          </div>
          <dl className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-3">
            <Scenario title="If it rises" quantile="Q90, high" kind="up" value={q90[last]} p={p} />
            <Scenario title="Expected" quantile="Q50, middle" kind="expected" value={q50[last]} p={p} />
            <Scenario title="If it falls" quantile="Q10, low" kind="down" value={q10[last]} p={p} />
          </dl>
        </div>
        <ReasonsSection prediction={p} stats={stats} />
        {right != null && (
          <p className="mt-5 flex gap-2.5 rounded-xl bg-raised p-4 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            <span>
              <strong>Track record: {Math.round(right)} of 100 calls right.</strong> That is how often its 30-day rise or
              fall calls came true from {shortDate(stats!.backtest.period[0])} to{' '}
              {shortDate(stats!.backtest.period[1])}. Always saying “rise” would have scored{' '}
              {Math.round(stats!.backtest.direction.rose_percent)}, so do not invest on the direction alone. The range of
              possible gain and loss is the more dependable part: it held the real price{' '}
              {Math.round(stats!.backtest.interval.calibrated_coverage_percent)}% of the time.
            </span>
          </p>
        )}
        <p className="mt-4 max-w-[100ch] text-sm text-muted">
          The green and red figures mark an 80% range. The model gives a 10% chance of ending above the green path and a
          10% chance of ending below the red one.
        </p>
        {p.data_source === 'snapshot' && (
          <p className="mt-4 max-w-[100ch] text-sm text-muted">
            <span className="font-medium text-ink">Why these prices are saved: </span>
            {p.data_note ??
              'no Twelve Data key is set. Put one in backend/.env and restart the app to load live prices.'}
          </p>
        )}
      </Card>
    </div>
  )
}

type ScenarioProps = { title: string; quantile: string; kind: 'up' | 'expected' | 'down'; value: number; p: Prediction }

function Scenario({ title, quantile, kind, value, p }: ScenarioProps) {
  const change = (value / p.current_price - 1) * 100
  const Icon = { up: ArrowUp, expected: Minus, down: ArrowDown }[kind]
  const tone = {
    up: 'bg-up/10 text-up',
    expected: 'bg-raised text-ink',
    down: 'bg-down/10 text-down',
  }[kind]
  return (
    <div className={`rounded-xl p-4 ${tone}`}>
      <dt className="flex items-center gap-1.5 text-sm font-medium">
        {kind !== 'expected' && <Icon className="size-4" aria-hidden />}
        {title}
      </dt>
      <dd className="text-xs text-muted">{quantile}</dd>
      <dd className="mt-1 text-3xl font-semibold tracking-tight">{percent(change)}</dd>
      <dd className="mt-1 text-sm text-ink">{money(value, p.currency)} a share</dd>
      <dd className="text-sm text-muted">
        {money(STAKE, p.currency).replace('.00', '')} becomes{' '}
        {money(STAKE * (1 + change / 100), p.currency).replace(/\.\d+$/, '')}
      </dd>
    </div>
  )
}
