import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Sidebar } from '../components/Sidebar'
import { MobileBottomNav } from '../components/MobileBottomNav'
import { sharedTabNavigationMemory } from '../components/navigationMemory'
import { shouldAutoEnterPip, usePipPlayerStore } from '../components/pipPlayerStore'
import { TitleBar } from '@renderer/widgets/title-bar'
import { DownloadQueueProcessor } from '@renderer/widgets/download-queue'
import Toast from '@renderer/shared/ui/Toast'
import { UpdaterToast } from '@renderer/shared/ui/UpdaterToast'
import { WhatsNewModal } from '@renderer/shared/ui/WhatsNewModal'
import { AnnouncementModal } from '@renderer/shared/ui/AnnouncementModal'
import { useAppUpdater } from '../hooks/useAppUpdater'
import { StoreInitializer } from '../StoreInitializer'
import { useLibraryStore } from '@renderer/shared/model'
import { ErrorBoundary } from '@renderer/shared/ui/ErrorBoundary'
import { DataService } from '@renderer/shared/api'
import { isMobile } from '@renderer/shared/platform'
import { cn } from '@renderer/shared/lib/utils'
import {
  getWhatsNewNotes,
  getAllReleaseNotesForPlatform,
  type PlatformReleaseNotes
} from '@common/config/releaseNotes'
import {
  DISMISSED_ANNOUNCEMENTS_SETTING_KEY,
  appendDismissedAnnouncementId,
  buildAnnouncementsFetchUrl,
  parseDismissedAnnouncementIds,
  resolvePendingAnnouncement,
  type AnnouncementActionRoute,
  type ResolvedAnnouncement
} from '@common/config/announcements'

const MediaDetails = lazy(() => import('@renderer/widgets/media-details/MediaDetails'))
const ChapterReader = lazy(() => import('@renderer/widgets/reader/ChapterReader'))
const AnimeViewer = lazy(() => import('@renderer/widgets/anime-viewer/AnimeViewer'))

function PostUpdateWhatsNewGate(): React.JSX.Element | null {
  const mobile = isMobile()
  const navigate = useNavigate()
  const [whatsNewNotes, setWhatsNewNotes] = useState<PlatformReleaseNotes[]>([])
  const [hasMoreHistory, setHasMoreHistory] = useState(false)
  const [mode, setMode] = useState<'update' | 'history'>('update')
  const [isOpen, setIsOpen] = useState(false)
  const [announcement, setAnnouncement] = useState<ResolvedAnnouncement | null>(null)
  const [announcementOpen, setAnnouncementOpen] = useState(false)
  const dismissedRawRef = useRef<string | null>(null)
  const checkedRef = useRef(false)

  useEffect(() => {
    if (mobile || checkedRef.current) return
    checkedRef.current = true
    let cancelled = false

    const checkWhatsNew = async () => {
      let whatsNewShowing = false
      try {
        const currentVersion = DataService.version
        const lastSeenRaw = await DataService.db.getSetting('last_seen_version').catch(() => null)
        const lastSeenVersion =
          typeof lastSeenRaw === 'string'
            ? lastSeenRaw
            : (lastSeenRaw as { value?: string } | null)?.value || null

        const libraryCount = useLibraryStore.getState().library.length
        let hasExistingUserData = libraryCount > 0
        if (!hasExistingUserData) {
          const histRows = await DataService.db.getHistory({ limit: 1 }).catch(() => [])
          hasExistingUserData = Array.isArray(histRows) && histRows.length > 0
        }

        const resolution = getWhatsNewNotes({
          platform: 'desktop',
          currentVersion,
          lastSeenVersion,
          hasExistingUserData
        })

        if (resolution.nextSeenVersion && resolution.nextSeenVersion !== lastSeenVersion) {
          await DataService.db
            .setSetting('last_seen_version', resolution.nextSeenVersion)
            .catch(() => {})
        }

        if (resolution.shouldShow && resolution.notes.length > 0) {
          whatsNewShowing = true
          setWhatsNewNotes(resolution.notes)
          setHasMoreHistory(resolution.hasMoreHistory)
          setMode('update')
          setIsOpen(true)
        }
      } catch (err) {
        console.warn('[WhatsNew] Desktop check failed:', err)
      }

      // Collision guard: defer announcements to the next launch when What's New is shown.
      if (whatsNewShowing || cancelled) return

      try {
        const targetUrl = buildAnnouncementsFetchUrl()
        if (!targetUrl) return
        const [rawText, dismissedRaw] = await Promise.all([
          DataService.fetchText(targetUrl, { attempts: 1 }).catch(() => null),
          DataService.db.getSetting(DISMISSED_ANNOUNCEMENTS_SETTING_KEY).catch(() => null)
        ])
        if (cancelled || !rawText || typeof rawText !== 'string') return

        const normalizedDismissed =
          typeof dismissedRaw === 'string'
            ? dismissedRaw
            : (dismissedRaw as { value?: string } | null)?.value || null
        dismissedRawRef.current = normalizedDismissed

        const parsed = JSON.parse(rawText)
        const resolved = resolvePendingAnnouncement({
          announcements: Array.isArray(parsed) ? parsed : [],
          dismissedIds: parseDismissedAnnouncementIds(normalizedDismissed),
          platform: 'desktop',
          currentVersion: DataService.version
        })
        if (!cancelled && resolved) {
          setAnnouncement(resolved)
          setAnnouncementOpen(true)
        }
      } catch {
        /* Silent failure offline or on invalid feed */
      }
    }

    void checkWhatsNew()
    return () => {
      cancelled = true
    }
  }, [mobile])

  if (mobile) return null

  const handleDismissAnnouncement = () => {
    setAnnouncementOpen(false)
    if (!announcement) return
    const nextValue = appendDismissedAnnouncementId(dismissedRawRef.current, announcement.id)
    dismissedRawRef.current = nextValue
    DataService.db.setSetting(DISMISSED_ANNOUNCEMENTS_SETTING_KEY, nextValue).catch(() => {})
  }

  const handleAnnouncementNavigate = (route: AnnouncementActionRoute) => {
    const routeMap: Record<AnnouncementActionRoute, string> = {
      settings: '/settings',
      about: '/about',
      extensions: '/browse',
      repositories: '/browse'
    }
    navigate(routeMap[route] || '/settings')
  }

  return (
    <>
      <WhatsNewModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        notes={whatsNewNotes}
        currentVersion={DataService.version}
        mode={mode}
        hasMoreHistory={hasMoreHistory}
        onViewAllHistory={() => {
          setWhatsNewNotes(getAllReleaseNotesForPlatform('desktop'))
          setMode('history')
          setHasMoreHistory(false)
        }}
      />
      <AnnouncementModal
        isOpen={announcementOpen}
        announcement={announcement}
        onDismiss={handleDismissAnnouncement}
        onNavigate={handleAnnouncementNavigate}
      />
    </>
  )
}

