import { useState, useMemo, useEffect } from 'react'
import {
  Search,
  RefreshCw,
  Play,
  Download,
  CheckCircle,
  Loader2,
  Trash2,
  CalendarDays,
  XCircle,
  CheckCheck,
  ArrowUpDown,
  Eye,
  EyeOff
} from 'lucide-react'
import { Virtuoso } from 'react-virtuoso'
import { motion } from 'framer-motion'
import {
  Button,
  Input,
  ErrorState,
  ChapterItemSkeleton,
  SeasonSelector,
  NinjaCatMascot
} from '@renderer/shared/ui'
import { DataService } from '@renderer/shared/api'
import { formatSequenceNumber, sortSequencesByNumber } from '@common/utils/chapterSort'
import { cn } from '@renderer/shared/lib/utils'
import { Chapter, MediaSeason } from '@renderer/shared/api/sources/types'

interface ChapterEpisodeListProps {
  items: Chapter[]
  readChapterIds: string[]
  pageProgress?: Record<string, number>
  downloadStatuses: Record<
    string,
    'pending' | 'downloading' | 'completed' | 'error' | 'paused' | 'none'
  >
  downloadProgress?: Record<string, number>
  mediaType: 'manga' | 'anime'
  isLoading?: boolean
  error?: string | null
  extLang: string
  onItemClick: (item: Chapter) => void
  onDownload: (item: Chapter) => void
  onCancelDownload: (item: Chapter) => void
  onRemoveDownload: (item: Chapter) => void
  onRefresh: () => void
  onToggleMarkAll?: () => void
  onMarkAllUnread?: () => void
  onToggleItemRead?: (item: Chapter, nextIsRead: boolean) => void
  defaultSortOrder?: 'asc' | 'desc'
  fillHeight?: boolean
  seasons?: MediaSeason[]
  activeSeasonUrl?: string | null
  onSelectSeason?: (season: MediaSeason) => void
}

