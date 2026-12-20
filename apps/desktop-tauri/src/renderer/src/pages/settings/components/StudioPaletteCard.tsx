import { Check } from 'lucide-react'
import { cn } from '@renderer/shared/lib/utils'
import type { StudioPalettePreset } from '@renderer/shared/config/studioPalettes'

interface StudioPaletteCardProps {
  preset: StudioPalettePreset
  isActive: boolean
  onSelect: (preset: StudioPalettePreset) => void
}

/**
 * Interactive miniature preview of AutaKimi's actual layout (sidebar + media grid)
 * rendered live in the palette's Base, Surface, Text, and Accent tokens.
 */
export function StudioPaletteCard({
  preset,
  isActive,
  onSelect
}: StudioPaletteCardProps): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={() => onSelect(preset)}
      title={`${preset.name} — ${preset.subtitle}`}
      className={cn(
        'group relative flex flex-col rounded-xl border overflow-hidden text-left transition-all duration-200 cursor-pointer bg-card',
        isActive
          ? 'border-primary ring-2 ring-primary/30 shadow-md scale-[1.01]'
          : 'border-border/80 hover:border-primary/40 hover:-translate-y-0.5 hover:shadow-md'
      )}
    >
      {/* Miniature AutaKimi Window Preview */}
      <div
        className="relative h-[86px] w-full flex overflow-hidden p-2 gap-1.5"
        style={{ backgroundColor: preset.background }}
      >
        {/* Subtle top-right ambient accent glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-6 -right-6 w-20 h-20 rounded-full blur-2xl opacity-25 transition-opacity duration-300 group-hover:opacity-45"
          style={{ backgroundColor: preset.accent }}
        />

        {/* Mini Sidebar */}
        <div
          className="w-[26%] h-full rounded-md p-1.5 flex flex-col gap-1 border border-white/5 shrink-0"
          style={{ backgroundColor: preset.surface }}
        >
          {/* Mini brand dot */}
          <div className="flex items-center gap-1 mb-0.5">
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: preset.accent }}
            />
            <span
              className="h-1 flex-1 rounded-full opacity-35"
              style={{ backgroundColor: preset.foreground }}
            />
          </div>
          {/* Active nav item */}
          <div
            className="h-2 w-full rounded-[3px] flex items-center px-0.5"
            style={{ backgroundColor: `${preset.accent}33` }}
          >
            <span
              className="w-0.5 h-1.5 rounded-full"
              style={{ backgroundColor: preset.accent }}
            />
          </div>
          {/* Inactive nav lines */}
          <span
            className="h-1.5 w-4/5 rounded-full opacity-15"
            style={{ backgroundColor: preset.foreground }}
          />
          <span
            className="h-1.5 w-3/5 rounded-full opacity-15"
            style={{ backgroundColor: preset.foreground }}
          />
        </div>

        {/* Mini Main Library Canvas (Header + 3 Poster Cards) */}
        <div className="flex-1 h-full flex flex-col gap-1.5 min-w-0">
          {/* Mini header + accent CTA pill */}
          <div className="flex items-center justify-between gap-1">
            <span
              className="h-1.5 w-10 rounded-full opacity-55"
              style={{ backgroundColor: preset.foreground }}
            />
            <span
              className="h-2.5 w-6 rounded-full shadow-sm"
              style={{ backgroundColor: preset.accent }}
            />
          </div>

          {/* 3 Mini Anime/Manga Poster Cards */}
          <div className="grid grid-cols-3 gap-1.5 flex-1">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="relative rounded-[4px] border border-white/5 overflow-hidden flex flex-col justify-end p-1"
                style={{ backgroundColor: preset.surface }}
              >
                {idx === 0 && (
                  <span
                    className="absolute bottom-0 inset-x-0 h-[2px]"
                    style={{ backgroundColor: preset.accent }}
                  />
                )}
                <span
                  className="h-1 w-4/5 rounded-full opacity-35"
                  style={{ backgroundColor: preset.foreground }}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Active Checkmark Badge */}
        {isActive && (
          <span
            className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full flex items-center justify-center shadow-sm"
            style={{
              backgroundColor: preset.accent,
              color: preset.id === 'obsidian' ? '#09090B' : '#FFFFFF'
            }}
          >
            <Check className="w-2.5 h-2.5" strokeWidth={3.2} />
          </span>
        )}
      </div>

      {/* Clean Caption Footer */}
      <div className="px-2.5 py-2 flex items-center justify-between gap-2 border-t border-border/60 bg-card/90">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-foreground truncate leading-tight">
            {preset.name}
          </div>
          <div className="text-[10px] text-muted-foreground truncate mt-0.5 leading-tight">
            {preset.subtitle}
          </div>
        </div>
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-border/70"
          style={{ backgroundColor: preset.accent }}
        />
      </div>
    </button>
  )
}
