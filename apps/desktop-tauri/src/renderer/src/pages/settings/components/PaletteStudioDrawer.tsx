import { useEffect, useState } from 'react'
import { X, Check, Copy, RotateCcw, Contrast } from 'lucide-react'
import { DEFAULT_CUSTOM_THEME, type CustomThemeConfig } from '@common/types'
import { cn } from '@renderer/shared/lib/utils'
import { useSettingsStore } from '@renderer/shared/model'
import {
  STUDIO_PALETTES,
  STUDIO_FONTS,
  findMatchingStudioPalette,
  type StudioPalettePreset
} from '@renderer/shared/config/studioPalettes'
import {
  CUSTOM_THEME_CSS_VARS,
  evaluateContrast,
  getOptimalForeground
} from '@renderer/shared/lib/colorUtils'

interface PaletteStudioDrawerProps {
  isOpen: boolean
  onClose: () => void
}

function isValidHex6(value: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(value.trim())
}

interface SwatchFieldProps {
  label: string
  value: string
  onChange: (hex: string) => void
}

function SwatchField({ label, value, onChange }: SwatchFieldProps): React.JSX.Element {
  const [draft, setDraft] = useState(value)

  useEffect(() => {
    setDraft(value)
  }, [value])

  const commitDraft = (raw: string): void => {
    const normalized = raw.startsWith('#') ? raw.toUpperCase() : `#${raw.toUpperCase()}`
    setDraft(normalized)
    if (isValidHex6(normalized)) {
      onChange(normalized)
    }
  }

  return (
    <div className="space-y-1.5">
      <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/40 px-2 py-1.5 focus-within:border-primary/60 transition-colors">
        <label className="relative w-5 h-5 rounded-md border border-border/80 shrink-0 cursor-pointer overflow-hidden shadow-inner">
          <span
            className="absolute inset-0 block"
            style={{ backgroundColor: isValidHex6(value) ? value : '#09090B' }}
          />
          <input
            type="color"
            value={isValidHex6(value) ? value : '#09090B'}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
            aria-label={`Pick ${label} color`}
          />
        </label>
        <input
          type="text"
          value={draft}
          onChange={(e) => commitDraft(e.target.value)}
          onBlur={() => setDraft(value)}
          maxLength={7}
          spellCheck={false}
          className="w-full bg-transparent text-xs font-mono text-foreground focus:outline-none uppercase"
          aria-label={`${label} hex value`}
        />
      </div>
    </div>
  )
}

