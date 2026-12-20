import type { AppIconId } from '@common/config/appIcons'
import crimsonIcon from '../../app/assets/app-icons/crimson.png'
import midnightIcon from '../../app/assets/app-icons/midnight.png'
import indigoIcon from '../../app/assets/app-icons/indigo.png'
import cobaltIcon from '../../app/assets/app-icons/cobalt.png'
import crimsonDarkIcon from '../../app/assets/app-icons/crimson-dark.png'
import midnightDarkIcon from '../../app/assets/app-icons/midnight-dark.png'
import indigoDarkIcon from '../../app/assets/app-icons/indigo-dark.png'
import cobaltDarkIcon from '../../app/assets/app-icons/cobalt-dark.png'

const APP_ICON_ASSETS: Record<AppIconId, string> = {
  crimson: crimsonIcon,
  midnight: midnightIcon,
  indigo: indigoIcon,
  cobalt: cobaltIcon,
  'crimson-dark': crimsonDarkIcon,
  'midnight-dark': midnightDarkIcon,
  'indigo-dark': indigoDarkIcon,
  'cobalt-dark': cobaltDarkIcon
}

export function getAppIconAsset(iconId?: string | null): string {
  if (iconId && iconId in APP_ICON_ASSETS) {
    return APP_ICON_ASSETS[iconId as AppIconId]
  }
  return APP_ICON_ASSETS.crimson
}
