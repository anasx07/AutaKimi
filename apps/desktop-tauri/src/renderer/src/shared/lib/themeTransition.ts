/**
 * Runs a theme change inside the native View Transitions API using AutaKimi's
 * signature diagonal Katana slash reveal (`main.css`: `autakimi-katana-slash`).
 * Falls back to an instant update when reduced motion is preferred or unsupported.
 *
 * IMPORTANT: `applyTheme` must mutate the DOM synchronously (e.g. optimistic
 * store update + CSS class/var update before awaiting IPC persistence) so
 * Chromium/WebView2 never blocks the View Transition snapshot.
 */
export function runThemeTransition(applyTheme: () => void | Promise<void>): void {
  if (typeof document === 'undefined') {
    void applyTheme()
    return
  }

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const startViewTransition = (
    document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> }
    }
  ).startViewTransition

  if (prefersReduced || typeof startViewTransition !== 'function') {
    void applyTheme()
    return
  }

  document.documentElement.classList.add('autakimi-theme-transitioning')
  const transition = startViewTransition.call(document, () => {
    void applyTheme()
  })

  transition.finished.finally(() => {
    document.documentElement.classList.remove('autakimi-theme-transitioning')
  })
}
