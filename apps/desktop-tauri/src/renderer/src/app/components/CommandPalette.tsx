import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  Search,
  BookOpen,
  Compass,
  Clock,
  Download,
  Settings,
  Info,
  Play,
  Puzzle,
  CornerDownLeft
} from 'lucide-react'
import { DataService } from '@renderer/shared/api'
import { useExtensionStore, useLibraryStore } from '@renderer/shared/model'
import { cn } from '@renderer/shared/lib/utils'
import type { Manga } from '@common/types'

interface PaletteItem {
  id: string
  group: 'Navigation' | 'Library' | 'Extensions'
  label: string
  subtitle?: string
  icon: 'library' | 'browse' | 'history' | 'downloads' | 'settings' | 'about' | 'anime' | 'manga' | 'ext'
  onSelect: () => void
}

export function openCommandPalette(): void {
  window.dispatchEvent(new CustomEvent('autakimi:open-command-palette'))
}

export function CommandPalette(): React.JSX.Element | null {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [libraryItems, setLibraryItems] = useState<Manga[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const setSelectedManga = useLibraryStore((s) => s.setSelectedManga)
  const setActiveChapter = useLibraryStore((s) => s.setActiveChapter)
  const installedExtensions = useExtensionStore((s) => s.installedExtensions)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setIsOpen((prev) => !prev)
      } else if (e.key === 'Escape') {
        setIsOpen(false)
      }
    }
    const handleCustomOpen = () => setIsOpen(true)
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('autakimi:open-command-palette', handleCustomOpen)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('autakimi:open-command-palette', handleCustomOpen)
    }
  }, [])

  useEffect(() => {
    if (!isOpen) return
    setQuery('')
    setSelectedIndex(0)
    requestAnimationFrame(() => inputRef.current?.focus())
    DataService.db
      .getLibrary({ limit: 200 })
      .then((rows) => {
        if (Array.isArray(rows)) setLibraryItems(rows as Manga[])
      })
      .catch(() => {})
  }, [isOpen])

  const close = () => setIsOpen(false)

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase()
    const navs: PaletteItem[] = [
      {
        id: 'nav-library',
        group: 'Navigation',
        label: 'Library',
        subtitle: 'Saved Manga & Anime',
        icon: 'library',
        onSelect: () => {
          setSelectedManga(null)
          setActiveChapter(null)
          navigate('/library')
          close()
        }
      },
      {
        id: 'nav-browse',
        group: 'Navigation',
        label: 'Browse & Extensions',
        subtitle: 'Discover sources & install extensions',
        icon: 'browse',
        onSelect: () => {
          setSelectedManga(null)
          setActiveChapter(null)
          navigate('/browse')
          close()
        }
      },
      {
        id: 'nav-history',
        group: 'Navigation',
        label: 'History',
        subtitle: 'Recently read & watched',
        icon: 'history',
        onSelect: () => {
          setSelectedManga(null)
          setActiveChapter(null)
          navigate('/history')
          close()
        }
      },
      {
        id: 'nav-downloads',
        group: 'Navigation',
        label: 'Downloads',
        subtitle: 'Offline chapters & episodes',
        icon: 'downloads',
        onSelect: () => {
          setSelectedManga(null)
          setActiveChapter(null)
          navigate('/downloads')
          close()
        }
      },
      {
        id: 'nav-settings',
        group: 'Navigation',
        label: 'Settings',
        subtitle: 'Themes, player, reader & sync',
        icon: 'settings',
        onSelect: () => {
          setSelectedManga(null)
          setActiveChapter(null)
          navigate('/settings')
          close()
        }
      },
      {
        id: 'nav-about',
        group: 'Navigation',
        label: 'About AutaKimi',
        subtitle: `v${DataService.version} · Updates & Info`,
        icon: 'about',
        onSelect: () => {
          setSelectedManga(null)
          setActiveChapter(null)
          navigate('/about')
          close()
        }
      }
    ]

    const lib: PaletteItem[] = libraryItems.slice(0, 60).map((m) => {
      const isAnime = (m as any).type === 'anime' || (m as any).mediaType === 'anime'
      return {
        id: `lib-${m.id}`,
        group: 'Library',
        label: m.title || 'Untitled',
        subtitle: isAnime ? 'Saved Anime' : 'Saved Manga',
        icon: isAnime ? 'anime' : 'manga',
        onSelect: () => {
          setActiveChapter(null)
          setSelectedManga({ ...m, mediaType: isAnime ? 'anime' : 'manga' } as any)
          navigate('/library')
          close()
        }
      }
    })

    const exts: PaletteItem[] = (installedExtensions || []).slice(0, 30).map((ext) => ({
      id: `ext-${ext.pkg}`,
      group: 'Extensions',
      label: ext.name || ext.pkg,
      subtitle: `${(ext.lang || 'all').toUpperCase()} · ${ext.version || ''}`,
      icon: 'ext',
      onSelect: () => {
        setSelectedManga(null)
        setActiveChapter(null)
        navigate(`/browse/${encodeURIComponent(ext.pkg)}`)
        close()
      }
    }))

    const all = [...navs, ...lib, ...exts]
    if (!q) return all.slice(0, 12)
    return all
      .filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          (it.subtitle && it.subtitle.toLowerCase().includes(q)) ||
          it.group.toLowerCase().includes(q)
      )
      .slice(0, 14)
  }, [query, libraryItems, installedExtensions, navigate, setSelectedManga, setActiveChapter])

  useEffect(() => {
    setSelectedIndex(0)
  }, [query])

  if (!isOpen) return null

  const renderIcon = (kind: PaletteItem['icon']) => {
    const cls = 'h-4 w-4 shrink-0'
    switch (kind) {
      case 'library':
      case 'manga':
        return <BookOpen className={cls} />
      case 'anime':
        return <Play className={cls} />
      case 'browse':
        return <Compass className={cls} />
      case 'history':
        return <Clock className={cls} />
      case 'downloads':
        return <Download className={cls} />
      case 'settings':
        return <Settings className={cls} />
      case 'about':
        return <Info className={cls} />
      case 'ext':
        return <Puzzle className={cls} />
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[140] flex items-start justify-center pt-[14vh] px-4 animate-in fade-in duration-150">
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={close}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        className="relative w-full max-w-[540px] rounded-2xl bg-card/95 backdrop-blur-xl border border-white/[0.1] shadow-[0_24px_70px_-15px_rgba(0,0,0,0.7)] overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-border/60">
          <Search className="h-4 w-4 text-primary shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setSelectedIndex((prev) =>
                  items.length ? (prev - 1 + items.length) % items.length : 0
                )
              } else if (e.key === 'Enter' && items[selectedIndex]) {
                e.preventDefault()
                items[selectedIndex].onSelect()
              }
            }}
            placeholder="Jump to Library, Extensions, or Pages..."
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground/70 outline-none"
          />
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-secondary text-muted-foreground border border-border">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="max-h-[340px] overflow-y-auto p-2 space-y-0.5 custom-scrollbar">
          {items.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              No matches for “{query}”
            </div>
          ) : (
            items.map((item, idx) => {
              const active = idx === selectedIndex
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={item.onSelect}
                  className={cn(
                    'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors',
                    active
                      ? 'bg-primary/15 text-foreground'
                      : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground'
                  )}
                >
                  <span className={cn(active ? 'text-primary' : 'text-muted-foreground')}>
                    {renderIcon(item.icon)}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate" dir="auto">
                      {item.label}
                    </p>
                    {item.subtitle && (
                      <p className="text-[11px] text-muted-foreground truncate">{item.subtitle}</p>
                    )}
                  </div>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/70 shrink-0">
                    {item.group}
                  </span>
                  {active && <CornerDownLeft className="h-3.5 w-3.5 text-primary shrink-0" />}
                </button>
              )
            })
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-4 py-2 border-t border-border/50 bg-secondary/20 flex items-center justify-between text-[11px] text-muted-foreground">
          <span>↑↓ Navigate · ↵ Open</span>
          <span className="font-mono">Ctrl + K</span>
        </div>
      </div>
    </div>,
    document.body
  )
}
