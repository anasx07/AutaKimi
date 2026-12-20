import type { CustomThemeConfig } from '@common/types'

export interface StudioPalettePreset {
  id: string
  name: string
  subtitle: string
  background: string
  surface: string
  foreground: string
  accent: string
}

export const STUDIO_PALETTES: StudioPalettePreset[] = [
  {
    id: 'autakimi',
    name: 'Crimson',
    subtitle: 'Volcanic charcoal & signature crimson',
    background: '#0E0B0D',
    surface: '#1B1519',
    foreground: '#F8FAFC',
    accent: '#E11D48'
  },
  {
    id: 'obsidian',
    name: 'Obsidian',
    subtitle: 'Deep matte OLED black & crisp white',
    background: '#050506',
    surface: '#111114',
    foreground: '#FAFAFA',
    accent: '#F4F4F5'
  },
  {
    id: 'paper',
    name: 'Paper',
    subtitle: 'Warm editorial white & ink charcoal',
    background: '#F6F5F0',
    surface: '#FFFFFF',
    foreground: '#161614',
    accent: '#18181B'
  },
  {
    id: 'sakura',
    name: 'Sakura Night',
    subtitle: 'Midnight plum & neon sakura',
    background: '#120916',
    surface: '#211228',
    foreground: '#FAF5FF',
    accent: '#EC4899'
  },
  {
    id: 'ocean',
    name: 'Ocean',
    subtitle: 'Deep navy & neon aqua',
    background: '#071318',
    surface: '#0E222B',
    foreground: '#ECFEFF',
    accent: '#14B8A6'
  },
  {
    id: 'kitsune',
    name: 'Kitsune',
    subtitle: 'Volcanic dusk & amber gold',
    background: '#120A0D',
    surface: '#28171E',
    foreground: '#FFF5EE',
    accent: '#FF9442'
  }
]

export const STUDIO_FONTS = [
  'Plus Jakarta Sans',
  'Outfit',
  'Inter',
  'Space Grotesk',
  'JetBrains Mono',
  'Cairo'
] as const

export const OBSIDIAN_PALETTE = STUDIO_PALETTES.find((p) => p.id === 'obsidian')!
export const PAPER_PALETTE = STUDIO_PALETTES.find((p) => p.id === 'paper')!

export function getSystemStudioPalette(isDark?: boolean): StudioPalettePreset {
  const prefersDark =
    isDark ??
    (typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches)
  return prefersDark ? OBSIDIAN_PALETTE : PAPER_PALETTE
}

export function isLightStudioPalette(palette: Pick<StudioPalettePreset, 'background'>): boolean {
  const hex = palette.background.replace('#', '')
  if (hex.length !== 6) return false
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  return (r * 299 + g * 587 + b * 114) / 1000 > 128
}

export function findMatchingStudioPalette(
  config?: Partial<CustomThemeConfig> | null
): StudioPalettePreset | undefined {
  if (!config?.background || !config?.accent) return undefined
  const bg = config.background.toUpperCase()
  const acc = config.accent.toUpperCase()
  return STUDIO_PALETTES.find(
    (p) => p.background.toUpperCase() === bg && p.accent.toUpperCase() === acc
  )
}
