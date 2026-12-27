import { useId } from 'react'
import { cn } from '@renderer/shared/lib/utils'
import { NinjaCatMood, resolveErrorMascotMood } from './ninjaCatMood'

export type { NinjaCatMood }
export { resolveErrorMascotMood }

interface NinjaCatMascotProps {
  mood: NinjaCatMood
  size?: 'sm' | 'md' | 'lg'
  className?: string
  label?: string
}

const SIZE_CLASS: Record<NonNullable<NinjaCatMascotProps['size']>, string> = {
  sm: 'w-28 h-[92px]',
  md: 'w-40 h-[132px]',
  lg: 'w-48 h-[158px]'
}

// Signature AutaKimi Shinobi Cat head silhouette (clean geometric vector in 240x195 canvas)
const HEAD_PATH =
  'M72 132 C64 114 65 86 72 56 C73 50 78 48 83 52 L103 68 C114 65 126 65 137 68 L157 52 C162 48 167 50 168 56 C175 86 176 114 168 132 C159 149 140 156 120 156 C100 156 81 149 72 132 Z'

const MOOD_LABELS: Record<NinjaCatMood, string> = {
  angry: 'AutaKimi Ninja Cat is frustrated',
  crying: 'AutaKimi Ninja Cat is sad',
  offline: 'AutaKimi Ninja Cat is offline and sleeping',
  sleeping: 'AutaKimi Ninja Cat is taking a nap',
  searching: 'AutaKimi Ninja Cat is searching',
  happy: 'AutaKimi Ninja Cat is happy'
}

