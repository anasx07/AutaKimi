import { app, nativeImage, type NativeImage } from 'electron'
import fs from 'fs'
import { join } from 'path'
import { DEFAULT_APP_ICON_ID, isValidAppIconId, type AppIconId } from '@common/config/appIcons'
import defaultIconAsset from '../../../resources/icon.png?asset'

export function resolveDesktopAppIconPath(iconId?: string | null): string {
  const safeId: AppIconId = isValidAppIconId(iconId) ? iconId : DEFAULT_APP_ICON_ID
  const extensions = process.platform === 'win32' ? ['ico', 'png'] : ['png']
  const baseDirs = [
    join(app.getAppPath(), 'resources', 'app-icons'),
    join(process.resourcesPath || '', 'app.asar.unpacked', 'resources', 'app-icons'),
    join(__dirname, '../../resources/app-icons')
  ]
  for (const ext of extensions) {
    for (const dir of baseDirs) {
      const candidate = join(dir, `${safeId}.${ext}`)
      try {
        if (dir && fs.existsSync(candidate)) {
          return candidate
        }
      } catch {
        /* ignore */
      }
    }
  }
  return defaultIconAsset
}

export function resolveDesktopAppIconImage(iconId?: string | null): NativeImage {
  const iconPath = resolveDesktopAppIconPath(iconId)
  const img = nativeImage.createFromPath(iconPath)
  if (!img.isEmpty()) return img
  return nativeImage.createFromPath(defaultIconAsset)
}
