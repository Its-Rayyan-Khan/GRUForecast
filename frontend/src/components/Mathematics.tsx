import { useState } from 'react'

import { Scroll } from '@/components/Scroll'
import { Equation } from '@/components/Equation'
import { Card } from '@/components/ui/card'
import type { ModelStats } from '@/lib/api'
import { brackets, guessed, n, o, over, root, sub, subsup, sum, sup, tilde, v, word } from '@/lib/math'
import { compareErrors } from '@/lib/analysis'
import { MODELS } from '@/lib/models'

type Step = { title: string; label: string; formula: string; text: string }
type Model = { intro: string; steps: Step[]; count?: { rows: [string, string, number][]; rule: string }; note?: string }

const t = (name: string) => sub(v(name), v('t'))
const before = (name: string) => sub(v(name), `${v('t')}${o('−')}${n(1)}`)
const gate = (name: string, bias: string) =>
  `${t(name)}${o('=')}${v('σ')}${brackets(`${sub(v('W'), v(name))}${t('x')}${o('+')}${sub(v('U'), v(name))}${before('h')}${o('+')}${sub(v('b'), v(bias))}`)}`

const GRU_STEPS: Step[] = [
  {
    title: 'Two gates',
    label: 'Update gate z and reset gate r, each a sigmoid of today’s price and the last memory',
    formula: `<mtable columnalign="left"><mtr><mtd>${gate('z', 'z')}</mtd></mtr><mtr><mtd>${gate('r', 'r')}</mtd></mtr></mtable>`,
    text: 'z decides how much old memory stays, r how much of it is used for a new idea. σ squeezes both between 0 and 1.',
  },
  {
    title: 'New memory',
    label: 'Candidate memory and the mix of old memory and candidate',
    formula: `<mtable columnalign="left"><mtr><mtd>${sub(tilde(v('h')), v('t'))}${o('=')}${v('tanh')}${brackets(`${v('W')}${t('x')}${o('+')}${t('r')}${o('⊙')}${v('U')}${before('h')}${o('+')}${v('b')}`)}</mtd></mtr><mtr><mtd>${t('h')}${o('=')}${t('z')}${o('⊙')}${before('h')}${o('+')}${brackets(`${n(1)}${o('−')}${t('z')}`)}${o('⊙')}${sub(tilde(v('h')), v('t'))}</mtd></mtr></mtable>`,
    text: 'The memory of day t is a mix of yesterday’s memory and the new idea.',
  },
]

