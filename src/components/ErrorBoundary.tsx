import { Component, ErrorInfo, ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

/** Shows a recoverable message instead of a blank page if rendering fails. */
class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Harp Lab crashed:', error, info.componentStack)
  }

  render() {
    if (!this.state.hasError) return this.props.children

    return (
      <div
        role="alert"
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          padding: '24px',
          textAlign: 'center',
          fontFamily: 'system-ui, sans-serif'
        }}
      >
        <h1 style={{ fontSize: '20px', margin: 0 }}>Something went wrong</h1>
        <p style={{ margin: 0 }}>Harp Lab hit an unexpected error. Reloading usually fixes it.</p>
        <button onClick={() => window.location.reload()} style={{ padding: '8px 16px', fontSize: '16px' }}>
          Reload
        </button>
      </div>
    )
  }
}

export default ErrorBoundary
