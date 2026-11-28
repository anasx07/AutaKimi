import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Sparkles, Wrench, Zap, X, History } from 'lucide-react'
import type { PlatformReleaseNotes, ReleaseNoteKind } from '@common/config/releaseNotes'
import { Button, Badge } from '@renderer/shared/ui'
import { cn } from '@renderer/shared/lib/utils'

interface WhatsNewModalProps {
  isOpen: boolean
  onClose: () => void
  notes: PlatformReleaseNotes[]
  currentVersion: string
  mode?: 'update' | 'history'
  hasMoreHistory?: boolean
  onViewAllHistory?: () => void
}

const KIND_META: Record<
  ReleaseNoteKind,
  { label: string; badgeClass: string; Icon: typeof Sparkles }
> = {
  feature: {
    label: 'New',
    badgeClass: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30',
    Icon: Sparkles
  },
  improvement: {
    label: 'Improved',
    badgeClass: 'bg-sky-500/15 text-sky-500 border-sky-500/30',
    Icon: Zap
  },
  fix: {
    label: 'Fixed',
    badgeClass: 'bg-amber-500/15 text-amber-500 border-amber-500/30',
    Icon: Wrench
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
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        className="relative w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[82vh]"
      >
        {/* Header */}
        <div className="relative px-6 pt-6 pb-4 border-b border-border/60 bg-gradient-to-br from-primary/10 via-card to-card shrink-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute top-4 right-4 rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary/80 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-3 pr-8">
            <div className="w-10 h-10 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center text-primary shrink-0">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2
                  id="whats-new-title"
                  className="text-lg font-black tracking-tight text-foreground"
                >
                  {mode === 'history' ? 'Desktop Release Notes' : "What's New in AutaKimi"}
                </h2>
                <Badge className="bg-primary/15 text-primary border-primary/30 text-[10px] font-black">
                  v{cleanVersion}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                {mode === 'history'
                  ? 'Highlights tailored specifically for AutaKimi Desktop.'
                  : 'Here is what changed on Desktop in your latest update.'}
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-5">
          {notes.length === 0 ? (
            <div className="py-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-foreground">No Desktop notes recorded yet</p>
              <p className="text-xs text-muted-foreground">
                Release highlights for Desktop updates will appear here.
              </p>
            </div>
          ) : (
            notes.map((release) => (
              <div key={release.version} className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-primary">
                      v{release.version}
                    </span>
                    {release.summary && (
                      <span className="text-xs text-muted-foreground truncate">
                        • {release.summary}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-muted-foreground/70 shrink-0">
                    {release.date}
                  </span>
                </div>

                <div className="space-y-2">
                  {release.items.map((item, idx) => {
                    const meta = KIND_META[item.kind] || KIND_META.improvement
                    const Icon = meta.Icon
                    return (
                      <div
                        key={`${release.version}-${idx}`}
                        className="p-3 rounded-xl bg-secondary/35 border border-border/50 flex items-start gap-3"
                      >
                        <div className="mt-0.5 w-7 h-7 rounded-lg bg-background/80 border border-border/60 flex items-center justify-center shrink-0 text-primary">
                          <Icon className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={cn(
                                'px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide border',
                                meta.badgeClass
                              )}
                            >
                              {meta.label}
                            </span>
                            <h3 className="text-xs font-bold text-foreground">{item.title}</h3>
                          </div>
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {item.description}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-border/60 bg-card/90 flex items-center justify-between gap-3 shrink-0">
          {mode === 'update' && hasMoreHistory && onViewAllHistory ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={onViewAllHistory}
              className="gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <History className="h-3.5 w-3.5" />
              View All History
            </Button>
          ) : (
            <div />
          )}
          <Button size="sm" onClick={onClose} className="px-5 font-bold text-xs">
            Got it
          </Button>
        </div>
      </div>
    </div>,
    document.body
  )
}
