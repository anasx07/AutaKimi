import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { AppLayout } from './layouts/AppLayout'
import { useBrowseCacheStore, useLibraryStore } from '@renderer/shared/model'
import { DownloadSync } from './components/DownloadSync'
import { CfBypassOverlay } from './components/CfBypassOverlay'
import { CommandPalette } from './components/CommandPalette'
import { useEffect } from 'react'
import { useUIStore } from '@renderer/shared/model/ui.store'
import { DataService } from '../shared/api/data.service'

// Lazy load page components
const LibraryPage = lazy(() => import('@renderer/pages/library/LibraryPage'))
const DownloadsPage = lazy(() => import('@renderer/pages/downloads/DownloadsPage'))
const HistoryPage = lazy(() => import('@renderer/pages/history/HistoryPage'))
const BrowsePage = lazy(() => import('@renderer/pages/browse/BrowsePage'))
const BrowseIndexPage = lazy(() => import('@renderer/pages/browse/BrowseIndexPage'))
const SettingsPage = lazy(() => import('@renderer/pages/settings/SettingsPage'))
const AboutPage = lazy(() => import('@renderer/pages/about/AboutPage'))
const AnimePage = lazy(() => import('@renderer/pages/anime/AnimePage'))
const MorePage = lazy(() => import('@renderer/pages/more/MorePage'))

const LoadingFallback = (): React.JSX.Element => (
  <div className="flex items-center justify-center h-full">
    <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-primary"></div>
  </div>
)

/**
 * Helper to wrap lazy components in Suspense with a consistent fallback
 */
const LazyRoute = ({ children }: { children: React.ReactNode }): React.JSX.Element => (
  <Suspense fallback={<LoadingFallback />}>{children}</Suspense>
)

function App(): React.JSX.Element {
  const invalidateGroup = useBrowseCacheStore((s) => s.invalidateGroup)
  const setIsCfBypassing = useUIStore((s) => s.setIsCfBypassing)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const goBack = () => {
      const lib = useLibraryStore.getState()
      if (lib.activeChapter || lib.isWatchStageOpen) {
        lib.setActiveChapter(null)
        return
      }
      if (lib.selectedManga) {
        lib.setSelectedManga(null)
        return
      }
      navigate(-1)
    }

    const goForward = () => {
      navigate(1)
    }

    const onMouseDown = (e: MouseEvent) => {
      // Prevent WebView2 native back/forward double-navigation on side buttons
      if (e.button === 3 || e.button === 4) {
        e.preventDefault()
      }
    }

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault()
        e.stopPropagation()
        goBack()
      } else if (e.button === 4) {
        e.preventDefault()
        e.stopPropagation()
        goForward()
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'BrowserBack') {
        e.preventDefault()
        goBack()
      } else if (e.key === 'BrowserForward') {
        e.preventDefault()
        goForward()
      }
    }

    window.addEventListener('mousedown', onMouseDown, true)
    window.addEventListener('mouseup', onMouseUp, true)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('mousedown', onMouseDown, true)
      window.removeEventListener('mouseup', onMouseUp, true)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [navigate])

  useEffect(() => {
    // Force clear bypass state on navigation to prevent stuck overlays
    setIsCfBypassing(false)
  }, [location.pathname, setIsCfBypassing])


  useEffect(() => {
    const unsub = DataService.onCacheInvalidate((data: { group: string; key?: string }) => {
      invalidateGroup(data.group, data.key)
    })
    return () => unsub()
  }, [invalidateGroup])

  useEffect(() => {
    const handleOnline = () => {
      DataService.tracker.processQueue().catch((err) => {
        console.warn('[App] Failed to process tracker queue on reconnect:', err)
      })
    }
    window.addEventListener('online', handleOnline)
    handleOnline()
    return () => window.removeEventListener('online', handleOnline)
  }, [])

  return (
    <>
      <DownloadSync />
      <CfBypassOverlay />
      <CommandPalette />
      <Routes>
        <Route element={<AppLayout />}>
          {/* Default Route */}
          <Route path="/" element={<Navigate to="/library" replace />} />

          {/* Core App Routes */}
          <Route path="/library" element={<LazyRoute><LibraryPage /></LazyRoute>} />
          <Route path="/downloads" element={<LazyRoute><DownloadsPage /></LazyRoute>} />
          <Route path="/history" element={<LazyRoute><HistoryPage /></LazyRoute>} />
          <Route path="/anime" element={<LazyRoute><AnimePage /></LazyRoute>} />
          <Route path="/settings" element={<LazyRoute><SettingsPage /></LazyRoute>} />
          <Route path="/about" element={<LazyRoute><AboutPage /></LazyRoute>} />
          <Route path="/more" element={<LazyRoute><MorePage /></LazyRoute>} />

          {/* Nested Browse / Extensions Flow */}
          <Route path="/browse">
            <Route index element={<LazyRoute><BrowseIndexPage /></LazyRoute>} />
            <Route path=":pkg" element={<LazyRoute><BrowsePage /></LazyRoute>} />
          </Route>

          {/* Compat Route for /extensions */}
          <Route path="/extensions" element={<Navigate to="/browse" replace />} />

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/library" replace />} />
        </Route>
      </Routes>
    </>
  )
}

export default App

