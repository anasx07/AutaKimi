import { useId } from 'react'
import { getAppIconVariant } from '@common/config/appIcons'
import { cn } from '@renderer/shared/lib/utils'

interface AppIconGraphicProps {
  iconId?: string | null
  className?: string
  label?: string
}

const HEAD_PATH =
  'M52 132 C44 114 45 86 52 55 C53 49 58 47 63 51 L83 68 C94 65 106 65 117 68 L137 51 C142 47 147 49 148 55 C155 86 156 114 148 132 C139 149 120 157 100 157 C80 157 61 149 52 132 Z'

export function AppIconGraphic({
  iconId,
  className,
  label = 'AutaKimi'
}: AppIconGraphicProps): React.JSX.Element {
  const uid = useId().replace(/:/g, '_')
  const variant = getAppIconVariant(iconId)
  const bgId = `bg_${uid}`
  const bandId = `band_${uid}`
  const clipId = `hc_${uid}`

  return (
    <svg
      viewBox="0 0 200 200"
      role="img"
      aria-label={label}
      className={cn('select-none shrink-0', className)}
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
        <clipPath id={clipId}>
          <path d={HEAD_PATH} />
        </clipPath>
      </defs>

      <circle cx="100" cy="100" r="94" fill={`url(#${bgId})`} />
      <path
        d="M142 86 L174 75 C177 74 178 77 176 79 L164 90 L176 99 C178 101 176 104 173 103 L141 96 Z"
        fill={`url(#${bandId})`}
      />
      <path d={HEAD_PATH} fill={variant.catColor} />
      <g clipPath={`url(#${clipId})`}>
        <path
          d="M40 84 Q100 73 160 84 L160 99 Q100 88 40 99 Z"
          fill={`url(#${bandId})`}
        />
      </g>
      <rect
        x="70"
        y="109"
        width="15"
        height="21"
        rx="7.5"
        fill={`url(#${bandId})`}
        transform="rotate(-4 77.5 119.5)"
      />
      <rect
        x="115"
        y="109"
        width="15"
        height="21"
        rx="7.5"
        fill={`url(#${bandId})`}
        transform="rotate(4 122.5 119.5)"
      />
    </svg>
  )
}
