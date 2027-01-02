import { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { DataService } from '@renderer/shared/api'
import { Search, BookOpen, Play, Loader2, LayoutGrid, List, X, Filter } from 'lucide-react'
import { useLibraryStore, useExtensionStore, useUIStore, useSettingsStore } from '@renderer/shared/model'
import { useMediaPagination } from '@renderer/entities/media/model/useMediaPagination'
import { useExtensionMetadata } from '@renderer/entities/extension/model/useExtensionMetadata'
import { SourceRegistry } from '@renderer/shared/api/sources/SourceRegistry'
import { ExtensionResolver } from '@renderer/shared/api/sources/resolver'
import type { FeedTab } from '@renderer/shared/api/sources/types'
import {
  Button,
  Input,
  Card,
  Badge,
  ErrorState,
  MediaGrid,
  MediaGridItem,
  MediaCardSkeleton,
  MobilePage,
  ProxyImage
} from '@renderer/shared/ui'
import { cn } from '@renderer/shared/lib/utils'
import { isMobile } from '@renderer/shared/platform'
import { isAnimeExtension } from '@renderer/shared/lib/constants'

function BrowseListCover({
  url,
  refererUrl,
  title,
  isAnime
}: {
  url?: string
  refererUrl?: string
  title: string
  isAnime?: boolean
}) {
  const [error, setError] = useState(false)
  useEffect(() => {
    setError(false)
  }, [url])
  if (url && !error) {
    return (
      <ProxyImage
        src={url}
        refererHint={refererUrl}
        alt={title}
        referrerPolicy="no-referrer"
        onFinalError={() => setError(true)}
        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
        loading="lazy"
      />
    )
  }
  return (
    <div className="w-full h-full flex items-center justify-center bg-secondary/30">
      {isAnime ? (
        <Play className="h-6 w-6 text-primary/40" />
      ) : (
        <BookOpen className="h-6 w-6 text-muted-foreground/30" />
      )}
    </div>
  )
}

export default function BrowsePage(): React.JSX.Element {
  const { pkg } = useParams()
  const navigate = useNavigate()
  const mobile = isMobile()
  const { viewMode, setViewMode } = useUIStore()

  const { setSelectedManga } = useLibraryStore()
  const { activeExtension, setActiveExtension } = useExtensionStore()

  // Sync route param with store
  useEffect(() => {
    if (pkg && pkg !== activeExtension) {
      setActiveExtension(pkg)
    }
  }, [pkg, activeExtension, setActiveExtension])

  // State definitions
  const [searchQuery, setSearchQuery] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [browseFeed, setBrowseFeed] = useState<string>('popular')
  const [feedTabs, setFeedTabs] = useState<FeedTab[]>([
    { id: 'popular', label: 'Popular' },
    { id: 'latest', label: 'Latest' }
  ])
  const [showFilters, setShowFilters] = useState(false)
  const { metadata } = useExtensionMetadata(activeExtension)
  const { domainOverrides } = useExtensionStore()

  const trimmedDebouncedSearch = debouncedSearch.trim()
  const activeFeed: string = trimmedDebouncedSearch ? 'search' : browseFeed

  const isSourceAnime = useMemo(() => {
    return pkg ? isAnimeExtension({ pkg }) : false
  }, [pkg])

  const source = useMemo(() => {
    return pkg ? SourceRegistry.resolveNative(pkg, domainOverrides) : null
  }, [pkg, domainOverrides])

  const sourceFilters = useMemo(() => source?.getFilters?.() || [], [source])
  const [filterValues, setFilterValues] = useState<Record<string, string[]>>({})

  const activeFilterCount = useMemo(() => {
    return Object.values(filterValues).reduce((acc, current) => acc + current.length, 0)
  }, [filterValues])

  const {
    mangaList,
    loading,
    error,
    paginationError,
    hasMore,
    lastElementRef,
    refresh,
    retryPagination
  } = useMediaPagination({
    activeExtension,
    activeFeed,
    debouncedSearch,
    filters: filterValues
  })

  // Debounce search query updates (clears immediately when input is emptied)
  useEffect(() => {
    if (!searchQuery.trim()) {
      setDebouncedSearch('')
      return
    }
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery)
    }, 500)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const toggleFilter = (groupId: string, optionId: string): void => {
    setFilterValues((prev) => {
      const current = prev[groupId] || []
      const next = current.includes(optionId)
        ? current.filter((id) => id !== optionId)
        : [...current, optionId]
      return { ...prev, [groupId]: next }
    })
  }

  // Reset filters and load dynamic feed tabs when extension changes
  useEffect(() => {
    setFilterValues({})
    let cancelled = false
    const fallbackTabs: FeedTab[] = [
      { id: 'popular', label: 'Popular' },
      { id: 'latest', label: 'Latest' }
    ]
    if (!activeExtension) {
      setFeedTabs(fallbackTabs)
      setBrowseFeed('popular')
      return
    }
    setFeedTabs(fallbackTabs)
    void (async () => {
      try {
        const runner = await ExtensionResolver.resolve(activeExtension)
        const resolved = runner?.getFeedTabs ? await runner.getFeedTabs() : null
        if (cancelled) return
        if (Array.isArray(resolved) && resolved.length > 0) {
          setFeedTabs(resolved)
          setBrowseFeed((prev) => (resolved.some((t) => t.id === prev) ? prev : resolved[0].id))
        }
      } catch {
        if (!cancelled) setFeedTabs(fallbackTabs)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [activeExtension])

  const feedLabels = useMemo(
    () =>
      source?.getFeedLabels?.() || {
        popular: 'Popular',
        latest: 'Latest',
        search: 'Search'
      },
    [source]
  )

  const resolvedFeedTabs = useMemo(() => {
    if (feedTabs.length > 0) {
      return feedTabs.map((t) => ({
        id: t.id,
        label: feedLabels[t.id] || t.label
      }))
    }
    return [
      { id: 'popular', label: feedLabels.popular || 'Popular' },
      { id: 'latest', label: feedLabels.latest || 'Latest' }
    ]
  }, [feedTabs, feedLabels])

  const handleOpenCfBypass = useCallback(async (): Promise<void> => {
    if (!metadata?.baseUrl) return
    try {
      await DataService.cfBypass(metadata.baseUrl, false)
    } catch {}
  }, [metadata?.baseUrl])

  // Auto-open Cloudflare WebView (Mihon/Tachiyomi style) once per source error when enabled
  const autoCfPromptedRef = useRef<string>('')
  useEffect(() => {
    const cfEnabled = useSettingsStore.getState().bypassCloudflare
    const errText = error || paginationError || ''
    const isCfError =
      errText.includes('403') ||
      errText.toLowerCase().includes('cloudflare') ||
      errText.toLowerCase().includes('forbidden')
    if (!cfEnabled || !isCfError || !metadata?.baseUrl || !activeExtension) return
    const key = `${activeExtension}:${metadata.baseUrl}`
    if (autoCfPromptedRef.current === key) return
    autoCfPromptedRef.current = key
    void handleOpenCfBypass()
  }, [error, paginationError, metadata?.baseUrl, activeExtension, handleOpenCfBypass])

  // Automatically retry when user solves Cloudflare challenge in the WebView
  useEffect(() => {
    const maybeRefreshForSolvedDomain = (solvedRaw?: string) => {
      if (!metadata?.baseUrl) return
      try {
        const currentHost = new URL(metadata.baseUrl).hostname.toLowerCase()
        const solvedDomain = (solvedRaw || '').toLowerCase()
        if (
          !solvedDomain ||
          currentHost === solvedDomain ||
          currentHost.endsWith(`.${solvedDomain}`)
        ) {
          void refresh()
        }
      } catch {}
    }

    const unsubscribe = window.api?.onCfStatus?.(
      (detail: { status?: string; host?: string; domain?: string }) => {
        if (detail?.status !== 'solved') return
        maybeRefreshForSolvedDomain(detail.domain || detail.host)
      }
    )

    const onBypassedEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{ host?: string; domain?: string }>).detail
      maybeRefreshForSolvedDomain(detail?.domain || detail?.host)
    }
    window.addEventListener('autakimi:cf-bypassed', onBypassedEvent)

    return () => {
      if (typeof unsubscribe === 'function') unsubscribe()
      window.removeEventListener('autakimi:cf-bypassed', onBypassedEvent)
    }
  }, [metadata?.baseUrl, refresh])

  return (
    <MobilePage
      title={metadata?.name || 'Browse Source'}
      subtitle={metadata?.baseUrl}
      onBack={() => navigate('/browse')}
      actions={
        <div className="flex bg-secondary/30 p-0.5 rounded-xl border border-border shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setViewMode('grid')}
            className={cn(
              'p-1.5 h-8 w-8 rounded-md transition-all',
              viewMode === 'grid'
                ? 'bg-background shadow-sm text-primary'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <LayoutGrid className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setViewMode('list')}
            className={cn(
              'p-1.5 h-8 w-8 rounded-md transition-all',
              viewMode === 'list'
                ? 'bg-background shadow-sm text-primary'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <List className="h-4 w-4" />
          </Button>
        </div>
      }
      headerExtra={
        <div className="space-y-3">
          {/* Tabs (Dynamic Feed Selection) */}
          <div className="flex items-center gap-1 p-1 bg-secondary/60 rounded-lg border border-border overflow-x-auto no-scrollbar">
            {resolvedFeedTabs.map((tab) => {
              const isActive = activeFeed === tab.id
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setBrowseFeed(tab.id)
                    setSearchQuery('')
                    setDebouncedSearch('')
                  }}
                  className={cn(
                    'relative px-4 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap flex-1',
                    isActive
                      ? 'text-foreground font-semibold'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="browse-feed-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-md bg-card shadow-sm border border-border"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              )
            })}
          </div>

          <div className={cn('flex gap-2.5', mobile && 'flex-col')}>
            <div className="relative flex-1 group">
              <Search
                className={cn(
                  'absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 transition-colors',
                  searchQuery
                    ? 'text-primary'
                    : 'text-muted-foreground group-focus-within:text-primary'
                )}
              />
              <Input
                className="pl-9 pr-9 h-10 bg-card border-border focus:border-primary/50 rounded-lg"
                placeholder={isSourceAnime ? 'Search anime...' : 'Search manga...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  onClick={() => {
                    setSearchQuery('')
                    setDebouncedSearch('')
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 hover:bg-secondary rounded-md text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <Button
              variant={showFilters ? 'secondary' : 'outline'}
              onClick={() => setShowFilters(!showFilters)}
              className={cn(
                'h-10 px-4 rounded-lg border-border transition-colors flex items-center gap-2 font-medium text-xs',
                activeFilterCount > 0 && 'border-primary/50 bg-primary/5',
                mobile && 'w-full justify-center'
              )}
            >
              <Filter className={cn('h-3.5 w-3.5', activeFilterCount > 0 && 'text-primary')} />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <Badge className="ml-0.5 h-4 min-w-[18px] px-1 bg-primary text-primary-foreground text-[10px] font-semibold rounded border-none">
                  {activeFilterCount}
                </Badge>
              )}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex-1">
        <div className="space-y-6 pb-6">
          {loading && mangaList.length === 0 && (
            <MediaGrid mediaType={isSourceAnime ? 'anime' : 'manga'}>
              {Array.from({ length: isSourceAnime ? 9 : 15 }).map((_, i) => (
                <MediaCardSkeleton key={i} mediaType={isSourceAnime ? 'anime' : 'manga'} />
              ))}
            </MediaGrid>
          )}

          {error && mangaList.length === 0 && (
            <ErrorState
              title={
                error.includes('400') || error.includes('403')
                  ? 'Cloudflare / Network Error'
                  : 'Fetch Error'
              }
              message={error}
              onRetry={refresh}
              onWebView={() => void handleOpenCfBypass()}
              onReport={() =>
                DataService.openExternal('https://github.com/anasx07/AutaKimi/issues/new')
              }
              details={{
                source: metadata?.name || activeExtension,
                ext: activeExtension,
                err: error
              }}
            />
          )}

          {!loading && !error && mangaList.length === 0 && (
            <ErrorState
              className="py-16"
              title="No titles found"
              message="The source returned an empty list. It may require Cloudflare verification or be temporarily unavailable."
              onRetry={() => void refresh()}
              onWebView={metadata?.baseUrl ? () => void handleOpenCfBypass() : undefined}
            />
          )}

          {mangaList.length > 0 && (
            <div className="space-y-6">
              {viewMode === 'grid' ? (
                <MediaGrid mediaType={isSourceAnime ? 'anime' : 'manga'}>
                  {mangaList.map((manga, idx) => {
                    const isItemAnime =
                      manga.mediaType === 'anime' ||
                      (pkg ? isAnimeExtension({ pkg }) : false) ||
                      (manga.pkg ? isAnimeExtension({ pkg: manga.pkg }) : false)
                    return (
                      <MediaGridItem
                        key={manga.id}
                        title={manga.title}
                        coverUrl={manga.coverUrl}
                        refererUrl={manga.url}
                        mediaType={isItemAnime ? 'anime' : 'manga'}
                        description={manga.description}
                        index={idx}
                        onClick={() =>
                          setSelectedManga({
                            ...manga,
                            pkg: manga.pkg || pkg,
                            mediaType: isItemAnime ? 'anime' : 'manga'
                          })
                        }
                        badge={
                          <div className="flex items-center gap-1.5 overflow-hidden">
                            <span dir="auto">{manga.status?.split(' • ')[0] || manga.status}</span>
                            {manga.status?.includes(' • ') && <span className="opacity-40">•</span>}
                            <span dir="auto">{manga.status?.split(' • ')[1]}</span>
                          </div>
                        }
                        footerBadge={
                          <Badge
                            variant="outline"
                            className={
                              isItemAnime
                                ? 'h-4 text-[9px] px-1.5 border-primary/25 bg-primary/15 text-primary font-bold uppercase tracking-wider'
                                : 'h-4 text-[8.5px] px-1.5 border-white/25 bg-white/15 text-white/95 backdrop-blur-sm font-bold uppercase tracking-wider'
                            }
                          >
                            {isItemAnime ? 'Anime' : 'Manga'}
                          </Badge>
                        }
                      />
                    )
                  })}
                </MediaGrid>
              ) : (
                <div className="space-y-3">
                  {mangaList.map((manga, idx) => {
                    const isItemAnime =
                      manga.mediaType === 'anime' ||
                      (pkg ? isAnimeExtension({ pkg }) : false) ||
                      (manga.pkg ? isAnimeExtension({ pkg: manga.pkg }) : false)
                    return (
                      <Card
                        key={manga.id}
                        onClick={() =>
                          setSelectedManga({
                            ...manga,
                            pkg: manga.pkg || pkg,
                            mediaType: isItemAnime ? 'anime' : 'manga'
                          })
                        }
                        className={cn(
                          'group flex gap-4 p-3 cursor-pointer hover:bg-secondary/30 transition-all duration-300 border-border/40 hover:shadow-lg',
                          'animate-in fade-in slide-in-from-left-4'
                        )}
                        style={{ animationDelay: `${idx * 30}ms` }}
                      >
                        <div className="w-20 h-28 shrink-0 bg-secondary/30 rounded-lg overflow-hidden border border-border/50 shadow-sm relative">
                          <BrowseListCover
                            url={manga.coverUrl}
                            refererUrl={manga.url}
                            title={manga.title}
                            isAnime={isItemAnime}
                          />
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col justify-center py-1">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-bold text-lg line-clamp-1 group-hover:text-primary transition-colors">
                              {manga.title}
                            </h3>
                            <div className="flex items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className="h-5 text-[9px] px-1.5 border-border/50 uppercase"
                              >
                                {isItemAnime ? 'Anime' : 'Manga'}
                              </Badge>
                              <Badge
                                variant="secondary"
                                className="shrink-0 flex items-center gap-1.5 text-[10px] h-5 px-2 bg-primary/10 text-primary border-primary/20 uppercase tracking-wider"
                              >
                                <span dir="auto">{manga.status?.split(' • ')[0] || manga.status}</span>
                                {manga.status?.includes(' • ') && <span className="opacity-40">•</span>}
                                <span dir="auto">{manga.status?.split(' • ')[1]}</span>
                              </Badge>
                            </div>
                          </div>
                          <p className="text-xs text-muted-foreground line-clamp-2 mt-2 leading-relaxed opacity-80 group-hover:opacity-100 transition-opacity">
                            {manga.description}
                          </p>
                        </div>
                      </Card>
                    )
                  })}
                </div>
              )}

              <div ref={lastElementRef} className="pb-10 flex flex-col items-center justify-center">
                {loading && hasMore && (
                  <div className="flex flex-col items-center gap-3 py-10">
                    <Loader2 className="h-6 w-6 animate-spin text-primary opacity-50" />
                    <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground font-bold animate-pulse">
                      Loading Content
                    </span>
                  </div>
                )}

                {paginationError && (
                  <ErrorState
                    className="py-10 border-t border-border/20 w-full"
                    title="Pagination Failed"
                    message={paginationError}
                    onRetry={retryPagination}
                    onWebView={() => void handleOpenCfBypass()}
                    onReport={() =>
                      DataService.openExternal('https://github.com/anasx07/AutaKimi/issues')
                    }
                  />
                )}

                {!hasMore && !paginationError && mangaList.length > 0 && (
                  <div className="flex items-center gap-4 w-full py-10">
                    <div className="h-px flex-1 bg-gradient-to-r from-transparent to-border/50" />
                    <p className="text-[10px] text-muted-foreground/40 font-bold uppercase tracking-[0.3em]">
                      End of results
                    </p>
                    <div className="h-px flex-1 bg-gradient-to-l from-transparent to-border/50" />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Floating Side Filter Drawer */}
      {showFilters && (
        <>
          <div
            className="fixed inset-0 bg-background/40 backdrop-blur-[2px] z-[60] animate-in fade-in duration-300"
            onClick={() => setShowFilters(false)}
          />
          <div className="fixed right-0 top-0 bottom-0 w-80 bg-card border-l border-border z-[70] p-6 shadow-2xl animate-in slide-in-from-right duration-500 overflow-y-auto no-scrollbar pb-safe">
            <div className="flex items-center justify-between mb-8">
              <h3 className="text-xl font-bold tracking-tight">Advanced Filters</h3>
              <button
                onClick={() => setShowFilters(false)}
                className="p-2 hover:bg-secondary rounded-full transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-8">
              {sourceFilters.map((group) => (
                <div key={group.id} className="space-y-4">
                  <h4 className="text-[10px] font-bold text-muted-foreground uppercase tracking-[0.2em]">
                    {group.name}
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {group.options.map((option) => {
                      const isSelected = (filterValues[group.id] || []).includes(option.id)
                      return (
                        <Badge
                          key={option.id}
                          variant={isSelected ? 'default' : 'outline'}
                          className={cn(
                            'cursor-pointer px-3 py-1.5 text-xs transition-all border-border/40',
                            isSelected
                              ? 'shadow-md shadow-primary/20'
                              : 'hover:bg-secondary/50 font-medium'
                          )}
                          onClick={() => toggleFilter(group.id, option.id)}
                        >
                          {option.name}
                        </Badge>
                      )
                    })}
                  </div>
                </div>
              ))}

              {sourceFilters.length === 0 && (
                <div className="py-20 flex flex-col items-center justify-center text-center px-4">
                  <div className="w-12 h-12 rounded-full bg-secondary/30 flex items-center justify-center mb-4">
                    <Filter className="h-5 w-5 text-muted-foreground/40" />
                  </div>
                  <p className="text-sm font-medium text-muted-foreground">No filters available</p>
                  <p className="text-[10px] text-muted-foreground/60 mt-1 uppercase tracking-wider">
                    For this source
                  </p>
                </div>
              )}
            </div>

            <div className="mt-12 pt-6 border-t border-border/50 flex flex-col gap-3">
              <Button
                className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl h-11 shadow-lg shadow-primary/20"
                onClick={() => setShowFilters(false)}
              >
                Apply Filters
              </Button>
              <Button
                variant="ghost"
                className={cn(
                  'w-full text-xs font-semibold tracking-wide transition-colors rounded-xl h-11',
                  activeFilterCount > 0
                    ? 'text-destructive hover:bg-destructive/10'
                    : 'text-muted-foreground opacity-50 pointer-events-none'
                )}
                onClick={() => setFilterValues({})}
              >
                Reset All Filters
              </Button>
            </div>
          </div>
        </>
      )}
    </MobilePage>
  )
}