export function AppLayout(): React.JSX.Element {
  useAppUpdater()
  const { selectedManga, setSelectedManga, activeChapter, setActiveChapter, isWatchStageOpen } =
    useLibraryStore()
  const pipSession = usePipPlayerStore((s) => s.pipSession)
  const enterPip = usePipPlayerStore((s) => s.enterPip)
  const clearPip = usePipPlayerStore((s) => s.clearPip)
  const updatePipChapter = usePipPlayerStore((s) => s.updatePipChapter)
  const setLivePlayback = usePipPlayerStore((s) => s.setLivePlayback)
  const location = useLocation()
  const navigate = useNavigate()
  const mobile = isMobile()
  const prevPathRef = useRef(location.pathname)
  const isWatchingInlineAnime = Boolean(
    (activeChapter || isWatchStageOpen) && selectedManga?.mediaType === 'anime' && !mobile
  )

  // Preserve open details/player per route and auto-dock active video to Bottom-Right PiP when leaving
  useEffect(() => {
    const prevPath = prevPathRef.current
    sharedTabNavigationMemory.recordPath(location.pathname)
    if (prevPath === location.pathname) return
    prevPathRef.current = location.pathname

    const { selectedManga: currentManga, activeChapter: currentChapter } =
      useLibraryStore.getState()
    const pipState = usePipPlayerStore.getState()

    // Check if leaving prevPath while an inline/overlay anime video was actively playing
    let autoPipActivated = false
    if (
      currentChapter &&
      shouldAutoEnterPip({
        livePlayback: pipState.livePlayback,
        hasExistingPip: Boolean(pipState.pipSession),
        isMobileView: mobile
      }) &&
      pipState.livePlayback
    ) {
      enterPip({
        manga: pipState.livePlayback.manga,
        chapter: pipState.livePlayback.chapter,
        pkg: pipState.livePlayback.pkg,
        returnPath: prevPath
      })
      autoPipActivated = true
    } else {
      setLivePlayback(null)
    }

    if (currentManga) {
      sharedTabNavigationMemory.suspendOverlay(prevPath, {
        selectedManga: currentManga,
        activeChapter: autoPipActivated ? null : currentChapter
      })
    } else {
      sharedTabNavigationMemory.clearOverlay(prevPath)
    }

    // Returning to the PiP session's origin route automatically expands PiP back to Inline Watch
    const activePip = usePipPlayerStore.getState().pipSession
    if (activePip && activePip.returnPath === location.pathname && !mobile) {
      clearPip()
      sharedTabNavigationMemory.clearOverlay(location.pathname)
      setSelectedManga(activePip.manga)
      setActiveChapter(activePip.chapter)
      return
    }

    const restored = sharedTabNavigationMemory.consumeOverlay(location.pathname)
    if (restored) {
      setSelectedManga(restored.selectedManga)
      setActiveChapter(restored.activeChapter)
    } else {
      setSelectedManga(null)
      setActiveChapter(null)
    }
  }, [
    location.pathname,
    mobile,
    enterPip,
    clearPip,
    setLivePlayback,
    setSelectedManga,
    setActiveChapter
  ])

  return (
    <StoreInitializer>
      <div
        className={cn(
          'flex h-screen w-full flex-col overflow-hidden bg-background selection:bg-primary/20',
          mobile ? 'pb-safe' : ''
        )}
      >
        <DownloadQueueProcessor />
        {!mobile && <TitleBar />}
        <div className="flex flex-1 overflow-hidden relative">
          {!mobile && <Sidebar autoCollapsed={isWatchingInlineAnime} />}
          <main
            className={cn(
              'flex-1 relative z-10 bg-background overflow-hidden',
              mobile && 'pb-[64px]' // Fixed height of MobileBottomNav
            )}
          >
            <div className="flex flex-col h-full overflow-hidden">
              <ErrorBoundary label="Page Content">
                <Outlet />
              </ErrorBoundary>
            </div>

            {/* Global Overlays - Lazy loaded on demand */}
            {selectedManga && (
              <div className="absolute inset-0 z-30 bg-background animate-in fade-in slide-in-from-right-4 duration-300">
                <ErrorBoundary label="Media Details">
                  <Suspense
                    fallback={
                      <div className="flex h-full w-full items-center justify-center bg-background">
                        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary" />
                      </div>
                    }
                  >
                    <MediaDetails
                      mediaType={selectedManga.mediaType === 'anime' ? 'anime' : 'manga'}
                    />
                  </Suspense>
                </ErrorBoundary>
              </div>
            )}
          </main>
          {mobile && <MobileBottomNav />}
        </div>

        {activeChapter && (mobile || selectedManga?.mediaType !== 'anime') && (
          <ErrorBoundary label="Viewer">
            <Suspense
              fallback={
                <div className="flex h-screen w-screen items-center justify-center bg-black">
                  <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary" />
                </div>
              }
            >
              {selectedManga?.mediaType === 'anime' ? <AnimeViewer /> : <ChapterReader />}
            </Suspense>
          </ErrorBoundary>
        )}

        {/* In-App Floating Bottom-Right PiP Mini-Player with Full Custom Controls */}
        {!mobile && pipSession && !(selectedManga?.mediaType === 'anime' && activeChapter) && (
          <ErrorBoundary label="Mini Player">
            <Suspense fallback={null}>
              <AnimeViewer
                variant="mini"
                miniSession={pipSession}
                onUpdateMiniChapter={(chapter) => updatePipChapter(chapter)}
                onExpandMini={() => {
                  const target = usePipPlayerStore.getState().pipSession
                  if (!target) return
                  clearPip()
                  sharedTabNavigationMemory.suspendOverlay(target.returnPath, {
                    selectedManga: target.manga,
                    activeChapter: target.chapter
                  })
                  if (location.pathname !== target.returnPath) {
                    navigate(target.returnPath)
                  } else {
                    sharedTabNavigationMemory.clearOverlay(target.returnPath)
                    setSelectedManga(target.manga)
                    setActiveChapter(target.chapter)
                  }
                }}
                onCloseMini={() => {
                  const target = usePipPlayerStore.getState().pipSession
                  clearPip()
                  if (target) {
                    sharedTabNavigationMemory.updateSuspendedChapter(
                      target.returnPath,
                      target.chapter
                    )
                  }
                }}
              />
            </Suspense>
          </ErrorBoundary>
        )}
        <Toast />
        {!mobile && <UpdaterToast />}
        {!mobile && <PostUpdateWhatsNewGate />}
      </div>
    </StoreInitializer>
  )
}
