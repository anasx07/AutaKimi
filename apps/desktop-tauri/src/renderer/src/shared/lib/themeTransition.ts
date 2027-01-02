let lastPointer: { x: number; y: number } | null = null
let activeTransition: { finished: Promise<void>; skipTransition?: () => void } | null = null

if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (e) => {
      lastPointer = { x: e.clientX, y: e.clientY }
    },
    true
  )
}

/**
 * Runs a theme change inside the native View Transitions API using a
 * Telegram/Linear-style circular ripple reveal expanding from the click origin.
 * Falls back to an instant update when reduced motion is preferred or unsupported.
 *
 * Skips any in-flight transition so rapid theme clicks (A -> B -> C) respond
 * immediately without blocking pointer interaction.
 */
export function runThemeTransition(
  applyTheme: () => void | Promise<void>,
  origin?: { x: number; y: number }
): void {
  if (typeof document === 'undefined') {
    void applyTheme()
    return
  }

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const startViewTransition = (
    document as Document & {
      startViewTransition?: (cb: () => void) => {
        finished: Promise<void>
        skipTransition?: () => void
      }
    }
  ).startViewTransition

  if (prefersReduced || typeof startViewTransition !== 'function') {
    void applyTheme()
    return
  }

  // Cancel any in-flight ripple immediately so rapid A -> B -> C clicks stay snappy
  if (activeTransition?.skipTransition) {
    try {
      activeTransition.skipTransition()
    } catch {}
  }

  const root = document.documentElement
  const x = origin?.x ?? lastPointer?.x ?? window.innerWidth / 2
  const y = origin?.y ?? lastPointer?.y ?? window.innerHeight / 2
  const maxRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  )

  root.style.setProperty('--theme-ripple-x', `${x}px`)
  root.style.setProperty('--theme-ripple-y', `${y}px`)
  root.style.setProperty('--theme-ripple-r', `${maxRadius}px`)
  root.classList.add('autakimi-theme-transitioning')

  const transition = startViewTransition.call(document, () => {
    void applyTheme()
  })
  activeTransition = transition

  transition.finished
    .catch(() => {})
    .finally(() => {
      if (activeTransition === transition) {
        activeTransition = null
        root.classList.remove('autakimi-theme-transitioning')
      }
    })
}
