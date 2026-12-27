import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Chapter } from '@common/types'
import {
  parseEpisodeNumber,
  evaluateSkipUIState,
  type EpisodeSkipTimes
} from '@common/services/skipTimes.service'
import { DataService } from '@renderer/shared/api'

export interface UseSkipTimesOptions {
  manga: { id: string; title: string } | null
  chapter: Chapter | null
  nextEpisode: Chapter | null
  videoRef: React.RefObject<HTMLVideoElement | null>
  videoType: 'hls' | 'mp4' | 'embed'
  currentTime: number
  duration: number
  autoNextAnime: boolean
  autoSkipIntro: boolean
  autoNextCountdown: number | null
  seekTo: (seconds: number) => void
  showOsd: (message: string) => void
  setEffectiveEpisode: (chapter: Chapter | null) => void
}

export function useSkipTimes({
  manga,
  chapter,
  nextEpisode,
  videoRef,
  videoType,
  currentTime,
  duration,
  autoNextAnime,
  autoSkipIntro,
  autoNextCountdown,
  seekTo,
  showOsd,
  setEffectiveEpisode
}: UseSkipTimesOptions) {
  const [skipTimes, setSkipTimes] = useState<EpisodeSkipTimes | null>(null)
  const [outroDismissed, setOutroDismissed] = useState(false)
  const [outroCountdown, setOutroCountdown] = useState<number | null>(null)
  const outroTriggeredRef = useRef(false)
  const autoSkippedIntroRef = useRef(false)

  // Reset Skip Intro / Outro state when episode changes
  useEffect(() => {
    setSkipTimes(null)
    setOutroDismissed(false)
    setOutroCountdown(null)
    outroTriggeredRef.current = false
    autoSkippedIntroRef.current = false
  }, [chapter?.id])

  // Resolve AniSkip OP / ED timestamps via MAL ID (tracker -> AniList search)
  const durationBucket = duration > 60 ? Math.floor(duration) : 0
  useEffect(() => {
    if (!manga || !chapter) return
    const episodeNumber = parseEpisodeNumber(chapter.number, chapter.title)
    if (!episodeNumber) return

    let cancelled = false
    const loadSkipTimes = async () => {
      try {
        let malId: number | undefined
        let anilistId: number | undefined
        const trackers = await DataService.tracker.getByManga(manga.id).catch(() => [])
        if (Array.isArray(trackers)) {
          const malTracker = trackers.find((t: any) => t.provider === 'mal')
          const aniTracker = trackers.find((t: any) => t.provider === 'anilist')
          const rawMal = malTracker
            ? Number(malTracker.remoteId ?? (malTracker as any).remote_id)
            : 0
          const rawAni = aniTracker
            ? Number(aniTracker.remoteId ?? (aniTracker as any).remote_id)
            : 0
          if (Number.isFinite(rawMal) && rawMal > 0) malId = rawMal
          if (Number.isFinite(rawAni) && rawAni > 0) anilistId = rawAni
        }

        const result = await DataService.tracker.getSkipTimes({
          malId,
          anilistId,
          title: manga.title,
          episodeNumber,
          episodeLength: durationBucket
        })
        if (!cancelled && result) {
          setSkipTimes(result)
        }
      } catch {
        // Silent failure: fallback UI remains active
      }
    }

    loadSkipTimes()
    return () => {
      cancelled = true
    }
  }, [manga, chapter, durationBucket])

  const skipUIState = useMemo(
    () =>
      evaluateSkipUIState({
        skipTimes,
        currentTime,
        duration,
        hasNextEpisode: Boolean(nextEpisode),
        outroDismissed
      }),
    [skipTimes, currentTime, duration, nextEpisode, outroDismissed]
  )

  const handleSkipIntro = useCallback(() => {
    if (
      videoType !== 'embed' &&
      videoRef.current &&
      skipTimes?.op &&
      currentTime >= skipTimes.op.startTime &&
      currentTime < skipTimes.op.endTime
    ) {
      seekTo(skipTimes.op.endTime)
      showOsd('Skipped Intro')
    }
  }, [videoType, videoRef, skipTimes, currentTime, seekTo, showOsd])

  // Optional Auto-Skip Intro when enabled in Anime Settings
  useEffect(() => {
    if (
      !autoSkipIntro ||
      videoType === 'embed' ||
      !skipTimes?.op ||
      autoSkippedIntroRef.current ||
      !videoRef.current
    ) {
      return
    }
    if (currentTime >= skipTimes.op.startTime && currentTime < skipTimes.op.endTime - 1) {
      autoSkippedIntroRef.current = true
      seekTo(skipTimes.op.endTime)
      showOsd('Auto-skipped Intro')
    }
  }, [autoSkipIntro, videoType, skipTimes, currentTime, videoRef, seekTo, showOsd])

  // Start optional 10s outro countdown when entering AniSkip ED segment with autoNextAnime enabled
  useEffect(() => {
    if (
      skipUIState.isExactOutro &&
      autoNextAnime &&
      autoNextCountdown === null &&
      !outroTriggeredRef.current
    ) {
      outroTriggeredRef.current = true
      setOutroCountdown(10)
    } else if (!skipUIState.isExactOutro || !autoNextAnime) {
      if (outroCountdown !== null) {
        setOutroCountdown(null)
      }
      if (!skipUIState.isExactOutro) {
        outroTriggeredRef.current = false
      }
    }
  }, [skipUIState.isExactOutro, autoNextAnime, autoNextCountdown, outroCountdown])

  useEffect(() => {
    if (outroCountdown === null) return
    if (outroCountdown <= 0) {
      setOutroCountdown(null)
      if (nextEpisode) setEffectiveEpisode(nextEpisode)
      return
    }
    const timer = setTimeout(() => {
      setOutroCountdown((prev) => (prev !== null ? prev - 1 : null))
    }, 1000)
    return () => clearTimeout(timer)
  }, [outroCountdown, nextEpisode, setEffectiveEpisode])

  return {
    skipTimes,
    skipUIState,
    outroCountdown,
    setOutroCountdown,
    setOutroDismissed,
    handleSkipIntro
  }
}