export function NinjaCatMascot({
  mood,
  size = 'lg',
  className,
  label
}: NinjaCatMascotProps): React.JSX.Element {
  const uid = useId().replace(/:/g, '_')
  const clipId = `ncs_clip_${uid}`

  // Headband ribbon tail exits cleanly from behind the right head contour (x ≈ 172)
  const tailPath =
    mood === 'angry'
      ? 'M170 84 L204 66 L193 82 L208 90 L170 95 Z'
      : mood === 'crying' || mood === 'sleeping' || mood === 'offline'
        ? 'M170 86 L200 100 L188 104 L196 116 L169 97 Z'
        : 'M170 85 L202 75 L192 87 L203 96 L170 95 Z'

  return (
    <div
      className={cn(
        'relative inline-flex items-center justify-center select-none shrink-0 text-foreground',
        SIZE_CLASS[size],
        className
      )}
    >
      <svg
        viewBox="0 0 240 195"
        role="img"
        aria-label={label ?? MOOD_LABELS[mood]}
        className="w-full h-full overflow-visible"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={HEAD_PATH} />
          </clipPath>
        </defs>

        {/* Subtle editorial dashed orbit & horizon baseline (Linear / GitHub aesthetic) */}
        <circle
          cx="120"
          cy="104"
          r="76"
          stroke="currentColor"
          strokeOpacity="0.08"
          strokeWidth="1.5"
          strokeDasharray="4 6"
        />
        <line
          x1="28"
          y1="166"
          x2="212"
          y2="166"
          stroke="currentColor"
          strokeOpacity="0.16"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <line
          x1="14"
          y1="166"
          x2="21"
          y2="166"
          stroke="currentColor"
          strokeOpacity="0.12"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <line
          x1="219"
          y1="166"
          x2="226"
          y2="166"
          stroke="currentColor"
          strokeOpacity="0.12"
          strokeWidth="1.75"
          strokeLinecap="round"
        />

        {/* Subtle theme-tinted aura glow (very understated, matches active theme) */}
        <ellipse
          cx="120"
          cy="112"
          rx="62"
          ry="44"
          className="fill-primary/[0.06]"
        />

        {/* Ninja headband ribbon tails (duotone primary stroke + subtle fill) */}
        <path
          d={tailPath}
          className="fill-primary/15 stroke-primary"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Opaque background mask inside head so ribbon tail & orbit never bleed through */}
        <path d={HEAD_PATH} fill="hsl(var(--background))" />

        {/* Inner ear subtle stroke accents */}
        <path
          d="M78 64 L82 77 L93 72"
          stroke="currentColor"
          strokeOpacity="0.22"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M162 64 L158 77 L147 72"
          stroke="currentColor"
          strokeOpacity="0.22"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Shinobi Cat head silhouette: crisp monochrome stroke + subtle translucent fill */}
        <path
          d={HEAD_PATH}
          fill="currentColor"
          fillOpacity="0.045"
          stroke="currentColor"
          strokeOpacity="0.78"
          strokeWidth="2.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Forehead Ninja Headband (clipped cleanly to head silhouette) */}
        <g clipPath={`url(#${clipId})`}>
          <path
            d="M58 84 Q120 73 182 84 L182 99 Q120 88 58 99 Z"
            className="fill-primary/20 stroke-primary"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Minimalist forehead shinobi plate */}
          <rect
            x="105"
            y="80"
            width="30"
            height="12"
            rx="3.5"
            className="fill-primary/25 stroke-primary"
            strokeWidth="1.8"
          />
          <line
            x1="114"
            y1="86"
            x2="126"
            y2="86"
            className="stroke-primary"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>

        {/* Little paws resting cleanly on the horizon line */}
        <path
          d="M84 166 C84 157 92 153 98 156 C103 158 105 162 105 166"
          fill="hsl(var(--background))"
          stroke="currentColor"
          strokeOpacity="0.7"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M135 166 C135 162 137 158 142 156 C148 153 156 157 156 166"
          fill="hsl(var(--background))"
          stroke="currentColor"
          strokeOpacity="0.7"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {/* Subtle whiskers */}
        <g stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.8" strokeLinecap="round">
          <line x1="52" y1="118" x2="64" y2="120" />
          <line x1="50" y1="127" x2="64" y2="127" />
          <line x1="176" y1="120" x2="188" y2="118" />
          <line x1="176" y1="127" x2="190" y2="127" />
        </g>

        {/* === MOOD-SPECIFIC LINE-ART EXPRESSIONS === */}

        {mood === 'angry' && (
          <g>
            {/* Sharp angled ninja eyes */}
            <path
              d="M88 113 L107 119 C106 126 100 129 94 128 C89 127 87 120 88 113 Z"
              className="fill-primary/25 stroke-primary"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            <path
              d="M152 113 L133 119 C134 126 140 129 146 128 C151 127 153 120 152 113 Z"
              className="fill-primary/25 stroke-primary"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
            {/* Tense zigzag mouth */}
            <path
              d="M111 140 L115.5 136.5 L120 140 L124.5 136.5 L129 140"
              stroke="currentColor"
              strokeOpacity="0.72"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Crisp stroked anime anger mark (💢) top-right */}
            <g className="animate-pulse stroke-primary" transform="translate(174 28)">
              <path
                d="M3 10 C8 10 10 8 10 3 M21 10 C16 10 14 8 14 3 M3 14 C8 14 10 16 10 21 M21 14 C16 14 14 16 14 21"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </g>
            {/* Little frustation spark line top-left */}
            <path
              d="M48 48 L56 54 M44 60 L52 62"
              stroke="currentColor"
              strokeOpacity="0.3"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        )}

        {mood === 'crying' && (
          <g>
            {/* Sad upward-tilted brows */}
            <path
              d="M86 108 Q96 106 105 101"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <path
              d="M154 108 Q144 106 135 101"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Expressive teary eyes */}
            <ellipse
              cx="97"
              cy="120"
              rx="7.5"
              ry="8.5"
              className="fill-primary/15 stroke-primary"
              strokeWidth="2.4"
            />
            <ellipse
              cx="143"
              cy="120"
              rx="7.5"
              ry="8.5"
              className="fill-primary/15 stroke-primary"
              strokeWidth="2.4"
            />
            <circle cx="94.5" cy="117" r="2" fill="currentColor" fillOpacity="0.85" />
            <circle cx="140.5" cy="117" r="2" fill="currentColor" fillOpacity="0.85" />
            {/* Glistening stroked teardrops positioned cleanly below eyes */}
            <path
              d="M91 131 C91 131 87 138 87 141 A4 4 0 0 0 95 141 C95 138 91 131 91 131 Z"
              className="fill-primary/30 stroke-primary animate-pulse"
              strokeWidth="1.8"
            />
            <path
              d="M149 131 C149 131 145 138 145 141 A4 4 0 0 0 153 141 C153 138 149 131 149 131 Z"
              className="fill-primary/30 stroke-primary animate-pulse"
              strokeWidth="1.8"
              style={{ animationDelay: '300ms' }}
            />
            {/* Little wobbly frown */}
            <path
              d="M113 141 Q120 135 127 141"
              stroke="currentColor"
              strokeOpacity="0.65"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        )}

        {(mood === 'sleeping' || mood === 'offline') && (
          <g>
            {/* Peaceful closed sleeping eyes (︶  ︶) */}
            <path
              d="M87 118 Q96 127 105 118"
              stroke="currentColor"
              strokeOpacity="0.8"
              strokeWidth="2.75"
              strokeLinecap="round"
            />
            <path
              d="M135 118 Q144 127 153 118"
              stroke="currentColor"
              strokeOpacity="0.8"
              strokeWidth="2.75"
              strokeLinecap="round"
            />
            {/* Tiny calm snooze mouth */}
            <path
              d="M116 138 Q120 142 124 138"
              stroke="currentColor"
              strokeOpacity="0.45"
              strokeWidth="2"
              strokeLinecap="round"
            />
            {/* Crisp visible floating Z z z in primary accent (clear of right ear) */}
            <g
              className="fill-primary"
              fontFamily="ui-sans-serif, system-ui, sans-serif"
              fontWeight="700"
            >
              <text x="176" y="56" fontSize="12" opacity="0.65" className="animate-pulse">
                z
              </text>
              <text
                x="188"
                y="42"
                fontSize="16"
                opacity="0.82"
                className="animate-pulse"
                style={{ animationDelay: '250ms' }}
              >
                Z
              </text>
              <text
                x="202"
                y="26"
                fontSize="20"
                opacity="0.95"
                className="animate-pulse"
                style={{ animationDelay: '500ms' }}
              >
                Z
              </text>
            </g>

            {/* Sleeping crescent moon accent (when not offline) */}
            {mood === 'sleeping' && (
              <path
                d="M52 46 A10 10 0 1 0 64 58 A8 8 0 1 1 52 46 Z"
                stroke="currentColor"
                strokeOpacity="0.32"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            )}

            {/* Offline crossed Wi-Fi badge */}
            {mood === 'offline' && (
              <g transform="translate(174 122)">
                <circle
                  cx="18"
                  cy="18"
                  r="17"
                  fill="hsl(var(--background))"
                  className="stroke-primary"
                  strokeWidth="2"
                />
                <path
                  d="M10 15 C14.5 11 21.5 11 26 15 M13 19 C16 16.5 20 16.5 23 19"
                  stroke="currentColor"
                  strokeOpacity="0.55"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="18" cy="23.5" r="1.5" fill="currentColor" fillOpacity="0.6" />
                <line
                  x1="10"
                  y1="26"
                  x2="26"
                  y2="10"
                  className="stroke-primary"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </g>
            )}
          </g>
        )}

        {mood === 'searching' && (
          <g>
            {/* Alert curious eyes looking toward the magnifying glass */}
            <rect
              x="92"
              y="110"
              width="11"
              height="16"
              rx="5.5"
              className="fill-primary/20 stroke-primary"
              strokeWidth="2.4"
            />
            <rect
              x="138"
              y="110"
              width="11"
              height="16"
              rx="5.5"
              className="fill-primary/20 stroke-primary"
              strokeWidth="2.4"
            />
            <circle cx="99" cy="115" r="2" fill="currentColor" fillOpacity="0.9" />
            <circle cx="145" cy="115" r="2" fill="currentColor" fillOpacity="0.9" />
            {/* Small curious mouth */}
            <path
              d="M115 138 Q120 142 125 138"
              stroke="currentColor"
              strokeOpacity="0.6"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            {/* Crisp stroked magnifying glass */}
            <g transform="translate(168 112)">
              <circle
                cx="18"
                cy="18"
                r="15"
                fill="hsl(var(--background))"
                className="stroke-primary"
                strokeWidth="2.6"
              />
              <path
                d="M12 14 C14 11 17 10 20 11"
                stroke="currentColor"
                strokeOpacity="0.4"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <line
                x1="29"
                y1="29"
                x2="40"
                y2="40"
                className="stroke-primary"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            </g>
            {/* Subtle sparkle dot top-left */}
            <path
              d="M49 52 L51 57 L56 59 L51 61 L49 66 L47 61 L42 59 L47 57 Z"
              className="fill-primary/50"
            />
          </g>
        )}

        {mood === 'happy' && (
          <g>
            {/* Joyful smiling arch eyes (◠  ◠) */}
            <path
              d="M87 122 Q96 111 105 122"
              className="stroke-primary"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M135 122 Q144 111 153 122"
              className="stroke-primary"
              strokeWidth="3"
              strokeLinecap="round"
            />
            {/* Cute cat smile (:3) */}
            <path
              d="M112 136 Q116 142 120 137 Q124 142 128 136"
              stroke="currentColor"
              strokeOpacity="0.75"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Crisp four-point sparkles */}
            <path
              d="M48 48 L50.5 55 L57.5 57.5 L50.5 60 L48 67 L45.5 60 L38.5 57.5 L45.5 55 Z"
              className="fill-primary/70 animate-pulse"
            />
            <path
              d="M192 38 L194 43.5 L199.5 45.5 L194 47.5 L192 53 L190 47.5 L184.5 45.5 L190 43.5 Z"
              className="fill-primary/55 animate-pulse"
              style={{ animationDelay: '300ms' }}
            />
          </g>
        )}
      </svg>
    </div>
  )
}

