import {
  memo,
  useRef,
  useState,
  useCallback,
  useEffect,
  ChangeEvent,
  MouseEvent,
  PointerEvent as ReactPointerEvent
} from 'react'
import {
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  PictureInPicture,
  ChevronDown,
  Check,
  Subtitles,
  Languages,
  Camera,
  FastForward
} from 'lucide-react'
import type { EpisodeSkipTimes } from '@common/services/skipTimes.service'
import type { StreamSubtitleTrack } from '@common/services/episodePrefetch.service'
import type { MediaTrackOption } from '../hooks/useHlsPlayer'
import { Button } from '@renderer/shared/ui'
import { cn } from '@renderer/shared/lib/utils'

export interface QualityLevel {
  index: number
  height: number
  bitrate?: number
  label: string
}

export type VideoFitMode = 'contain' | 'cover' | 'fill'

export interface VideoControlsProps {
  showControls: boolean
  currentTime: number
  duration: number
  bufferedPercent: number
  isPlaying: boolean
  isMuted: boolean
  volume: number
  playbackRate: number
  isFullscreen: boolean
  isPiP: boolean
  videoFit?: VideoFitMode
  videoType: 'hls' | 'mp4' | 'embed'
  qualityLevels: QualityLevel[]
  selectedQuality: number
  currentQualityLabel: string
  mp4QualityLabel: string
  prevEpisode?: any
  nextEpisode?: any
  onTogglePlay: () => void
  onSeekTo: (seconds: number) => void
  onSeekBy: (deltaSeconds: number) => void
  onToggleMute: () => void
  onVolumeChange: (e: ChangeEvent<HTMLInputElement>) => void
  onChangeSpeed: () => void
  onSelectSpeed?: (rate: number) => void
  onCaptureScreenshot?: () => void
  onCycleVideoFit?: () => void
  onToggleFullscreen: () => void
  onTogglePiP: () => void
  onQualityChange: (levelIndex: number) => void
  onPrevEpisode?: () => void
  onNextEpisode?: () => void
  skipTimes?: EpisodeSkipTimes | null
  subtitleTracks?: StreamSubtitleTrack[]
  activeSubtitleIdx?: number
  onSelectSubtitle?: (index: number) => void
  audioTracks?: MediaTrackOption[]
  selectedAudioTrack?: number
  onSelectAudioTrack?: (trackId: number) => void
}

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '00:00'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  const pad = (n: number) => n.toString().padStart(2, '0')
  if (h > 0) {
    return `${h}:${pad(m)}:${pad(s)}`
  }
  return `${pad(m)}:${pad(s)}`
}

