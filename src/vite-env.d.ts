/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" enables the experimental webcam hand-tracking mode. */
  readonly VITE_ENABLE_WEBCAM?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