export function PaletteStudioDrawer({
  isOpen,
  onClose
}: PaletteStudioDrawerProps): React.JSX.Element | null {
  const { colorTheme, customThemeConfig, setColorTheme, setCustomThemeConfig } = useSettingsStore()
  const [copiedCss, setCopiedCss] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const activeConfig: CustomThemeConfig = {
    accent: customThemeConfig?.accent || DEFAULT_CUSTOM_THEME.accent,
    background: customThemeConfig?.background || DEFAULT_CUSTOM_THEME.background,
    surface: customThemeConfig?.surface || DEFAULT_CUSTOM_THEME.surface || '#141418',
    foreground: customThemeConfig?.foreground || DEFAULT_CUSTOM_THEME.foreground,
    font: customThemeConfig?.font || DEFAULT_CUSTOM_THEME.font
  }

  const matchedPreset = colorTheme === 'custom' ? findMatchingStudioPalette(activeConfig) : undefined
  const contrast = evaluateContrast(activeConfig.background, activeConfig.foreground)

  const applyPartial = async (patch: Partial<CustomThemeConfig>): Promise<void> => {
    if (colorTheme !== 'custom') {
      await setColorTheme('custom')
    }
    await setCustomThemeConfig(patch)
  }

  const handleSelectPreset = async (preset: StudioPalettePreset): Promise<void> => {
    await applyPartial({
      background: preset.background,
      surface: preset.surface,
      foreground: preset.foreground,
      accent: preset.accent
    })
  }

  const handleBaseChange = async (hex: string): Promise<void> => {
    const nextFg = getOptimalForeground(hex)
    await applyPartial({ background: hex, foreground: nextFg })
  }

  const handleReset = async (): Promise<void> => {
    await applyPartial({ ...DEFAULT_CUSTOM_THEME })
  }

  const handleCopyCss = (): void => {
    const docStyle = getComputedStyle(document.documentElement)
    const lines = CUSTOM_THEME_CSS_VARS.map((v) => {
      const val = document.documentElement.style.getPropertyValue(v) || docStyle.getPropertyValue(v)
      return `  ${v}: ${val.trim()};`
    })
    const cssText = `:root {\n${lines.join('\n')}\n}`
    navigator.clipboard?.writeText(cssText)
    setCopiedCss(true)
    setTimeout(() => setCopiedCss(false), 1800)
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end pointer-events-none">
      {/* Transparent click-outside catcher so the live app behind stays 100% un-dimmed */}
      <div
        className="fixed inset-0 pointer-events-auto bg-black/10"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-label="Palette Studio"
        className="relative pointer-events-auto w-[340px] max-w-[92vw] h-full bg-card border-l border-border shadow-2xl flex flex-col animate-in slide-in-from-right duration-200"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <Contrast className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground tracking-tight">Palette Studio</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Palette Studio"
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary/60 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5 no-scrollbar">
          {/* Color Presets */}
          <div className="space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              Color Presets
            </div>
            <div className="space-y-1.5">
              {STUDIO_PALETTES.map((preset) => {
                const isSelected = matchedPreset?.id === preset.id
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={cn(
                      'w-full flex items-center gap-3 p-2.5 rounded-xl border text-left transition-all duration-150',
                      isSelected
                        ? 'border-primary bg-primary/10 shadow-sm'
                        : 'border-border/70 bg-secondary/25 hover:bg-secondary/50 hover:border-border'
                    )}
                  >
                    {/* Original 3-Layer AutaKimi Miniature Swatch (Base canvas + Surface sidebar + Accent bar) */}
                    <span
                      className="w-9 h-7 rounded-lg border border-white/15 overflow-hidden flex p-1 gap-0.5 shrink-0 shadow-sm"
                      style={{ backgroundColor: preset.background }}
                      aria-hidden="true"
                    >
                      <span
                        className="w-2.5 h-full rounded-[2px]"
                        style={{ backgroundColor: preset.surface }}
                      />
                      <span className="flex-1 h-full flex flex-col justify-between py-0.5">
                        <span
                          className="h-1 w-full rounded-full"
                          style={{ backgroundColor: preset.accent }}
                        />
                        <span
                          className="h-1 w-2/3 rounded-full opacity-40"
                          style={{ backgroundColor: preset.foreground }}
                        />
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-foreground truncate">
                        {preset.name}
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        {preset.subtitle}
                      </div>
                    </div>
                    {isSelected && <Check className="h-4 w-4 text-primary shrink-0" />}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Quick Swatches (4-Token Live Editor) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                Quick Swatches
              </span>
              <span
                className={cn(
                  'text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border',
                  contrast.level === 'good'
                    ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                    : contrast.level === 'fair'
                      ? 'text-amber-400 bg-amber-500/10 border-amber-500/25'
                      : 'text-red-400 bg-red-500/10 border-red-500/25'
                )}
              >
                {contrast.ratio}:1
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <SwatchField
                label="Base"
                value={activeConfig.background}
                onChange={handleBaseChange}
              />
              <SwatchField
                label="Surface"
                value={activeConfig.surface || '#141418'}
                onChange={(hex) => applyPartial({ surface: hex })}
              />
              <SwatchField
                label="Text"
                value={activeConfig.foreground}
                onChange={(hex) => applyPartial({ foreground: hex })}
              />
              <SwatchField
                label="Accent"
                value={activeConfig.accent}
                onChange={(hex) => applyPartial({ accent: hex })}
              />
            </div>
          </div>

          {/* Typography */}
          <div className="space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              Typography
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {STUDIO_FONTS.map((font) => {
                const isSelected = activeConfig.font === font
                return (
                  <button
                    key={font}
                    type="button"
                    onClick={() => applyPartial({ font })}
                    style={{ fontFamily: `'${font}', system-ui, sans-serif` }}
                    className={cn(
                      'px-2.5 py-2 rounded-lg border text-xs font-medium text-left truncate transition-all',
                      isSelected
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border/70 bg-secondary/25 text-muted-foreground hover:text-foreground hover:bg-secondary/50'
                    )}
                  >
                    {font}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Sticky Footer: Reset Default + Copy CSS Tokens */}
        <div className="p-3.5 border-t border-border bg-card/95 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-border bg-secondary/40 hover:bg-secondary text-xs font-semibold text-foreground transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Default</span>
          </button>
          <button
            type="button"
            onClick={handleCopyCss}
            className="flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg bg-primary text-primary-foreground hover:opacity-90 text-xs font-semibold transition-opacity"
          >
            {copiedCss ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedCss ? 'Copied!' : 'Copy CSS'}</span>
          </button>
        </div>
      </aside>
    </div>
  )
}
