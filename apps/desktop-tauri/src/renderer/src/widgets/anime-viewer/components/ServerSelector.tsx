import { memo, useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, RefreshCw, Zap } from 'lucide-react'
import type { StreamSubtitleTrack } from '@common/services/episodePrefetch.service'
import { cn } from '@renderer/shared/lib/utils'
import { Button } from '@renderer/shared/ui'

export interface ServerItem {
  name: string
  url: string
  type?: 'hls' | 'mp4' | 'embed'
  headers?: Record<string, string>
  subtitles?: StreamSubtitleTrack[]
  status?: 'alive' | 'dead' | 'checking' | 'untested'
  pingMs?: number
  error?: string
}

export interface ServerSelectorProps {
  servers: (ServerItem | string)[]
  activeServerIdx: number
  onSelectServer: (idx: number) => void
  onSwitchServer: () => void
  tone?: 'overlay' | 'surface'
}

function getServerMeta(srv: ServerItem | string, idx: number) {
  const isObj = typeof srv === 'object' && srv !== null
  const rawName = isObj ? srv.name : `Server ${idx + 1}`
  const name = rawName.replace(/\s*⚡\s*Direct\s*/gi, '').replace(/\s*Direct\s*$/i, '').trim() || rawName
  const status = isObj ? srv.status : 'untested'
  const type = isObj ? srv.type : undefined
  const pingMs = isObj ? srv.pingMs : undefined
  const isDirect = type === 'hls' || type === 'mp4' || /direct/i.test(rawName)
  return { name, status, isDirect, pingMs }
}

function StatusDot({ status }: { status?: ServerItem['status'] }): React.JSX.Element {
  if (status === 'alive') {
    return (
      <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)] shrink-0" />
    )
  }
  if (status === 'dead') {
    return <span className="h-2 w-2 rounded-full bg-rose-400/90 shrink-0" />
  }
  if (status === 'checking') {
    return <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
  }
  return <span className="h-2 w-2 rounded-full bg-muted-foreground/45 shrink-0" />
}

export const ServerSelector = memo(function ServerSelector({
  servers,
  activeServerIdx,
  onSelectServer,
  onSwitchServer,
  tone = 'overlay'
}: ServerSelectorProps) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  if (servers.length <= 1) return null

  const isSurface = tone === 'surface'
  const active = getServerMeta(servers[activeServerIdx] ?? servers[0], activeServerIdx)

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
        }}
        className={cn(
          'flex items-center gap-2 rounded-full px-3.5 py-1.5 border transition-all duration-150 cursor-pointer select-none',
          isSurface
            ? 'bg-secondary/70 border-border hover:bg-secondary text-foreground'
            : 'bg-black/45 hover:bg-black/65 backdrop-blur-md border-white/15 text-white',
          open && (isSurface ? 'ring-2 ring-primary/30 border-primary/40' : 'border-white/30 bg-black/75')
        )}
      >
        <span
          className={cn(
            'text-[10px] font-bold uppercase tracking-wider shrink-0',
            isSurface ? 'text-muted-foreground' : 'text-white/45'
          )}
        >
          Server
        </span>
        <StatusDot status={active.status} />
        <span className="text-xs font-semibold truncate max-w-[160px] flex items-center gap-1">
          {active.isDirect && <Zap className="h-3 w-3 text-emerald-400 shrink-0" />}
          <span className="truncate">{active.name}</span>
        </span>
        {active.pingMs ? (
          <span
            className={cn(
              'text-[10px] font-mono tabular-nums shrink-0',
              isSurface ? 'text-muted-foreground' : 'text-white/55'
            )}
          >
            {active.pingMs}ms
          </span>
        ) : null}
        <ChevronDown
          className={cn(
            'h-3.5 w-3.5 shrink-0 transition-transform duration-150',
            isSurface ? 'text-muted-foreground' : 'text-white/55',
            open && 'rotate-180'
          )}
        />
      </button>

      {open && (
        <div
          role="listbox"
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'absolute right-0 z-50 w-72 max-h-80 overflow-y-auto custom-scrollbar rounded-2xl p-1.5 border shadow-2xl animate-in fade-in duration-150',
            isSurface
              ? 'bottom-full mb-2 slide-in-from-bottom-1 bg-popover border-border text-popover-foreground'
              : 'top-full mt-2 slide-in-from-top-1 bg-zinc-950/92 backdrop-blur-xl border-white/15 text-white'
          )}
        >
          <div
            className={cn(
              'px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-widest flex items-center justify-between',
              isSurface ? 'text-muted-foreground' : 'text-white/40'
            )}
          >
            <span>Select Server</span>
            <span className="tabular-nums">{servers.length} available</span>
          </div>

          <div className="space-y-0.5">
            {servers.map((srv, i) => {
              const meta = getServerMeta(srv, i)
              const isActive = i === activeServerIdx
              const pingColor = !meta.pingMs
                ? ''
                : meta.pingMs < 900
                  ? 'text-emerald-400'
                  : meta.pingMs < 1800
                    ? 'text-amber-400'
                    : 'text-rose-400'

              return (
                <button
                  key={`${meta.name}-${i}`}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onClick={() => {
                    onSelectServer(i)
                    setOpen(false)
                  }}
                  className={cn(
                    'w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors cursor-pointer',
                    isActive
                      ? isSurface
                        ? 'bg-primary/15 text-primary'
                        : 'bg-white/12 text-white'
                      : isSurface
                        ? 'hover:bg-accent text-foreground'
                        : 'hover:bg-white/8 text-white/85',
                    meta.status === 'dead' && 'opacity-55'
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <StatusDot status={meta.status} />
                    <span className="text-xs font-semibold truncate">{meta.name}</span>
                    {meta.isDirect && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 shrink-0">
                        <Zap className="h-2.5 w-2.5" />
                        Direct
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {meta.pingMs ? (
                      <span className={cn('text-[10px] font-mono tabular-nums', pingColor)}>
                        {meta.pingMs}ms
                      </span>
                    ) : meta.status === 'dead' ? (
                      <span className="text-[10px] font-medium text-rose-400/90">Offline</span>
                    ) : null}
                    {isActive && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      <Button
        variant="ghost"
        size="icon"
        title="Mirror/Switch to Next Working Server"
        onClick={onSwitchServer}
        className={cn(
          'h-8 w-8 rounded-full',
          isSurface
            ? 'text-muted-foreground hover:text-primary hover:bg-primary/10'
            : 'text-white/60 hover:text-white hover:bg-white/10'
        )}
      >
        <RefreshCw className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
})
