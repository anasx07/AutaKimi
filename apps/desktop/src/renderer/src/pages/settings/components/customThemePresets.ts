export const ACCENT_PRESETS = [
  { hex: '#E11D48', name: 'AutaKimi Crimson' },
  { hex: '#01825B', name: 'Emerald Green' },
  { hex: '#C2785C', name: 'Warm Terracotta' },
  { hex: '#2563EB', name: 'Royal Blue' },
  { hex: '#6366F1', name: 'Vibrant Violet' },
  { hex: '#D946EF', name: 'Electric Magenta' },
  { hex: '#D97706', name: 'Solar Amber' },
  { hex: '#0D9488', name: 'Deep Teal' }
]

export const BACKGROUND_PRESETS = [
  { hex: '#09090B', name: 'Obsidian Black', isDark: true },
  { hex: '#0F172A', name: 'Slate Navy', isDark: true },
  { hex: '#18181B', name: 'Zinc Midnight', isDark: true },
  { hex: '#1A1625', name: 'Deep Royal', isDark: true },
  { hex: '#F2F0ED', name: 'Warm Parchment', isDark: false },
  { hex: '#FFFFFF', name: 'Crisp White', isDark: false }
]

export const FOREGROUND_PRESETS = [
  { hex: '#F8FAFC', name: 'Pure White' },
  { hex: '#E2E8F0', name: 'Slate Light' },
  { hex: '#A1A1AA', name: 'Muted Zinc' },
  { hex: '#181716', name: 'Deep Noir' },
  { hex: '#000000', name: 'Pitch Black' }
]

export const FONT_OPTIONS = [
  { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans (Default)' },
  { value: 'Cairo', label: 'Cairo (Modern & Arabic)' },
  { value: 'Inter', label: 'Inter (Precise & Clean)' },
  { value: 'Outfit', label: 'Outfit (Modern Geometric)' },
  { value: 'Geist', label: 'Geist (Minimalist Developer)' },
  { value: 'Fira Code', label: 'Fira Code (Cyber Monospace)' },
  { value: 'System Default', label: 'System Default' }
]

export const STARTER_THEMES = [
  {
    name: '⛩️ AutaKimi Core',
    config: {
      accent: '#E11D48',
      background: '#09090B',
      foreground: '#F8FAFC',
      font: 'Plus Jakarta Sans'
    }
  },
  {
    name: '🍵 Matcha Moss',
    config: {
      accent: '#01825B',
      background: '#0D1512',
      foreground: '#ECFDF5',
      font: 'Plus Jakarta Sans'
    }
  },
  {
    name: '🌅 Terracotta',
    config: {
      accent: '#C2785C',
      background: '#1C1917',
      foreground: '#FAFAF9',
      font: 'Outfit'
    }
  },
  {
    name: '⚡ Cyberpunk',
    config: {
      accent: '#00F0FF',
      background: '#0A0A12',
      foreground: '#F0FDF4',
      font: 'Fira Code'
    }
  },
  {
    name: '🔮 Dracula',
    config: {
      accent: '#BD93F9',
      background: '#1E1F29',
      foreground: '#F8F8F2',
      font: 'Geist'
    }
  },
  {
    name: '📜 Parchment Light',
    config: {
      accent: '#01825B',
      background: '#F2F0ED',
      foreground: '#181716',
      font: 'Cairo'
    }
  },
  {
    name: '🌌 Midnight Sapphire',
    config: {
      accent: '#38BDF8',
      background: '#0B1120',
      foreground: '#F1F5F9',
      font: 'Inter'
    }
  }
]
