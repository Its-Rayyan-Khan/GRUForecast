import { Component, type ReactNode } from 'react'

import { ErrorNote } from '@/components/shared'

/** Shows a message instead of a blank page if a view fails to load or to draw. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) return <ErrorNote retry>This page did not load.</ErrorNote>
    return this.props.children
  }
}
