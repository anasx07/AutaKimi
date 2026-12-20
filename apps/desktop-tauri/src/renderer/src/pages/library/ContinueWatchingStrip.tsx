import { useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Play, BookOpen, Clock, X } from 'lucide-react'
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
  const queryClient = useQueryClient()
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

  const handleDismiss = async (e: React.MouseEvent, mangaId: string): Promise<void> => {
    e.stopPropagation()
    try {
      await DataService.db.deleteHistoryByManga(mangaId)
      await queryClient.invalidateQueries({ queryKey: ['continue-strip', mediaType] })
    } catch {}
  }

  if (uniqueRecent.length === 0) return null

  return (
    <section className="mb-6">
      <div className="flex items-center justify-between mb-3 px-0.5">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-lg bg-primary/15 border border-primary/25 flex items-center justify-center">
            <Clock className="h-3.5 w-3.5 text-primary" />
          </div>
          <h2 className="text-sm font-bold tracking-tight text-foreground">
            {isAnime ? 'Continue Watching' : 'Continue Reading'}
          </h2>
          <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-secondary/70 text-muted-foreground tabular-nums">
            {uniqueRecent.length}
          </span>
        </div>
      </div>

      <div className="flex gap-3.5 overflow-x-auto pt-1 pb-3 px-0.5 no-scrollbar">
        {uniqueRecent.map((entry) => {
          const savedPos = pageProgress[entry.mangaId]?.[entry.chapterId] || 0
          const hasProgress = savedPos > 1
          const progressPct = isAnime
            ? hasProgress
              ? Math.min(96, Math.max(8, Math.round((savedPos / 1440) * 100)))
              : 0
            : hasProgress
              ? Math.min(96, Math.max(10, savedPos * 4))
              : 0

          return (
            <div
              key={entry.mangaId}
              role="button"
              tabIndex={0}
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
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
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
              }}
              className="group relative w-[292px] sm:w-[320px] h-[112px] shrink-0 rounded-2xl overflow-hidden border border-border/80 bg-card hover:border-primary/50 transition-all duration-200 text-left cursor-pointer shadow-sm dark:shadow-[0_10px_28px_-12px_rgba(0,0,0,0.65)] hover:-translate-y-0.5"
            >
              {/* Rich ambient cover backdrop */}
              {entry.mangaCover && (
                <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
                  <img
                    src={entry.mangaCover}
                    alt=""
                    className="w-full h-full object-cover blur-2xl opacity-35 dark:opacity-40 saturate-150 scale-125 group-hover:opacity-50 transition-opacity duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-card/90 via-card/75 to-card/55" />
                </div>
              )}

              {/* Hover quick-dismiss button */}
              <button
                type="button"
                aria-label="Remove from continue strip"
                title="Remove"
                onClick={(e) => void handleDismiss(e, entry.mangaId)}
                className="absolute top-2 right-2 z-20 w-6 h-6 rounded-full bg-background/75 backdrop-blur-md border border-border/60 text-muted-foreground hover:text-destructive hover:border-destructive/40 opacity-0 group-hover:opacity-100 transition-all flex items-center justify-center"
              >
                <X className="h-3 w-3" />
              </button>

              <div className="relative z-10 h-full flex items-center gap-3.5 p-2.5">
                {/* Crisp Poster Thumbnail */}
                <div className="relative h-full aspect-[2/3] rounded-xl overflow-hidden bg-secondary/60 shrink-0 ring-1 ring-border/50 dark:ring-white/10 shadow-sm">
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
                </div>

                {/* Metadata + Action */}
                <div className="flex-1 min-w-0 h-full flex flex-col justify-between py-1 pr-2">
                  <div className="space-y-0.5 pr-5">
                    <p
                      className="text-sm font-bold text-foreground group-hover:text-primary transition-colors line-clamp-1"
                      dir="auto"
                    >
                      {entry.mangaTitle || 'Untitled'}
                    </p>
                    <p className="text-xs text-muted-foreground truncate" dir="auto">
                      {entry.chapterTitle || (isAnime ? 'Latest Episode' : 'Latest Chapter')}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    {hasProgress ? (
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-bold bg-primary/15 text-primary px-2 py-0.5 rounded-full border border-primary/25 tabular-nums">
                        {isAnime ? formatWatchTime(savedPos) : `Page ${savedPos}`}
                        <span className="opacity-60">· {progressPct}%</span>
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold text-muted-foreground/80">
                        {isAnime ? 'Ready to watch' : 'Ready to read'}
                      </span>
                    )}

                    <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-primary/15 text-primary border border-primary/25 group-hover:bg-primary group-hover:text-primary-foreground transition-colors shrink-0">
                      {isAnime ? (
                        <Play className="h-3 w-3 fill-current ml-0.5" />
                      ) : (
                        <BookOpen className="h-3 w-3" />
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom Progress Bar (only when real progress exists) */}
              {progressPct > 0 && (
                <div className="absolute bottom-0 inset-x-0 h-[3px] bg-primary/15 pointer-events-none">
                  <div
                    className="h-full bg-primary transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
