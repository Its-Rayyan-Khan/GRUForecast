import { useState } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { Change, DataTable, ErrorNote, LegendKey, StockPicker } from '@/components/shared'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { compareModels, type ModelId, type ModelPaths, type ModelStats, type TestedModel, type Tickers } from '@/lib/api'
import { axisMoney, money, percent, shortDate } from '@/lib/format'
import { MODELS } from '@/lib/models'
import { useLoad } from '@/lib/useLoad'

const IDS = Object.keys(MODELS) as ModelId[]
const AXIS = { tick: { fill: 'var(--muted)', fontSize: 12 }, tickLine: false }
const HISTORY = 40

type Props = { tickers: Tickers | null; stats: ModelStats | null; symbol: string; onPick: (symbol: string) => void }

export function ModelsView({ tickers, stats, symbol, onPick }: Props) {
  const { data, error, loading } = useLoad(compareModels, symbol)
  return (
    <div className="space-y-5">
      <StockPicker tickers={tickers} symbol={symbol} onPick={onPick} />
      {error && <ErrorNote>{error}</ErrorNote>}
      {data ? (
        <div className={loading ? 'opacity-50' : undefined} aria-busy={loading}>
          <Paths data={data} />
        </div>
      ) : (
        loading && <Skeleton className="h-[560px]" />
      )}
      {stats && <Tested data={stats.backtest} />}
      {stats && <Published report={stats.report} />}
    </div>
  )
}

