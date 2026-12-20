import { SourceRegistry, generatedSourcesJson } from './SourceRegistry'
import { ISourceAdapter } from './types'
import type { ExtensionStatus } from '@renderer/shared/types/extensions'

export function reloadSource(pkg: string): void {
  SourceRegistry.reload(pkg)
}

function normalizeStatus(status?: string): ExtensionStatus | null {
  if (!status) return null
  const s = status.toLowerCase().trim()
  if (s === 'supported') return 'supported'
  if (s === 'broken' || s === 'offline' || s === 'dead') return 'broken'
  if (s === 'partial' || s === 'wip' || s === 'cf') return 'partial'
  return null
}

/**
 * Resolves the canonical support status ('supported' | 'partial' | 'broken') for an extension.
 * Prefers `status` as the single source of truth, falling back to legacy `isFullySupported`.
 */
export function getExtensionStatus(
  pkgOrExt?: string | { pkg?: string; id?: string; status?: string; isFullySupported?: boolean }
): ExtensionStatus {
  if (!pkgOrExt) return 'partial'

  // 1. Direct object inspection (catalog or active extension instance)
  if (typeof pkgOrExt === 'object') {
    const normalized = normalizeStatus(pkgOrExt.status)
    if (normalized) return normalized
    if (pkgOrExt.isFullySupported !== undefined) {
      return pkgOrExt.isFullySupported ? 'supported' : 'partial'
    }
  }

  // 2. Package string lookup in generatedSourcesJson (catalog metadata cache)
  const pkg = typeof pkgOrExt === 'string' ? pkgOrExt : pkgOrExt.pkg || pkgOrExt.id
  if (!pkg) return 'partial'

  const cleanPkg = pkg.replace(/^ma\.autakimi\.extension\./, '')
  const fullPkg = pkg.startsWith('ma.autakimi.extension.') ? pkg : `ma.autakimi.extension.${pkg}`
  const meta =
    (generatedSourcesJson as any)[pkg] ||
    (generatedSourcesJson as any)[cleanPkg] ||
    (generatedSourcesJson as any)[fullPkg]

  if (meta) {
    const normalized = normalizeStatus(meta.status)
    if (normalized) return normalized
    if (meta.isFullySupported !== undefined) {
      return meta.isFullySupported ? 'supported' : 'partial'
    }
  }

  return 'partial'
}

/**
 * Determines if an extension is fully supported based on its canonical status.
 */
export function isFullySupported(
  pkgOrExt?: string | { pkg?: string; id?: string; status?: string; isFullySupported?: boolean }
): boolean {
  return getExtensionStatus(pkgOrExt) === 'supported'
}

export function getNativeSource(pkg: string): ISourceAdapter | null {
  return SourceRegistry.resolveNative(pkg)
}
