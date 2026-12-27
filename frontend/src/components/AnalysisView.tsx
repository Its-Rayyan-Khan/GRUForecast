import { Calls } from '@/components/analysis/Calls'
import { Errors } from '@/components/analysis/Errors'
import { Example } from '@/components/analysis/Example'
import { Margins } from '@/components/analysis/Margins'
import { Headline, Improvement } from '@/components/analysis/Overview'
import { Regimes } from '@/components/analysis/Regimes'
import { ScoreLab } from '@/components/analysis/ScoreLab'
import { StockMap } from '@/components/analysis/StockMap'
import { Trading } from '@/components/analysis/Trading'
import { Luck, Ranges } from '@/components/analysis/Trust'
import { ErrorNote } from '@/components/shared'
import { Skeleton } from '@/components/ui/skeleton'
import { byId } from '@/lib/analysis'
import { getAnalysis } from '@/lib/api'
import { useLoad } from '@/lib/useLoad'

const SECTIONS = [
  ['summary', 'Summary'],
  ['improvement', 'Improvement'],
  ['margins', 'Margins'],
  ['scores', 'Scores'],
  ['errors', 'Errors'],
  ['direction', 'Direction'],
  ['trading', 'Trading'],
  ['moods', 'Market moods'],
  ['stocks', 'Stocks'],
  ['trust', 'Trust'],
  ['method', 'Method'],
] as const

export default function AnalysisView() {
  const { data, error } = useLoad(getAnalysis, 'analysis')
  if (error) return <ErrorNote>{error}</ErrorNote>
  if (!data) return <Skeleton className="h-[640px]" />
  const scope = data.scopes.all
  const parts = {
    summary: <Headline scope={scope} period={data.period} />,
    improvement: <Improvement scope={scope} />,
    margins: <Margins scope={scope} stocks={data.stocks} />,
    scores: <ScoreLab scope={scope} />,
    errors: <Errors scope={scope} />,
    direction: <Calls scope={scope} />,
    trading: <Trading scope={scope} />,
    moods: <Regimes scope={scope} regimes={data.regimes} />,
    stocks: <StockMap stocks={data.stocks} />,
    trust: (
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <Ranges scope={scope} />
        <Luck scope={scope} />
      </div>
    ),
    method: <Example examples={data.examples} average={byId(scope.models, 'hybrid').scores.mape!} />,
  }
  return (
    <div>
      <div className="sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b bg-page/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6">
        <p className="py-2 text-sm font-medium">All {scope.stocks} stocks</p>
        <nav aria-label="Sections" className="flex max-w-full gap-4 overflow-x-auto text-sm text-muted">
          {SECTIONS.map(([id, name]) => (
            <button key={id} type="button" className="py-2 whitespace-nowrap hover:text-ink" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })}>
              {name}
            </button>
          ))}
        </nav>
      </div>
      <div className="space-y-5">
        {SECTIONS.map(([id]) => (
          <div key={id} id={id} className="scroll-mt-28 md:scroll-mt-20">
            {parts[id]}
          </div>
        ))}
      </div>
    </div>
  )
}