function Paths({ data }: { data: ModelPaths }) {
  const { ticker, currency, current_price: now, recent_prices, paths } = data
  const [hidden, setHidden] = useState<ModelId[]>([])
  const shown = IDS.filter((id) => !hidden.includes(id))
  const change = (id: ModelId) => (paths[id][29] / now - 1) * 100
  const opened = Object.fromEntries(IDS.map((id) => [id, now]))
  const points: Record<string, number>[] = [
    ...recent_prices.slice(-HISTORY).map((close, i) => ({ day: i - HISTORY + 1, close, ...(i === HISTORY - 1 && opened) })),
    ...paths.hybrid.map((_, i) => ({ day: i + 1, ...Object.fromEntries(IDS.map((id) => [id, paths[id][i]])) })),
  ]

  return (
    <Card
      title={`Five models, one question: where does ${ticker} go in 30 days?`}
      note="Every model gets the same 100 past prices. Select a model below to hide or show its line."
    >
      <div
        className="h-[clamp(280px,44vh,440px)]"
        role="img"
        aria-label={`Forecast for ${ticker} after 30 days. ${IDS.map((id) => `${MODELS[id].name} ${percent(change(id))}`).join(', ')}.`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis
              dataKey="day"
              type="number"
              domain={[1 - HISTORY, 30]}
              ticks={[-30, -15, 0, 15, 30]}
              tickFormatter={(day: number) => (day ? `${day > 0 ? '+' : '−'}${Math.abs(day)}d` : 'Last close')}
              {...AXIS}
              axisLine={{ stroke: 'var(--line)' }}
              tickMargin={8}
            />
            <YAxis
              domain={['auto', 'auto']}
              tickCount={6}
              tickFormatter={(value: number) => axisMoney(value, currency)}
              {...AXIS}
              axisLine={false}
              width={56}
            />
            <Tooltip
              cursor={{ stroke: 'var(--muted)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                const row = active ? payload?.[0]?.payload : null
                if (!row) return null
                return (
                  <div className="rounded-lg border bg-surface px-3 py-2 text-sm shadow-lg">
                    <p className="mb-1 text-muted">{row.day > 0 ? `Day ${row.day}` : row.day ? `${-row.day} days before` : 'Last close'}</p>
                    {row.day <= 0 && <p className="tabular-nums">{money(row.close, currency)}</p>}
                    {row.day > 0 &&
                      shown.map((id) => (
                        <p key={id} className="flex items-center gap-2 tabular-nums">
                          <span className="size-2 rounded-full" style={{ background: MODELS[id].color }} />
                          <span className="mr-4 text-muted">{MODELS[id].name}</span>
                          <span className="ml-auto font-medium">{money(row[id], currency)}</span>
                        </p>
                      ))}
                  </div>
                )
              }}
            />
            <ReferenceLine y={now} stroke="var(--muted)" strokeOpacity={0.6} />
            <Line dataKey="close" stroke="var(--ink)" strokeWidth={2} dot={false} isAnimationActive={false} />
            {[...shown].reverse().map((id) => (
              <Line
                key={id}
                dataKey={id}
                stroke={MODELS[id].color}
                strokeWidth={id === 'hybrid' ? 3.5 : 2}
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {IDS.map((id) => {
          const on = !hidden.includes(id)
          return (
            <li key={id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => setHidden(on ? [...hidden, id] : hidden.filter((h) => h !== id))}
                className={`flex h-full w-full flex-col rounded-xl border p-4 text-left transition-opacity hover:bg-raised ${on ? '' : 'opacity-45'}`}
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: MODELS[id].color }} aria-hidden />
                  {MODELS[id].name}
                </span>
                <Change value={change(id)} className="mt-1 text-2xl font-semibold" />
                <span className="text-sm">{money(paths[id][29], currency)}</span>
                <span className="mt-2 text-sm text-muted">{MODELS[id].how}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}

const look = (id: TestedModel['id']) => (id === 'naive' ? 'var(--muted)' : MODELS[id].color)

function Tested({ data }: { data: ModelStats['backtest'] }) {
  const ranked = [...data.models].sort((a, b) => a.mape - b.mape)
  const [from, to] = data.period
  const lines = Array.from({ length: 30 }, (_, i) => ({
    day: i + 1,
    ...Object.fromEntries(data.models.map((m) => [m.id, m.horizons[i]])),
  })) as Record<string, number>[]

  return (
    <Card
      title="Which model was closest to the real price?"
      note={`${data.forecasts.toLocaleString('en-US')} forecasts on ${data.tickers} stocks from ${shortDate(from)} to ${shortDate(to)}, ${to.slice(0, 4)}. No model had seen these dates in training. “No change” simply repeats the last price.`}
    >
      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-3">
        <Ranking
          title="Average error, all stocks (lower is better)"
          rows={ranked.map((m) => ({ id: m.id, name: m.name, value: m.mape, text: `${m.mape.toFixed(2)}%` }))}
        />
        <Ranking
          title="Average error, the 7 main stocks"
          rows={[...data.models]
            .sort((a, b) => a.main_mape - b.main_mape)
            .map((m) => ({ id: m.id, name: m.name, value: m.main_mape, text: `${m.main_mape.toFixed(2)}%` }))}
        />
        <Ranking
          title="Rise or fall called correctly after 30 days"
          note={`Always saying “rise” would score ${data.direction.rose_percent}%.`}
          rows={data.models
            .filter((m) => m.direction_percent != null)
            .sort((a, b) => b.direction_percent! - a.direction_percent!)
            .map((m) => ({ id: m.id, name: m.name, value: m.direction_percent!, text: `${m.direction_percent!.toFixed(1)}%` }))}
        />
      </div>

      <h3 className="mt-10 text-sm font-medium">Average error by days ahead</h3>
      <div className="my-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        {data.models.map((m) => (
          <LegendKey key={m.id} color={look(m.id)} dotted={m.id === 'naive'}>
            {m.name}
          </LegendKey>
        ))}
      </div>
      <div className="h-72" role="img" aria-label="Average error of every model grows with the number of days ahead.">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={lines} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis dataKey="day" ticks={[1, 5, 10, 15, 20, 25, 30]} {...AXIS} axisLine={{ stroke: 'var(--line)' }} tickMargin={8} />
            <YAxis tickFormatter={(value: number) => `${value}%`} {...AXIS} axisLine={false} width={40} />
            <Tooltip
              cursor={{ stroke: 'var(--muted)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                const row = active ? payload?.[0]?.payload : null
                return row ? (
                  <div className="rounded-lg border bg-surface px-3 py-2 text-sm tabular-nums shadow-lg">
                    <p className="mb-1 text-muted">Day {row.day}</p>
                    {data.models.map((m) => (
                      <p key={m.id} className="flex items-center gap-2">
                        <span className="size-2 rounded-full" style={{ background: look(m.id) }} />
                        <span className="mr-4 text-muted">{m.name}</span>
                        <span className="ml-auto font-medium">{row[m.id].toFixed(2)}%</span>
                      </p>
                    ))}
                  </div>
                ) : null
              }}
            />
            {[...data.models].reverse().map((m) => (
              <Line
                key={m.id}
                dataKey={m.id}
                stroke={look(m.id)}
                strokeWidth={m.id === 'hybrid' ? 3 : 2}
                strokeDasharray={m.id === 'naive' ? '1 6' : undefined}
                strokeLinecap="round"
                dot={false}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      <h3 className="mt-10 mb-3 text-sm font-medium">All figures</h3>
      <DataTable
        caption="Test results per model"
        head={['Model', 'Error', 'Error, 7 main stocks', 'Direction right', 'Parameters', 'Time per forecast', 'Gives a range']}
        highlight={ranked.findIndex((m) => m.id === 'hybrid')}
        rows={ranked.map((m) => [
          m.name,
          `${m.mape.toFixed(2)}%`,
          `${m.main_mape.toFixed(2)}%`,
          m.direction_percent != null ? `${m.direction_percent.toFixed(1)}%` : '–',
          m.parameters?.toLocaleString('en-US') ?? '–',
          m.inference_ms != null ? `${m.inference_ms} ms` : '–',
          m.id === 'hybrid' ? 'Yes' : 'No',
        ])}
      />
      <p className="mt-4 text-sm text-muted">
        The hybrid model’s 80% range held the real price {data.interval.calibrated_coverage_percent}% of the time (
        {data.interval.raw_coverage_percent}% before calibration). It learned from prices up to January 2026, the GRU, LSTM
        and KNN from prices before July 2025. Small gaps between models can be chance.
      </p>
    </Card>
  )
}

type RankingProps = {
  title: string
  note?: string
  rows: { id: TestedModel['id']; name: string; value: number; text: string }[]
}

function Ranking({ title, note, rows }: RankingProps) {
  const top = Math.max(...rows.map((r) => r.value))
  return (
    <div>
      <h3 className="mb-3 text-sm font-medium">{title}</h3>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id} className={`text-sm ${r.id === 'hybrid' ? 'font-semibold' : ''}`}>
            <span className="flex justify-between gap-3">
              {r.name} <span className="tabular-nums">{r.text}</span>
            </span>
            <span className="mt-1 block h-3 rounded-r bg-raised">
              <span className="block h-full rounded-r" style={{ width: `${(r.value / top) * 100}%`, background: look(r.id) }} />
            </span>
          </li>
        ))}
      </ul>
      {note && <p className="mt-3 text-sm text-muted">{note}</p>}
    </div>
  )
}

function Published({ report }: { report: ModelStats['report'] }) {
  return (
    <Card title="Results published in the report" note={`${report.source}. Measured on the report’s own validation data, so they differ from the test above.`}>
      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)]">
        <DataTable
          caption="Published model comparison"
          head={['Model', 'MAE', 'MAPE', 'Parameters', 'Time']}
          highlight={report.models.length - 1}
          rows={report.models.map((m) => [
            m.name,
            m.mae,
            `${m.mape.toFixed(2)}%`,
            m.parameters ?? '–',
            m.inference_ms ? `${m.inference_ms} ms` : '–',
          ])}
        />
        <DataTable
          caption="Published error by forecast horizon"
          head={['Horizon', 'MAE', 'MAPE']}
          rows={report.horizons.map((h) => [`Day ${h.day}`, h.mae, `${h.mape.toFixed(2)}%`])}
        />
        <DataTable
          caption="Published quantile performance"
          head={['Quantile', 'Pinball loss', 'Coverage']}
          rows={report.quantiles.map((q) => [q.name, q.pinball_loss, q.coverage ? `${q.coverage}%` : '–'])}
        />
      </div>
    </Card>
  )
}
