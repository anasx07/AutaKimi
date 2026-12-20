import { ReactNode, useState, useEffect } from 'react'
import { cn } from '@renderer/shared/lib/utils'
import { BookOpen, Play } from 'lucide-react'

interface MediaGridProps {
  children: ReactNode
  className?: string
}

export function MediaGrid({ children, className }: MediaGridProps) {
  return (
    <div
      className={cn(
        'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4 items-start content-start',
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
            <Icon className={cn('h-5 w-5', mediaType === 'anime' && 'ml-0.5 fill-current')} />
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
