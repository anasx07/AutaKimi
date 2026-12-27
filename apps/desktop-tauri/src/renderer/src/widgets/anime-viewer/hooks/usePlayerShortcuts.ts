import { useEffect, useRef } from 'react'
import type { Chapter } from '@common/types'
import { isTextEditableTarget } from '../animeViewer.utils'

export interface PlayerShortcutsContext {
  videoType: 'hls' | 'mp4' | 'embed'
  togglePlay: () => void
  stopHold2x: () => void
  seekBy: (seconds: number) => void
  handleSkipIntro: () => void
  togglePiP: () => void
  adjustVolume: (delta: number) => void
  toggleFullscreen: () => void
  isFullscreen: boolean
  toggleMute: () => void
  nextEpisode: Chapter | null
  prevEpisode: Chapter | null
  isEpisodesOpen: boolean
  setIsEpisodesOpen: React.Dispatch<React.SetStateAction<boolean>>
  setEffectiveEpisode: (chapter: Chapter | null) => void
  closeAndStopPlayer: () => void
  reloadPlayer: () => void
  isInline: boolean
  isTheaterMode: boolean
  onToggleTheaterMode?: () => void
  playbackRate: number
  selectSpeed: (rate: number) => void
}

export interface UsePlayerShortcutsOptions {
  enabled: boolean
  videoRef: React.RefObject<HTMLVideoElement | null>
  iframeRef: React.RefObject<HTMLIFrameElement | null>
  spaceHoldTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>
  isHold2xRef: React.MutableRefObject<boolean>
  spaceDownRef: React.MutableRefObject<boolean>
  setIsHold2x: (holding: boolean) => void
  context: PlayerShortcutsContext
}

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]

