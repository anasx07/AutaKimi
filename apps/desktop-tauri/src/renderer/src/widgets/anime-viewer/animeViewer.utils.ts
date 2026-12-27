import {
  extractRawStreamUrls,
  normalizeStreamServers,
  sharedEpisodeStreamCache,
  type EpisodeStreamCacheEntry,
  type ServerProbeResult
} from '@common/services/episodePrefetch.service'
import { DataService } from '@renderer/shared/api'
import { ExtensionResolver } from '@renderer/shared/api/sources/resolver'
import type { ServerItem } from './components/ServerSelector'

const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'password',
  'email',
  'url',
  'tel',
  'number'
])

export function isTextEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false
  const el = target as HTMLElement
  if (el.isContentEditable) return true
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true
  if (el.tagName === 'INPUT') {
    const inputType = ((el as HTMLInputElement).type || 'text').toLowerCase()
    return TEXT_INPUT_TYPES.has(inputType)
  }
  return false
}

export function mapEntryToServerItems(entry: EpisodeStreamCacheEntry): ServerItem[] {
  return entry.servers.map((srv, idx) => {
    const probe = entry.probeResults?.find((p) => p.index === idx)
    return {
      name: srv.name,
      url: srv.url,
      type: srv.type,
      headers: srv.headers,
      subtitles: srv.subtitles,
      status: probe ? probe.status : 'checking',
      pingMs: probe?.pingMs,
      error: probe?.error
    }
  })
}

export function resolveEffectiveServerIndex(items: ServerItem[], preferredIndex: number): number {
  const candidate = items[preferredIndex]
  if (candidate && candidate.status === 'dead') {
    const aliveDirectIdx = items.findIndex(
      (srv) => srv.status === 'alive' && (srv.type === 'hls' || srv.type === 'mp4')
    )
    if (aliveDirectIdx !== -1) return aliveDirectIdx
    const aliveIdx = items.findIndex((srv) => srv.status === 'alive')
    if (aliveIdx !== -1) return aliveIdx
  }
  return preferredIndex
}

export async function fetchAndNormalizeEpisode(
  pkg: string,
  episodeUrl: string
): Promise<EpisodeStreamCacheEntry> {
  const source = await ExtensionResolver.resolve(pkg)
  if (!source) throw new Error('Could not resolve extension source.')

  const res: any = await source.fetchPages(episodeUrl)
  const rawUrls = extractRawStreamUrls(res)
  if (!rawUrls || rawUrls.length === 0) {
    throw new Error('No streaming servers found for this episode.')
  }

  const normalized = normalizeStreamServers(rawUrls)
  if (normalized.length === 0) {
    throw new Error(
      'No playable streaming servers found for this episode (ad-only feeds filtered).'
    )
  }

  return {
    servers: normalized,
    debug: res?.debug || null,
    fetchedAt: Date.now()
  }
}

export async function probeEpisodeServers(
  cacheKey: string,
  entry: EpisodeStreamCacheEntry
): Promise<ServerProbeResult[]> {
  const results = await Promise.all(
    entry.servers.map(async (srv, i): Promise<ServerProbeResult> => {
      try {
        const probeRes = await DataService.probeStream(srv.url, srv.headers, 2500)
        return {
          index: i,
          status: probeRes.alive ? 'alive' : 'dead',
          pingMs: probeRes.pingMs,
          error: probeRes.error
        }
      } catch {
        return {
          index: i,
          status: 'dead',
          error: 'Probe error'
        }
      }
    })
  )
  sharedEpisodeStreamCache.updateProbeResults(cacheKey, results)
  return results
}
