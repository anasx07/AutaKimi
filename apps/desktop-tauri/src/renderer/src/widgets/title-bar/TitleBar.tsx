import { useEffect, useRef, useState } from 'react'
import { Minus, Square, Copy, X } from 'lucide-react'
import { useSettingsStore } from '@renderer/shared/model'
import { DataService } from '@renderer/shared/api'
import { cn } from '@renderer/shared/lib/utils'
import { AppIconGraphic } from '@renderer/shared/ui/AppIconGraphic'

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export default function TitleBar() {
  const platform = DataService.platform
  const inTauri = isTauri()
  const { theme, colorTheme, customThemeConfig, appIcon } = useSettingsStore()
  const ref = useRef<HTMLDivElement>(null)
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    if (!inTauri) return
    let active = true
    DataService.window
      .isMaximized()
      .then((res) => {
        if (active) setMaximized(Boolean(res))
      })
      .catch(() => {})

    const onResize = () => {
      DataService.window
        .isMaximized()
        .then((res) => {
          if (active) setMaximized(Boolean(res))
        })
        .catch(() => {})
    }
    window.addEventListener('resize', onResize)
    return () => {
      active = false
      window.removeEventListener('resize', onResize)
    }
  }, [inTauri])

  useEffect(() => {
    if (inTauri || platform !== 'win32') return

    // Electron Windows overlay color sync
    const timer = setTimeout(() => {
      try {
        if (!ref.current) return
        const bgRgb = getComputedStyle(ref.current).backgroundColor
        const fgRgb = getComputedStyle(ref.current).color
        const toHex = (colorString: string) => {
          const match = colorString.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/)
          if (!match) return colorString
          return (
            '#' +
            match
              .slice(1, 4)
              .map((x) => parseInt(x).toString(16).padStart(2, '0'))
              .join('')
          )
        }

        DataService.window
          .updateOverlay({
            color: toHex(bgRgb),
            symbolColor: toHex(fgRgb)
          })
          .catch(() => {})
      } catch {}
    }, 50)

    return () => clearTimeout(timer)
  }, [inTauri, theme, colorTheme, customThemeConfig, platform])

  if (!inTauri && platform === 'linux') return null

  const handleToggleMaximize = async () => {
    try {
      await DataService.window.maximize()
      const next = await DataService.window.isMaximized()
      setMaximized(Boolean(next))
    } catch {}
  }

  return (
    <div
      ref={ref}
      data-tauri-drag-region={inTauri ? '' : undefined}
      onDoubleClick={inTauri ? handleToggleMaximize : undefined}
      className={cn(
        'h-9 bg-background/95 backdrop-blur-md text-foreground border-b border-border/70 flex items-center pl-3.5 select-none shrink-0 z-50',
        inTauri ? 'pr-0' : 'pr-4',
        !inTauri && platform === 'darwin' && 'pl-20'
      )}
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <div
        className="flex items-center gap-2 pointer-events-none"
        data-tauri-drag-region={inTauri ? '' : undefined}
      >
        <AppIconGraphic iconId={appIcon} className="w-5 h-5" label="Logo" />
        <span className="text-[13px] font-semibold tracking-wide text-foreground/90">
          AutaKimi
        </span>
        {inTauri && (
          <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded-md bg-primary/15 text-primary border border-primary/25 leading-none">
            v3
          </span>
        )}
      </div>

      <div className="flex-1 h-full" data-tauri-drag-region={inTauri ? '' : undefined} />

      {inTauri ? (
        <div
          className="flex items-center h-full"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <button
            type="button"
            aria-label="Minimize"
            onClick={() => void DataService.window.minimize()}
            className="w-11 h-full flex items-center justify-center text-foreground/70 hover:text-foreground hover:bg-foreground/10 active:scale-90 transition-all duration-100"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label={maximized ? 'Restore' : 'Maximize'}
            onClick={handleToggleMaximize}
            className="w-11 h-full flex items-center justify-center text-foreground/70 hover:text-foreground hover:bg-foreground/10 active:scale-90 transition-all duration-100"
          >
            {maximized ? (
              <Copy className="w-3 h-3 rotate-180" />
            ) : (
              <Square className="w-3 h-3" />
            )}
          </button>
          <button
            type="button"
            aria-label="Close"
            onClick={() => void DataService.window.close()}
            className="w-11 h-full flex items-center justify-center text-foreground/70 hover:text-white hover:bg-rose-500 active:scale-90 transition-all duration-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        platform === 'win32' && (
          <div
            className="w-[140px] h-full"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          />
        )
      )}
    </div>
  )
}
