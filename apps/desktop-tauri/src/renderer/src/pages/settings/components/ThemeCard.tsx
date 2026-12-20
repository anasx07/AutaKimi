import { cn } from '@renderer/shared/lib/utils'
import { ThemeOption } from '@renderer/shared/config/themes'
import { useSettingsStore } from '@renderer/shared/model'

interface ThemeCardProps {
  opt: ThemeOption
  isActive: boolean
  isPremium?: boolean
  onSelect: (opt: ThemeOption) => void
}

export function ThemeCard({ opt, isActive, isPremium = false, onSelect }: ThemeCardProps): React.JSX.Element {
  const customThemeConfig = useSettingsStore((s) => s.customThemeConfig)
  return (
    <button
      key={opt.id}
      onClick={() => onSelect(opt)}
      className={cn(
        'group flex items-center rounded-xl transition-all duration-200 text-left relative overflow-hidden border',
        isPremium ? 'gap-4 p-5 min-h-[110px]' : 'gap-3 p-4',
        opt.bgClass,
        opt.borderClass,
        isActive
          ? 'ring-2 ring-primary ring-offset-2 ring-offset-background opacity-100'
          : 'hover:scale-[1.015] hover:shadow-md active:scale-95 opacity-85 hover:opacity-100'
      )}
      style={
        opt.bgImage
          ? {
              backgroundImage: `url(${opt.bgImage})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center 20%'
            }
          : undefined
      }
    >
      {opt.bgImage && (
        <div
          className={cn(
            'absolute inset-0 transition-opacity duration-200 z-0',
            opt.theme === 'light'
              ? 'bg-gradient-to-r from-white/95 via-white/75 to-white/15 group-hover:via-white/65 group-hover:to-transparent'
              : 'bg-gradient-to-r from-black/85 via-black/55 to-black/15 group-hover:via-black/45 group-hover:to-transparent'
          )}
        />
      )}
      <div
        className={cn(
          'relative z-10 rounded-lg flex items-center justify-center shrink-0 border',
          isPremium ? 'w-14 h-14' : 'w-10 h-10',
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
        <div
          className={cn(
            'flex items-center gap-2',
            isPremium
              ? cn(
                  'text-base font-black tracking-tight mb-0.5',
                  opt.theme !== 'light' && 'drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]'
                )
              : 'font-bold text-sm'
          )}
        >
          {opt.name}
          {opt.tag && (
            <span className="text-[9px] font-bold uppercase tracking-wider bg-black/70 text-white px-1.5 py-0.5 rounded shadow-sm border border-white/15 shrink-0">
              {opt.tag}
            </span>
          )}
        </div>
        <div
          className={cn(
            isPremium
              ? cn(
                  'text-xs font-medium',
                  opt.theme === 'light' ? 'text-zinc-700' : 'text-zinc-200/90'
                )
              : cn('text-xs mt-0.5', opt.descClass)
          )}
        >
          {opt.colorTheme === 'custom' && customThemeConfig
            ? `${customThemeConfig.font || 'Default'} · ${customThemeConfig.accent || '#E11D48'}`
            : opt.desc}
        </div>
      </div>
    </button>
  )
}
