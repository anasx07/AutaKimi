import type { Extension } from '../types'
import {
  buildScopedPkg,
  extractBasePkg,
  getRepoMeta,
  normalizeRepoKey
} from '../services/repoIdentity'

export type ExtensionMetadata = Extension & { id?: string }

export const compareVersions = (v1: string, v2: string): number => {
  const parts1 = v1.split('.').map(Number)
  const parts2 = v2.split('.').map(Number)

  for (let i = 0; i < Math.max(parts1.length, parts2.length); i++) {
    const p1 = parts1[i] || 0
    const p2 = parts2[i] || 0

    if (p1 > p2) return 1
    if (p1 < p2) return -1
  }
  return 0
}

function catalogMatchesPkg(c: ExtensionMetadata | undefined, targetPkg: string): boolean {
  if (!c) return false
  const cPkg = extractBasePkg(c.pkg)
  const cId = extractBasePkg(c.id)
  return cPkg === targetPkg || cId === targetPkg
}

export function findInstalledMatch<T extends ExtensionMetadata>(
  catalogExt: T,
  installedExtensions: T[]
): T | undefined {
  if (!catalogExt || !Array.isArray(installedExtensions)) return undefined
  const basePkg = extractBasePkg(catalogExt.pkg || catalogExt.id)
  const catRepoKey = normalizeRepoKey(catalogExt.repoUrl)

  if (catRepoKey) {
    const exact = installedExtensions.find(
      (i) => i && extractBasePkg(i.pkg) === basePkg && normalizeRepoKey(i.repoUrl) === catRepoKey
    )
    if (exact) return exact
  }

  return installedExtensions.find(
    (i) => i && !normalizeRepoKey(i.repoUrl) && (i.pkg === basePkg || i.pkg === catalogExt.pkg)
  )
}

export function resolveInstallPayload<T extends ExtensionMetadata>(
  catalogExt: T,
  installedExtensions: T[]
): T {
  const existingForRepo = findInstalledMatch(catalogExt, installedExtensions)
  const meta = getRepoMeta(catalogExt.repoUrl, catalogExt.repoName)

  if (existingForRepo) {
    return {
      ...catalogExt,
      pkg: existingForRepo.pkg,
      repoName: catalogExt.repoName || meta.repoName,
      repoColor: catalogExt.repoColor || meta.repoColor
    }
  }

  const basePkg = extractBasePkg(catalogExt.pkg || catalogExt.id)
  const hasConflict = (installedExtensions || []).some(
    (i) => i && extractBasePkg(i.pkg) === basePkg
  )

  const targetPkg =
    hasConflict && catalogExt.repoUrl ? buildScopedPkg(basePkg, catalogExt.repoUrl) : basePkg

  return {
    ...catalogExt,
    pkg: targetPkg,
    repoName: catalogExt.repoName || meta.repoName,
    repoColor: catalogExt.repoColor || meta.repoColor
  }
}

export function computeAvailableUpdates<T extends ExtensionMetadata>(
  installedExtensions: T[],
  catalog: T[]
): T[] {
  if (!Array.isArray(catalog) || !Array.isArray(installedExtensions)) return []

  const updates: T[] = []

  for (const installed of installedExtensions) {
    if (!installed || !installed.pkg) continue
    const instBasePkg = extractBasePkg(installed.pkg)
    const instRepoKey = normalizeRepoKey(installed.repoUrl)

    const remote = instRepoKey
      ? catalog.find(
          (c) => catalogMatchesPkg(c, instBasePkg) && normalizeRepoKey(c.repoUrl) === instRepoKey
        )
      : catalog.find((c) => catalogMatchesPkg(c, instBasePkg))

    if (!remote) continue

    const remoteVersion = remote.version || '0.0.0'
    const installedVersion = installed.version || '0.0.0'
    if (compareVersions(remoteVersion, installedVersion) > 0) {
      const meta = getRepoMeta(remote.repoUrl, remote.repoName)
      updates.push({
        ...remote,
        pkg: installed.pkg,
        repoName: remote.repoName || meta.repoName,
        repoColor: remote.repoColor || meta.repoColor
      })
    }
  }

  return updates
}
