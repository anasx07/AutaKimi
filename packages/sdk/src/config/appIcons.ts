export const APP_ICON_IDS = [
  'crimson',
  'midnight',
  'indigo',
  'cobalt',
  'crimson-dark',
  'midnight-dark',
  'indigo-dark',
  'cobalt-dark'
] as const

export type AppIconId = (typeof APP_ICON_IDS)[number]

export const DEFAULT_APP_ICON_ID: AppIconId = 'crimson'

export interface AppIconVariant {
  id: AppIconId
  label: string
  subtitle: string
  category: 'light' | 'dark'
  bg0: string
  bg1: string
  catColor: string
  band0: string
  band1: string
  /** Android manifest activity-alias class suffix (prefixed with applicationId / package) */
  androidAlias: string
  /** Android drawable/mipmap resource suffix */
  androidResSuffix: string
  /** Flat background fallback hex (used for splash/adaptive fallback) */
  accentHex: string
}

export const APP_ICON_VARIANTS: readonly AppIconVariant[] = [
  {
    id: 'crimson',
    label: 'Crimson Classic',
    subtitle: 'Signature Rose + Obsidian',
    category: 'light',
    bg0: '#f43f5e',
    bg1: '#be123c',
    catColor: '#ffffff',
    band0: '#27272a',
    band1: '#09090b',
    androidAlias: 'com.codixy.autakimi.MainActivityCrimson',
    androidResSuffix: 'crimson',
    accentHex: '#e11d48'
  },
  {
    id: 'midnight',
    label: 'Midnight Slate',
    subtitle: 'Dark Slate + Crimson',
    category: 'light',
    bg0: '#1e293b',
    bg1: '#09090b',
    catColor: '#ffffff',
    band0: '#fb7185',
    band1: '#e11d48',
    androidAlias: 'com.codixy.autakimi.MainActivityMidnight',
    androidResSuffix: 'midnight',
    accentHex: '#0f172a'
  },
  {
    id: 'indigo',
    label: 'Royal Indigo',
    subtitle: 'Deep Indigo + Warm Gold',
    category: 'light',
    bg0: '#312e81',
    bg1: '#0f172a',
    catColor: '#ffffff',
    band0: '#fbbf24',
    band1: '#d97706',
    androidAlias: 'com.codixy.autakimi.MainActivityIndigo',
    androidResSuffix: 'indigo',
    accentHex: '#1e1b4b'
  },
  {
    id: 'cobalt',
    label: 'Electric Cobalt',
    subtitle: 'Cobalt Blue + Coral Red',
    category: 'light',
    bg0: '#38bdf8',
    bg1: '#1d4ed8',
    catColor: '#ffffff',
    band0: '#ff6b6b',
    band1: '#e11d48',
    androidAlias: 'com.codixy.autakimi.MainActivityCobalt',
    androidResSuffix: 'cobalt',
    accentHex: '#1d4ed8'
  },
  {
    id: 'crimson-dark',
    label: 'Crimson Shadow',
    subtitle: 'Dark Cat + White Band',
    category: 'dark',
    bg0: '#f43f5e',
    bg1: '#be123c',
    catColor: '#0f172a',
    band0: '#ffffff',
    band1: '#f1f5f9',
    androidAlias: 'com.codixy.autakimi.MainActivityCrimsonDark',
    androidResSuffix: 'crimson_dark',
    accentHex: '#e11d48'
  },
  {
    id: 'midnight-dark',
    label: 'Silver Shadow',
    subtitle: 'Frost Silver + Dark Cat',
    category: 'dark',
    bg0: '#f8fafc',
    bg1: '#cbd5e1',
    catColor: '#0f172a',
    band0: '#fb7185',
    band1: '#e11d48',
    androidAlias: 'com.codixy.autakimi.MainActivityMidnightDark',
    androidResSuffix: 'midnight_dark',
    accentHex: '#e2e8f0'
  },
  {
    id: 'indigo-dark',
    label: 'Gold Shadow',
    subtitle: 'Soft Lavender + Gold Band',
    category: 'dark',
    bg0: '#e0e7ff',
    bg1: '#a5b4fc',
    catColor: '#0f172a',
    band0: '#f59e0b',
    band1: '#b45309',
    androidAlias: 'com.codixy.autakimi.MainActivityIndigoDark',
    androidResSuffix: 'indigo_dark',
    accentHex: '#c7d2fe'
  },
  {
    id: 'cobalt-dark',
    label: 'Cobalt Shadow',
    subtitle: 'Cobalt Blue + Dark Cat',
    category: 'dark',
    bg0: '#38bdf8',
    bg1: '#1d4ed8',
    catColor: '#0f172a',
    band0: '#ff6b6b',
    band1: '#e11d48',
    androidAlias: 'com.codixy.autakimi.MainActivityCobaltDark',
    androidResSuffix: 'cobalt_dark',
    accentHex: '#1d4ed8'
  }
] as const

export function isValidAppIconId(value: unknown): value is AppIconId {
  return typeof value === 'string' && (APP_ICON_IDS as readonly string[]).includes(value)
}

export function getAppIconVariant(id?: string | null): AppIconVariant {
  return APP_ICON_VARIANTS.find((v) => v.id === id) ?? APP_ICON_VARIANTS[0]
}
