export const money = (value: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value)

export const axisMoney = (value: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: value < 10 ? 2 : 0,
  }).format(value)

export const percent = (value: number, digits = 1) => {
  const size = Math.abs(value).toFixed(digits)
  const sign = Number(size) === 0 ? '' : value > 0 ? '+' : '−'
  return `${sign}${size}%`
}

export const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`
