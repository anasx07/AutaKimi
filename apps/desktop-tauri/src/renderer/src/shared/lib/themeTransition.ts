let lastPointer: { x: number; y: number } | null = null
let activeOverlay: HTMLDivElement | null = null
let activeCleanupTimer: number | null = null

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
 * Runs a theme change with a non-blocking, GPU-accelerated circular wave reveal
 * expanding from the click origin.
 *
 * Uses a real `pointer-events: none` DOM overlay instead of `document.startViewTransition`
 * so Chromium/WebView2 never blocks cursor changes (`Arrow -> Hand`) or rapid
 * mid-animation clicks (`A -> B -> C`).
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

  if (prefersReduced) {
    void applyTheme()
    return
  }

  // Cancel any in-flight wave cleanly so rapid A -> B -> C clicks respond instantly
  if (activeCleanupTimer !== null) {
    window.clearTimeout(activeCleanupTimer)
    activeCleanupTimer = null
  }
  if (activeOverlay) {
    activeOverlay.remove()
    activeOverlay = null
  }

  // Capture old background color before switching theme underneath
  const oldBg =
    getComputedStyle(document.body).backgroundColor ||
    getComputedStyle(document.documentElement).backgroundColor ||
    'transparent'

  const x = origin?.x ?? lastPointer?.x ?? window.innerWidth / 2
  const y = origin?.y ?? lastPointer?.y ?? window.innerHeight / 2
  const maxRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  )

  // Apply the new theme immediately underneath — DOM, cursor, and clicks stay 100% live!
  void applyTheme()

  // Create a non-blocking overlay tinted with the old theme that ripples away outward
  const overlay = document.createElement('div')
  overlay.className = 'autakimi-theme-wave'
  overlay.setAttribute('aria-hidden', 'true')
  overlay.style.backgroundColor = oldBg
  overlay.style.setProperty('--theme-ripple-x', `${x}px`)
  overlay.style.setProperty('--theme-ripple-y', `${y}px`)
  overlay.style.setProperty('--theme-ripple-r', `${maxRadius}px`)
  document.body.appendChild(overlay)
  activeOverlay = overlay

  // Drive a smooth inverted hole expanding from the click origin using CSS mask-image
  const start = performance.now()
  const duration = 420
  const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)

  const tick = (now: number) => {
    if (activeOverlay !== overlay) return
    const elapsed = now - start
    const progress = Math.min(1, elapsed / duration)
    const radius = easeOutCubic(progress) * maxRadius
    const feather = 28
    const mask = `radial-gradient(circle at ${x}px ${y}px, transparent ${Math.max(0, radius - feather)}px, black ${radius + feather}px)`
    overlay.style.webkitMaskImage = mask
    overlay.style.maskImage = mask
    overlay.style.opacity = String(1 - progress * 0.15)

    if (progress < 1) {
      requestAnimationFrame(tick)
    } else {
      overlay.remove()
      if (activeOverlay === overlay) activeOverlay = null
    }
  }

  requestAnimationFrame(tick)

  // Safety cleanup in case rAF is throttled
  activeCleanupTimer = window.setTimeout(() => {
    if (activeOverlay === overlay) {
      overlay.remove()
      activeOverlay = null
    }
    activeCleanupTimer = null
  }, duration + 120)
}
