import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  BookOpen,
  Compass,
  Settings,
  Info,
  Clock,
  Download,
  ChevronLeft,
  ChevronRight,
  Search
} from 'lucide-react'
import { cn } from '@renderer/shared/lib/utils'
import { DataService } from '@renderer/shared/api'
import { useLibraryStore, useSettingsStore, useUIStore } from '@renderer/shared/model'
import { AppIconGraphic } from '@renderer/shared/ui/AppIconGraphic'
import { SIDEBAR_COLLAPSE_STORAGE_KEY, resolveSidebarCollapsedState } from '../model/sidebarState'
import { resolveBrowseNavTarget, sharedTabNavigationMemory } from '../model/navigationMemory'
import { openCommandPalette } from './CommandPalette'

interface SidebarProps {
  autoCollapsed?: boolean
  onCollapseToggle?: (isCollapsed: boolean) => void
}

interface HoveredNavCapsule {
  id: string
  label: string
  top: number
  isActive: boolean
}

export function Sidebar({
  autoCollapsed = false,
  onCollapseToggle
}: SidebarProps): React.JSX.Element {
  const [userPrefCollapsed, setUserPrefCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSE_STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })
  const [watchOverride, setWatchOverride] = useState<boolean | null>(null)
  const [hoveredCapsule, setHoveredCapsule] = useState<HoveredNavCapsule | null>(null)

  const asideRef = useRef<HTMLElement | null>(null)
  const location = useLocation()
  const { selectedManga, setSelectedManga, setActiveChapter } = useLibraryStore()
  const updateStatus = useUIStore((s) => s.updateStatus)
  const updateVersion = useUIStore((s) => s.updateVersion)
  const appIconId = useSettingsStore((s) => s.appIcon)
  const hasUpdateReady = updateStatus === 'downloaded'

  // Clear temporary watch override whenever watch mode turns on/off
  useEffect(() => {
    setWatchOverride(null)
    setHoveredCapsule(null)
  }, [autoCollapsed])

  const isSidebarCollapsed = resolveSidebarCollapsedState({
    userPrefCollapsed,
    autoCollapsed,
    watchOverride
  })

  useEffect(() => {
    onCollapseToggle?.(isSidebarCollapsed)
  }, [isSidebarCollapsed, onCollapseToggle])

  const handleToggle = (): void => {
    const next = !isSidebarCollapsed
    setHoveredCapsule(null)
    if (autoCollapsed) {
      setWatchOverride(next)
    } else {
      setUserPrefCollapsed(next)
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_STORAGE_KEY, String(next))
      } catch {}
    }
  }

  const sidebarItems = useMemo(
    () => [
      { id: 'library', path: '/library', label: 'Library', icon: BookOpen },
      { id: 'downloads', path: '/downloads', label: 'Downloads', icon: Download },
      { id: 'history', path: '/history', label: 'History', icon: Clock },
      { id: 'browse', path: '/browse', label: 'Browse', icon: Compass },
      { id: 'settings', path: '/settings', label: 'Settings', icon: Settings },
      { id: 'about', path: '/about', label: 'About', icon: Info }
    ],
    []
  )

  return (
    <aside
      ref={asideRef}
      className={cn(
        'relative flex flex-col bg-card/70 border-r border-border transition-[width] duration-200 ease-out z-40 shrink-0',
        isSidebarCollapsed ? 'w-[70px]' : 'w-60'
      )}
    >
      {/* Top Action Row: Quick Jump (Ctrl+K) + Collapse Toggle (no duplicate brand header) */}
      <div
        className={cn(
          'px-2.5 pt-3 pb-2.5 flex gap-1.5',
          isSidebarCollapsed ? 'flex-col items-center gap-2' : 'items-center'
        )}
      >
        {isSidebarCollapsed && (
          <button
            type="button"
            onClick={handleToggle}
            title="Expand Sidebar"
            className="flex items-center justify-center w-full h-9 rounded-lg hover:bg-secondary/50 text-muted-foreground hover:text-foreground transition-colors"
          >
            <ChevronRight size={18} />
          </button>
        )}

        <button
          type="button"
          onClick={openCommandPalette}
          onMouseEnter={(e) => {
            if (!isSidebarCollapsed || !asideRef.current) return
            const rect = e.currentTarget.getBoundingClientRect()
            const asideRect = asideRef.current.getBoundingClientRect()
            setHoveredCapsule({
              id: '__quick_jump__',
              label: 'Quick Jump (Ctrl+K)',
              top: rect.top - asideRect.top + rect.height / 2,
              isActive: false
            })
          }}
          onMouseLeave={() => {
            setHoveredCapsule((prev) => (prev?.id === '__quick_jump__' ? null : prev))
          }}
          title="Quick Jump (Ctrl+K)"
          className={cn(
            'group flex items-center h-9 rounded-lg border border-border/70 bg-secondary/35 hover:bg-secondary/70 hover:border-primary/35 text-muted-foreground hover:text-foreground transition-all duration-150 min-w-0',
            isSidebarCollapsed ? 'w-full justify-center px-0' : 'flex-1 px-2.5 gap-2'
          )}
        >
          <Search className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:scale-105 group-hover:text-primary" />
          {!isSidebarCollapsed && (
            <>
              <span className="text-xs font-medium truncate flex-1 text-left">Quick Jump...</span>
              <kbd className="inline-flex items-center gap-0.5 rounded bg-background/80 border border-border/80 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-muted-foreground/90 shrink-0">
                Ctrl K
              </kbd>
            </>
          )}
        </button>

        {!isSidebarCollapsed && (
          <button
            type="button"
            onClick={handleToggle}
            title="Collapse Sidebar"
            className="flex items-center justify-center h-9 w-9 shrink-0 rounded-lg border border-transparent hover:border-border/60 hover:bg-secondary/50 text-muted-foreground hover:text-foreground transition-colors"
          >
            <ChevronLeft size={17} />
          </button>
        )}
      </div>

      <nav
        onScroll={() => setHoveredCapsule(null)}
        className="flex-1 px-2.5 space-y-1 overflow-y-auto no-scrollbar"
      >
        {sidebarItems.map((item) => {
          const Icon = item.icon
          const isRouteActive =
            location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)
          const targetPath =
            item.id === 'browse'
              ? resolveBrowseNavTarget(
                  location.pathname,
                  sharedTabNavigationMemory.getLastBrowsePath()
                )
              : item.path
          return (
            <NavLink
              key={item.id}
              to={targetPath}
              onClick={(e) => {
                if (isRouteActive && selectedManga) {
                  e.preventDefault()
                  setSelectedManga(null)
                  setActiveChapter(null)
                  sharedTabNavigationMemory.clearOverlay(location.pathname)
                }
              }}
              onMouseEnter={(e) => {
                if (!isSidebarCollapsed || !asideRef.current) return
                const itemRect = e.currentTarget.getBoundingClientRect()
                const asideRect = asideRef.current.getBoundingClientRect()
                const tooltipLabel =
                  item.id === 'about' && hasUpdateReady
                    ? `About · Update${updateVersion ? ` v${updateVersion}` : ''} Ready`
                    : item.label
                setHoveredCapsule({
                  id: item.id,
                  label: tooltipLabel,
                  top: itemRect.top - asideRect.top + itemRect.height / 2,
                  isActive: isRouteActive
                })
              }}
              onMouseLeave={() => {
                setHoveredCapsule((prev) => (prev?.id === item.id ? null : prev))
              }}
              className={({ isActive }) =>
                cn(
                  'flex items-center w-full h-10 rounded-lg text-[13px] font-medium transition-colors duration-150 group relative border border-transparent active:scale-[0.98]',
                  isSidebarCollapsed ? 'justify-center px-0' : 'px-3 gap-3',
                  isActive
                    ? 'text-foreground font-semibold'
                    : 'text-muted-foreground hover:bg-secondary/45 hover:text-foreground'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className="pointer-events-none absolute -inset-px rounded-lg bg-primary/10 border border-primary/25 shadow-sm"
                    />
                  )}
                  {isActive && (
                    <motion.span
                      layoutId="sidebar-active-bar"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                      className={cn(
                        'pointer-events-none absolute left-0 w-[3px] h-5 bg-primary rounded-r-full shadow-[0_0_8px_hsl(var(--primary)/0.6)] z-10',
                        isSidebarCollapsed && 'h-4'
                      )}
                    />
                  )}
                  <div className="relative z-10 shrink-0">
                    <Icon
                      className={cn(
                        'h-[18px] w-[18px] shrink-0 transition-all duration-150 group-hover:scale-105',
                        isActive
                          ? 'text-primary'
                          : 'text-muted-foreground group-hover:text-foreground'
                      )}
                    />
                    {item.id === 'about' && hasUpdateReady && isSidebarCollapsed && (
                      <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-card" />
                    )}
                  </div>
                  {!isSidebarCollapsed && (
                    <span className="relative z-10 truncate flex-1">{item.label}</span>
                  )}
                  {!isSidebarCollapsed && item.id === 'about' && hasUpdateReady && (
                    <span
                      className="relative z-10 h-2 w-2 rounded-full bg-emerald-500 shrink-0 animate-pulse"
                      title={`Update${updateVersion ? ` v${updateVersion}` : ''} ready`}
                    />
                  )}
                </>
              )}
            </NavLink>
          )
        })}
      </nav>

      {/* Floating Tooltip on Hover in Collapsed Mode (outside overflow-y-auto nav to prevent clipping) */}
      {isSidebarCollapsed && hoveredCapsule && (
        <div
          role="tooltip"
          style={{ top: hoveredCapsule.top }}
          className={cn(
            'pointer-events-none absolute left-[calc(100%+10px)] -translate-y-1/2 z-50 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap shadow-lg border',
            hoveredCapsule.isActive
              ? 'bg-primary text-primary-foreground border-primary'
              : 'bg-popover text-popover-foreground border-border'
          )}
        >
          {hoveredCapsule.label}
        </div>
      )}

      <div
        className={cn(
          'p-3.5 border-t border-border mt-auto flex items-center gap-2.5',
          isSidebarCollapsed && 'justify-center px-2'
        )}
      >
        <div
          onMouseEnter={(e) => {
            if (!isSidebarCollapsed || !asideRef.current) return
            const rect = e.currentTarget.getBoundingClientRect()
            const asideRect = asideRef.current.getBoundingClientRect()
            setHoveredCapsule({
              id: '__profile__',
              label: `Local User · v${DataService.version}`,
              top: rect.top - asideRect.top + rect.height / 2,
              isActive: false
            })
          }}
          onMouseLeave={() => {
            setHoveredCapsule((prev) => (prev?.id === '__profile__' ? null : prev))
          }}
          className="w-8 h-8 rounded-lg overflow-hidden flex items-center justify-center bg-secondary/60 border border-border shrink-0 cursor-pointer"
        >
          <AppIconGraphic iconId={appIconId} className="w-5 h-5" label="Logo" />
        </div>
        {!isSidebarCollapsed && (
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-foreground truncate">Local User</p>
            <p className="text-[11px] text-muted-foreground">v{DataService.version}</p>
          </div>
        )}
      </div>
    </aside>
  )
}
