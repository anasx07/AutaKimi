import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, ArrowUpRight, Star, Coffee } from 'lucide-react'
import type { PlatformReleaseNotes, ReleaseNoteKind } from '@common/config/releaseNotes'
import { DataService } from '@renderer/shared/api'
import { Button } from '@renderer/shared/ui'
import { cn } from '@renderer/shared/lib/utils'
import { useSettingsStore } from '@renderer/shared/model'
import { AppIconGraphic } from '@renderer/shared/ui/AppIconGraphic'

interface WhatsNewModalProps {
  isOpen: boolean
  onClose: () => void
  notes: PlatformReleaseNotes[]
  currentVersion: string
  mode?: 'update' | 'history'
  hasMoreHistory?: boolean
  onViewAllHistory?: () => void
}

const KIND_STYLES: Record<
  ReleaseNoteKind,
  { label: string; dotClass: string; textClass: string; bgClass: string }
> = {
  feature: {
    label: 'New',
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    bgClass: 'bg-emerald-500/10 border-emerald-500/20'
  },
  improvement: {
    label: 'Improved',
    dotClass: 'bg-sky-500',
    textClass: 'text-sky-600 dark:text-sky-400',
    bgClass: 'bg-sky-500/10 border-sky-500/20'
  },
  fix: {
    label: 'Fixed',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-600 dark:text-amber-400',
    bgClass: 'bg-amber-500/10 border-amber-500/20'
  }
}

export function WhatsNewModal({
  isOpen,
  onClose,
  notes,
  currentVersion,
  mode = 'update',
  hasMoreHistory = false,
  onViewAllHistory
}: WhatsNewModalProps): React.JSX.Element | null {
  const appIconId = useSettingsStore((s) => s.appIcon)
  const [bannerFailed, setBannerFailed] = useState(false)
  const heroBannerUrl = notes[0]?.bannerUrl

  useEffect(() => {
    setBannerFailed(false)
  }, [heroBannerUrl, isOpen])

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const cleanVersion = currentVersion.replace(/^v/i, '')

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div
        className="absolute inset-0 bg-black/55 backdrop-blur-md"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        className="relative w-full max-w-[540px] bg-card border border-border/80 rounded-2xl shadow-[0_24px_70px_-15px_rgba(0,0,0,0.45)] overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[84vh]"
      >
        {/* Optional Release Hero Banner */}
        {heroBannerUrl && !bannerFailed && (
          <div className="w-full h-40 bg-secondary/40 border-b border-border/60 overflow-hidden shrink-0">
            <img
              src={heroBannerUrl}
              alt={`AutaKimi v${cleanVersion} Banner`}
              className="w-full h-full object-cover"
              onError={() => setBannerFailed(true)}
            />
          </div>
        )}

        {/* Clean Editorial Header */}
        <div className="px-6 pt-5 pb-4 border-b border-border/60 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            <AppIconGraphic
              iconId={appIconId}
              label="AutaKimi"
              className="w-10 h-10 rounded-xl bg-secondary/60 p-1 border border-border/60 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                  AutaKimi Desktop
                </span>
                <span className="text-muted-foreground/40">•</span>
                <span className="text-[11px] font-mono font-semibold text-primary">
                  v{cleanVersion}
                </span>
              </div>
              <h2
                id="whats-new-title"
                className="text-[19px] font-bold tracking-tight text-foreground mt-0.5 leading-tight"
              >
                {mode === 'history' ? 'Release Notes' : `What’s new in v${cleanVersion}`}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary/80 transition-colors shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Breathable Divider-Based List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-6">
          {notes.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-semibold text-foreground">
                No Desktop release notes yet
              </p>
              <p className="text-xs text-muted-foreground">
                Changes from future Desktop updates will be listed here.
              </p>
            </div>
          ) : (
            notes.map((release) => (
              <section key={release.version} className="space-y-2">
                <div className="flex items-baseline justify-between gap-3 pb-1.5 border-b border-border/60">
                  <div className="flex items-baseline gap-2 min-w-0">
                    <span className="text-xs font-mono font-bold text-foreground">
                      v{release.version}
                    </span>
                    {release.summary && (
                      <span className="text-xs text-muted-foreground truncate">
                        {release.summary}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-muted-foreground/75 shrink-0">
                    {release.date}
                  </span>
                </div>

                <div className="divide-y divide-border/45">
                  {release.items.map((item, idx) => {
                    const style = KIND_STYLES[item.kind] || KIND_STYLES.improvement
                    return (
                      <div
                        key={`${release.version}-${idx}`}
                        className="py-3 first:pt-2 last:pb-1 flex items-start gap-3.5"
                      >
                        <div className="w-[78px] shrink-0 pt-0.5">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-semibold tracking-tight',
                              style.bgClass,
                              style.textClass
                            )}
                          >
                            <span className={cn('w-1.5 h-1.5 rounded-full', style.dotClass)} />
                            {style.label}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="text-[13.5px] font-semibold text-foreground leading-snug">
                            {item.title}
                          </h3>
                          <p className="text-[12.5px] text-muted-foreground leading-relaxed mt-0.5">
                            {item.description}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        {/* Minimal Footer */}
        <div className="px-6 py-3.5 border-t border-border/60 bg-secondary/25 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            {mode === 'update' && hasMoreHistory && onViewAllHistory && (
              <button
                type="button"
                onClick={onViewAllHistory}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/80 transition-colors"
              >
                <span>Full changelog</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => DataService.openExternal('https://github.com/anasx07/AutaKimi')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border/60 bg-background/60 hover:bg-background text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
              title="Star AutaKimi on GitHub"
            >
              <Star className="h-3 w-3 text-amber-500" />
              <span>Star on GitHub</span>
            </button>
            <button
              type="button"
              onClick={() => DataService.openExternal('https://ko-fi.com/autakimi/goal?g=0')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-border/60 bg-background/60 hover:bg-background text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
              title="Support Cloud Sync Server Goal on Ko-fi"
            >
              <Coffee className="h-3 w-3 text-primary" />
              <span>Support on Ko-fi</span>
            </button>
          </div>

          <Button size="sm" onClick={onClose} className="h-8 px-5 rounded-lg font-semibold text-xs">
            Continue
          </Button>
        </div>
      </div>
    </div>,
    document.body
  )
}
