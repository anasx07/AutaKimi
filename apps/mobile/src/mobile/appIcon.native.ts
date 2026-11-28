import { NativeModules, Platform } from "react-native";
import type { ImageSourcePropType } from "react-native";
import {
  DEFAULT_APP_ICON_ID,
  isValidAppIconId,
  type AppIconId,
} from "@common/config/appIcons";

const APP_ICON_ASSETS: Record<AppIconId, ImageSourcePropType> = {
  crimson: require("../../assets/app-icons/crimson.png"),
  midnight: require("../../assets/app-icons/midnight.png"),
  indigo: require("../../assets/app-icons/indigo.png"),
  cobalt: require("../../assets/app-icons/cobalt.png"),
  "crimson-dark": require("../../assets/app-icons/crimson-dark.png"),
  "midnight-dark": require("../../assets/app-icons/midnight-dark.png"),
  "indigo-dark": require("../../assets/app-icons/indigo-dark.png"),
  "cobalt-dark": require("../../assets/app-icons/cobalt-dark.png"),
};

interface NativeAppIconModule {
  getActiveIcon?: () => Promise<string>;
  setIcon?: (iconId: string) => Promise<string>;
}

const nativeAppIcon: NativeAppIconModule | undefined =
  Platform.OS === "android" ? NativeModules.AppIconModule : undefined;

export function getMobileAppIconAsset(
  iconId?: string | null,
): ImageSourcePropType {
  if (iconId && iconId in APP_ICON_ASSETS) {
    return APP_ICON_ASSETS[iconId as AppIconId];
  }
  return APP_ICON_ASSETS[DEFAULT_APP_ICON_ID];
}

export async function getActiveNativeAppIcon(): Promise<AppIconId> {
  if (Platform.OS !== "android" || !nativeAppIcon?.getActiveIcon) {
    return DEFAULT_APP_ICON_ID;
  }
  try {
    const active = await nativeAppIcon.getActiveIcon();
    return isValidAppIconId(active) ? active : DEFAULT_APP_ICON_ID;
  } catch {
    return DEFAULT_APP_ICON_ID;
  }
}

export async function applyNativeAppIcon(
  iconId?: string | null,
): Promise<AppIconId> {
  const safeId: AppIconId = isValidAppIconId(iconId)
    ? iconId
    : DEFAULT_APP_ICON_ID;
  if (Platform.OS !== "android" || !nativeAppIcon?.setIcon) {
    return safeId;
  }
  try {
    await nativeAppIcon.setIcon(safeId);
  } catch (err) {
    console.warn("[AppIcon] Failed to switch Android launcher icon:", err);
  }
  return safeId;
}
