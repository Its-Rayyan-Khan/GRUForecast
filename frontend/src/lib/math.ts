/** Small builders for MathML, which browsers draw as real formulas without a library. */
const tag = (name: string) => (...parts: (string | number)[]) =>
  `<${name}>${parts.map((part) => `<mrow>${part}</mrow>`).join('')}</${name}>`

export const over = tag('mfrac')
export const sub = tag('msub')
export const sup = tag('msup')
export const subsup = tag('msubsup')
export const root = (inner: string) => `<msqrt>${inner}</msqrt>`
export const abs = (inner: string) => `<mrow><mo>|</mo>${inner}<mo>|</mo></mrow>`
export const brackets = (inner: string) => `<mrow><mo>(</mo>${inner}<mo>)</mo></mrow>`
export const v = (name: string) => `<mi>${name}</mi>`
export const n = (value: number | string) => `<mn>${value}</mn>`
export const o = (sign: string) => `<mo>${sign}</mo>`
export const word = (text: string) => `<mtext>${text}</mtext>`
export const sum = (from: string, to = '') =>
  to ? `<munderover><mo>∑</mo><mrow>${from}</mrow><mrow>${to}</mrow></munderover>` : `<munder><mo>∑</mo><mrow>${from}</mrow></munder>`

const hat = (inner: string) => `<mover accent="true">${inner}<mo>^</mo></mover>`
export const real = sub(v('y'), v('i'))
export const guess = sub(hat(v('y')), v('i'))
export const guessed = hat(v('y'))
export const mean = (inner: string) => `<mover accent="true">${inner}<mo>¯</mo></mover>`
export const tilde = (inner: string) => `<mover accent="true">${inner}<mo>~</mo></mover>`