const DETAILS: Record<keyof typeof MODELS, Model> = {
  hybrid: {
    intro: 'Reads the prices with a GRU, lets four attention heads compare all days, sums up with a second GRU and writes three prices for each of the 30 days at once.',
    steps: [
      ...GRU_STEPS,
      {
        title: 'Attention over all 100 days',
        label: 'Attention equals softmax of Q K transposed over the square root of d k, times V',
        formula: `${word('Attention')}${o('=')}${word('softmax')}${brackets(over(`${v('Q')}${sup(v('K'), v('T'))}`, root(sub(v('d'), v('k')))))}${v('V')}${o(',')}<mspace width="0.6em"/>${sub(v('d'), v('k'))}${o('=')}${n(16)}`,
        text: 'Each day asks a question (Q), every day offers a key (K) and its content (V). Softmax turns the matches into shares that add up to 100%.',
      },
      {
        title: 'Keep the original signal',
        label: 'Output equals layer normalisation of H plus attention of H',
        formula: `${sup(v('H'), o('′'))}${o('=')}${word('LayerNorm')}${brackets(`${v('H')}${o('+')}${word('Attention')}${brackets(v('H'))}`)}`,
        text: 'Attention is added to the GRU memory instead of replacing it, so neither can drown out the other.',
      },
      {
        title: 'Three prices for each day',
        label: 'Forecast for quantile q equals the last price plus W times the summary plus b',
        formula: `${subsup(guessed, v('d'), v('q'))}${o('=')}${sub(v('x'), n(100))}${o('+')}${sub(v('W'), `${v('d')}${o(',')}${v('q')}`)}${v('s')}${o('+')}${sub(v('b'), `${v('d')}${o(',')}${v('q')}`)}${o(',')}<mspace width="0.6em"/>${v('q')}${o('∈')}<mrow><mo>{</mo>${n('0.1')}${o(',')}${n('0.5')}${o(',')}${n('0.9')}<mo>}</mo></mrow>`,
        text: 'x₁₀₀ is the last price and s the summary of the second GRU, so the network predicts the change from today. The low (q = 0.1), expected (0.5) and high price (0.9) come out together.',
      },
      {
        title: 'What it is trained to minimise',
        label: 'Loss equals the sum over the quantiles of the pinball loss',
        formula: `${v('L')}${o('=')}${sum(v('q'))}<mi>max</mi><mrow><mo>(</mo>${v('q')}${brackets(`${v('y')}${o('−')}${sup(guessed, v('q'))}`)}${o(',')}${brackets(`${v('q')}${o('−')}${n(1)}`)}${brackets(`${v('y')}${o('−')}${sup(guessed, v('q'))}`)}<mo>)</mo></mrow>`,
        text: 'Pinball loss punishes a low, an expected and a high price differently. That is why it learns a range.',
      },
    ],
    count: {
      rule: 'GRU: 3 × (units × (units + inputs) + 2 × units)',
      rows: [
        ['First GRU, 64 units', '3 × (64 × (64 + 1) + 2 × 64)', 12864],
        ['Attention, 4 heads of 16', '4 × (64 × 64 + 64)', 16640],
        ['Layer normalisation', '2 × 64', 128],
        ['Second GRU, 64 units', '3 × (64 × (64 + 64) + 2 × 64)', 24960],
        ['Output, 30 days × 3', '90 × 64 + 90', 5850],
      ],
    },
  },
  gru: {
    intro: 'Uses the same memory cells as the hybrid model, but wider and without attention. Its last memory alone must describe all 100 days.',
    steps: [
      ...GRU_STEPS,
      {
        title: 'One price for each day',
        label: 'Forecast of day d equals W d times the last memory plus b d',
        formula: `${sub(guessed, v('d'))}${o('=')}${sub(v('W'), v('d'))}${sub(v('h'), n(100))}${o('+')}${sub(v('b'), v('d'))}${o(',')}<mspace width="0.6em"/>${v('d')}${o('=')}${n(1)}${o('…')}${n(30)}`,
        text: 'All 30 days are read from the last memory in one step. There is no range.',
      },
    ],
    count: {
      rule: 'GRU: 3 × (units × (units + inputs) + 2 × units)',
      rows: [
        ['First GRU, 101 units', '3 × (101 × (101 + 1) + 2 × 101)', 31512],
        ['Second GRU, 101 units', '3 × (101 × (101 + 101) + 2 × 101)', 61812],
        ['Output, 30 days', '30 × 101 + 30', 3060],
      ],
    },
  },
  lstm: {
    intro: 'Four LSTM layers on top of each other. It has three gates and a separate long-term memory c, and forecasts one day at a time.',
    steps: [
      {
        title: 'Three gates',
        label: 'Forget, input and output gate, each a sigmoid of today’s input and the last memory',
        formula: `<mtable columnalign="left">${['f', 'i', 'o'].map((g) => `<mtr><mtd>${gate(g, g)}</mtd></mtr>`).join('')}</mtable>`,
        text: 'f decides what to forget, i what to write down and o what to show.',
      },
      {
        title: 'Long-term and working memory',
        label: 'The cell keeps part of the old state and adds new content. The output is the gated state',
        formula: `<mtable columnalign="left"><mtr><mtd>${t('c')}${o('=')}${t('f')}${o('⊙')}${before('c')}${o('+')}${t('i')}${o('⊙')}${v('tanh')}${brackets(`${v('W')}${t('x')}${o('+')}${v('U')}${before('h')}${o('+')}${v('b')}`)}</mtd></mtr><mtr><mtd>${t('h')}${o('=')}${t('o')}${o('⊙')}${v('tanh')}${brackets(t('c'))}</mtd></mtr></mtable>`,
        text: 'c carries information over many days, h is what the next layer sees.',
      },
      {
        title: 'Day by day',
        label: 'Tomorrow’s forecast is a function of the last 100 values, including earlier forecasts',
        formula: `${sub(guessed, `${v('t')}${o('+')}${n(1)}`)}${o('=')}${v('f')}${brackets(`${sub(v('x'), `${v('t')}${o('−')}${n(99)}`)}${o(',')}${o('…')}${o(',')}${t('x')}`)}${o(',')}<mspace width="0.6em"/>${sub(v('x'), `${v('t')}${o('+')}${n(1)}`)}${o('←')}${sub(guessed, `${v('t')}${o('+')}${n(1)}`)}`,
        text: 'Each forecast is fed back in as if it were a real price, 30 times. An early miss therefore travels through all later days.',
      },
    ],
    count: {
      rule: 'LSTM: 4 × (units × (units + inputs) + units)',
      rows: [
        ['Layer 1, 50 units', '4 × (50 × (50 + 1) + 50)', 10400],
        ['Layer 2, 60 units', '4 × (60 × (60 + 50) + 60)', 26640],
        ['Layer 3, 80 units', '4 × (80 × (80 + 60) + 80)', 45120],
        ['Layer 4, 120 units', '4 × (120 × (120 + 80) + 120)', 96480],
        ['Output, 1 day', '120 + 1', 121],
      ],
    },
  },
  knn: {
    intro: 'Has no trained weights. It searches past prices for the 20 stretches of 100 days that look most like the current one.',
    steps: [
      {
        title: 'Distance',
        label: 'Distance to stretch j equals the sum over the 100 days of the squared difference',
        formula: `${sub(v('D'), v('j'))}${o('=')}${sum(`${v('t')}${o('=')}${n(1)}`, n(100))}${sup(brackets(`${t('x')}${o('−')}${subsup(v('x'), v('t'), brackets(v('j')))}`), n(2))}`,
        text: 'Both stretches are first moved so that they end at the same price. A small distance means a similar shape.',
      },
      {
        title: 'Average of the closest',
        label: 'Forecast of day d equals the last price plus the average move after the 20 nearest stretches',
        formula: `${sub(guessed, v('d'))}${o('=')}${sub(v('x'), n(100))}${o('+')}${over(n(1), n(20))}${sum(`${v('j')}${o('∈')}${sub(v('N'), n(20))}`)}${subsup(v('m'), v('d'), brackets(v('j')))}`,
        text: 'm is how far the price had moved d days after stretch j. The 20 moves are averaged, which smooths the forecast.',
      },
    ],
    note: 'Nothing is trained, so there are no weights to count.',
  },
  arima: {
    intro: 'A statistical formula with order (1, 1, 1): one past change, one difference and one past error. It is fitted anew for every forecast and sees no other stock.',
    steps: [
      {
        title: 'Look at changes, not prices',
        label: 'The change equals today’s price minus yesterday’s',
        formula: `${o('Δ')}${t('x')}${o('=')}${t('x')}${o('−')}${before('x')}`,
        text: 'Prices drift, their daily changes do not. This is the middle 1 in (1, 1, 1).',
      },
      {
        title: 'The formula',
        label: 'Today’s change equals phi times yesterday’s change plus theta times yesterday’s error plus a new error',
        formula: `${o('Δ')}${t('x')}${o('=')}${v('φ')}${o('Δ')}${before('x')}${o('+')}${v('θ')}${before('ε')}${o('+')}${t('ε')}`,
        text: 'φ and θ are chosen so that the 100 known prices are as likely as possible.',
      },
      {
        title: 'Why it soon turns flat',
        label: 'The expected change k days ahead equals phi to the power k minus 1 times the next expected change',
        formula: `${o('Δ')}${sub(guessed, `${v('t')}${o('+')}${v('k')}`)}${o('=')}${sup(v('φ'), `${v('k')}${o('−')}${n(1)}`)}${o('Δ')}${sub(guessed, `${v('t')}${o('+')}${n(1)}`)}`,
        text: 'φ is between −1 and 1, so its powers shrink to zero. After a few days ARIMA repeats its last value.',
      },
    ],
    note: 'It has three fitted numbers per forecast: φ, θ and the size of the errors.',
  },
}

