import { useEffect, useRef, useState, useCallback } from 'react'
import Hls from 'hls.js'
import { DataService } from '@renderer/shared/api'
import { buildTauriProxyUrl } from '@renderer/shared/platform/tauri-bridge'
import { normalizeQualityLevels, matchSavedQualityLevel } from '@common/utils/videoQuality'
import { QualityLevel } from '../components/VideoControls'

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

export interface MediaTrackOption {
  id: number
  label: string
  lang?: string
  default?: boolean
}

export interface UseHlsPlayerOptions {
  episodeKey?: string
  activeServerUrl?: string
  videoType: 'hls' | 'mp4' | 'embed'
  serverConfig?: any
  activeServerIdx: number
  volumeRef: React.MutableRefObject<number>
  isMutedRef: React.MutableRefObject<boolean>
  playbackRateRef: React.MutableRefObject<number>
  savedProgressSeconds: number
  exactHandoffSeconds?: number
  startPaused?: boolean
  failoverToNextServer: (reason: string) => void
  setDuration: (dur: number) => void
  setResumeNotice: (notice: string | null) => void
}

export function useHlsPlayer({
  episodeKey,
  activeServerUrl,
  videoType,
  serverConfig,
  activeServerIdx,
  volumeRef,
  isMutedRef,
  playbackRateRef,
  savedProgressSeconds,
  exactHandoffSeconds = 0,
  startPaused = false,
  failoverToNextServer,
  setDuration,
  setResumeNotice
}: UseHlsPlayerOptions) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const hlsRef = useRef<Hls | null>(null)
  const watchdogRef = useRef<NodeJS.Timeout | null>(null)
  const hasResumedRef = useRef(false)
  const serverSwitchResumeRef = useRef<number>(0)
  const prevEpisodeKeyRef = useRef<string | undefined>(episodeKey)
  const startPausedRef = useRef(startPaused)

  useEffect(() => {
    if (prevEpisodeKeyRef.current !== episodeKey) {
      prevEpisodeKeyRef.current = episodeKey
      serverSwitchResumeRef.current = 0
    }
  }, [episodeKey])

  useEffect(() => {
    startPausedRef.current = startPaused
  }, [startPaused])

  const [qualityLevels, setQualityLevels] = useState<QualityLevel[]>([])
  const [selectedQuality, setSelectedQuality] = useState<number>(-1) // -1 = Auto
  const [currentQualityLabel, setCurrentQualityLabel] = useState<string>('')
  const [mp4QualityLabel, setMp4QualityLabel] = useState<string>('')
  const [audioTracks, setAudioTracks] = useState<MediaTrackOption[]>([])
  const [selectedAudioTrack, setSelectedAudioTrack] = useState<number>(-1)
  const [hlsSubtitleTracks, setHlsSubtitleTracks] = useState<MediaTrackOption[]>([])
  const [selectedHlsSubtitleTrack, setSelectedHlsSubtitleTrack] = useState<number>(-1)

  const clearWatchdog = useCallback(() => {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current)
      watchdogRef.current = null
    }
  }, [])

  // Key player teardown/reload strictly on header content rather than server object identity
  // so background server health probes updating ping/status never interrupt active playback.
  const serverHeaders =
    typeof serverConfig === 'object' && serverConfig?.headers ? serverConfig.headers : null
  const headersKey = JSON.stringify(serverHeaders)
  const serverHeadersRef = useRef(serverHeaders)
  serverHeadersRef.current = serverHeaders

  // Setup HLS / Video playback & attach proxy headers
  useEffect(() => {
    setQualityLevels([])
    setSelectedQuality(-1)
    setCurrentQualityLabel('')
    setMp4QualityLabel('')
    setAudioTracks([])
    setSelectedAudioTrack(-1)
    setHlsSubtitleTracks([])
    setSelectedHlsSubtitleTrack(-1)

    if (!activeServerUrl) return

    let isMounted = true

    clearWatchdog()

    // Active Watchdog: 10000ms for direct/HLS streams (avoids false failovers on slow TLS/HLS hosts)
    if (videoType === 'embed') {
      return () => {
        isMounted = false
        clearWatchdog()
      }
    }

    const timeoutDuration = 10000
    watchdogRef.current = setTimeout(() => {
      if (!isMounted) return
      const video = videoRef.current
      if (video && video.readyState < 2 && video.currentTime === 0) {
        console.warn(
          `[AnimeViewer] Watchdog triggered on server ${activeServerIdx + 1} (${timeoutDuration}ms)`
        )
        failoverToNextServer('Server stream stalled or timed out.')
      }
    }, timeoutDuration)

    const setupPlayer = async () => {
      const headers = serverHeadersRef.current
      if (headers && Object.keys(headers).length > 0) {
        try {
          await DataService.setStreamHeaders(activeServerUrl, headers)
        } catch (err) {
          console.warn('[AnimeViewer] Failed to set stream headers:', err)
        }
      }

      const refererEntry = headers
        ? Object.entries(headers).find(([k]) => k.toLowerCase() === 'referer')
        : undefined
      const referer =
        typeof refererEntry?.[1] === 'string' ? refererEntry[1] : undefined
      const playbackUrl =
        buildTauriProxyUrl('stream', activeServerUrl, referer) || activeServerUrl

      if (!isMounted) return
      const video = videoRef.current
      if (!video) return

      video.muted = isMutedRef.current
      video.volume = volumeRef.current > 0 ? volumeRef.current : 1
      video.playbackRate = playbackRateRef.current

      if (hlsRef.current) {
        hlsRef.current.destroy()
        hlsRef.current = null
      }

      if (videoType === 'hls') {
        if (Hls.isSupported()) {
          const hls = new Hls({
            enableWorker: true,
            lowLatencyMode: false,
            backBufferLength: 120,
            maxBufferLength: 60,
            maxMaxBufferLength: 180,
            maxBufferSize: 60 * 1000 * 1000,
            abrEwmaDefaultEstimate: 8000000,
            abrEwmaDefaultEstimateMax: 25000000,
            manifestLoadingTimeOut: 5000,
            manifestLoadingMaxRetry: 2,
            manifestLoadingRetryDelay: 500,
            levelLoadingTimeOut: 5000,
            levelLoadingMaxRetry: 2,
            fragLoadingTimeOut: 10000,
            fragLoadingMaxRetry: 3
          })
          hlsRef.current = hls
          hls.loadSource(playbackUrl)
          hls.attachMedia(video)

          const syncAudioTracks = () => {
            if (!isMounted) return
            const tracks = (hls.audioTracks || []).map((t, idx) => ({
              id: typeof t.id === 'number' ? t.id : idx,
              label: t.name || t.lang?.toUpperCase() || `Audio ${idx + 1}`,
              lang: t.lang,
              default: Boolean(t.default)
            }))
            setAudioTracks(tracks)
            setSelectedAudioTrack(hls.audioTrack >= 0 ? hls.audioTrack : tracks.length > 0 ? 0 : -1)
          }

          const syncSubtitleTracks = () => {
            if (!isMounted) return
            const tracks = (hls.subtitleTracks || []).map((t, idx) => ({
              id: typeof t.id === 'number' ? t.id : idx,
              label: t.name || t.lang?.toUpperCase() || `Track ${idx + 1}`,
              lang: t.lang,
              default: Boolean(t.default)
            }))
            setHlsSubtitleTracks(tracks)
            setSelectedHlsSubtitleTrack(hls.subtitleTrack)
          }

          hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, syncAudioTracks)
          hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, syncSubtitleTracks)

          hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
            clearWatchdog()
            if (isMounted) {
              syncAudioTracks()
              syncSubtitleTracks()
              const rawLevels = (data as any)?.levels || hls.levels || []
              if (rawLevels && rawLevels.length > 0) {
                const sorted = normalizeQualityLevels(
                  rawLevels.map((lvl: any, idx: number) => ({
                    index: idx,
                    width: lvl.width,
                    height: lvl.height,
                    bitrate: lvl.bitrate,
                    name: lvl.name
                  }))
                )
                setQualityLevels(sorted)

                // Check stored preference
                const savedQuality =
                  localStorage.getItem('autakimi-anime-preferred-quality') || 'auto'
                const matched = matchSavedQualityLevel(sorted, savedQuality)
                if (matched) {
                  hls.currentLevel = matched.index
                  setSelectedQuality(matched.index)
                  setCurrentQualityLabel(matched.label)
                } else {
                  hls.currentLevel = -1
                  setSelectedQuality(-1)
                }
              }

              video.muted = isMutedRef.current
              video.volume = volumeRef.current > 0 ? volumeRef.current : 1
              video.playbackRate = playbackRateRef.current
              if (!startPausedRef.current) {
                const playPromise = video.play()
                if (playPromise !== undefined) {
                  playPromise.catch(() => {
                    video.play().catch(() => {})
                  })
                }
              }
            }
          })

          hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
            if (!isMounted) return
            const currentLvl = hls.levels[data.level]
            if (currentLvl) {
              const lbl = currentLvl.height
                ? `${currentLvl.height}p`
                : `${Math.round(currentLvl.bitrate / 1000)}k`
              setCurrentQualityLabel(lbl)
            }
          })

          let networkRecoveries = 0
          let mediaRecoveries = 0
          hls.on(Hls.Events.ERROR, (_event, data) => {
            console.warn('[AnimeViewer] HLS Error:', data)
            if (data.fatal) {
              switch (data.type) {
                case Hls.ErrorTypes.NETWORK_ERROR:
                  if (
                    data.details === 'manifestLoadError' ||
                    data.details === 'manifestLoadTimeOut' ||
                    data.details === 'levelLoadError' ||
                    data.details === 'levelLoadTimeOut' ||
                    networkRecoveries >= 2
                  ) {
                    hls.destroy()
                    failoverToNextServer(`HLS stream unreachable (${data.details})`)
                  } else {
                    networkRecoveries++
                    hls.startLoad()
                  }
                  break
                case Hls.ErrorTypes.MEDIA_ERROR:
                  if (mediaRecoveries >= 2) {
                    hls.destroy()
                    failoverToNextServer(`HLS media error (${data.details || 'fatal'})`)
                  } else {
                    mediaRecoveries++
                    hls.recoverMediaError()
                  }
                  break
                default:
                  hls.destroy()
                  failoverToNextServer(`HLS playback error: ${data.details || 'fatal'}`)
                  break
              }
            }
          })
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = playbackUrl
          if (!startPausedRef.current) {
            video.play().catch(() => {})
          }
        } else {
          failoverToNextServer('HLS playback is not supported on this browser.')
        }
      } else if (videoType === 'mp4') {
        video.src = playbackUrl
        video.muted = isMutedRef.current
        video.volume = volumeRef.current > 0 ? volumeRef.current : 1
        video.playbackRate = playbackRateRef.current
        video.load()
        if (!startPausedRef.current) {
          const playPromise = video.play()
          if (playPromise !== undefined) {
            playPromise.catch(() => {
              video.play().catch(() => {})
            })
          }
        }
      }
    }

    setupPlayer()

    const videoEl = videoRef.current
    const currentEpisodeKey = episodeKey
    return () => {
      isMounted = false
      clearWatchdog()
      if (
        videoEl &&
        currentEpisodeKey &&
        prevEpisodeKeyRef.current === currentEpisodeKey &&
        Number.isFinite(videoEl.currentTime) &&
        videoEl.currentTime > 1
      ) {
        serverSwitchResumeRef.current = videoEl.currentTime
      }
      if (hlsRef.current) {
        hlsRef.current.destroy()
        hlsRef.current = null
      }
      if (videoEl) {
        videoEl.pause()
        videoEl.removeAttribute('src')
        videoEl.load()
      }
    }
  }, [
    episodeKey,
    activeServerUrl,
    videoType,
    headersKey,
    failoverToNextServer,
    activeServerIdx,
    clearWatchdog,
    isMutedRef,
    volumeRef,
    playbackRateRef
  ])

  const handleLoadedMetadata = useCallback(() => {
    clearWatchdog()
    const video = videoRef.current
    if (!video) return
    const dur = video.duration || 0
    setDuration(dur)

    video.muted = isMutedRef.current
    video.volume = volumeRef.current > 0 ? volumeRef.current : 1
    video.playbackRate = playbackRateRef.current

    if (video.videoHeight) {
      setMp4QualityLabel(`${video.videoHeight}p`)
    }

    // Exact timestamp preservation across server switches & Inline <-> PiP handoff takes precedence
    const switchResumeSec = serverSwitchResumeRef.current
    if (!hasResumedRef.current && switchResumeSec > 1 && (dur === 0 || switchResumeSec < dur - 1)) {
      video.currentTime = switchResumeSec
      serverSwitchResumeRef.current = 0
      hasResumedRef.current = true
    } else if (!hasResumedRef.current && exactHandoffSeconds > 0 && exactHandoffSeconds < dur - 1) {
      video.currentTime = exactHandoffSeconds
      hasResumedRef.current = true
    } else if (
      !hasResumedRef.current &&
      savedProgressSeconds > 10 &&
      savedProgressSeconds < dur - 15
    ) {
      video.currentTime = savedProgressSeconds
      hasResumedRef.current = true
      setResumeNotice(`Resumed from ${formatTime(savedProgressSeconds)}`)
      setTimeout(() => setResumeNotice(null), 3500)
    }

    if (!startPausedRef.current && video.paused) {
      video.play().catch(() => {})
    }
  }, [
    clearWatchdog,
    isMutedRef,
    volumeRef,
    playbackRateRef,
    savedProgressSeconds,
    exactHandoffSeconds,
    setDuration,
    setResumeNotice
  ])

  const handleQualityChange = useCallback(
    (levelIndex: number) => {
      setSelectedQuality(levelIndex)
      if (hlsRef.current) {
        hlsRef.current.currentLevel = levelIndex
      }
      if (levelIndex === -1) {
        localStorage.setItem('autakimi-anime-preferred-quality', 'auto')
      } else {
        const chosen = qualityLevels.find((q) => q.index === levelIndex)
        if (chosen) {
          localStorage.setItem('autakimi-anime-preferred-quality', chosen.label)
          setCurrentQualityLabel(chosen.label)
        }
      }
    },
    [qualityLevels]
  )

  const handleAudioTrackChange = useCallback((trackId: number) => {
    setSelectedAudioTrack(trackId)
    if (hlsRef.current) {
      hlsRef.current.audioTrack = trackId
    }
  }, [])

  const handleHlsSubtitleTrackChange = useCallback((trackId: number) => {
    setSelectedHlsSubtitleTrack(trackId)
    if (hlsRef.current) {
      hlsRef.current.subtitleTrack = trackId
      hlsRef.current.subtitleDisplay = trackId >= 0
    }
  }, [])

  return {
    videoRef,
    hlsRef,
    watchdogRef,
    hasResumedRef,
    qualityLevels,
    setQualityLevels,
    selectedQuality,
    setSelectedQuality,
    currentQualityLabel,
    setCurrentQualityLabel,
    mp4QualityLabel,
    setMp4QualityLabel,
    audioTracks,
    selectedAudioTrack,
    hlsSubtitleTracks,
    selectedHlsSubtitleTrack,
    handleAudioTrackChange,
    handleHlsSubtitleTrackChange,
    handleLoadedMetadata,
    handleQualityChange,
    clearWatchdog
  }
}
