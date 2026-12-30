import { useEffect, useRef } from 'react'
import type { PageDimensions } from '../lib/doublePageSpread'

interface PreloadItem {
  url: string
  priority: number
  index: number
}

const CONCURRENCY_LIMIT = 2

/** Hosts observed to require the local Tauri image proxy (e.g. Cloudflare/hotlink). */
export const proxyRequiredHosts = new Set<string>()

export function getUrlHost(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase()
  } catch {
    return null
  }
}

/**
 * Intelligent Progressive Image Preloader for Manga/Webtoon Reader.
 *
 * Prioritizes images relative to the user's current reading position:
 * 1. Immediate forward window: [currentPage, currentPage + 1] (Priority 1, high fetchPriority)
 * 2. Lookahead forward window: [currentPage + 2, currentPage + 4] (Priority 2, low fetchPriority)
 * 3. Backward buffer: [currentPage - 1] (Priority 3, low fetchPriority)
 *
 * Uses tight concurrency (2 simultaneous connections) so the active and next
 * pages receive full download bandwidth instead of competing with distant pages.
 */
export function useImagePreloader(
  pages: string[] = [],
  currentPage: number = 1,
  onImageDimensions?: (pageNumber: number, dimensions: PageDimensions) => void
) {
  const loadedUrlsRef = useRef<Set<string>>(new Set())
  const dimensionsByUrlRef = useRef<Map<string, PageDimensions>>(new Map())
  const activeCountRef = useRef(0)
  const queueRef = useRef<PreloadItem[]>([])
  const isCancelledRef = useRef(false)
  const onImageDimensionsRef = useRef(onImageDimensions)
  onImageDimensionsRef.current = onImageDimensions

  // Clear loaded set if chapter pages change completely
  const pagesKey = pages.slice(0, 3).join('|')
  useEffect(() => {
    loadedUrlsRef.current = new Set()
    dimensionsByUrlRef.current = new Map()
  }, [pagesKey])

  // Flush already-cached dimensions when a dimension listener becomes active (e.g. toggling Double-Page mode)
  const hasDimensionsListener = Boolean(onImageDimensions)
  useEffect(() => {
    if (!hasDimensionsListener || !pages || pages.length === 0) return
    pages.forEach((url, index) => {
      const dims = dimensionsByUrlRef.current.get(url)
      if (dims) {
        onImageDimensionsRef.current?.(index + 1, dims)
      }
    })
  }, [hasDimensionsListener, pages])

  useEffect(() => {
    if (!pages || pages.length === 0) return
    isCancelledRef.current = false

    const total = pages.length
    // Convert 1-based currentPage to 0-based index
    const currIdx = Math.max(0, Math.min(total - 1, currentPage - 1))

    // 1. Build bounded prioritized sliding window (avoids clogging memory with 100+ images)
    const prioritizedIndices: { index: number; priority: number }[] = []

    // Priority 1: Current page and immediate next page (full bandwidth priority)
    for (let i = currIdx; i < Math.min(total, currIdx + 2); i++) {
      prioritizedIndices.push({ index: i, priority: 1 })
    }

    // Priority 2: Bounded lookahead forward pages
    for (let i = currIdx + 2; i < Math.min(total, currIdx + 5); i++) {
      prioritizedIndices.push({ index: i, priority: 2 })
    }

    // Priority 3: Minimal backward buffer (1 page behind current reading position)
    if (currIdx - 1 >= 0) {
      prioritizedIndices.push({ index: currIdx - 1, priority: 3 })
    }

    // Prune loadedUrls cache if it grows too large to free memory
    if (loadedUrlsRef.current.size > 25) {
      const activeWindowSet = new Set(
        pages.slice(Math.max(0, currIdx - 5), Math.min(total, currIdx + 10))
      )
      for (const loadedUrl of Array.from(loadedUrlsRef.current)) {
        if (!activeWindowSet.has(loadedUrl)) {
          loadedUrlsRef.current.delete(loadedUrl)
        }
      }
    }

    // 2. Filter out already loaded or currently fetching URLs
    const newQueue: PreloadItem[] = []
    for (const item of prioritizedIndices) {
      const url = pages[item.index]
      if (url && !loadedUrlsRef.current.has(url)) {
        newQueue.push({ url, priority: item.priority, index: item.index })
      }
    }

    queueRef.current = newQueue

    // 3. Queue Processor
    const processQueue = () => {
      if (isCancelledRef.current) return

      while (activeCountRef.current < CONCURRENCY_LIMIT && queueRef.current.length > 0) {
        const next = queueRef.current.shift()
        if (!next || loadedUrlsRef.current.has(next.url)) continue

        // Skip preloading direct URLs on hosts known to require the Tauri proxy
        // (avoids wasting bandwidth on guaranteed 403/CF challenges).
        const host = getUrlHost(next.url)
        if (host && proxyRequiredHosts.has(host)) {
          continue
        }

        loadedUrlsRef.current.add(next.url)
        activeCountRef.current++
        const img = new Image()
        img.referrerPolicy = 'no-referrer'

        // Use browser fetchPriority if available — high only for current + next page
        if ('fetchPriority' in img) {
          ;(img as any).fetchPriority = next.priority === 1 ? 'high' : 'low'
        }

        const handleComplete = (succeeded: boolean) => {
          if (!succeeded) {
            loadedUrlsRef.current.delete(next.url)
          }
          activeCountRef.current = Math.max(0, activeCountRef.current - 1)
          processQueue()
        }

        img.onload = () => {
          if (isCancelledRef.current) {
            activeCountRef.current = Math.max(0, activeCountRef.current - 1)
            return
          }
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            const dims: PageDimensions = {
              width: img.naturalWidth,
              height: img.naturalHeight
            }
            dimensionsByUrlRef.current.set(next.url, dims)
            onImageDimensionsRef.current?.(next.index + 1, dims)
          }
          handleComplete(true)
        }
        img.onerror = () => handleComplete(false)
        img.src = next.url
      }
    }

    processQueue()

    return () => {
      isCancelledRef.current = true
    }
  }, [pages, currentPage])
}
