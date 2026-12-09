import './LoadingScreen.css'

interface LoadingScreenProps {
  isLoading: boolean
  /** Harp samples have finished downloading. */
  samplesReady: boolean
  /** The browser has allowed audio to start (needs a tap, click or key press). */
  audioStarted: boolean
}

function LoadingScreen({ isLoading, samplesReady, audioStarted }: LoadingScreenProps) {
  if (!isLoading) return null

  const message = samplesReady ? 'Ready to play' : 'Loading harp sounds…'
  const hint = audioStarted ? 'Starting…' : 'Tap anywhere or press any key to begin'

  return (
    <div className="loading-screen" role="dialog" aria-modal="true" aria-label="Harp Lab is starting">
      <div className="loading-content">
        <div className="harp-icon" aria-hidden="true">
          <div className="harp-strings">
            {[...Array(7)].map((_, i) => (
              <div
                key={i}
                className="loading-string"
                style={{ animationDelay: `${i * 0.1}s` }}
              />
            ))}
          </div>
        </div>
        <h2>Harp Lab</h2>
        <p className="loading-tagline">Pedals, levers and glissandi, for composers writing for harp</p>
        <p role="status">{message}</p>
        {!samplesReady && (
          <div className="loading-spinner" aria-hidden="true">
            <div className="spinner-dot"></div>
            <div className="spinner-dot"></div>
            <div className="spinner-dot"></div>
          </div>
        )}
        <p className="loading-hint">{hint}</p>
      </div>
    </div>
  )
}

export default LoadingScreen
