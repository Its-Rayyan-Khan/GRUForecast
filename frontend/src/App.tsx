import { lazy, Suspense, useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

import { CompareView } from '@/components/CompareView'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { ForecastView } from '@/components/ForecastView'
import { HowView } from '@/components/HowView'
import { ModelsView } from '@/components/ModelsView'
import { WhyView } from '@/components/WhyView'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getModel, getTickers, type ModelInfo, type ModelStats, type Tickers } from '@/lib/api'

const AnalysisView = lazy(() => import('@/components/AnalysisView'))

type Theme = 'dark' | 'light'

const PAGES = ['forecast', 'stocks', 'models', 'analysis', 'how', 'why']

/** The page named in the address, such as /#analysis. */
function pageInAddress() {
  const name = window.location.hash.slice(1)
  return PAGES.includes(name) ? name : 'forecast'
}

function App() {
  const [theme, setTheme] = useState<Theme>(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
  const [tickers, setTickers] = useState<Tickers | null>(null)
  const [model, setModel] = useState<{ info: ModelInfo; stats: ModelStats } | null>(null)
  const [symbol, setSymbol] = useState('NVDA')
  const [tab, setTab] = useState(pageInAddress)

  useEffect(() => {
    // If these fail, the forecast view reports that the server is unreachable.
    getTickers().then(setTickers, () => {})
    getModel().then(setModel, () => {})
  }, [])

  useEffect(() => {
    const follow = () => setTab(pageInAddress())
    window.addEventListener('popstate', follow)
    return () => window.removeEventListener('popstate', follow)
  }, [])

  // On a phone the tabs scroll sideways; keep the open one in view.
  useEffect(() => {
    const list = document.querySelector('header [role=tablist]')
    const open = list?.querySelector('[data-state=active]')
    if (!list || !open) return
    const [outer, inner] = [list.getBoundingClientRect(), open.getBoundingClientRect()]
    list.scrollLeft += inner.left - outer.left - (outer.width - inner.width) / 2
  }, [tab])

  // The address remembers the page, so that reload, Back and shared links work.
  const openPage = (page: string) => {
    if (page === tab) return
    setTab(page)
    const { pathname, search } = window.location
    window.history.pushState(null, '', page === 'forecast' ? pathname + search : `#${page}`)
  }

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    try {
      localStorage.setItem('theme', next)
    } catch {
      // Private windows may refuse storage; the theme then lasts for this visit.
    }
    setTheme(next)
  }

  const shared = { tickers, stats: model?.stats ?? null, symbol, onPick: setSymbol }

  return (
    <Tabs value={tab} onValueChange={openPage} className="flex min-h-screen flex-col">
      <header className="border-b bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => {
              openPage('forecast')
              window.scrollTo({ top: 0 })
            }}
            aria-label="Hybrid GRU-Attention, go to the forecast page"
            title="Go to the forecast page"
            className="group -mx-2 my-1.5 flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-raised active:opacity-80"
          >
            <img
              src={`${import.meta.env.BASE_URL}favicon.svg`}
              alt=""
              className="size-8 transition-transform motion-safe:group-hover:scale-105"
            />
            <span className="text-lg font-semibold tracking-tight">Hybrid GRU-Attention</span>
          </button>
          <TabsList className="order-last w-full max-md:overflow-x-auto md:order-none md:w-auto md:self-end">
            <TabsTrigger value="forecast">Forecast</TabsTrigger>
            <TabsTrigger value="stocks">Stocks</TabsTrigger>
            <TabsTrigger value="models">Models</TabsTrigger>
            <TabsTrigger value="analysis">Analysis</TabsTrigger>
            <TabsTrigger value="how">How it works</TabsTrigger>
            <TabsTrigger value="why">Why hybrid</TabsTrigger>
          </TabsList>
          <div className="ml-auto flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="grid size-9 place-items-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink"
            >
              {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <TabsContent value="forecast" forceMount className="data-[state=inactive]:hidden">
          <ErrorBoundary>
            <ForecastView {...shared} />
          </ErrorBoundary>
        </TabsContent>
        <TabsContent value="stocks">
          <ErrorBoundary>
            <h1 className="sr-only">Compare stocks</h1>
            <CompareView tickers={tickers} />
          </ErrorBoundary>
        </TabsContent>
        <TabsContent value="models">
          <ErrorBoundary>
            <h1 className="sr-only">Models</h1>
            <ModelsView {...shared} />
          </ErrorBoundary>
        </TabsContent>
        <TabsContent value="analysis">
          <ErrorBoundary>
            <Suspense fallback={<Skeleton className="h-[640px]" />}>
              <AnalysisView />
            </Suspense>
          </ErrorBoundary>
        </TabsContent>
        <TabsContent value="why">
          <ErrorBoundary>
            <WhyView stats={model?.stats ?? null} />
          </ErrorBoundary>
        </TabsContent>
        <TabsContent value="how">
          <ErrorBoundary>
            <h1 className="sr-only">How it works</h1>
            <HowView {...shared} info={model?.info ?? null} stats={model?.stats ?? null} />
          </ErrorBoundary>
        </TabsContent>
      </main>
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-5 text-sm sm:px-6">
          <p className="font-medium">Made by Rayyan Khan</p>
          <p className="text-muted">For education only, not financial advice.</p>
        </div>
      </footer>
    </Tabs>
  )
}

export default App
