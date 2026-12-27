import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, CircleAlert, Minus } from 'lucide-react'

import { Scroll } from '@/components/Scroll'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { Tickers } from '@/lib/api'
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

export function ErrorNote({ children, retry }: { children: ReactNode; retry?: boolean }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-down/50 p-3 text-sm">
      <p className="flex min-w-0 gap-2">
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-down" aria-hidden />
        <span className="min-w-0">{children}</span>
      </p>
      {retry && (
        <Button variant="quiet" onClick={() => window.location.reload()}>
          Reload the page
        </Button>
      )}
    </div>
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
    <Scroll label={caption} className={cn('overflow-auto', className)}>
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
    </Scroll>
  )
}

type PickerProps = { tickers: Tickers | null; symbol: string; onPick: (symbol: string) => void }

/** The featured stocks as buttons, and a field for any other ticker. */
export function StockPicker({ tickers, symbol, onPick }: PickerProps) {
  const [draft, setDraft] = useState('')
  const listId = useId()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (draft.trim()) onPick(draft.trim().toUpperCase())
    setDraft('')
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {tickers?.main.map((ticker) => (
        <button
          key={ticker}
          type="button"
          aria-pressed={ticker === symbol}
          onClick={() => onPick(ticker)}
          className={cn(
            'h-10 rounded-lg px-3 text-sm font-medium transition-colors',
            ticker === symbol ? 'bg-ink text-page' : 'text-muted hover:bg-raised hover:text-ink'
          )}
        >
          {ticker}
        </button>
      ))}
      <form onSubmit={submit} className="flex gap-2">
        <Input
          aria-label="Another ticker"
          placeholder="Other ticker"
          list={listId}
          value={draft}
          autoComplete="off"
          spellCheck={false}
          className="w-32 uppercase placeholder:normal-case"
          onChange={(event) => setDraft(event.target.value)}
        />
        <datalist id={listId}>
          {tickers?.snapshots.map((ticker) => <option key={ticker} value={ticker} />)}
        </datalist>
        <Button type="submit" variant="quiet">
          Show
        </Button>
      </form>
    </div>
  )
}

/** The model’s own odds: green for a rise, red for a fall. */
export function ChanceBar({ up }: { up: number }) {
  return (
    <div>
      <p className="mb-1.5 text-sm text-muted">The model’s odds</p>
      <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        <span className="bg-up" style={{ width: `${up}%` }} />
        <span className="flex-1 bg-down" />
      </div>
      <p className="mt-1.5 flex justify-between text-sm font-medium tabular-nums">
        <span className="text-up">{Math.round(up)}% up</span>
        <span className="text-down">{100 - Math.round(up)}% down</span>
      </p>
    </div>
  )
}

type LegendProps = { color: string; dotted?: boolean; children: ReactNode }

export function LegendKey({ color, dotted, children }: LegendProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className={cn('w-5 border-t-2', dotted && 'border-t-[3px] border-dotted')}
        style={{ borderColor: color }}
        aria-hidden
      />
      {children}
    </span>
  )
}
