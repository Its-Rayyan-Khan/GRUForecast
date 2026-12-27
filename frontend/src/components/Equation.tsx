import { useOverflow } from '@/lib/useOverflow'
import { cn } from '@/lib/utils'

/** Draws MathML built with lib/math.ts. `label` reads the formula out in words. */
export function Equation({ children, label, className }: { children: string; label: string; className?: string }) {
  const [ref, overflows] = useOverflow<HTMLDivElement>()
  return (
    <div
      ref={ref}
      tabIndex={overflows ? 0 : undefined}
      role="math"
      aria-label={label}
      className={cn('max-w-full overflow-x-auto overflow-y-hidden py-1 text-lg', className)}
      dangerouslySetInnerHTML={{ __html: `<math display="block" aria-hidden="true">${children}</math>` }}
    />
  )
}