export const VideoControls = memo(function VideoControls({
  showControls,
  currentTime,
  duration,
  bufferedPercent,
  isPlaying,
  isMuted,
  volume,
  playbackRate,
  isFullscreen,
  isPiP,
  videoFit = 'contain',
  videoType,
  qualityLevels,
  selectedQuality,
  currentQualityLabel,
  mp4QualityLabel,
  prevEpisode,
  nextEpisode,
  onTogglePlay,
  onSeekTo,
  onSeekBy,
  onToggleMute,
  onVolumeChange,
  onChangeSpeed,
  onSelectSpeed,
  onCaptureScreenshot,
  onCycleVideoFit,
  onToggleFullscreen,
  onTogglePiP,
  onQualityChange,
  onPrevEpisode,
  onNextEpisode,
  skipTimes,
  subtitleTracks = [],
  activeSubtitleIdx = -1,
  onSelectSubtitle,
  audioTracks = [],
  selectedAudioTrack = -1,
  onSelectAudioTrack
}: VideoControlsProps) {
  const progressBarRef = useRef<HTMLDivElement | null>(null)
  const qualityMenuRef = useRef<HTMLDivElement | null>(null)
  const subtitleMenuRef = useRef<HTMLDivElement | null>(null)
  const audioMenuRef = useRef<HTMLDivElement | null>(null)
  const speedMenuRef = useRef<HTMLDivElement | null>(null)
  const [hoverTime, setHoverTime] = useState<number | null>(null)
  const [hoverX, setHoverX] = useState<number>(0)
  const [isDragging, setIsDragging] = useState(false)
  const [dragTime, setDragTime] = useState<number | null>(null)
  const [isQualityMenuOpen, setIsQualityMenuOpen] = useState(false)
  const [isSubtitleMenuOpen, setIsSubtitleMenuOpen] = useState(false)
  const [isAudioMenuOpen, setIsAudioMenuOpen] = useState(false)
  const [isSpeedMenuOpen, setIsSpeedMenuOpen] = useState(false)
  const dragCleanupRef = useRef<(() => void) | null>(null)
  const durationRef = useRef(duration)
  durationRef.current = duration
  const onSeekToRef = useRef(onSeekTo)
  onSeekToRef.current = onSeekTo

  useEffect(() => {
    if (!showControls) {
      setIsQualityMenuOpen(false)
      setIsSubtitleMenuOpen(false)
      setIsAudioMenuOpen(false)
      setIsSpeedMenuOpen(false)
    }
  }, [showControls])

  useEffect(() => {
    if (!isQualityMenuOpen && !isSubtitleMenuOpen && !isAudioMenuOpen && !isSpeedMenuOpen) return
    const handlePointerDown = (ev: globalThis.MouseEvent) => {
      if (
        isQualityMenuOpen &&
        qualityMenuRef.current &&
        !qualityMenuRef.current.contains(ev.target as Node)
      ) {
        setIsQualityMenuOpen(false)
      }
      if (
        isSubtitleMenuOpen &&
        subtitleMenuRef.current &&
        !subtitleMenuRef.current.contains(ev.target as Node)
      ) {
        setIsSubtitleMenuOpen(false)
      }
      if (
        isAudioMenuOpen &&
        audioMenuRef.current &&
        !audioMenuRef.current.contains(ev.target as Node)
      ) {
        setIsAudioMenuOpen(false)
      }
      if (
        isSpeedMenuOpen &&
        speedMenuRef.current &&
        !speedMenuRef.current.contains(ev.target as Node)
      ) {
        setIsSpeedMenuOpen(false)
      }
    }
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setIsQualityMenuOpen(false)
        setIsSubtitleMenuOpen(false)
        setIsAudioMenuOpen(false)
        setIsSpeedMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isQualityMenuOpen, isSubtitleMenuOpen, isAudioMenuOpen, isSpeedMenuOpen])

  const computeTimeAtClientX = useCallback((clientX: number) => {
    const bar = progressBarRef.current
    const dur = durationRef.current
    if (!bar || !dur) return null
    const rect = bar.getBoundingClientRect()
    if (rect.width <= 0) return null
    const clampedX = Math.max(0, Math.min(rect.width, clientX - rect.left))
    const pos = clampedX / rect.width
    return { time: pos * dur, offsetX: clampedX }
  }, [])

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.()
      dragCleanupRef.current = null
    }
  }, [])

  const handlePointerDownProgressBar = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !durationRef.current) return
    e.preventDefault()
    e.stopPropagation()

    dragCleanupRef.current?.()
    const initial = computeTimeAtClientX(e.clientX)
    if (!initial) return

    let latestTime = initial.time
    setIsDragging(true)
    setDragTime(initial.time)
    setHoverTime(initial.time)
    setHoverX(initial.offsetX)

    const onWindowPointerMove = (ev: PointerEvent) => {
      const next = computeTimeAtClientX(ev.clientX)
      if (!next) return
      latestTime = next.time
      setDragTime(next.time)
      setHoverTime(next.time)
      setHoverX(next.offsetX)
    }

    const finishDrag = (commitSeek: boolean, clientX?: number, clientY?: number) => {
      window.removeEventListener('pointermove', onWindowPointerMove)
      window.removeEventListener('pointerup', onWindowPointerUp)
      window.removeEventListener('pointercancel', onWindowPointerCancel)
      dragCleanupRef.current = null
      setIsDragging(false)
      setDragTime(null)
      if (typeof clientX === 'number' && typeof clientY === 'number' && progressBarRef.current) {
        const rect = progressBarRef.current.getBoundingClientRect()
        const inside =
          clientX >= rect.left &&
          clientX <= rect.right &&
          clientY >= rect.top &&
          clientY <= rect.bottom
        if (!inside) setHoverTime(null)
      } else {
        setHoverTime(null)
      }
      if (commitSeek) {
        onSeekToRef.current(latestTime)
      }
    }

    const onWindowPointerUp = (ev: PointerEvent) => {
      const finalPos = computeTimeAtClientX(ev.clientX)
      if (finalPos) latestTime = finalPos.time
      finishDrag(true, ev.clientX, ev.clientY)
    }

    const onWindowPointerCancel = () => {
      finishDrag(false)
    }

    dragCleanupRef.current = () => {
      window.removeEventListener('pointermove', onWindowPointerMove)
      window.removeEventListener('pointerup', onWindowPointerUp)
      window.removeEventListener('pointercancel', onWindowPointerCancel)
    }

    window.addEventListener('pointermove', onWindowPointerMove)
    window.addEventListener('pointerup', onWindowPointerUp)
    window.addEventListener('pointercancel', onWindowPointerCancel)
  }

  const handleMouseMoveProgressBar = (e: MouseEvent<HTMLDivElement>) => {
    if (isDragging) return
    const next = computeTimeAtClientX(e.clientX)
    if (!next) return
    setHoverTime(next.time)
    setHoverX(next.offsetX)
  }

  const handleMouseLeaveProgressBar = () => {
    if (isDragging) return
    setHoverTime(null)
  }

  const displayedTime = isDragging && dragTime !== null ? dragTime : currentTime
  const playedPercent = duration ? Math.max(0, Math.min(100, (displayedTime / duration) * 100)) : 0

  return (
    <div
      className={cn(
        'absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent pt-12 pb-4 px-6 z-40 flex flex-col gap-2 transition-all duration-500',
        !showControls && !isDragging && 'translate-y-[110%] opacity-0 pointer-events-none'
      )}
      onClick={(e) => e.stopPropagation()}
      onPointerUpCapture={(e) => {
        const target = e.target as HTMLElement | null
        const focusEl = target?.closest?.('button, input') as HTMLElement | null
        if (focusEl) {
          requestAnimationFrame(() => focusEl.blur())
        }
      }}
    >
      {/* Seekbar */}
      <div
        ref={progressBarRef}
        className="relative w-full h-4 flex items-center cursor-pointer group/seek py-1 touch-none select-none"
        onPointerDown={handlePointerDownProgressBar}
        onMouseMove={handleMouseMoveProgressBar}
        onMouseLeave={handleMouseLeaveProgressBar}
      >
        {/* Background track */}
        <div
          className={cn(
            'w-full bg-white/20 rounded-full transition-all overflow-hidden relative',
            isDragging ? 'h-2' : 'h-1 group-hover/seek:h-2'
          )}
        >
          {/* Buffered progress */}
          <div
            className="absolute top-0 bottom-0 left-0 bg-white/35 rounded-full transition-all"
            style={{ width: `${bufferedPercent}%` }}
          />
          {/* AniSkip OP / ED timeline markers */}
          {duration > 0 && skipTimes?.op && skipTimes.op.startTime < duration && (
            <div
              className="absolute top-0 bottom-0 bg-amber-400/65 pointer-events-none z-10"
              style={{
                left: `${(skipTimes.op.startTime / duration) * 100}%`,
                width: `${((Math.min(skipTimes.op.endTime, duration) - skipTimes.op.startTime) / duration) * 100}%`
              }}
            />
          )}
          {duration > 0 && skipTimes?.ed && skipTimes.ed.startTime < duration && (
            <div
              className="absolute top-0 bottom-0 bg-emerald-400/65 pointer-events-none z-10"
              style={{
                left: `${(skipTimes.ed.startTime / duration) * 100}%`,
                width: `${((Math.min(skipTimes.ed.endTime, duration) - skipTimes.ed.startTime) / duration) * 100}%`
              }}
            />
          )}
          {/* Played progress */}
          <div
            className={cn(
              'absolute top-0 bottom-0 left-0 bg-primary rounded-full',
              !isDragging && 'transition-all'
            )}
            style={{ width: `${playedPercent}%` }}
          />
        </div>

        {/* Scrubber thumb */}
        <div
          className={cn(
            'absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md transition-transform pointer-events-none',
            isDragging ? 'scale-110' : 'scale-0 group-hover/seek:scale-100'
          )}
          style={{ left: `${playedPercent}%` }}
        />

        {/* Hover time tooltip */}
        {hoverTime !== null && (
          <div
            className="absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded bg-neutral-900/90 backdrop-blur border border-white/20 text-[10px] font-mono text-white pointer-events-none whitespace-nowrap"
            style={{ left: `${hoverX}px` }}
          >
            {formatTime(hoverTime)}
            {skipTimes?.op &&
            hoverTime >= skipTimes.op.startTime &&
            hoverTime <= skipTimes.op.endTime
              ? ' • Intro'
              : skipTimes?.ed &&
                  hoverTime >= skipTimes.ed.startTime &&
                  hoverTime <= skipTimes.ed.endTime
                ? ' • Outro'
                : ''}
          </div>
        )}
      </div>

      {/* Controls Row */}
      <div className="flex items-center justify-between relative">
        {/* Left Controls */}
        <div className="flex items-center gap-3">
          {/* Play / Pause */}
          <Button
            variant="ghost"
            size="icon"
            onClick={onTogglePlay}
            className="h-9 w-9 text-white hover:text-primary hover:bg-white/10 rounded-full"
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          >
            {isPlaying ? (
              <Pause className="h-5 w-5 fill-current" />
            ) : (
              <Play className="h-5 w-5 fill-current" />
            )}
          </Button>

          {/* Prev Episode */}
          <Button
            variant="ghost"
            size="icon"
            disabled={!prevEpisode}
            onClick={onPrevEpisode}
            className="h-8 w-8 text-white/70 hover:text-white hover:bg-white/10 disabled:opacity-20 rounded-full"
            title="Previous Episode (P)"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>

          {/* Skip Back 10s */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onSeekBy(-10)}
            className="h-8 w-8 text-white/70 hover:text-white hover:bg-white/10 rounded-full"
            title="Rewind 10s (ArrowLeft)"
          >
            <RotateCcw className="h-4 w-4" />
          </Button>

          {/* Skip Forward 10s */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onSeekBy(10)}
            className="h-8 w-8 text-white/70 hover:text-white hover:bg-white/10 rounded-full"
            title="Forward 10s (ArrowRight)"
          >
            <RotateCw className="h-4 w-4" />
          </Button>

          {/* Next Episode */}
          <Button
            variant="ghost"
            size="icon"
            disabled={!nextEpisode}
            onClick={onNextEpisode}
            className="h-8 w-8 text-white/70 hover:text-white hover:bg-white/10 disabled:opacity-20 rounded-full"
            title="Next Episode (N)"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>

          {/* Volume */}
          <div className="flex items-center gap-1.5 ml-1 group/vol">
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleMute}
              className="h-8 w-8 text-white/70 hover:text-white hover:bg-white/10 rounded-full"
              title={isMuted ? 'Unmute' : 'Mute'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-red-400" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </Button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={onVolumeChange}
              className="w-16 h-1 accent-primary bg-white/20 rounded-lg cursor-pointer"
              title={`Volume: ${Math.round((isMuted ? 0 : volume) * 100)}%`}
            />
          </div>

          {/* Time Display */}
          <div className="text-xs font-mono text-white/70 ml-2 select-none">
            <span className="text-white font-medium">{formatTime(displayedTime)}</span>
            <span className="mx-1 text-white/30">/</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        {/* Center Branding / Player Indicator */}
        <div className="absolute left-1/2 -translate-x-1/2 hidden sm:flex items-center gap-1.5 pl-2 pr-3 py-1 rounded-full bg-white/5 border border-white/10 backdrop-blur-md select-none pointer-events-none shadow-sm">
          <svg
            viewBox="56 44 156 120"
            aria-hidden="true"
            className="h-4 w-5 shrink-0 text-white/90"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            {/* Theme-adaptive headband tail */}
            <path
              d="M170 85 L204 74 L193 87 L205 96 L170 95 Z"
              className="fill-primary"
            />
            {/* Signature Shinobi Cat head silhouette */}
            <path
              d="M72 132 C64 114 65 86 72 56 C73 50 78 48 83 52 L103 68 C114 65 126 65 137 68 L157 52 C162 48 167 50 168 56 C175 86 176 114 168 132 C159 149 140 156 120 156 C100 156 81 149 72 132 Z"
              fill="rgba(255,255,255,0.08)"
              stroke="currentColor"
              strokeWidth="10"
              strokeLinejoin="round"
            />
            {/* Theme-adaptive headband strap */}
            <path
              d="M66 86 Q120 75 174 86 L174 103 Q120 92 66 103 Z"
              className="fill-primary"
            />
            {/* Metal plate highlight */}
            <rect x="98" y="81" width="44" height="17" rx="5" fill="rgba(255,255,255,0.88)" />
            {/* Eyes */}
            <circle cx="99" cy="123" r="8" fill="currentColor" />
            <circle cx="141" cy="123" r="8" fill="currentColor" />
          </svg>
          <span className="text-[11px] font-black tracking-wider uppercase italic text-white/90">
            AutaKimi <span className="text-primary not-italic font-bold">Player</span>
          </span>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {/* Dual-Audio / HLS Audio Track Selector */}
          {audioTracks.length > 1 && onSelectAudioTrack && (
            <div ref={audioMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={isAudioMenuOpen}
                onClick={(e) => {
                  e.stopPropagation()
                  setIsQualityMenuOpen(false)
                  setIsSubtitleMenuOpen(false)
                  setIsAudioMenuOpen((prev) => !prev)
                  e.currentTarget.blur()
                }}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-2.5 h-8 border transition-all cursor-pointer select-none',
                  isAudioMenuOpen
                    ? 'bg-white/15 border-primary/50 text-white'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/80'
                )}
                title="Audio Track"
              >
                <Languages className="h-4 w-4" />
                <span className="text-xs font-bold">
                  {audioTracks.find((t) => t.id === selectedAudioTrack)?.lang?.toUpperCase() || 'Audio'}
                </span>
              </button>

              {isAudioMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Audio Tracks"
                  onClick={(e) => e.stopPropagation()}
                  className="absolute bottom-full right-0 mb-2.5 min-w-[168px] rounded-xl bg-zinc-950/95 backdrop-blur-xl border border-white/15 shadow-2xl shadow-black/75 p-1.5 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150"
                >
                  <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white/40 border-b border-white/10 mb-1">
                    Audio
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-0.5">
                    {audioTracks.map((track) => {
                      const active = selectedAudioTrack === track.id
                      return (
                        <button
                          key={track.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            onSelectAudioTrack(track.id)
                            setIsAudioMenuOpen(false)
                          }}
                          className={cn(
                            'w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left',
                            active
                              ? 'bg-primary/15 text-primary font-bold'
                              : 'text-white/80 hover:text-white hover:bg-white/10 font-medium'
                          )}
                        >
                          <span className="truncate">{track.label}</span>
                          {active && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Subtitles / CC Selector */}
          {subtitleTracks.length > 0 && onSelectSubtitle && (
            <div ref={subtitleMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={isSubtitleMenuOpen}
                onClick={(e) => {
                  e.stopPropagation()
                  setIsQualityMenuOpen(false)
                  setIsSubtitleMenuOpen((prev) => !prev)
                  e.currentTarget.blur()
                }}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-2.5 h-8 border transition-all cursor-pointer select-none',
                  activeSubtitleIdx >= 0
                    ? 'bg-primary/15 border-primary/45 text-primary'
                    : isSubtitleMenuOpen
                      ? 'bg-white/15 border-white/30 text-white'
                      : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/80'
                )}
                title="Subtitles (CC)"
              >
                <Subtitles className="h-4 w-4" />
                <span className="text-xs font-bold">CC</span>
              </button>

              {isSubtitleMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Subtitles"
                  onClick={(e) => e.stopPropagation()}
                  className="absolute bottom-full right-0 mb-2.5 min-w-[168px] rounded-xl bg-zinc-950/95 backdrop-blur-xl border border-white/15 shadow-2xl shadow-black/75 p-1.5 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150"
                >
                  <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white/40 border-b border-white/10 mb-1">
                    Subtitles
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-0.5">
                    <button
                      type="button"
                      role="option"
                      aria-selected={activeSubtitleIdx === -1}
                      onClick={() => {
                        onSelectSubtitle(-1)
                        setIsSubtitleMenuOpen(false)
                      }}
                      className={cn(
                        'w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left',
                        activeSubtitleIdx === -1
                          ? 'bg-primary/15 text-primary font-bold'
                          : 'text-white/80 hover:text-white hover:bg-white/10 font-medium'
                      )}
                    >
                      <span>Off</span>
                      {activeSubtitleIdx === -1 && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                    </button>

                    {subtitleTracks.map((sub, idx) => {
                      const active = activeSubtitleIdx === idx
                      const label = sub.label || sub.lang?.toUpperCase() || `Track ${idx + 1}`
                      return (
                        <button
                          key={sub.url || idx}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            onSelectSubtitle(idx)
                            setIsSubtitleMenuOpen(false)
                          }}
                          className={cn(
                            'w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left',
                            active
                              ? 'bg-primary/15 text-primary font-bold'
                              : 'text-white/80 hover:text-white hover:bg-white/10 font-medium'
                          )}
                        >
                          <span className="truncate">{label}</span>
                          {active && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* HLS Multi-Quality Selector */}
          {videoType === 'hls' && qualityLevels.length > 0 && (
            <div ref={qualityMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={isQualityMenuOpen}
                onClick={(e) => {
                  e.stopPropagation()
                  setIsQualityMenuOpen((prev) => !prev)
                  e.currentTarget.blur()
                }}
                className={cn(
                  'flex items-center gap-2 rounded-lg px-2.5 h-8 border transition-all cursor-pointer select-none',
                  isQualityMenuOpen
                    ? 'bg-white/15 border-primary/50 text-white shadow-sm'
                    : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/90'
                )}
                title="Select Video Quality"
              >
                <span className="text-[10px] text-white/45 font-bold uppercase tracking-tight">
                  Quality
                </span>
                <span className="text-xs font-bold text-white/95">
                  {selectedQuality === -1
                    ? currentQualityLabel
                      ? `Auto (${currentQualityLabel})`
                      : 'Auto'
                    : qualityLevels.find((q) => q.index === selectedQuality)?.label || 'Auto'}
                </span>
                <ChevronDown
                  className={cn(
                    'h-3.5 w-3.5 text-white/60 transition-transform duration-150',
                    isQualityMenuOpen && 'rotate-180 text-primary'
                  )}
                />
              </button>

              {isQualityMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Video Quality"
                  onClick={(e) => e.stopPropagation()}
                  className="absolute bottom-full right-0 mb-2.5 min-w-[168px] rounded-xl bg-zinc-950/95 backdrop-blur-xl border border-white/15 shadow-2xl shadow-black/75 p-1.5 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150"
                >
                  <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white/40 border-b border-white/10 mb-1">
                    Quality
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-0.5">
                    <button
                      type="button"
                      role="option"
                      aria-selected={selectedQuality === -1}
                      onClick={() => {
                        onQualityChange(-1)
                        setIsQualityMenuOpen(false)
                      }}
                      className={cn(
                        'w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left',
                        selectedQuality === -1
                          ? 'bg-primary/15 text-primary font-bold'
                          : 'text-white/80 hover:text-white hover:bg-white/10 font-medium'
                      )}
                    >
                      <span>
                        {currentQualityLabel && selectedQuality === -1
                          ? `Auto (${currentQualityLabel})`
                          : 'Auto'}
                      </span>
                      {selectedQuality === -1 && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                    </button>

                    {qualityLevels.map((q) => {
                      const active = selectedQuality === q.index
                      return (
                        <button
                          key={q.index}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            onQualityChange(q.index)
                            setIsQualityMenuOpen(false)
                          }}
                          className={cn(
                            'w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left',
                            active
                              ? 'bg-primary/15 text-primary font-bold'
                              : 'text-white/80 hover:text-white hover:bg-white/10 font-medium'
                          )}
                        >
                          <span>{q.label}</span>
                          {active && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MP4 Fixed Quality Badge */}
          {videoType === 'mp4' && mp4QualityLabel && (
            <span
              className="h-8 px-2.5 flex items-center text-xs font-bold text-white/50 bg-white/5 border border-white/5 rounded-lg select-none"
              title="Direct Stream Quality (Fixed)"
            >
              {mp4QualityLabel}
            </span>
          )}

          {/* Video Aspect Fit Mode (Fit / Crop / Stretch) */}
          {videoType !== 'embed' && onCycleVideoFit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => {
                onCycleVideoFit()
                e.currentTarget.blur()
              }}
              className={cn(
                'h-8 px-2.5 text-xs font-bold rounded-lg transition-colors',
                videoFit !== 'contain'
                  ? 'text-primary bg-primary/15 hover:bg-primary/25'
                  : 'text-white/70 hover:text-white hover:bg-white/10'
              )}
              title="Aspect Fit: Fit (Contain) / Crop (Cover) / Stretch (Fill)"
            >
              {videoFit === 'contain' ? 'Fit' : videoFit === 'cover' ? 'Crop' : 'Stretch'}
            </Button>
          )}

          {/* +85s Anime Skip */}
          {videoType !== 'embed' && (
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => {
                onSeekBy(85)
                e.currentTarget.blur()
              }}
              className="h-8 px-2 text-xs font-bold text-white/70 hover:text-primary hover:bg-white/10 rounded-lg gap-1"
              title="Skip +85s Opening (Shift+ArrowRight)"
            >
              <FastForward className="h-3.5 w-3.5" />
              <span>85s</span>
            </Button>
          )}

          {/* Screenshot Capture */}
          {videoType !== 'embed' && onCaptureScreenshot && (
            <Button
              variant="ghost"
              size="icon"
              onClick={(e) => {
                onCaptureScreenshot()
                e.currentTarget.blur()
              }}
              className="h-8 w-8 text-white/70 hover:text-white hover:bg-white/10 rounded-full"
              title="Capture Screenshot"
            >
              <Camera className="h-4 w-4" />
            </Button>
          )}

          {/* Speed Popover Menu */}
          <div ref={speedMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={isSpeedMenuOpen}
              onClick={(e) => {
                if (onSelectSpeed) {
                  e.stopPropagation()
                  setIsQualityMenuOpen(false)
                  setIsSubtitleMenuOpen(false)
                  setIsAudioMenuOpen(false)
                  setIsSpeedMenuOpen((prev) => !prev)
                } else {
                  onChangeSpeed()
                }
                e.currentTarget.blur()
              }}
              className={cn(
                'h-8 px-2.5 text-xs font-bold rounded-lg transition-colors cursor-pointer select-none',
                isSpeedMenuOpen || playbackRate !== 1
                  ? 'text-primary bg-primary/15 hover:bg-primary/25'
                  : 'text-white/70 hover:text-white hover:bg-white/10'
              )}
              title="Playback Speed (< / >)"
            >
              {playbackRate}x
            </button>

            {isSpeedMenuOpen && onSelectSpeed && (
              <div
                role="listbox"
                aria-label="Playback Speed"
                onClick={(e) => e.stopPropagation()}
                className="absolute bottom-full right-0 mb-2.5 min-w-[120px] rounded-xl bg-zinc-950/95 backdrop-blur-xl border border-white/15 shadow-2xl shadow-black/75 p-1.5 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150"
              >
                <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-white/40 border-b border-white/10 mb-1">
                  Speed
                </div>
                <div className="space-y-0.5">
                  {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((rate) => {
                    const active = Math.abs(playbackRate - rate) < 0.01
                    return (
                      <button
                        key={rate}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onSelectSpeed(rate)
                          setIsSpeedMenuOpen(false)
                        }}
                        className={cn(
                          'w-full flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer text-left',
                          active
                            ? 'bg-primary/15 text-primary font-bold'
                            : 'text-white/80 hover:text-white hover:bg-white/10 font-medium'
                        )}
                      >
                        <span>{rate === 1 ? 'Normal (1x)' : `${rate}x`}</span>
                        {active && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Picture-in-Picture */}
          <Button
            variant="ghost"
            size="icon"
            onClick={onTogglePiP}
            className={cn(
              'h-8 w-8 rounded-full transition-colors',
              isPiP
                ? 'text-primary bg-primary/20'
                : 'text-white/70 hover:text-white hover:bg-white/10'
            )}
            title="Picture-in-Picture (I)"
          >
            <PictureInPicture className="h-4 w-4" />
          </Button>

          {/* Fullscreen */}
          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleFullscreen}
            className="h-8 w-8 text-white/70 hover:text-white hover:bg-white/10 rounded-full"
            title="Fullscreen (F)"
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  )
})
