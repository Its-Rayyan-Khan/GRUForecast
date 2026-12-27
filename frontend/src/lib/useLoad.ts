import { useEffect, useState } from 'react'

import { canRetry, errorMessage } from '@/lib/api'

/** Loads data for a key, keeping the previous data on screen until the new data arrives. */
export function useLoad<T>(load: (key: string) => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null; retry: boolean }>({
    key: '',
    data: null,
    error: null,
    retry: false,
  })

  useEffect(() => {
    let current = true
    load(key).then(
      (data) => current && setState({ key, data, error: null, retry: false }),
      (err) => current && setState((s) => ({ key, data: s.data, error: errorMessage(err), retry: canRetry(err) }))
    )
    return () => {
      current = false
    }
  }, [load, key])

  return {
    data: state.data,
    error: state.key === key ? state.error : null,
    /** Whether to offer a reload beside the error. */
    retry: state.retry,
    loading: state.key !== key,
  }
}
