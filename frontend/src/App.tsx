import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

import { CompareView } from '@/components/CompareView'
import { ForecastView } from '@/components/ForecastView'
import { ModelView } from '@/components/ModelView'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getTickers, type Tickers } from '@/lib/api'
import { cn } from '@/lib/utils'

type Theme = 'dark' | 'light'

function App() {
  const [theme, setTheme] = useState<Theme>(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark')
  const [tickers, setTickers] = useState<Tickers | null>(null)

  useEffect(() => {
    // If this fails, the forecast view reports that the server is unreachable.
    getTickers().then(setTickers, () => {})
  }, [])

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    localStorage.setItem('theme', next)
    setTheme(next)
  }

  return (
    <Tabs defaultValue="forecast" className="flex min-h-screen flex-col">
      <header className="border-b bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 px-4 sm:px-6">
          <div className="flex items-center gap-2.5 py-3">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-7" />
            <span className="font-semibold tracking-tight">GRUForecast</span>
          </div>
          <TabsList className="order-last w-full sm:order-none sm:w-auto sm:self-end">
            <TabsTrigger value="forecast">Forecast</TabsTrigger>
            <TabsTrigger value="compare">Compare</TabsTrigger>
            <TabsTrigger value="model">Model</TabsTrigger>
          </TabsList>
          <div className="ml-auto flex items-center gap-3">
            {tickers && (
              <span className="flex items-center gap-2 text-sm text-muted">
                <span className={cn('size-2 rounded-full', tickers.live ? 'bg-up' : 'bg-muted')} aria-hidden />
                {tickers.live ? 'Live prices' : 'Offline data'}
              </span>
            )}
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
          <ForecastView tickers={tickers} />
        </TabsContent>
        <TabsContent value="compare" forceMount className="data-[state=inactive]:hidden">
          <CompareView tickers={tickers} />
        </TabsContent>
        <TabsContent value="model">
          <ModelView tickers={tickers} />
        </TabsContent>
      </main>
      <footer className="mx-auto w-full max-w-7xl px-4 pb-8 text-sm text-muted sm:px-6">
        For education only, not financial advice. Forecasts use past prices alone and cannot foresee
        news or market shocks.
      </footer>
    </Tabs>
  )
}

export default App
