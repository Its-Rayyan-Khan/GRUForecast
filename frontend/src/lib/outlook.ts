import { ArrowDown, ArrowUp, Minus } from 'lucide-react'

import type { Direction } from '@/lib/api'

export const OUTLOOK: Record<Direction, { label: string; text: string; Icon: typeof ArrowUp }> = {
  up: { label: 'Model expects a rise', text: 'text-up', Icon: ArrowUp },
  down: { label: 'Model expects a fall', text: 'text-down', Icon: ArrowDown },
  unclear: { label: 'No clear direction', text: 'text-ink', Icon: Minus },
}
