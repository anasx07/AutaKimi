export const ANIME_SOURCE_PKGS: string[] = []

/**
 * Determine whether an extension entry represents an anime source rather than manga.
 */
export function isAnimeExtension(ext?: { pkg?: string; name?: string; type?: string }): boolean {
  if (!ext) return false
  if (ext.type === 'anime') return true
  if (ext.type === 'manga') return false
  const pkg = (ext.pkg || '').toLowerCase()
  const name = (ext.name || '').toLowerCase()
  return ANIME_SOURCE_PKGS.includes(pkg) || pkg.includes('anime') || name.includes('anime')
}
