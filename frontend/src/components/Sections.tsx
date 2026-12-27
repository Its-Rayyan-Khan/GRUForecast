import type { ReactNode } from 'react'

type NavProps = { label: ReactNode; sections: readonly (readonly [id: string, name: string])[] }

/** The bar at the top of a page whose buttons scroll to its sections. */
export function SectionNav({ label, sections }: NavProps) {
  return (
    <div className="sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b bg-page/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
      <p className="py-2 text-sm font-medium">{label}</p>
      <nav aria-label="Sections" className="flex max-w-full gap-4 overflow-x-auto text-sm text-muted">
        {sections.map(([id, name]) => (
          <button key={id} type="button" className="py-2 whitespace-nowrap hover:text-ink" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })}>
            {name}
          </button>
        ))}
      </nav>
    </div>
  )
}

/** A place that the bar can scroll to; the margin keeps it clear of the bar. */
export function Section({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} className="scroll-mt-28 lg:scroll-mt-20">
      {children}
    </div>
  )
}
