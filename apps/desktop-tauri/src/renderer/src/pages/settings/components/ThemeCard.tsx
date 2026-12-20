import { Check } from 'lucide-react'
import { cn } from '@renderer/shared/lib/utils'
import { ThemeOption } from '@renderer/shared/config/themes'
import { useSettingsStore } from '@renderer/shared/model'

interface ThemeCardProps {
  opt: ThemeOption
  isActive: boolean
  isPremium?: boolean
  onSelect: (opt: ThemeOption) => void
}

export function ThemeCard({
  opt,
  isActive,
  isPremium = false,
  onSelect
}: ThemeCardProps): React.JSX.Element {
  const customThemeConfig = useSettingsStore((s) => s.customThemeConfig)

  if (isPremium) {
    const isLight = opt.theme === 'light'
    return (
      <button
        key={opt.id}
        type="button"
        onClick={() => onSelect(opt)}
        className={cn(
          'group relative flex items-center min-h-[106px] px-5 py-4 text-left transition-transform duration-300 cursor-pointer',
          isActive
            ? 'opacity-100'
            : 'opacity-90 hover:opacity-100 hover:-translate-y-0.5 active:scale-[0.98]'
        )}
      >
        {/* Skewed background shell (keeps foreground text outside any CSS transform so fonts render razor-sharp) */}
        <div
          aria-hidden="true"
          className={cn(
            'absolute inset-0 -skew-x-[7deg] rounded-2xl overflow-hidden border transition-all duration-300',
            opt.bgClass,
            opt.borderClass,
            isActive
              ? 'ring-2 ring-primary ring-offset-2 ring-offset-background shadow-lg'
              : 'group-hover:shadow-xl'
          )}
        >
          {/* Counter-skewed full-bleed anime artwork so characters stay 100% undistorted */}
          {opt.bgImage && (
            <div
              className="absolute -inset-x-6 -inset-y-2 skew-x-[7deg] scale-105 group-hover:scale-110 transition-transform duration-500 ease-out bg-cover bg-[center_20%]"
              style={{ backgroundImage: `url(${opt.bgImage})` }}
            />
          )}

          {/* Directional readability scrim (keeps left text razor-sharp, right artwork vivid) */}
          <div
            className={cn(
              'absolute inset-0 transition-opacity duration-300',
              isLight
                ? 'bg-gradient-to-r from-white/95 via-white/75 to-white/10 group-hover:via-white/65 group-hover:to-transparent'
                : 'bg-gradient-to-r from-black/90 via-black/60 to-black/10 group-hover:via-black/50 group-hover:to-transparent'
            )}
          />

          {/* Subtle katana diagonal light sheen on hover */}
          <div className="pointer-events-none absolute inset-y-0 -left-24 w-20 bg-gradient-to-r from-transparent via-white/20 to-transparent group-hover:translate-x-[520px] transition-transform duration-700 ease-out" />
        </div>

        {/* Un-transformed foreground content: 100% native ClearType crisp rendering */}
        <div className="relative z-10 flex items-center gap-3.5 min-w-0 flex-1 pr-6">
          {/* Clean solid accent bar (no neon blur glow) */}
          <span
            aria-hidden="true"
            className={cn(
              'w-1 h-10 rounded-full shrink-0 transition-all duration-300 group-hover:h-11',
              opt.dotClass
            )}
          />

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={cn(
                  'text-[15px] font-bold tracking-tight leading-tight',
                  isLight ? 'text-zinc-950' : 'text-white'
                )}
              >
                {opt.name}
              </span>
              {opt.tag && (
                <span
                  className={cn(
                    'text-[9px] font-extrabold uppercase tracking-[0.12em] px-2 py-0.5 rounded-md border shrink-0',
                    isLight
                      ? 'bg-zinc-900/90 text-white border-zinc-900/20'
                      : 'bg-black/75 text-white border-white/15'
                  )}
                >
                  {opt.tag}
                </span>
              )}
            </div>
            <div
              className={cn(
                'text-xs font-medium mt-1 truncate',
                isLight ? 'text-zinc-700' : 'text-white/85'
              )}
            >
              {opt.desc}
            </div>
          </div>
        </div>

        {/* Active Checkmark Pill */}
        {isActive && (
          <span className="absolute top-2.5 right-3 z-20 w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-md">
            <Check className="w-3 h-3" strokeWidth={3.2} />
          </span>
        )}
      </button>
    )
  }

  return (
    <button
      key={opt.id}
      type="button"
      onClick={() => onSelect(opt)}
      className={cn(
        'group flex items-center gap-3 p-4 rounded-xl transition-all duration-200 text-left relative overflow-hidden border',
        opt.bgClass,
        opt.borderClass,
        isActive
          ? 'ring-2 ring-primary ring-offset-2 ring-offset-background opacity-100'
          : 'hover:scale-[1.015] hover:shadow-md active:scale-95 opacity-85 hover:opacity-100'
      )}
    >
      <div
        className={cn(
          'relative z-10 w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border',
          opt.boxClass || 'border-transparent bg-transparent'
        )}
      >
        <div
          className={cn('w-3 h-3 rounded-full shadow-sm', opt.dotClass)}
          style={
            opt.colorTheme === 'custom' && customThemeConfig?.accent
              ? { backgroundColor: customThemeConfig.accent }
              : undefined
          }
        />
      </div>
      <div className="relative z-10 min-w-0">
        <div className="flex items-center gap-2 font-bold text-sm">
          {opt.name}
          {opt.tag && (
            <span className="text-[9px] font-bold uppercase tracking-wider bg-black/70 text-white px-1.5 py-0.5 rounded shadow-sm border border-white/15 shrink-0">
              {opt.tag}
            </span>
          )}
        </div>
        <div className={cn('text-xs mt-0.5', opt.descClass)}>
          {opt.colorTheme === 'custom' && customThemeConfig
            ? `${customThemeConfig.font || 'Default'} · ${customThemeConfig.accent || '#E11D48'}`
            : opt.desc}
        </div>
      </div>
    </button>
  )
}
