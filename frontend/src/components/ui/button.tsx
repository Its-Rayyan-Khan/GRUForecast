import type { ButtonHTMLAttributes } from 'react'

import { cn } from '@/lib/utils'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'quiet' }

export function Button({ className, variant = 'primary', type = 'button', ...props }: Props) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-50',
        variant === 'primary'
          ? 'bg-accent text-on-accent hover:opacity-90'
          : 'border bg-surface text-ink hover:bg-raised',
        className
      )}
      {...props}
    />
  )
}