const IDS = Object.keys(MODELS) as (keyof typeof MODELS)[]

/** The equations behind every model, and where the size of each network comes from. */
export function Mathematics({ stats }: { stats: ModelStats | null }) {
  const [id, setId] = useState<keyof typeof MODELS>('hybrid')
  const { intro, steps, count, note } = DETAILS[id]
  const tested = stats?.backtest.models.find((m) => m.id === id)
  const hybrid = stats?.backtest.models.find((m) => m.id === 'hybrid')
  const total = count?.rows.reduce((all, row) => all + row[2], 0)
  return (
    <Card title="The mathematics of each model" note="How each model gets from 100 past prices x to 30 forecast prices ŷ.">
      <div className="flex flex-wrap gap-1.5">
        {IDS.map((model) => (
          <button
            key={model}
            type="button"
            aria-pressed={model === id}
            onClick={() => setId(model)}
            className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors ${model === id ? 'bg-raised text-ink ring-1 ring-line' : 'text-muted hover:bg-raised hover:text-ink'}`}
          >
            <span className="size-2.5 rounded-full" style={{ background: MODELS[model].color }} aria-hidden />
            {MODELS[model].name}
          </button>
        ))}
      </div>
      <p className="mt-4 max-w-[80ch]">{intro}</p>
      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {steps.map((step, i) => (
          <div key={step.title} className="flex min-w-0 flex-col rounded-xl bg-raised p-4">
            <h3 className="text-sm font-semibold">{i + 1}. {step.title}</h3>
            <div className="flex flex-1 items-center justify-center py-3">
              <Equation label={step.label} className="text-base">{step.formula}</Equation>
            </div>
            <p className="text-sm text-muted">{step.text}</p>
          </div>
        ))}
      </div>
      <div className="mt-6 grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {count ? (
          <Scroll label={`Weights per layer of the ${MODELS[id].name}`}>
            <h3 className="mb-2 text-sm font-medium">Where its {total!.toLocaleString('en-US')} weights come from</h3>
            <table className="w-full min-w-[460px] text-sm tabular-nums">
              <caption className="sr-only">Weights per layer of the {MODELS[id].name}</caption>
              <tbody>
                {count.rows.map(([layer, sumText, value]) => (
                  <tr key={layer} className="border-b">
                    <th scope="row" className="py-2 pr-4 text-left font-medium">{layer}</th>
                    <td className="text-muted">{sumText}</td>
                    <td className="text-right">{value.toLocaleString('en-US')}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <th scope="row" className="py-2 text-left">Total</th>
                  <td className="font-normal text-muted">{count.rule}</td>
                  <td className="text-right">{total!.toLocaleString('en-US')}</td>
                </tr>
              </tbody>
            </table>
          </Scroll>
        ) : (
          <p className="text-muted">{note}</p>
        )}
        {stats && tested && hybrid && (
          <div className="rounded-xl border p-4 text-sm">
            <h3 className="font-medium">Its result on all {stats.backtest.tickers} stocks</h3>
            <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{(100 - tested.mape).toFixed(2)}%</p>
            <p className="text-muted">accuracy = 100% − {tested.mape.toFixed(2)}% average error</p>
            {id !== 'hybrid' && (
              <p className="mt-3">
                The hybrid model’s average error is {hybrid.mape.toFixed(2)}%, {compareErrors(hybrid.mape, tested.mape)}.
              </p>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}
