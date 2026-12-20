import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import {
  APP_ICON_IDS,
  APP_ICON_VARIANTS,
  DEFAULT_APP_ICON_ID,
  getAppIconVariant,
  isValidAppIconId
} from '../packages/sdk/src/config/appIcons'

describe('App Icon Variants', () => {
  it('defines 8 unique light and dark variants with crimson as default', () => {
    expect(DEFAULT_APP_ICON_ID).toBe('crimson')
    expect(APP_ICON_VARIANTS).toHaveLength(8)

    const ids = APP_ICON_VARIANTS.map((v) => v.id)
    expect(new Set(ids).size).toBe(8)
    expect(ids).toEqual([...APP_ICON_IDS])

    const aliases = APP_ICON_VARIANTS.map((v) => v.androidAlias)
    expect(new Set(aliases).size).toBe(8)
  })

  it('validates and falls back cleanly', () => {
    expect(isValidAppIconId('crimson')).toBe(true)
    expect(isValidAppIconId('midnight-dark')).toBe(true)
    expect(isValidAppIconId('invalid-icon')).toBe(false)
    expect(isValidAppIconId(null)).toBe(false)

    expect(getAppIconVariant('cobalt-dark').id).toBe('cobalt-dark')
    expect(getAppIconVariant('unknown').id).toBe(DEFAULT_APP_ICON_ID)
  })

  it('has matching desktop, mobile, and Android manifest assets for all 8 variants', () => {
    const manifestPath = path.resolve(
      process.cwd(),
      'apps/mobile/android/app/src/main/AndroidManifest.xml'
    )
    const manifest = fs.readFileSync(manifestPath, 'utf8')

    for (const v of APP_ICON_VARIANTS) {
      const desktopRes = path.resolve(
        process.cwd(),
        `apps/desktop-tauri/resources/app-icons/${v.id}.png`
      )
      const desktopIco = path.resolve(
        process.cwd(),
        `apps/desktop-tauri/resources/app-icons/${v.id}.ico`
      )
      const desktopRenderer = path.resolve(
        process.cwd(),
        `apps/desktop-tauri/src/renderer/src/app/assets/app-icons/${v.id}.png`
      )
      const mobileAsset = path.resolve(process.cwd(), `apps/mobile/assets/app-icons/${v.id}.png`)

      expect(fs.existsSync(desktopRes), `Missing ${desktopRes}`).toBe(true)
      expect(fs.existsSync(desktopIco), `Missing ${desktopIco}`).toBe(true)
      expect(fs.existsSync(desktopRenderer), `Missing ${desktopRenderer}`).toBe(true)
      expect(fs.existsSync(mobileAsset), `Missing ${mobileAsset}`).toBe(true)

      const shortAlias = '.' + v.androidAlias.split('.').pop()
      expect(manifest).toContain(`android:name="${shortAlias}"`)
    }
  })
})