export interface ShinobiCatMarkProps {
  className?: string
  label?: string
}

/**
 * Compact, theme-adaptive line-art Shinobi Cat mark for badges, headers, and player controls.
 * Reuses the canonical `HEAD_PATH` silhouette shared with `NinjaCatMascot`.
 */
export function ShinobiCatMark({
  className,
  label = 'AutaKimi'
}: ShinobiCatMarkProps): React.JSX.Element {
  return (
    <svg
      viewBox="56 44 156 120"
      role="img"
      aria-label={label}
      className={cn('h-4 w-5 shrink-0 select-none text-current', className)}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M170 85 L204 74 L193 87 L205 96 L170 95 Z" className="fill-primary" />
      <path
        d={HEAD_PATH}
        fill="currentColor"
        fillOpacity="0.08"
        stroke="currentColor"
        strokeWidth="10"
        strokeLinejoin="round"
      />
      <path d="M66 86 Q120 75 174 86 L174 103 Q120 92 66 103 Z" className="fill-primary" />
      <rect x="98" y="81" width="44" height="17" rx="5" fill="rgba(255,255,255,0.88)" />
      <circle cx="99" cy="123" r="8" fill="currentColor" />
      <circle cx="141" cy="123" r="8" fill="currentColor" />
    </svg>
  )
}