export function usePlayerShortcuts({
  enabled,
  videoRef,
  iframeRef,
  spaceHoldTimerRef,
  isHold2xRef,
  spaceDownRef,
  setIsHold2x,
  context
}: UsePlayerShortcutsOptions) {
  const keyboardCtxRef = useRef<PlayerShortcutsContext>(context)
  keyboardCtxRef.current = context

  useEffect(() => {
    if (!enabled) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTextEditableTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) {
        return
      }

      const ctx = keyboardCtxRef.current
      switch (e.key.toLowerCase()) {
        case ' ':
          e.preventDefault()
          e.stopPropagation()
          if (ctx.videoType === 'embed' || !videoRef.current) {
            if (!e.repeat) {
              try {
                iframeRef.current?.contentWindow?.postMessage({ type: 'togglePlay' }, '*')
              } catch {}
            }
            break
          }
          if (e.repeat) break
          spaceDownRef.current = true
          if (spaceHoldTimerRef.current) clearTimeout(spaceHoldTimerRef.current)
          spaceHoldTimerRef.current = setTimeout(() => {
            spaceHoldTimerRef.current = null
            if (!videoRef.current) return
            isHold2xRef.current = true
            setIsHold2x(true)
            videoRef.current.playbackRate = 2
          }, 220)
          break
        case 'k':
          e.preventDefault()
          if (ctx.videoType !== 'embed' && videoRef.current) {
            ctx.togglePlay()
          } else {
            try {
              iframeRef.current?.contentWindow?.postMessage({ type: 'togglePlay' }, '*')
            } catch {}
          }
          break
        case 'f':
          e.preventDefault()
          ctx.toggleFullscreen()
          break
        case 'arrowleft':
        case 'j':
          e.preventDefault()
          if (ctx.videoType !== 'embed' && videoRef.current) {
            ctx.seekBy(e.shiftKey ? -85 : -10)
          } else {
            try {
              iframeRef.current?.contentWindow?.postMessage({ type: 'seek', offset: -10 }, '*')
            } catch {}
          }
          break
        case 'arrowright':
        case 'l':
          e.preventDefault()
          if (ctx.videoType !== 'embed' && videoRef.current) {
            ctx.seekBy(e.shiftKey ? 85 : 10)
          } else {
            try {
              iframeRef.current?.contentWindow?.postMessage({ type: 'seek', offset: 10 }, '*')
            } catch {}
          }
          break
        case '<':
        case ',':
          if (ctx.videoType !== 'embed') {
            e.preventDefault()
            const idx = SPEED_OPTIONS.indexOf(ctx.playbackRate)
            const prevIdx = idx === -1 ? 2 : Math.max(0, idx - 1)
            ctx.selectSpeed(SPEED_OPTIONS[prevIdx])
          }
          break
        case '>':
        case '.':
          if (ctx.videoType !== 'embed') {
            e.preventDefault()
            const idx = SPEED_OPTIONS.indexOf(ctx.playbackRate)
            const nextIdx = idx === -1 ? 2 : Math.min(SPEED_OPTIONS.length - 1, idx + 1)
            ctx.selectSpeed(SPEED_OPTIONS[nextIdx])
          }
          break
        case 's':
          e.preventDefault()
          ctx.handleSkipIntro()
          break
        case 'i':
          e.preventDefault()
          if (ctx.videoType !== 'embed') {
            ctx.togglePiP()
          }
          break
        case 'arrowup':
          e.preventDefault()
          if (ctx.videoType !== 'embed' && videoRef.current) {
            ctx.adjustVolume(0.1)
          } else {
            try {
              iframeRef.current?.contentWindow?.postMessage({ type: 'volume', delta: 0.1 }, '*')
            } catch {}
          }
          break
        case 'arrowdown':
          e.preventDefault()
          if (ctx.videoType !== 'embed' && videoRef.current) {
            ctx.adjustVolume(-0.1)
          } else {
            try {
              iframeRef.current?.contentWindow?.postMessage({ type: 'volume', delta: -0.1 }, '*')
            } catch {}
          }
          break
        case 'n':
          if (ctx.nextEpisode) ctx.setEffectiveEpisode(ctx.nextEpisode)
          break
        case 'p':
          if (ctx.prevEpisode) ctx.setEffectiveEpisode(ctx.prevEpisode)
          break
        case 'm':
          e.preventDefault()
          ctx.toggleMute()
          break
        case 'e':
          e.preventDefault()
          ctx.setIsEpisodesOpen((prev) => !prev)
          break
        case 't':
          e.preventDefault()
          if (ctx.isFullscreen) {
            ctx.toggleFullscreen()
          } else if (ctx.isInline && ctx.onToggleTheaterMode) {
            ctx.onToggleTheaterMode()
          }
          break
        case 'escape':
          if (ctx.isFullscreen) {
            e.preventDefault()
            ctx.toggleFullscreen()
          } else if (ctx.isEpisodesOpen) {
            ctx.setIsEpisodesOpen(false)
          } else if (ctx.isInline && ctx.isTheaterMode && ctx.onToggleTheaterMode) {
            ctx.onToggleTheaterMode()
          } else {
            ctx.closeAndStopPlayer()
          }
          break
        case 'r':
          e.preventDefault()
          ctx.reloadPlayer()
          break
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key !== ' ') return
      if (!spaceDownRef.current) return
      e.preventDefault()
      e.stopPropagation()
      spaceDownRef.current = false
      const ctx = keyboardCtxRef.current
      if (isHold2xRef.current) {
        ctx.stopHold2x()
      } else {
        if (spaceHoldTimerRef.current) {
          clearTimeout(spaceHoldTimerRef.current)
          spaceHoldTimerRef.current = null
        }
        if (ctx.videoType !== 'embed' && videoRef.current) {
          ctx.togglePlay()
        }
      }
    }

    const handleWindowBlur = () => {
      spaceDownRef.current = false
      keyboardCtxRef.current.stopHold2x()
    }

    window.addEventListener('keydown', handleKeyDown, { capture: true })
    window.addEventListener('keyup', handleKeyUp, { capture: true })
    window.addEventListener('blur', handleWindowBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true })
      window.removeEventListener('keyup', handleKeyUp, { capture: true })
      window.removeEventListener('blur', handleWindowBlur)
      spaceDownRef.current = false
      keyboardCtxRef.current.stopHold2x()
    }
  }, [enabled, videoRef, iframeRef, spaceHoldTimerRef, isHold2xRef, spaceDownRef, setIsHold2x])
}
