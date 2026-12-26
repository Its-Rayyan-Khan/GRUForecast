import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

type Props = { title?: string; note?: ReactNode; className?: string; children: ReactNode }

export function Card({ title, note, className, children }: Props) {
  return (
    <section className={cn('min-w-0 rounded-2xl bg-surface p-5 sm:p-7', className)}>
      {title && <h2 className="text-base font-semibold">{title}</h2>}
      {note && <p className="mt-1 max-w-[70ch] text-sm text-muted">{note}</p>}
      {(title || note) && <div className="h-4" />}
      {children}
    </section>
  )
}
