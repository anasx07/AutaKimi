import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Megaphone, Sparkles, AlertTriangle, ArrowUpRight } from 'lucide-react'
import type {
  AnnouncementActionRoute,
  AnnouncementKind,
  ResolvedAnnouncement
} from '@common/config/announcements'
import { DataService } from '@renderer/shared/api'
import { Button } from '@renderer/shared/ui'
import { cn } from '@renderer/shared/lib/utils'
import { useSettingsStore } from '@renderer/shared/model'
import { getAppIconAsset } from '@renderer/shared/lib/appIcons'

interface AnnouncementModalProps {
  isOpen: boolean
  announcement: ResolvedAnnouncement | null
  onDismiss: () => void
  onNavigate?: (route: AnnouncementActionRoute) => void
}

const KIND_STYLES: Record<
  AnnouncementKind,
  { badgeClass: string; icon: typeof Megaphone }
> = {
  announcement: {
    badgeClass: 'bg-primary/12 text-primary border-primary/25',
    icon: Megaphone
  },
  feature: {
    badgeClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
    icon: Sparkles
  },
  alert: {
    badgeClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
    icon: AlertTriangle
  }
}

export function AnnouncementModal({
  isOpen,
  announcement,
  onDismiss,
  onNavigate
}: AnnouncementModalProps): React.JSX.Element | null {
  const appIconId = useSettingsStore((s) => s.appIcon)
  const activeIconSrc = getAppIconAsset(appIconId)
  const [imageFailed, setImageFailed] = useState(false)

  useEffect(() => {
    setImageFailed(false)
  }, [announcement?.id, announcement?.imageUrl])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onDismiss()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onDismiss])

  if (!isOpen || !announcement) return null

  const style = KIND_STYLES[announcement.kind] || KIND_STYLES.announcement
  const BadgeIcon = style.icon
  const hasCta = Boolean(announcement.ctaLabel && (announcement.ctaUrl || announcement.ctaAction))

  const handleCta = () => {
    if (announcement.ctaUrl) {
      DataService.openExternal(announcement.ctaUrl)
    } else if (announcement.ctaAction && onNavigate) {
      onNavigate(announcement.ctaAction)
    }
    onDismiss()
  }

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div
        className="absolute inset-0 bg-black/55 backdrop-blur-md"
        onClick={onDismiss}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="announcement-modal-title"
        className="relative w-full max-w-[480px] bg-card border border-border/80 rounded-2xl shadow-[0_24px_70px_-15px_rgba(0,0,0,0.45)] overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[82vh]"
      >
        {announcement.imageUrl && !imageFailed && (
          <div className="w-full h-44 bg-secondary/40 border-b border-border/60 overflow-hidden shrink-0">
            <img
              src={announcement.imageUrl}
              alt={announcement.title}
              className="w-full h-full object-cover"
              onError={() => setImageFailed(true)}
            />
          </div>
        )}

        <div className="px-6 pt-5 pb-4 border-b border-border/60 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3.5 min-w-0">
            <img
              src={activeIconSrc}
              alt="AutaKimi"
              className="w-10 h-10 rounded-xl object-contain bg-secondary/60 p-1 border border-border/60 shrink-0"
            />
            <div className="min-w-0">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wider',
                  style.badgeClass
                )}
              >
                <BadgeIcon className="h-3 w-3" />
                {announcement.badge}
              </span>
              <h2
                id="announcement-modal-title"
                className="text-[18px] font-bold tracking-tight text-foreground mt-1.5 leading-snug"
              >
                {announcement.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary/80 transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4">
          <p className="text-[13.5px] text-muted-foreground leading-relaxed whitespace-pre-line">
            {announcement.body}
          </p>
        </div>

        <div className="px-6 py-3.5 border-t border-border/60 bg-secondary/25 flex items-center justify-end gap-2.5 shrink-0">
          <Button
            size="sm"
            variant={hasCta ? 'outline' : 'primary'}
            onClick={onDismiss}
            className="h-8 px-4 rounded-lg font-semibold text-xs"
          >
            Got it
          </Button>
          {hasCta && (
            <Button
              size="sm"
              onClick={handleCta}
              className="h-8 px-4 rounded-lg font-semibold text-xs gap-1.5"
            >
              <span>{announcement.ctaLabel}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
