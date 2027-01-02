import { useState, useEffect, ReactNode } from 'react'
import { Heart, RefreshCw, Globe } from 'lucide-react'
import { motion } from 'framer-motion'
import { Button } from '@renderer/shared/ui'
import { cn } from '@renderer/shared/lib/utils'
import { DataService } from '@renderer/shared/api'
import { useTrackerStore } from '@renderer/shared/model'
import { TrackingModal } from './TrackingModal'

interface ActionBarProps {
  isInLibrary: boolean
  isPending: boolean
  onToggleLibrary: () => void
  mediaUrl?: string
  manga?: { id: string; title: string; [key: string]: any }
  mediaType?: 'manga' | 'anime'
  compact?: boolean
  extraAction?: ReactNode
}

export const ActionBar = ({
  isInLibrary,
  isPending,
  onToggleLibrary,
  mediaUrl,
  manga,
  mediaType = 'manga',
  compact = false,
  extraAction
}: ActionBarProps) => {
  const [isTrackingOpen, setIsTrackingOpen] = useState(false)
  const [heartPopKey, setHeartPopKey] = useState(0)
  const { trackers, loadTrackers } = useTrackerStore()

  useEffect(() => {
    if (manga?.id) {
      loadTrackers(manga.id)
    }
  }, [manga?.id, loadTrackers])

  const hasTracker = Boolean(manga?.id && trackers[manga.id]?.length > 0)

  return (
    <>
      <div
        className={cn(
          compact
            ? 'flex items-center gap-1.5 w-full'
            : 'grid grid-cols-3 gap-2.5 py-2.5 px-6 max-w-7xl mx-auto w-full border-b border-border/40'
        )}
      >
        <Button
          variant="outline"
          onClick={() => {
            setHeartPopKey((k) => k + 1)
            onToggleLibrary()
          }}
          disabled={isPending}
          title={isInLibrary ? 'In Library' : 'Add to Library'}
          className={cn(
            compact
              ? 'h-8 px-2.5 flex-1 flex items-center justify-center gap-1.5 bg-background border-border hover:bg-secondary/60 rounded-lg transition-all active:scale-[0.97] font-medium text-[11px]'
              : 'h-9 flex items-center justify-center gap-2 bg-card border-border hover:bg-secondary/50 rounded-lg transition-all active:scale-[0.97] font-medium text-xs',
            isInLibrary
              ? 'border-primary/40 bg-primary/10 text-primary hover:bg-primary/15'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <motion.span
            key={heartPopKey}
            initial={false}
            animate={
              heartPopKey > 0
                ? { scale: [1, 1.32, 1] }
                : { scale: 1 }
            }
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="inline-flex shrink-0"
          >
            <Heart
              className={cn(
                'h-3.5 w-3.5 transition-all duration-200',
                isInLibrary && 'fill-current scale-105'
              )}
            />
          </motion.span>
          <span className="truncate">{compact ? (isInLibrary ? 'Saved' : 'Save') : isInLibrary ? 'In Library' : 'Add to Library'}</span>
        </Button>

        <Button
          variant="outline"
          onClick={() => setIsTrackingOpen(true)}
          title={hasTracker ? 'Tracking Active' : 'Tracking'}
          className={cn(
            compact
              ? 'h-8 px-2.5 flex-1 flex items-center justify-center gap-1.5 bg-background border-border hover:bg-secondary/60 rounded-lg transition-colors font-medium text-[11px]'
              : 'h-9 items-center justify-center gap-2 bg-card border-border hover:bg-secondary/50 rounded-lg transition-colors font-medium text-xs hidden sm:flex',
            hasTracker
              ? 'border-[#02A9FF]/50 bg-[#02A9FF]/10 text-[#02A9FF] hover:bg-[#02A9FF]/15'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <div className="relative flex items-center shrink-0">
            <RefreshCw className={cn('h-3.5 w-3.5', hasTracker && 'text-[#02A9FF]')} />
            {hasTracker && (
              <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-[#02A9FF]" />
            )}
          </div>
          <span className="truncate">{compact ? 'Track' : hasTracker ? 'Tracking Active' : 'Tracking'}</span>
        </Button>

        <Button
          variant="outline"
          onClick={() => mediaUrl && DataService.openExternal(mediaUrl)}
          title="Open in Web View"
          className={cn(
            compact
              ? 'h-8 w-8 p-0 shrink-0 flex items-center justify-center bg-background border-border hover:bg-secondary/60 rounded-lg transition-colors text-muted-foreground hover:text-foreground'
              : 'h-9 flex items-center justify-center gap-2 bg-card border-border hover:bg-secondary/50 rounded-lg transition-colors font-medium text-xs text-muted-foreground hover:text-foreground'
          )}
        >
          <Globe className="h-3.5 w-3.5" />
          {!compact && <span>Web View</span>}
        </Button>

        {extraAction}
      </div>

      {manga && (
        <TrackingModal
          isOpen={isTrackingOpen}
          onClose={() => setIsTrackingOpen(false)}
          manga={manga}
          mediaType={mediaType}
        />
      )}
    </>
  )
}
