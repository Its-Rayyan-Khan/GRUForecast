import type { ReactNode } from 'react'

import { RIVALS, TESTED, type TestedId } from '@/lib/analysis'
import { cn } from '@/lib/utils'

export function Dot({ id }: { id: TestedId }) {
  return <span className="size-2.5 shrink-0 rounded-full" style={{ background: TESTED[id].color }} aria-hidden />
}

export function Pill({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        'inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors',
        on ? 'bg-raised text-ink ring-1 ring-line' : 'text-muted hover:bg-raised hover:text-ink'
      )}
    >
      {children}
    </button>
  )
}

export function ModelPills({
  value,
  onChange,
  ids = RIVALS,
}: {
  value: TestedId
  onChange: (id: TestedId) => void
  ids?: TestedId[]
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {ids.map((id) => (
        <Pill key={id} on={id === value} onClick={() => onChange(id)}>
          <Dot id={id} />
          {TESTED[id].name}
        </Pill>
      ))}
    </div>
  )
}

export function TipBox({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-lg border bg-surface px-3 py-2 text-sm tabular-nums shadow-lg">
      <p className="mb-1 text-muted">{title}</p>
      {children}
    </div>
  )
}

export function TipRow({ color, name, value }: { color: string; name: string; value: string }) {
  return (
    <p className="flex items-center gap-2">
      <span className="size-2 rounded-full" style={{ background: color }} />
      <span className="mr-4 text-muted">{name}</span>
      <span className="ml-auto font-medium">{value}</span>
    </p>
  )
}

/** A labelled block with a formula and a sentence. */
export function Rule({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl bg-raised p-4">
      <p className="text-sm font-medium">{title}</p>
      {children}
      {note && <p className="text-sm text-muted">{note}</p>}
    </div>
  )
}
