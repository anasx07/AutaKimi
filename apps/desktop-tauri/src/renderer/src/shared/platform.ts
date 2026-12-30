export const isElectron = (): boolean => {
  return typeof window !== 'undefined' && !!(window as any).api
}

export const isTauri = (): boolean => {
  return typeof window !== 'undefined' && !!(window as any).__TAURI_INTERNALS__
}

export const isMobile = (): boolean => {
  // Desktop shells (Electron or Tauri) are never mobile
  if (isElectron() || isTauri()) return false
  // For other platforms (Web), any window under 1024px is mobile
  return window.innerWidth < 1024
}

export const isDesktop = (): boolean => !isMobile()


