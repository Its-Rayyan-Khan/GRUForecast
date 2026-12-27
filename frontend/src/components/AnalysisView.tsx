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
import { Section, SectionNav } from '@/components/Sections'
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
  const { data, error, retry } = useLoad(getAnalysis, 'analysis')
  if (error) return <ErrorNote retry={retry}>{error}</ErrorNote>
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
      <SectionNav label={`All ${scope.stocks} stocks`} sections={SECTIONS} />
      <div className="space-y-5">
        {SECTIONS.map(([id]) => (
          <Section key={id} id={id}>
            {parts[id]}
          </Section>
        ))}
      </div>
    </div>
  )
}
