import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, CircleAlert, Minus } from 'lucide-react'

import { percent } from '@/lib/format'
import { cn } from '@/lib/utils'

const HORIZONS = [1, 5, 7, 14, 30]

export function HorizonPicker({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Trading days ahead</legend>
      <div className="grid grid-cols-5 rounded-lg border bg-page p-1">
        {HORIZONS.map((days) => (
          <button
            key={days}
            type="button"
            aria-pressed={value === days}
            onClick={() => onChange(days)}
            className={cn(
              'h-8 rounded-md text-sm font-medium tabular-nums transition-colors',
              value === days ? 'bg-raised text-ink' : 'text-muted hover:text-ink'
            )}
          >
            {days}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export function Change({ value, className }: { value: number; className?: string }) {
  const direction = Math.sign(Number(value.toFixed(1)))
  const Icon = [ArrowDown, Minus, ArrowUp][direction + 1]
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 font-medium tabular-nums',
        ['text-down', 'text-muted', 'text-up'][direction + 1],
        className
      )}
    >
      <Icon className="size-[1em]" aria-hidden />
      {percent(value)}
    </span>
  )
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-xl font-semibold">{value}</dd>
      {note && <dd className="mt-0.5 text-sm text-muted">{note}</dd>}
    </div>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex gap-2 rounded-lg border border-down/50 p-3 text-sm">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-down" aria-hidden />
      <span>{children}</span>
    </p>
  )
}

type TableProps = {
  caption: string
  head: string[]
  rows: ReactNode[][]
  highlight?: number
  className?: string
}

/** First column is a row header; every other column holds right-aligned figures. */
export function DataTable({ caption, head, rows, highlight, className }: TableProps) {
  return (
    <div className={cn('overflow-auto', className)}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="sticky top-0 bg-surface text-muted">
          <tr>
            {head.map((cell, i) => (
              <th
                key={cell}
                scope="col"
                className={cn(
                  'border-b px-3 py-2 font-medium whitespace-nowrap first:pl-0 last:pr-0',
                  i ? 'text-right' : 'text-left'
                )}
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {rows.map((row, r) => (
            <tr key={r} className={cn('border-b last:border-0', r === highlight && 'font-semibold')}>
              {row.map((cell, i) =>
                i ? (
                  <td key={i} className="px-3 py-2 text-right whitespace-nowrap last:pr-0">
                    {cell}
                  </td>
                ) : (
                  <th key={i} scope="row" className="py-2 pr-3 text-left [font-weight:inherit]">
                    {cell}
                  </th>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function LegendKey({ kind, children }: { kind: 'ink' | 'series' | 'alt' | 'band'; children: ReactNode }) {
  const mark = {
    ink: 'h-0.5 bg-ink',
    series: 'h-0.5 bg-series',
    alt: 'h-0.5 bg-series-alt',
    band: 'h-3 rounded-sm bg-series/25',
  }[kind]
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cn('w-4', mark)} aria-hidden />
      {children}
    </span>
  )
}
