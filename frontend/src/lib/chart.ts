export const AXIS = { tick: { fill: 'var(--muted)', fontSize: 12 }, tickLine: false }

/** Blue when the hybrid model is better, orange when it is worse. */
export const tint = (value: number, strongest: number) =>
  `color-mix(in oklab, var(${value >= 0 ? '--series' : '--series-alt'}) ${Math.round(Math.min(Math.abs(value) / strongest, 1) * 42 + 6)}%, transparent)`

export const signed = (value: number, digits = 1) => {
  const size = Math.abs(value).toFixed(digits)
  return `${Number(size) === 0 ? '' : value > 0 ? '+' : '−'}${size}%`
}
