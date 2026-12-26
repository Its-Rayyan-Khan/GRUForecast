import { useEffect, useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { InsideModel } from '@/components/InsideModel'
import { DataTable, ErrorNote, LegendKey, Stat } from '@/components/shared'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage, getModel, type ModelInfo, type ModelStats, type Tickers } from '@/lib/api'

const LAYERS: Record<string, [string, string]> = {
  InputLayer: ['Input', 'The last 100 closes, scaled per ticker to 0–1'],
  GRU: ['GRU, 64 units', 'Learns local, sequential price patterns'],
  Dropout: ['Dropout, 25%', 'Regularisation, active in training only'],
  MultiHeadAttention: ['Multi-head self-attention', '4 heads weigh all 100 days against each other'],
  Add: ['Residual add', 'Adds the GRU output back to the attention output'],
  LayerNormalization: ['Layer normalization', 'Keeps activations stable'],
  Dense: ['Dense', '30 days × 3 quantiles'],
  Reshape: ['Output', 'Q10, Q50 and Q90 for each of 30 days'],
}

export function ModelView({ tickers }: { tickers: Tickers | null }) {
  const [model, setModel] = useState<{ info: ModelInfo; stats: ModelStats } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getModel().then(setModel, (err) => setError(errorMessage(err)))
  }, [])

  if (error) return <ErrorNote>{error}</ErrorNote>
  if (!model) return <Skeleton className="h-[600px]" />
  const { info, stats } = model
  const { report, backtest } = stats

  return (
    <div className="space-y-5">
      <InsideModel tickers={tickers} />
      <Card title="Published results" note={`${report.source}.`}>
        <dl className="grid grid-cols-2 gap-5 md:grid-cols-5">
          <Stat label="Price MAE" value={`$${report.overall.mae_usd}`} />
          <Stat label="MAPE" value={`${report.overall.mape_percent}%`} />
          <Stat label="Validation MAE" value={report.overall.validation_mae_normalized} note="normalized" />
          <Stat label="Quantile loss" value={report.overall.validation_quantile_loss} />
          <Stat label="Parameters" value={report.overall.parameters.toLocaleString('en-US')} />
        </dl>
      </Card>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card title="Architecture" note={`${info.parameters.toLocaleString('en-US')} trainable parameters, read from the loaded model.`}>
          <ol>
            {info.layers.map((layer) => {
              const [name, purpose] = LAYERS[layer.type] ?? [layer.type, '']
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

        <div className="space-y-5">
          <Card title="Comparison with baselines" note="From the report, Tables 5.2 and 5.6.">
            <DataTable
              caption="Model comparison"
              head={['Model', 'MAE', 'MAPE', 'Parameters', 'Inference']}
              highlight={report.models.length - 1}
              rows={report.models.map((m) => [
                m.name,
                m.mae,
                `${m.mape.toFixed(2)}%`,
                m.parameters ?? '–',
                m.inference_ms ? `${m.inference_ms} ms` : '–',
              ])}
            />
          </Card>
          <div className="grid gap-5 sm:grid-cols-2">
            <Card title="Error by horizon" note="From the report, Table 5.3.">
              <DataTable
                caption="Published error by forecast horizon"
                head={['Horizon', 'MAE', 'MAPE']}
                rows={report.horizons.map((h) => [`Day ${h.day}`, h.mae, `${h.mape.toFixed(2)}%`])}
              />
            </Card>
            <Card title="Quantile quality" note="From the report, Table 5.4.">
              <DataTable
                caption="Published quantile performance"
                head={['Quantile', 'Pinball loss', 'Coverage']}
                rows={report.quantiles.map((q) => [q.name, q.pinball_loss, q.coverage ? `${q.coverage}%` : '–'])}
              />
            </Card>
          </div>
        </div>
      </div>

      {backtest && <Backtest data={backtest} />}
    </div>
  )
}

function Backtest({ data }: { data: NonNullable<ModelStats['backtest']> }) {
  return (
    <Card
      title="Backtest of this app"
      note={`${data.forecasts.toLocaleString('en-US')} forecasts on ${data.tickers} tickers, made the way the app makes them: each uses only prices known on that day. This is stricter than the published validation, so the errors are higher.`}
    >
      <dl className="mb-8 grid grid-cols-2 gap-5 md:grid-cols-4">
        <Stat label="MAPE" value={`${data.mape_percent}%`} note={`$${data.mae_usd} MAE`} />
        <Stat label="No-change MAPE" value={`${data.naive_mape_percent}%`} note="Assumes the price stays at the last close" />
        {data.unseen_tickers.mape_percent && (
          <Stat
            label="MAPE on unseen tickers"
            value={`${data.unseen_tickers.mape_percent}%`}
            note={`${data.unseen_tickers.count} tickers not used in training`}
          />
        )}
        <Stat
          label="80% interval coverage"
          value={`${data.interval.calibrated_coverage_percent}%`}
          note={`${data.interval.raw_coverage_percent}% before calibration`}
        />
      </dl>
      <h3 className="text-sm font-medium">MAPE by days ahead</h3>
      <div className="my-3 flex flex-wrap gap-x-5 text-sm text-muted">
        <LegendKey kind="series">GRUForecast</LegendKey>
        <LegendKey kind="alt">No change</LegendKey>
      </div>
      <div className="h-64" role="img" aria-label="Forecast error grows with the number of days ahead, for the model and for the no-change baseline.">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data.horizons} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" />
            <XAxis
              dataKey="day"
              ticks={[1, 5, 10, 15, 20, 25, 30]}
              tick={{ fill: 'var(--muted)', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--line)' }}
              tickMargin={8}
            />
            <YAxis
              tickFormatter={(value: number) => `${value}%`}
              tick={{ fill: 'var(--muted)', fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              width={40}
            />
            <Tooltip
              cursor={{ stroke: 'var(--muted)', strokeWidth: 1 }}
              content={({ active, payload }) => {
                const row = active ? payload?.[0]?.payload : null
                return row ? (
                  <div className="rounded-lg border bg-surface px-3 py-2 text-sm tabular-nums shadow-lg">
                    <p className="mb-1 text-muted">Day {row.day}</p>
                    <p>GRUForecast {row.mape.toFixed(2)}%</p>
                    <p>No change {row.naive_mape.toFixed(2)}%</p>
                  </div>
                ) : null
              }}
            />
            <Line dataKey="naive_mape" stroke="var(--series-alt)" strokeWidth={2} dot={false} isAnimationActive={false} />
            <Line dataKey="mape" stroke="var(--series)" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}
