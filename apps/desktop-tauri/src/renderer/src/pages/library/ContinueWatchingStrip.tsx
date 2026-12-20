import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Play, BookOpen, Clock, ChevronRight } from 'lucide-react'
import { DataService } from '@renderer/shared/api'
import { useLibraryStore, useProgressStore } from '@renderer/shared/model'
import type { HistoryEntry } from '@common/types'

interface ContinueWatchingStripProps {
  mediaType: 'manga' | 'anime'
}

function formatWatchTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${mins}:${pad(secs)}`
}

export function ContinueWatchingStrip({
  mediaType
}: ContinueWatchingStripProps): React.JSX.Element | null {
  const setSelectedManga = useLibraryStore((s) => s.setSelectedManga)
  const pageProgress = useProgressStore((s) => s.pageProgress)
  const isAnime = mediaType === 'anime'

  const { data: historyRows = [] } = useQuery({
    queryKey: ['continue-strip', mediaType],
    queryFn: async () => {
      const rows = await DataService.db.getHistory({ limit: 24, type: mediaType })
      return (Array.isArray(rows) ? rows : []) as HistoryEntry[]
    },
    staleTime: 1000 * 30
  })

  const uniqueRecent = useMemo(() => {
    const seen = new Set<string>()
    const out: HistoryEntry[] = []
    for (const row of historyRows) {
      if (!row?.mangaId || seen.has(row.mangaId)) continue
      seen.add(row.mangaId)
      out.push(row)
      if (out.length >= 8) break
    }
    return out
  }, [historyRows])

  if (uniqueRecent.length === 0) return null

  return (
    <section className="mb-6">
      <div className="flex items-center justify-between mb-3 px-0.5">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-bold tracking-tight text-foreground">
            {isAnime ? 'Continue Watching' : 'Continue Reading'}
          </h2>
          <span className="text-[11px] font-medium text-muted-foreground">
            ({uniqueRecent.length})
          </span>
        </div>
      </div>

      <div className="flex gap-3 overflow-x-auto pt-1 pb-3 px-0.5 no-scrollbar">
        {uniqueRecent.map((entry) => {
          const savedPos = pageProgress[entry.mangaId]?.[entry.chapterId] || 0
          const progressPct = isAnime
            ? savedPos > 1
              ? Math.min(96, Math.max(10, Math.round((savedPos / 1440) * 100)))
              : 100
            : savedPos > 1
              ? Math.min(96, Math.max(12, savedPos * 4))
              : 0

          return (
            <button
              key={entry.mangaId}
              type="button"
              onClick={() =>
                setSelectedManga({
                  id: entry.mangaId,
                  title: entry.mangaTitle || 'Unknown',
                  coverUrl: entry.mangaCover || '',
                  url: entry.mangaUrl || entry.mangaId,
                  pkg: entry.pkg || '',
                  type: mediaType,
                  mediaType
                } as any)
              }
              className="group relative w-[276px] sm:w-[296px] h-[104px] shrink-0 rounded-2xl overflow-hidden border border-border/80 bg-card/90 hover:border-primary/50 transition-all duration-200 text-left shadow-sm dark:shadow-[0_8px_22px_-10px_rgba(0,0,0,0.55)] hover:-translate-y-0.5"
            >
              {/* Blurred cover ambient backdrop */}
              {entry.mangaCover && (
                <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
                  <img
                    src={entry.mangaCover}
                    alt=""
                    className="w-full h-full object-cover blur-2xl opacity-25 saturate-150 scale-125 group-hover:opacity-35 transition-opacity"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-card/95 via-card/80 to-card/65" />
                </div>
              )}

              <div className="relative z-10 h-full flex items-center gap-3.5 p-2.5">
                {/* Cover Thumbnail with Play hover */}
                <div className="relative h-full aspect-[2/3] rounded-xl overflow-hidden bg-secondary/60 shrink-0 ring-1 ring-white/10">
                  {entry.mangaCover ? (
                    <img
                      src={entry.mangaCover}
                      alt={entry.mangaTitle || ''}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-muted-foreground/40">
                      {isAnime ? <Play className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-lg">
                      {isAnime ? (
                        <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                      ) : (
                        <BookOpen className="h-3.5 w-3.5" />
                      )}
                    </div>
                  </div>
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0 flex flex-col justify-center gap-1 pr-1">
                  <p
                    className="text-sm font-bold text-foreground group-hover:text-primary transition-colors line-clamp-1"
                    dir="auto"
                  >
                    {entry.mangaTitle || 'Untitled'}
                  </p>
                  <p className="text-xs text-muted-foreground truncate" dir="auto">
                    {entry.chapterTitle || (isAnime ? 'Resume Episode' : 'Resume Chapter')}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {savedPos > 1 ? (
                      <span className="text-[10px] font-bold bg-primary/15 text-primary px-2 py-0.5 rounded-full border border-primary/25 tabular-nums">
                        {isAnime ? formatWatchTime(savedPos) : `P. ${savedPos}`}
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold text-muted-foreground/80">
                        {isAnime ? 'Resume' : 'Continue'}
                      </span>
                    )}
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/50 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                  </div>
                </div>
              </div>

              {/* Bottom Progress Bar */}
              {progressPct > 0 && (
                <div className="absolute bottom-0 inset-x-0 h-[3px] bg-primary/15 pointer-events-none">
                  <div
                    className="h-full bg-primary transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}
            </button>
          )
        })}
      </div>
    </section>
  )
}
