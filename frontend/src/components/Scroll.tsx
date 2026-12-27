import type { ReactNode } from 'react'

import { useOverflow } from '@/lib/useOverflow'
import { cn } from '@/lib/utils'

type Props = { label: string; className?: string; children: ReactNode }

/** A frame for wide tables. When its content does not fit, it can be scrolled with the keyboard too. */
export function Scroll({ label, className, children }: Props) {
  const [ref, overflows] = useOverflow<HTMLDivElement>()
  return (
    <div
      ref={ref}
      className={cn('overflow-x-auto', className)}
      {...(overflows && { tabIndex: 0, role: 'region', 'aria-label': label })}
    >
      {children}
    </div>
  )
}
