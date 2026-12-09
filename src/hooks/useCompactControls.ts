import { useMediaQuery } from './useMediaQuery'

/**
 * True on touch devices too small to stack the instrument and its tools (pedal
 * diagram / lever staff) at once: short screens (landscape phones/tablets) OR
 * narrow screens (portrait phones). There, the instrument is the full-screen
 * "hero" with scrollable strings + a navigator, and the tools move into a
 * pull-up bottom sheet.
 *
 * Gated on `pointer: coarse` so desktop/laptop windows are never affected.
 * The comma is a CSS "or": short (≤860 tall) OR narrow (≤768 wide).
 */
const COMPACT_QUERY = '(pointer: coarse) and (max-height: 860px), (pointer: coarse) and (max-width: 768px)'

export function useCompactControls(): boolean {
  return useMediaQuery(COMPACT_QUERY)
}
