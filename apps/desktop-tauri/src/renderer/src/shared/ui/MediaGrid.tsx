import { ReactNode, useState, useEffect } from 'react'
import { cn } from '@renderer/shared/lib/utils'
import { BookOpen, Play } from 'lucide-react'

interface MediaGridProps {
  children: ReactNode
  mediaType?: 'manga' | 'anime'
  className?: string
}

export function MediaGrid({ children, mediaType = 'manga', className }: MediaGridProps) {
  return (
    <div
      className={cn(
        'pt-2',
        mediaType === 'anime'
          ? 'grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4 items-stretch content-start'
          : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 items-start content-start',
        className
      )}
    >
      {children}
    </div>
  )
}

interface MediaGridItemProps {
  title: string
  coverUrl?: string | null
  mediaType?: 'manga' | 'anime'
  status?: string | null
  description?: string | null
  onClick: () => void
  badge?: ReactNode
  footerBadge?: ReactNode
  sourceName?: string | null
  sourceColor?: string | null
  className?: string
  index?: number
}

export function MediaGridItem({
  title,
  coverUrl,
  mediaType = 'manga',
  status,
  description,
  onClick,
  badge,
  footerBadge,
  sourceName,
  sourceColor,
  className
}: MediaGridItemProps) {
  const Icon = mediaType === 'anime' ? Play : BookOpen
  const [imgError, setImgError] = useState(false)

  useEffect(() => {
    setImgError(false)
  }, [coverUrl])

  // === ANIME WIDESCREEN KATANA CINEMA CARD ===
  if (mediaType === 'anime') {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onClick()
          }
        }}
        className={cn(
          'group relative h-[172px] cursor-pointer overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b0b0e] transition-all duration-300 ease-out hover:-translate-y-1 hover:border-primary/60 hover:shadow-[0_16px_34px_-12px_hsl(var(--primary)/0.38)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          className
        )}
      >
        {/* Blurred Atmospheric Cover Backdrop (gives cinema palette without stretching) */}
        {coverUrl && !imgError && (
          <img
            src={coverUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-35 group-hover:opacity-50 transition-opacity duration-500 saturate-150"
            loading="lazy"
          />
        )}

        {/* Deep Cinema Left-to-Right Scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#09090c]/95 via-[#09090c]/85 to-[#09090c]/30 z-0"
        />

        {/* Right Artwork Slice — True-Portrait Ratio (~132x172) with Diagonal Katana Cut so full poster & logo stay visible */}
        <div
          className="absolute inset-y-0 right-0 w-[134px] sm:w-[140px] overflow-hidden z-10"
          style={{ clipPath: 'polygon(14% 0, 100% 0, 100% 100%, 0% 100%)' }}
        >
          {coverUrl && !imgError ? (
            <img
              src={coverUrl}
              alt={title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500 ease-out"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/20 via-zinc-900 to-zinc-950">
              <Play className="h-7 w-7 text-primary/60" />
            </div>
          )}

          {/* Soft inner left-edge shadow blending cleanly along the katana cut */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/55 via-transparent to-black/15"
          />

          {/* Floating Play Orb centered inside the artwork slice on hover */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center pl-4 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          >
            <span className="w-10 h-10 rounded-full bg-primary/90 backdrop-blur-md text-primary-foreground shadow-[0_8px_22px_hsl(var(--primary)/0.6)] border border-white/25 flex items-center justify-center scale-75 group-hover:scale-100 transition-transform duration-300 ease-out">
              <Play className="h-4 w-4 ml-0.5 fill-current" />
            </span>
          </div>
        </div>

        {/* Subtle diagonal light sheen gliding across the card on hover */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 -left-24 w-20 -skew-x-12 bg-gradient-to-r from-transparent via-white/[0.12] to-transparent group-hover:translate-x-[560px] transition-transform duration-700 ease-out z-20"
        />

        {/* Left Cinema Metadata & Action Panel */}
        <div className="relative z-20 h-full pr-[144px] sm:pr-[150px] pl-3.5 py-3.5 flex items-stretch gap-3">
          {/* Glowing Vertical Katana Accent Bar */}
          <span
            aria-hidden="true"
            className="w-1 self-center h-12 group-hover:h-16 rounded-full bg-primary shadow-[0_0_12px_hsl(var(--primary)/0.75)] transition-all duration-300 shrink-0"
          />

          <div className="flex flex-col justify-between min-w-0 flex-1">
            {/* Top row: Source Pill or single Anime/footerBadge (no duplicate Anime pills) */}
            <div className="flex items-center gap-1.5 min-w-0">
              {sourceName ? (
                <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/[0.07] backdrop-blur-md px-2 py-0.5 text-[10px] font-semibold text-zinc-200 border border-white/10">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: sourceColor || 'hsl(var(--primary))' }}
                  />
                  <span className="truncate">{sourceName}</span>
                </span>
              ) : !footerBadge ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-primary border border-primary/25">
                  <Play className="h-2.5 w-2.5 fill-current" /> Anime
                </span>
              ) : null}
              {footerBadge && <div className="shrink-0">{footerBadge}</div>}
            </div>

            {/* Center: Title + Optional 1-line Synopsis */}
            <div className="min-w-0 my-1">
              <h3
                className="font-bold text-[14.5px] text-white line-clamp-2 leading-snug tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] group-hover:text-primary-foreground transition-colors"
                dir="auto"
              >
                {title}
              </h3>
              {description && (
                <p
                  className="text-[11px] text-zinc-400 line-clamp-1 leading-snug mt-0.5"
                  dir="auto"
                >
                  {description}
                </p>
              )}
            </div>

            {/* Bottom row: Status / Episode Badge + Watch Pill */}
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-300 font-medium overflow-hidden truncate">
                {badge ||
                  (status ? (
                    <span className="inline-flex items-center gap-1.5 truncate">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                      <span className="truncate">{status}</span>
                    </span>
                  ) : (
                    <span className="text-[10.5px] text-zinc-500 font-medium">Series</span>
                  ))}
              </div>

              <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-white/[0.06] text-zinc-300 border border-white/10 group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary transition-all duration-200 shrink-0">
                <Play className="h-2.5 w-2.5 fill-current" />
                Watch
              </span>
            </div>
          </div>
        </div>

        {/* Crisp inner rim + bottom accent shimmer line */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/[0.08] group-hover:ring-primary/35 transition-colors duration-300 z-30"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 inset-x-0 h-[2.5px] bg-primary scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out origin-left z-30"
        />
      </div>
    )
  }

  // === MANGA VERTICAL 2:3 CINEMATIC POSTER CARD ===

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick()
        }
      }}
      className={cn(
        'group relative cursor-pointer overflow-hidden rounded-2xl border border-border/80 bg-card transition-all duration-300 ease-out hover:-translate-y-1.5 hover:border-primary/60 hover:shadow-[0_14px_30px_-10px_hsl(var(--primary)/0.32)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        className
      )}
    >
      <div className="aspect-[2/3] relative overflow-hidden bg-secondary/40">
        {coverUrl && !imgError ? (
          <img
            src={coverUrl}
            alt={title}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover group-hover:scale-[1.06] transition-transform duration-500 ease-out"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-gradient-to-br from-secondary/70 via-card to-background select-none text-center">
            <div className="w-11 h-11 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center mb-2.5 text-primary">
              <Icon className="h-5 w-5" />
            </div>
            <span
              className="text-xs font-medium line-clamp-2 text-muted-foreground leading-snug px-1"
              dir="auto"
            >
              {title}
            </span>
          </div>
        )}

        {/* Crisp inner rim highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/10 group-hover:ring-primary/35 transition-colors duration-300 z-20"
        />

        {/* Top-left Frosted Glass Source Pill */}
        {sourceName && (
          <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 z-20 flex items-center">
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-black/60 backdrop-blur-md px-2 py-0.5 text-[10px] font-semibold text-white/95 border border-white/15 shadow-sm">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full shadow-[0_0_6px_currentColor]"
                style={{ backgroundColor: sourceColor || 'hsl(var(--primary))' }}
              />
              <span className="truncate">{sourceName}</span>
            </span>
          </div>
        )}

        {/* Floating Center Play / Read Quick-Action Orb on Hover */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/15 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        >
          <span className="w-11 h-11 rounded-full bg-primary/90 backdrop-blur-md text-primary-foreground shadow-[0_8px_24px_hsl(var(--primary)/0.55)] border border-white/20 flex items-center justify-center scale-75 group-hover:scale-100 transition-transform duration-300 ease-out">
            <BookOpen className="h-5 w-5" />
          </span>
        </div>

        {/* Full-Bleed Cinematic Bottom Overlay (Title + Metadata + Optional Hover Synopsis) */}
        <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/95 via-black/75 to-transparent pt-14 pb-3 px-3 flex flex-col justify-end">
          {description && (
            <p
              className="text-[10.5px] text-zinc-200/90 line-clamp-2 leading-snug mb-1.5 max-h-0 opacity-0 group-hover:max-h-10 group-hover:opacity-100 transition-all duration-300 overflow-hidden"
              dir="auto"
            >
              {description}
            </p>
          )}

          <h3
            className="font-bold text-[13px] text-white line-clamp-2 leading-snug drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] group-hover:text-white transition-colors"
            dir="auto"
          >
            {title}
          </h3>

          {(badge || status || footerBadge) && (
            <div className="flex items-center justify-between gap-1.5 mt-1.5 min-h-[1rem]">
              <div className="flex items-center gap-1.5 text-[10.5px] text-zinc-300 font-medium overflow-hidden truncate">
                {badge ||
                  (status && (
                    <div className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
                      <span className="truncate">{status}</span>
                    </div>
                  ))}
              </div>
              {footerBadge && <div className="shrink-0">{footerBadge}</div>}
            </div>
          )}
        </div>

        {/* Sleek bottom accent shimmer line on hover */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 inset-x-0 h-[2.5px] bg-primary scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out origin-left z-30"
        />
      </div>
    </div>
  )
}
