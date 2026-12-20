import { useId } from 'react'
import { getAppIconVariant } from '@common/config/appIcons'
import { cn } from '@renderer/shared/lib/utils'
import { useSettingsStore } from '@renderer/shared/model'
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
  sm: 'w-20 h-[74px]',
  md: 'w-28 h-[104px]',
  lg: 'w-36 h-[132px]'
}

// Signature AutaKimi Shinobi Cat head silhouette (shifted +20x, +12y into 240x220 canvas)
const HEAD_PATH =
  'M72 144 C64 126 65 98 72 67 C73 61 78 59 83 63 L103 80 C114 77 126 77 137 80 L157 63 C162 59 167 61 168 67 C175 98 176 126 168 144 C159 161 140 169 120 169 C100 169 81 161 72 144 Z'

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
  const appIconId = useSettingsStore((s) => s.appIcon)
  const variant = getAppIconVariant(appIconId)

  const bgId = `nc_bg_${uid}`
  const bandId = `nc_band_${uid}`
  const glowId = `nc_glow_${uid}`
  const clipId = `nc_clip_${uid}`

  // Mood-specific ambient glow & accent tint
  const auraColor =
    mood === 'angry'
      ? '#ef4444'
      : mood === 'crying'
        ? '#38bdf8'
        : mood === 'happy'
          ? '#22c55e'
          : variant.band0

  // Headband tail geometry adapts to mood (flared up when angry, drooping when crying/sleeping)
  const tailPath =
    mood === 'angry'
      ? 'M162 96 L198 76 C201 74 203 78 200 81 L187 95 L202 103 C205 105 203 109 199 108 L161 106 Z'
      : mood === 'crying' || mood === 'sleeping' || mood === 'offline'
        ? 'M162 100 L191 112 C194 113 193 117 190 117 L177 117 L184 129 C186 132 182 134 180 132 L159 111 Z'
        : 'M162 98 L194 87 C197 86 198 89 196 91 L184 102 L196 111 C198 113 196 116 193 115 L161 108 Z'

  return (
    <div
      className={cn(
        'relative inline-flex items-center justify-center select-none shrink-0',
        SIZE_CLASS[size],
        className
      )}
    >
      {/* Soft themed ambient halo behind mascot */}
      <div
        aria-hidden="true"
        className={cn(
          'absolute inset-2 rounded-full blur-2xl opacity-25 pointer-events-none transition-opacity duration-500',
          mood === 'angry' && 'opacity-35'
        )}
        style={{ background: auraColor }}
      />

      <svg
        viewBox="0 0 240 220"
        role="img"
        aria-label={label ?? MOOD_LABELS[mood]}
        className="relative w-full h-full overflow-visible drop-shadow-[0_12px_24px_rgba(0,0,0,0.45)]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={bgId} x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stopColor={variant.bg0} />
            <stop offset="100%" stopColor={variant.bg1} />
          </linearGradient>
          <linearGradient id={bandId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={variant.band0} />
            <stop offset="100%" stopColor={variant.band1} />
          </linearGradient>
          <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={auraColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={auraColor} stopOpacity="0" />
          </radialGradient>
          <clipPath id={clipId}>
            <path d={HEAD_PATH} />
          </clipPath>
        </defs>

        {/* Ground shadow */}
        <ellipse cx="120" cy="204" rx="54" ry="8" fill="rgba(0,0,0,0.28)" />

        {/* Subtle circular emblem backdrop */}
        <circle cx="120" cy="112" r="88" fill={`url(#${glowId})`} />
        <circle
          cx="120"
          cy="112"
          r="82"
          fill={`url(#${bgId})`}
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="2"
        />

        {/* Headband fluttering tail */}
        <path d={tailPath} fill={`url(#${bandId})`} />

        {/* Shinobi Cat head silhouette */}
        <path d={HEAD_PATH} fill={variant.catColor} />

        {/* Forehead headband clipped to head */}
        <g clipPath={`url(#${clipId})`}>
          <path
            d="M60 96 Q120 85 180 96 L180 111 Q120 100 60 111 Z"
            fill={`url(#${bandId})`}
          />
          {/* Subtle headband metallic sheen */}
          <path
            d="M104 93 Q120 90 136 93 L134 103 Q120 100 106 103 Z"
            fill="rgba(255,255,255,0.18)"
          />
        </g>

        {/* === MOOD-SPECIFIC FACIAL EXPRESSIONS === */}

        {mood === 'angry' && (
          <g>
            {/* Narrowed intense glowing eyes */}
            <path
              d="M87 124 L106 130 C106 138 100 142 93 141 C87 140 85 132 87 124 Z"
              fill="#ef4444"
            />
            <path
              d="M153 124 L134 130 C134 138 140 142 147 141 C153 140 155 132 153 124 Z"
              fill="#ef4444"
            />
            {/* Sharp white eye glints */}
            <circle cx="98" cy="133" r="2.2" fill="#fff" opacity="0.9" />
            <circle cx="142" cy="133" r="2.2" fill="#fff" opacity="0.9" />
            {/* Furrowed ninja eyebrows */}
            <path
              d="M83 118 L110 128"
              stroke={variant.catColor}
              strokeWidth="6"
              strokeLinecap="round"
            />
            <path
              d="M157 118 L130 128"
              stroke={variant.catColor}
              strokeWidth="6"
              strokeLinecap="round"
            />
            {/* Tense zigzag cat mouth */}
            <path
              d="M111 151 L116 147 L120 151 L124 147 L129 151"
              fill="none"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Anime anger vein mark (💢) top-right */}
            <g className="animate-pulse" transform="translate(172 34)">
              <path
                d="M4 12 C10 12 12 10 12 4 M24 12 C18 12 16 10 16 4 M4 16 C10 16 12 18 12 24 M24 16 C18 16 16 18 16 24"
                fill="none"
                stroke="#ef4444"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            </g>
          </g>
        )}

        {mood === 'crying' && (
          <g>
            {/* Big watery eyes */}
            <ellipse cx="97" cy="131" rx="9" ry="11" fill={`url(#${bandId})`} />
            <ellipse cx="143" cy="131" rx="9" ry="11" fill={`url(#${bandId})`} />
            {/* Teary shimmer highlights */}
            <circle cx="94" cy="127" r="3" fill="#ffffff" opacity="0.95" />
            <circle cx="100" cy="135" r="1.8" fill="#bae6fd" opacity="0.9" />
            <circle cx="140" cy="127" r="3" fill="#ffffff" opacity="0.95" />
            <circle cx="146" cy="135" r="1.8" fill="#bae6fd" opacity="0.9" />
            {/* Sad upward-tilted inner brows */}
            <path
              d="M84 123 Q96 121 106 115"
              fill="none"
              stroke="rgba(255,255,255,0.4)"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M156 123 Q144 121 134 115"
              fill="none"
              stroke="rgba(255,255,255,0.4)"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            {/* Glistening falling teardrops */}
            <path
              d="M91 144 C91 144 86 152 86 155 A5 5 0 0 0 96 155 C96 152 91 144 91 144 Z"
              fill="#38bdf8"
              className="animate-bounce"
            />
            <path
              d="M149 144 C149 144 144 152 144 155 A5 5 0 0 0 154 155 C154 152 149 144 149 144 Z"
              fill="#38bdf8"
              className="animate-bounce"
              style={{ animationDelay: '220ms' }}
            />
            {/* Little wobbly frown */}
            <path
              d="M113 153 Q120 147 127 153"
              fill="none"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </g>
        )}

        {(mood === 'sleeping' || mood === 'offline') && (
          <g>
            {/* Peaceful closed sleeping eyes (︶  ︶) */}
            <path
              d="M86 131 Q96 140 106 131"
              fill="none"
              stroke={`url(#${bandId})`}
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            <path
              d="M134 131 Q144 140 154 131"
              fill="none"
              stroke={`url(#${bandId})`}
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            {/* Tiny serene snooze mouth */}
            <circle cx="120" cy="149" r="3" fill="rgba(255,255,255,0.35)" />
            {/* Floating Z z z */}
            <g fill={variant.band0} fontFamily="ui-sans-serif, system-ui, sans-serif" fontWeight="800">
              <text x="166" y="72" fontSize="13" opacity="0.7" className="animate-pulse">
                z
              </text>
              <text
                x="178"
                y="55"
                fontSize="17"
                opacity="0.85"
                className="animate-pulse"
                style={{ animationDelay: '250ms' }}
              >
                Z
              </text>
              <text
                x="194"
                y="37"
                fontSize="21"
                opacity="0.95"
                className="animate-pulse"
                style={{ animationDelay: '500ms' }}
              >
                Z
              </text>
            </g>

            {/* Offline badge with crossed Wi-Fi waves */}
            {mood === 'offline' && (
              <g transform="translate(166 144)">
                <circle
                  cx="22"
                  cy="22"
                  r="20"
                  fill="#18181b"
                  stroke="#ef4444"
                  strokeWidth="2.5"
                />
                <path
                  d="M12 18 C17 13 27 13 32 18 M15.5 22.5 C19 19 25 19 28.5 22.5"
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <circle cx="22" cy="27.5" r="2" fill="#94a3b8" />
                <line
                  x1="12"
                  y1="31"
                  x2="32"
                  y2="12"
                  stroke="#ef4444"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
              </g>
            )}
          </g>
        )}

        {mood === 'searching' && (
          <g>
            {/* Curious alert eyes looking toward the magnifying glass */}
            <rect
              x="92"
              y="121"
              width="14"
              height="20"
              rx="7"
              fill={`url(#${bandId})`}
              transform="rotate(-3 99 131)"
            />
            <rect
              x="138"
              y="121"
              width="14"
              height="20"
              rx="7"
              fill={`url(#${bandId})`}
              transform="rotate(3 145 131)"
            />
            <circle cx="102" cy="127" r="2.6" fill="#fff" opacity="0.9" />
            <circle cx="148" cy="127" r="2.6" fill="#fff" opacity="0.9" />
            {/* Curious little 'o' mouth */}
            <path
              d="M115 150 Q120 154 125 150"
              fill="none"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {/* Sleek magnifying glass badge */}
            <g transform="translate(162 138)">
              <circle
                cx="20"
                cy="20"
                r="17"
                fill="rgba(24,24,27,0.92)"
                stroke={`url(#${bandId})`}
                strokeWidth="3.5"
              />
              <path
                d="M13 15 C15 12 19 11 22 12"
                fill="none"
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <line
                x1="33"
                y1="33"
                x2="45"
                y2="45"
                stroke={`url(#${bandId})`}
                strokeWidth="5"
                strokeLinecap="round"
              />
            </g>
          </g>
        )}

        {mood === 'happy' && (
          <g>
            {/* Joyful smiling arch eyes (◠  ◠) */}
            <path
              d="M86 134 Q96 121 106 134"
              fill="none"
              stroke={`url(#${bandId})`}
              strokeWidth="4.6"
              strokeLinecap="round"
            />
            <path
              d="M134 134 Q144 121 154 134"
              fill="none"
              stroke={`url(#${bandId})`}
              strokeWidth="4.6"
              strokeLinecap="round"
            />
            {/* Subtle warm blush cheeks */}
            <ellipse cx="85" cy="143" rx="6" ry="3.2" fill="#fb7185" opacity="0.45" />
            <ellipse cx="155" cy="143" rx="6" ry="3.2" fill="#fb7185" opacity="0.45" />
            {/* Cute cat smile (:3) */}
            <path
              d="M112 148 Q116 154 120 149 Q124 154 128 148"
              fill="none"
              stroke="rgba(255,255,255,0.65)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Twinkling four-point sparkles */}
            <path
              d="M46 56 L49 64 L57 67 L49 70 L46 78 L43 70 L35 67 L43 64 Z"
              fill={variant.band0}
              className="animate-pulse"
            />
            <path
              d="M192 44 L194 50 L200 52 L194 54 L192 60 L190 54 L184 52 L190 50 Z"
              fill="#fbbf24"
              className="animate-pulse"
              style={{ animationDelay: '300ms' }}
            />
          </g>
        )}
      </svg>
    </div>
  )
}