export const ChapterEpisodeList = ({
  items,
  readChapterIds,
  pageProgress = {},
  downloadStatuses,
  mediaType,
  isLoading,
  error,
  extLang,
  onItemClick,
  onDownload,
  onCancelDownload,
  onRemoveDownload,
  onRefresh,
  onToggleMarkAll,
  onMarkAllUnread,
  onToggleItemRead,
  downloadProgress = {},
  defaultSortOrder = 'asc',
  fillHeight = false,
  seasons,
  activeSeasonUrl,
  onSelectSeason
}: ChapterEpisodeListProps): React.JSX.Element => {
  const [search, setSearch] = useState('')
  const [showSearch, setShowSearch] = useState(false)
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(defaultSortOrder)
  const [filterMode, setFilterMode] = useState<'all' | 'unread' | 'downloaded'>('all')

  // Sync with default sort order when it changes in settings
  useEffect(() => {
    setSortOrder(defaultSortOrder)
  }, [defaultSortOrder])

  const isAnime = mediaType === 'anime'
  const prefix = isAnime
    ? extLang === 'ar'
      ? 'الحلقة'
      : 'Episode'
    : extLang === 'ar'
      ? 'الفصل'
      : 'Chapter'

  const allRead = useMemo(() => {
    if (!items || items.length === 0) return false
    return items.every((item) => readChapterIds.includes(item.id))
  }, [items, readChapterIds])

  const unreadCount = useMemo(() => {
    if (!items) return 0
    return items.filter((item) => !readChapterIds.includes(item.id)).length
  }, [items, readChapterIds])

  const downloadedCount = useMemo(() => {
    if (!items) return 0
    return items.filter((item) => downloadStatuses[item.id] === 'completed').length
  }, [items, downloadStatuses])

  const filteredItems = useMemo(() => {
    const safeItems = Array.isArray(items) ? items : []
    let result = [...safeItems]

    // Apply quick filter mode
    if (filterMode === 'unread') {
      result = result.filter((item) => !readChapterIds.includes(item.id))
    } else if (filterMode === 'downloaded') {
      result = result.filter((item) => downloadStatuses[item.id] === 'completed')
    }

    if (search) {
      result = result.filter(
        (item) =>
          item.number?.toString().toLowerCase().includes(search.toLowerCase()) ||
          item.title?.toLowerCase().includes(search.toLowerCase())
      )
    }

    return sortSequencesByNumber(result, sortOrder)
  }, [items, search, sortOrder, filterMode, readChapterIds, downloadStatuses])

  const formatWatchTime = (totalSeconds: number): string => {
    const s = Math.max(0, Math.floor(totalSeconds))
    const hrs = Math.floor(s / 3600)
    const mins = Math.floor((s % 3600) / 60)
    const secs = s % 60
    const pad = (n: number) => String(n).padStart(2, '0')
    return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`
  }

  const watchedCount = useMemo(() => {
    if (!items || items.length === 0) return 0
    return items.filter((it) => readChapterIds.includes(it.id)).length
  }, [items, readChapterIds])

  const hasAnyProgress = useMemo(() => {
    if (!items || items.length === 0) return false
    return items.some(
      (it) => readChapterIds.includes(it.id) || (pageProgress[it.id] || 0) > 1
    )
  }, [items, readChapterIds, pageProgress])

  const overallPercent =
    items && items.length > 0 ? Math.round((watchedCount / items.length) * 100) : 0

  const renderChapterItem = (item: Chapter): React.JSX.Element | null => {
    if (!item) return null
    const isFinished = readChapterIds.includes(item.id)
    const hasProgress = (pageProgress[item.id] || 0) > 1
    const isRead = isFinished || hasProgress
    const downloadStatus = downloadStatuses[item.id] || 'none'
    const displayChapterNum = formatSequenceNumber(item.number, item.title)

    const cleanTitle = (item.title || '').trim().toLowerCase()
    const cleanPrefix = prefix.toLowerCase()
    const numStr = String(displayChapterNum).toLowerCase()
    const isTitleRedundant =
      !item.title ||
      cleanTitle === numStr ||
      cleanTitle === `${cleanPrefix} ${numStr}` ||
      cleanTitle === `episode ${numStr}` ||
      cleanTitle === `chapter ${numStr}` ||
      cleanTitle === `ep ${numStr}` ||
      cleanTitle === `ch ${numStr}` ||
      cleanTitle === `ep. ${numStr}` ||
      cleanTitle === `ch. ${numStr}` ||
      cleanTitle === `الحلقة ${numStr}` ||
      cleanTitle === `الفصل ${numStr}`

    return (
      <div
        key={item.id}
        className="flex items-center justify-between w-full px-4 py-3 hover:bg-primary/[0.06] active:scale-[0.992] transition-all duration-150 group cursor-pointer relative border-b border-border/40 last:border-b-0 before:content-[''] before:absolute before:left-0 before:inset-y-2 before:w-[3px] before:rounded-r-full before:bg-primary before:opacity-0 hover:before:opacity-100 before:transition-opacity"
        onClick={() => onItemClick(item)}
      >
        <div className="flex-1 flex flex-col items-start text-left min-w-0 pr-4">
          <div className="flex items-center gap-2 max-w-full">
            <span
              className={cn(
                'font-semibold text-sm transition-colors truncate',
                isRead ? 'text-muted-foreground/70' : 'text-foreground group-hover:text-primary'
              )}
            >
              {prefix} {displayChapterNum}
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {isFinished && (
                <CheckCircle className="h-3.5 w-3.5 text-muted-foreground/40 fill-muted-foreground/10 flex-shrink-0" />
              )}

              {/* Partial / Watch Progress */}
              {hasProgress && (isAnime || !isFinished) && (
                <span className="text-[10px] font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full border border-primary/20 whitespace-nowrap flex-shrink-0 tabular-nums">
                  {isAnime
                    ? formatWatchTime(pageProgress[item.id])
                    : `P. ${pageProgress[item.id]}`}
                </span>
              )}

              {/* Most Recently Read / Watched */}
              {isFinished && readChapterIds[readChapterIds.length - 1] === item.id && (
                <span className="text-[10px] font-bold bg-secondary/80 text-secondary-foreground px-2 py-0.5 rounded-full border border-secondary whitespace-nowrap flex-shrink-0">
                  {isAnime ? 'Last Watched' : 'Last Read'}
                </span>
              )}
            </div>
          </div>
          {!isTitleRedundant && item.title && (
            <p
              className={cn(
                'text-[11px] text-muted-foreground truncate w-full mt-0.5 opacity-80 group-hover:opacity-100 transition-opacity',
                isRead && 'text-muted-foreground/50'
              )}
            >
              {item.title}
            </p>
          )}
          {item.date && (
            <div
              className={cn(
                'flex items-center gap-1.5 mt-1 text-[10px] text-muted-foreground opacity-70 group-hover:opacity-100 transition-opacity font-medium',
                isRead && 'text-muted-foreground/40'
              )}
            >
              <CalendarDays className="h-3 w-3" />
              <span dir="auto">{item.date}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {onToggleItemRead && (
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                'h-9 w-9 rounded-full transition-all duration-150 active:scale-90',
                isRead
                  ? 'text-muted-foreground hover:text-primary hover:bg-primary/10 opacity-75 hover:opacity-100'
                  : 'text-muted-foreground/60 hover:text-primary hover:bg-primary/10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
              )}
              title={
                isRead
                  ? `Mark as ${isAnime ? 'unwatched' : 'unread'}`
                  : `Mark as ${isAnime ? 'watched' : 'read'}`
              }
              onClick={(e) => {
                e.stopPropagation()
                onToggleItemRead(item, !isRead)
              }}
            >
              <motion.span
                key={isRead ? 'read' : 'unread'}
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                className="inline-flex"
              >
                {isRead ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </motion.span>
            </Button>
          )}
          {!isAnime && (
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                'h-10 w-10 text-muted-foreground/60 hover:text-primary transition-all duration-300 transform group-hover:scale-110',
                isRead && 'opacity-80 bg-accent'
              )}
              onClick={(e) => {
                e.stopPropagation()
                if (downloadStatus === 'downloading') {
                  onCancelDownload(item)
                } else if (downloadStatus === 'completed') {
                  onRemoveDownload(item)
                } else {
                  onDownload(item)
                }
              }}
            >
              {downloadStatus === 'downloading' ? (
                <div className="relative flex items-center justify-center group/cancel">
                  {/* Progress State */}
                  <div className="flex items-center justify-center transition-all duration-300 group-hover/cancel:scale-0 group-hover/cancel:opacity-0">
                    <Loader2 className="h-4 w-4 animate-spin text-primary opacity-20" />
                    <span className="absolute text-[8px] font-bold text-primary">
                      {Math.round((downloadProgress?.[item.id] || 0) * 100)}%
                    </span>
                  </div>
                  {/* Cancel State (Visible on Hover) */}
                  <XCircle className="absolute h-5 w-5 text-destructive opacity-0 scale-50 transition-all duration-300 group-hover/cancel:opacity-100 group-hover/cancel:scale-110" />
                </div>
              ) : downloadStatus === 'completed' ? (
                <Trash2 className="h-4 w-4 text-destructive" />
              ) : (
                <Download className="h-4 w-4" />
              )}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              'h-9 w-9 rounded-full text-primary/70 group-hover:text-primary group-hover:bg-primary/15 transition-all duration-200 transform group-hover:scale-105',
              isRead && 'opacity-80'
            )}
          >
            <Play
              className={cn(
                'h-4 w-4 transition-transform group-hover:translate-x-0.5',
                !isAnime && 'fill-current'
              )}
            />
          </Button>
        </div>

        {/* Per-episode watch progress bar */}
        {isAnime && (hasProgress || isFinished) && (
          <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-primary/15 pointer-events-none">
            <div
              className={cn(
                'h-full transition-all duration-300',
                hasProgress ? 'bg-primary' : 'bg-primary/45'
              )}
              style={{
                width: hasProgress
                  ? `${Math.min(100, Math.max(8, Math.round((pageProgress[item.id] / 1440) * 100)))}%`
                  : '100%'
              }}
            />
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={cn(fillHeight ? 'flex-1 min-h-0 flex flex-col gap-3' : 'space-y-4')}>
      {seasons && seasons.length > 1 && (
        <div className="shrink-0">
          <SeasonSelector
            seasons={seasons}
            activeSeasonUrl={activeSeasonUrl}
            onSelectSeason={onSelectSeason}
          />
        </div>
      )}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          {isLoading && (!items || items.length === 0) ? (
            <div className="flex items-center gap-2.5">
              <div className="h-6 w-28 rounded-md bg-muted/45 animate-pulse" />
              <div className="h-7 w-32 rounded-xl bg-muted/30 animate-pulse" />
            </div>
          ) : (
            <h2 className="text-lg font-semibold">
              {(items || []).length} {isAnime ? 'Episodes' : 'Chapters'}
            </h2>
          )}

          {/* Quick Filter Chips: All, Unread, Downloaded */}
          {items && items.length > 0 && (
            <div className="flex items-center gap-1 bg-secondary/30 p-1 rounded-xl border border-border/40">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={cn(
                  'relative px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors',
                  filterMode === 'all'
                    ? 'text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {filterMode === 'all' && (
                  <motion.span
                    layoutId="chapter-filter-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-background shadow-sm ring-1 ring-border/20"
                  />
                )}
                <span className="relative z-10">All</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('unread')}
                className={cn(
                  'relative px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1',
                  filterMode === 'unread'
                    ? 'text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {filterMode === 'unread' && (
                  <motion.span
                    layoutId="chapter-filter-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-background shadow-sm ring-1 ring-border/20"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1">
                  <span>{isAnime ? 'Unwatched' : 'Unread'}</span>
                  {unreadCount > 0 && (
                    <span className="text-[10px] px-1 py-0.2 rounded-full bg-primary/10 text-primary font-bold">
                      {unreadCount}
                    </span>
                  )}
                </span>
              </button>
              {!isAnime && (
                <button
                  type="button"
                  onClick={() => setFilterMode('downloaded')}
                  className={cn(
                    'relative px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1',
                    filterMode === 'downloaded'
                      ? 'text-primary'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {filterMode === 'downloaded' && (
                    <motion.span
                      layoutId="chapter-filter-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-lg bg-background shadow-sm ring-1 ring-border/20"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1">
                    <span>Downloaded</span>
                    {downloadedCount > 0 && (
                      <span className="text-[10px] px-1 py-0.2 rounded-full bg-primary/10 text-primary font-bold">
                        {downloadedCount}
                      </span>
                    )}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          {onToggleMarkAll && items && items.length > 0 && !allRead && (
            <Button
              variant="ghost"
              size="sm"
              className="text-xs h-8 gap-1.5 text-muted-foreground hover:text-primary transition-colors"
              title={`Mark all as ${isAnime ? 'watched' : 'read'}`}
              onClick={onToggleMarkAll}
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isAnime ? 'Mark All Watched' : 'Mark All Read'}
              </span>
            </Button>
          )}
          {onMarkAllUnread && items && items.length > 0 && hasAnyProgress && (
            <Button
              variant="ghost"
              size="sm"
              className="text-xs h-8 gap-1.5 text-muted-foreground hover:text-destructive transition-colors"
              title={`Mark all as ${isAnime ? 'unwatched' : 'unread'}`}
              onClick={onMarkAllUnread}
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {isAnime ? 'Mark Unwatched' : 'Mark Unread'}
              </span>
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              'h-8 w-8 hover:bg-primary/10',
              showSearch && 'text-primary bg-primary/10'
            )}
            onClick={() => setShowSearch(!showSearch)}
            title={`Search ${isAnime ? 'Episodes' : 'Chapters'}`}
          >
            <Search className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={cn(
              'text-xs h-8 gap-1.5 font-medium transition-colors',
              sortOrder === 'asc' ? 'text-primary bg-primary/10' : 'text-muted-foreground hover:text-foreground'
            )}
            onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
            title={sortOrder === 'desc' ? 'Sorted Newest First (Desc)' : 'Sorted Oldest First (Asc)'}
          >
            <ArrowUpDown
              className={cn(
                'h-3.5 w-3.5 transition-transform duration-300 ease-out',
                sortOrder === 'asc' && 'rotate-180'
              )}
            />
            <span>{sortOrder === 'desc' ? 'Newest' : 'Oldest'}</span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={onRefresh}
            title={`Refresh ${isAnime ? 'Episodes' : 'Chapters'}`}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {showSearch && (
        <div className="relative shrink-0 animate-in slide-in-from-top-2 duration-150">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={`Search ${isAnime ? 'episodes' : 'chapters'}...`}
            className="pl-9 h-9 border-border focus:border-primary/50"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
        </div>
      )}

      {items && items.length > 0 && watchedCount > 0 && (
        <div className="flex items-center gap-3 px-1 shrink-0">
          <div className="flex-1 h-1.5 rounded-full bg-secondary/70 overflow-hidden">
            <div
              className="h-full bg-primary rounded-full transition-all duration-500 ease-out"
              style={{ width: `${overallPercent}%` }}
            />
          </div>
          <span className="text-[11px] font-medium text-muted-foreground tabular-nums whitespace-nowrap">
            {watchedCount} / {items.length} {isAnime ? 'watched' : 'read'} ({overallPercent}%)
          </span>
        </div>
      )}

      {isLoading && (!items || items.length === 0) && (
        <div
          className={cn(
            'divide-y divide-border/40 border border-border/80 rounded-2xl bg-card/85 overflow-hidden shadow-sm',
            fillHeight && 'flex-1 min-h-0 overflow-y-auto custom-scrollbar'
          )}
        >
          {Array.from({ length: 10 }).map((_, i) => (
            <ChapterItemSkeleton key={i} />
          ))}
        </div>
      )}

      {error && (!items || !items.length) && (
        <ErrorState
          title="Failed to fetch items"
          message={error}
          onRetry={onRefresh}
          onWebView={() => DataService.openInternalBrowser('https://google.com')} // Fallback, will be improved in MediaDetails
          className="bg-card rounded-xl border border-border shrink-0"
        />
      )}

      {!(isLoading && (!items || items.length === 0)) && !(error && (!items || !items.length)) && (
        <div
          className={cn(
            'border border-border/80 rounded-2xl bg-card/85 backdrop-blur-sm overflow-hidden shadow-sm dark:shadow-[0_10px_28px_-14px_rgba(0,0,0,0.5)]',
            fillHeight && 'flex-1 min-h-0 flex flex-col'
          )}
        >
        {filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 text-center py-12 px-4 text-muted-foreground text-sm">
            <NinjaCatMascot
              mood={
                search
                  ? 'searching'
                  : filterMode === 'unread'
                    ? 'happy'
                    : filterMode === 'downloaded'
                      ? 'sleeping'
                      : 'crying'
              }
              size="sm"
            />
            <p>
              {search
                ? `No ${isAnime ? 'episodes' : 'chapters'} matching "${search}"`
                : filterMode === 'unread'
                  ? `All ${isAnime ? 'episodes' : 'chapters'} are marked as ${isAnime ? 'watched' : 'read'}!`
                  : filterMode === 'downloaded'
                    ? `No downloaded ${isAnime ? 'episodes' : 'chapters'}.`
                    : `No ${isAnime ? 'episodes' : 'chapters'} available.`}
            </p>
          </div>
        ) : filteredItems.length <= 100 ? (
          <div
            className={cn(
              'divide-y divide-border/40 overflow-y-auto custom-scrollbar',
              fillHeight ? 'flex-1 min-h-0' : 'max-h-[550px]'
            )}
          >
            {filteredItems.map((item) => renderChapterItem(item))}
          </div>
        ) : (
          <Virtuoso
            style={{ height: fillHeight ? '100%' : '550px' }}
            className={cn('custom-scrollbar', fillHeight && 'flex-1 min-h-0')}
            data={filteredItems}
            increaseViewportBy={{ top: 200, bottom: 200 }}
            itemContent={(_index, item) => renderChapterItem(item)}
          />
        )}
        </div>
      )}
    </div>
  )
}
