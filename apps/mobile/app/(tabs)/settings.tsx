import { useState, useEffect, useCallback, useMemo } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  Image,
} from "react-native";
import { Typography, Button, Card } from "@mobile/native/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { DataService } from "@renderer/shared/api";
import { getAllReleaseNotesForPlatform } from "@common/config/releaseNotes";
import { APP_ICON_VARIANTS, DEFAULT_APP_ICON_ID } from "@common/config/appIcons";
import {
  applyNativeAppIcon,
  getMobileAppIconAsset,
} from "../../src/mobile/appIcon.native";
import { WhatsNewModal } from "../../src/components/WhatsNewModal";
import {
  checkMobileReleaseUpdate,
  type MobileReleaseCheckResult,
} from "../../src/mobile/updater.native";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import {
  Smartphone,
  BookOpen,
  Eye,
  Download,
  Database,
  Info,
  Trash2,
  Sun,
  Moon,
  Monitor,
  ChevronRight,
  Check,
  Upload,
  BarChart3,
  Globe,
  Package,
  Share2,
  RefreshCw,
  Sparkles,
} from "lucide-react-native";

type SettingsMap = Record<string, string>;

export default function SettingsTab() {
  const [settings, setSettings] = useState<SettingsMap>({});
  const [loading, setLoading] = useState(true);
  const [clearing, setClearing] = useState(false);
  const [backupLoading, setBackupLoading] = useState(false);
  const [whatsNewVisible, setWhatsNewVisible] = useState(false);
  const mobileNotes = useMemo(() => getAllReleaseNotesForPlatform("mobile"), []);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<MobileReleaseCheckResult | null>(
    null,
  );
  const { colorScheme, setColorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const switchTrackFalse = isDark ? "#27272a" : "#d4d4d8";
  const switchThumbOff = isDark ? "#71717a" : "#ffffff";

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const info = await checkMobileReleaseUpdate();
      setUpdateInfo(info);
      if (info.updateAvailable) {
        Alert.alert(
          `Update Available (v${info.latestVersion})`,
          `A new version of AutaKimi Mobile is available (current: v${info.currentVersion}).`,
          [
            { text: "Later", style: "cancel" },
            {
              text: info.apkDownloadUrl ? "Download APK" : "View Release",
              onPress: () =>
                DataService.openExternal(
                  info.apkDownloadUrl || info.releaseUrl,
                ),
            },
          ],
        );
      } else {
        Alert.alert(
          "Up to Date",
          `AutaKimi Mobile v${info.currentVersion} is the latest release.`,
        );
      }
    } catch (e: any) {
      Alert.alert(
        "Update Check Failed",
        e?.message || "Could not reach GitHub releases.",
      );
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleExportBackup = async () => {
    setBackupLoading(true);
    try {
      const res = await DataService.backup.export();
      if (res && (res as any).success) {
        const counts = (res as any).counts;
        Alert.alert(
          "Backup Exported",
          `Successfully exported:\n- ${counts?.library || 0} Library items\n- ${counts?.readingProgress || 0} Progress records\n- ${counts?.readingHistory || 0} History entries\n- ${counts?.sourceRepositories || 0} Repositories\n- ${counts?.trackers || 0} Trackers`,
        );
      } else if (res && !(res as any).canceled) {
        Alert.alert(
          "Export Failed",
          (res as any).error || "Unknown error during export",
        );
      }
    } catch (e: any) {
      Alert.alert("Export Error", e.message || "Failed to export backup");
    } finally {
      setBackupLoading(false);
    }
  };

  const handleImportBackup = () => {
    Alert.alert(
      "Restore Backup",
      "Restoring a backup will merge items into your library, progress, history, and source repositories. Continue?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Select File",
          onPress: async () => {
            setBackupLoading(true);
            try {
              const res = await DataService.backup.import();
              if (res && (res as any).success) {
                const counts = (res as any).counts;
                Alert.alert(
                  "Backup Restored",
                  `Successfully restored:\n- ${counts?.library || 0} Library items\n- ${counts?.readingProgress || 0} Progress records\n- ${counts?.readingHistory || 0} History entries\n- ${counts?.sourceRepositories || 0} Repositories\n- ${counts?.trackers || 0} Trackers`,
                );
              } else if (res && !(res as any).canceled) {
                Alert.alert(
                  "Restore Failed",
                  (res as any).error || "Unknown error during restore",
                );
              }
            } catch (e: any) {
              Alert.alert(
                "Restore Error",
                e.message || "Failed to restore backup",
              );
            } finally {
              setBackupLoading(false);
            }
          },
        },
      ],
    );
  };

  useEffect(() => {
    DataService.db
      .getSettings()
      .then((s: SettingsMap) => {
        setSettings(s || {});
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const set = useCallback(
    (key: string, value: string) => {
      setSettings((prev) => ({ ...prev, [key]: value }));
      DataService.db.setSetting(key, value).catch(() => {});
      if (key === "theme") {
        setColorScheme(value as any);
      }
    },
    [setColorScheme],
  );

  const boolVal = (key: string): boolean => settings[key] === "true";

  const strVal = (key: string, fallback: string): string =>
    settings[key] || fallback;

  const clearCache = () => {
    Alert.alert(
      "Clear Cache",
      "This will clear cached manga metadata and images. Your downloads will not be affected.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear",
          style: "destructive",
          onPress: async () => {
            setClearing(true);
            try {
              await DataService.clearCache();
              Alert.alert("Done", "Cache cleared successfully.");
            } catch (e: any) {
              Alert.alert("Error", e.message || "Failed to clear cache");
            } finally {
              setClearing(false);
            }
          },
        },
      ],
    );
  };

  type Option<T = string> = { label: string; value: T; icon?: React.ReactNode };

  const OptionPicker = ({
    label,
    options,
    currentValue,
    onSelect,
  }: {
    label: string;
    options: Option[];
    currentValue: string;
    onSelect: (v: string) => void;
  }) => {
    const [showOptions, setShowOptions] = useState(false);
    if (!showOptions) {
      const cur = options.find((o) => o.value === currentValue);
      return (
        <TouchableOpacity
          className="flex-row items-center justify-between px-4 py-4"
          onPress={() => setShowOptions(true)}
        >
          <Typography className="font-medium mr-3">{label}</Typography>
          <View className="flex-row items-center gap-2 shrink">
            {cur?.icon}
            <Typography className="text-muted-foreground text-xs" numberOfLines={1}>
              {cur?.label || currentValue}
            </Typography>
            <ChevronRight size={16} color="#94a3b8" />
          </View>
        </TouchableOpacity>
      );
    }
    return (
      <View className="px-4 py-2">
        <Typography className="text-xs text-muted-foreground mb-2">
          {label}
        </Typography>
        {options.map((opt, i) => (
          <TouchableOpacity
            key={opt.value}
            className={`flex-row items-center px-3 py-3 rounded-lg ${currentValue === opt.value ? "bg-primary/20" : ""}`}
            onPress={() => {
              onSelect(opt.value);
              setShowOptions(false);
            }}
          >
            {opt.icon && <View className="mr-3">{opt.icon}</View>}
            <Typography
              className={
                currentValue === opt.value
                  ? "text-primary font-medium flex-1"
                  : "flex-1"
              }
            >
              {opt.label}
            </Typography>
            {currentValue === opt.value && <Check size={16} color="#e11d48" />}
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
        <View className="px-4 py-3 border-b border-border">
          <Typography variant="h1">Settings</Typography>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top"]}>
      <View className="px-4 py-3 border-b border-border">
        <Typography variant="h1">Settings</Typography>
        <Typography variant="muted">Manage your preferences</Typography>
      </View>

      <ScrollView className="flex-1">
        {/* Sources & Sync */}
        <View className="mt-6 px-4">
          <View className="flex-row items-center mb-2 px-2">
            <Globe size={16} color="#71717a" />
            <Typography className="ml-2 font-semibold text-muted-foreground uppercase text-xs tracking-wide">
              Sources &amp; Sync
            </Typography>
          </View>
          <Card className="overflow-hidden">
            <TouchableOpacity
              className="flex-row items-center justify-between px-4 py-4"
              onPress={() => router.push("/extensions" as any)}
            >
              <View className="flex-row items-center flex-1">
                <Package size={18} color="#e11d48" />
                <View className="ml-3 flex-1">
                  <Typography className="font-medium">Extensions</Typography>
                  <Typography className="text-xs text-muted-foreground">
                    Install, pin, and update scrapers
                  </Typography>
                </View>
              </View>
              <ChevronRight size={16} color="#94a3b8" />
            </TouchableOpacity>

            <View className="border-t border-border/50" />

            <TouchableOpacity
              className="flex-row items-center justify-between px-4 py-4"
              onPress={() => router.push("/repositories" as any)}
            >
              <View className="flex-row items-center flex-1">
                <Globe size={18} color="#10b981" />
                <View className="ml-3 flex-1">
                  <Typography className="font-medium">
                    Content Repositories
                  </Typography>
                  <Typography className="text-xs text-muted-foreground">
                    Manage manifest.json &amp; Keiyoushi repos
                  </Typography>
                </View>
              </View>
              <ChevronRight size={16} color="#94a3b8" />
            </TouchableOpacity>

            <View className="border-t border-border/50" />

            <TouchableOpacity
              className="flex-row items-center justify-between px-4 py-4"
              onPress={() => router.push("/sync" as any)}
            >
              <View className="flex-row items-center flex-1">
                <Share2 size={18} color="#3b82f6" />
                <View className="ml-3 flex-1">
                  <Typography className="font-medium">
                    Sync with Desktop
                  </Typography>
                  <Typography className="text-xs text-muted-foreground">
                    Pair via QR code or local Wi-Fi
                  </Typography>
                </View>
              </View>
              <ChevronRight size={16} color="#94a3b8" />
            </TouchableOpacity>
          </Card>
        </View>

        {/* Reader */}
        <View className="mt-6 px-4">
          <View className="flex-row items-center mb-2 px-2">
            <BookOpen size={16} color="#71717a" />
            <Typography className="ml-2 font-semibold text-muted-foreground uppercase text-xs tracking-wide">
              Reader
            </Typography>
          </View>
          <Card className="overflow-hidden">
            <OptionPicker
              label="Default Chapter & Episode Sort"
              currentValue={strVal("default_chapter_sort", "asc")}
              options={[
                { label: "Oldest First (1 → Latest)", value: "asc" },
                { label: "Newest First (Latest → 1)", value: "desc" },
              ]}
              onSelect={(v) => set("default_chapter_sort", v)}
            />
            <View className="border-t border-border/50" />
            <OptionPicker
              label="Reading Direction"
              currentValue={strVal("reading_mode_v2", "continuous-vertical")}
              options={[
                { label: "Continuous Vertical", value: "continuous-vertical" },
                { label: "Right to Left", value: "rtl" },
                { label: "Left to Right", value: "ltr" },
                { label: "Vertical Scroll", value: "vertical" },
                { label: "Webtoon", value: "webtoon" },
              ]}
              onSelect={(v) => set("reading_mode_v2", v)}
            />
            <View className="border-t border-border/50" />
            <View className="flex-row items-center justify-between px-4 py-4">
              <Typography>Auto-mark as Read</Typography>
              <Switch
                value={boolVal("auto_mark_read")}
                onValueChange={(v) =>
                  set("auto_mark_read", v ? "true" : "false")
                }
                trackColor={{ false: switchTrackFalse, true: "#e11d4880" }}
                thumbColor={boolVal("auto_mark_read") ? "#e11d48" : switchThumbOff}
              />
            </View>
            <View className="border-t border-border/50" />
            <OptionPicker
              label="Reader Theme"
              currentValue={strVal("reader_theme", "dark")}
              options={[
                {
                  label: "Match App",
                  value: "match-app",
                  icon: <Smartphone size={16} color="#71717a" />,
                },
                {
                  label: "Light",
                  value: "light",
                  icon: <Sun size={16} color="#f59e0b" />,
                },
                {
                  label: "Dark",
                  value: "dark",
                  icon: <Moon size={16} color="#e11d48" />,
                },
              ]}
              onSelect={(v) => set("reader_theme", v)}
            />
            <View className="border-t border-border/50" />
            <View className="flex-row items-center justify-between px-4 py-4">
              <View>
                <Typography>Preload Pages</Typography>
                <Typography className="text-xs text-muted-foreground">
                  {strVal("preload_pages", "3")} pages ahead
                </Typography>
              </View>
              <View className="flex-row items-center gap-2">
                {[1, 3, 5].map((n) => (
                  <TouchableOpacity
                    key={n}
                    className={`w-8 h-8 rounded-lg items-center justify-center ${strVal("preload_pages", "3") === String(n) ? "bg-primary" : "bg-card border border-border"}`}
                    onPress={() => set("preload_pages", String(n))}
                  >
                    <Typography
                      className={
                        strVal("preload_pages", "3") === String(n)
                          ? "text-white text-xs"
                          : "text-xs"
                      }
                    >
                      {n}
                    </Typography>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </Card>
        </View>

        {/* Display */}
        <View className="mt-6 px-4">
          <View className="flex-row items-center mb-2 px-2">
            <Eye size={16} color="#71717a" />
            <Typography className="ml-2 font-semibold text-muted-foreground uppercase text-xs tracking-wide">
              Display
            </Typography>
          </View>
          <Card className="overflow-hidden">
            <OptionPicker
              label="Theme"
              currentValue={strVal("theme", "system")}
              options={[
                {
                  label: "System",
                  value: "system",
                  icon: <Monitor size={16} color="#71717a" />,
                },
                {
                  label: "Light",
                  value: "light",
                  icon: <Sun size={16} color="#f59e0b" />,
                },
                {
                  label: "Dark",
                  value: "dark",
                  icon: <Moon size={16} color="#e11d48" />,
                },
              ]}
              onSelect={(v) => set("theme", v)}
            />
            <View className="border-t border-border/50" />
            <OptionPicker
              label="Default View"
              currentValue={strVal("displayMode", "grid")}
              options={[
                { label: "Grid", value: "grid" },
                { label: "List", value: "list" },
              ]}
              onSelect={(v) => set("displayMode", v)}
            />
            <View className="border-t border-border/50" />
            <View className="flex-row items-center justify-between px-4 py-4">
              <View>
                <Typography>Show NSFW Content</Typography>
                <Typography className="text-xs text-muted-foreground">
                  Display mature content in browse results
                </Typography>
              </View>
              <Switch
                value={boolVal("showNsfw")}
                onValueChange={(v) => set("showNsfw", v ? "true" : "false")}
                trackColor={{ false: switchTrackFalse, true: "#e11d4880" }}
                thumbColor={boolVal("showNsfw") ? "#e11d48" : switchThumbOff}
              />
            </View>
            <View className="border-t border-border/50" />
            <View className="px-4 py-4">
              <View className="mb-3">
                <Typography className="font-medium">App Icon</Typography>
                <Typography className="text-xs text-muted-foreground">
                  Choose a Shinobi Neko launcher icon (Android updates home screen in a moment)
                </Typography>
              </View>
              <View className="flex-row flex-wrap justify-between gap-y-2.5">
                {APP_ICON_VARIANTS.map((variant) => {
                  const activeIcon = strVal("app_icon", DEFAULT_APP_ICON_ID);
                  const selected = activeIcon === variant.id;
                  return (
                    <TouchableOpacity
                      key={variant.id}
                      activeOpacity={0.8}
                      onPress={() => {
                        set("app_icon", variant.id);
                        applyNativeAppIcon(variant.id);
                      }}
                      className={`w-[23.5%] items-center rounded-xl py-2.5 px-1 border ${
                        selected
                          ? "border-primary bg-primary/10"
                          : "border-border/60 bg-background/40"
                      }`}
                    >
                      <View className="relative mb-1.5">
                        <Image
                          source={getMobileAppIconAsset(variant.id)}
                          style={{ width: 42, height: 42, borderRadius: 21 }}
                        />
                        {selected && (
                          <View
                            className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-primary items-center justify-center"
                          >
                            <Check size={10} color="#ffffff" />
                          </View>
                        )}
                      </View>
                      <Typography
                        className={`text-[10px] text-center font-semibold ${
                          selected ? "text-primary" : "text-foreground"
                        }`}
                        numberOfLines={1}
                      >
                        {variant.label}
                      </Typography>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </Card>
        </View>

        {/* Downloads */}
        <View className="mt-6 px-4">
          <View className="flex-row items-center mb-2 px-2">
            <Download size={16} color="#71717a" />
            <Typography className="ml-2 font-semibold text-muted-foreground uppercase text-xs tracking-wide">
              Downloads
            </Typography>
          </View>
          <Card className="overflow-hidden">
            <View className="flex-row items-center justify-between px-4 py-4">
              <View>
                <Typography>Concurrent Downloads</Typography>
                <Typography className="text-xs text-muted-foreground">
                  {strVal("download_concurrency", "3")} at a time
                </Typography>
              </View>
              <View className="flex-row items-center gap-2">
                {[1, 3, 5].map((n) => (
                  <TouchableOpacity
                    key={n}
                    className={`w-8 h-8 rounded-lg items-center justify-center ${strVal("download_concurrency", "3") === String(n) ? "bg-primary" : "bg-card border border-border"}`}
                    onPress={() => set("download_concurrency", String(n))}
                  >
                    <Typography
                      className={
                        strVal("download_concurrency", "3") === String(n)
                          ? "text-white text-xs"
                          : "text-xs"
                      }
                    >
                      {n}
                    </Typography>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
            <View className="border-t border-border/50" />
            <View className="flex-row items-center justify-between px-4 py-4">
              <View className="flex-1 mr-3">
                <Typography>Smart Downloads (Netflix-Style)</Typography>
                <Typography className="text-xs text-muted-foreground">
                  Auto-download next 3 chapters when reading &amp; delete
                  finished ones
                </Typography>
              </View>
              <Switch
                value={boolVal("smart_downloads_enabled")}
                onValueChange={(v) =>
                  set("smart_downloads_enabled", v ? "true" : "false")
                }
                trackColor={{ false: switchTrackFalse, true: "#e11d4880" }}
                thumbColor={
                  boolVal("smart_downloads_enabled") ? "#e11d48" : switchThumbOff
                }
              />
            </View>
            <View className="border-t border-border/50" />
            <View className="flex-row items-center justify-between px-4 py-4">
              <View>
                <Typography>Auto-next Episode</Typography>
                <Typography className="text-xs text-muted-foreground">
                  Automatically play next anime episode
                </Typography>
              </View>
              <Switch
                value={boolVal("autoNextAnime")}
                onValueChange={(v) =>
                  set("autoNextAnime", v ? "true" : "false")
                }
                trackColor={{ false: switchTrackFalse, true: "#e11d4880" }}
                thumbColor={boolVal("autoNextAnime") ? "#e11d48" : switchThumbOff}
              />
            </View>
          </Card>
        </View>

        {/* Data */}
        <View className="mt-6 px-4">
          <View className="flex-row items-center mb-2 px-2">
            <Database size={16} color="#71717a" />
            <Typography className="ml-2 font-semibold text-muted-foreground uppercase text-xs tracking-wide">
              Data & Backup
            </Typography>
          </View>
          <Card className="overflow-hidden">
            <TouchableOpacity
              className="flex-row items-center justify-between px-4 py-4"
              onPress={() => router.push("/stats" as any)}
            >
              <View className="flex-row items-center">
                <BarChart3 size={18} color="#e11d48" />
                <View className="ml-3">
                  <Typography className="font-medium">
                    Local Wrapped &amp; Stats
                  </Typography>
                  <Typography className="text-xs text-muted-foreground">
                    Weekly hours, streak, top genres — 100% private
                  </Typography>
                </View>
              </View>
              <ChevronRight size={16} color="#94a3b8" />
            </TouchableOpacity>

            <View className="border-t border-border/50" />

            <TouchableOpacity
              className="flex-row items-center justify-between px-4 py-4"
              onPress={handleExportBackup}
              disabled={backupLoading}
            >
              <View className="flex-row items-center">
                <Upload size={18} color="#e11d48" />
                <View className="ml-3">
                  <Typography className="font-medium">
                    {backupLoading
                      ? "Exporting..."
                      : "Export Backup (.json.gz)"}
                  </Typography>
                  <Typography className="text-xs text-muted-foreground">
                    Save library, progress, history, and trackers
                  </Typography>
                </View>
              </View>
              <ChevronRight size={16} color="#94a3b8" />
            </TouchableOpacity>

            <View className="border-t border-border/50" />

            <TouchableOpacity
              className="flex-row items-center justify-between px-4 py-4"
              onPress={handleImportBackup}
              disabled={backupLoading}
            >
              <View className="flex-row items-center">
                <Download size={18} color="#10b981" />
                <View className="ml-3">
                  <Typography className="font-medium">
                    {backupLoading
                      ? "Restoring..."
                      : "Restore Backup (.json.gz)"}
                  </Typography>
                  <Typography className="text-xs text-muted-foreground">
                    Import backup file from Desktop or Mobile
                  </Typography>
                </View>
              </View>
              <ChevronRight size={16} color="#94a3b8" />
            </TouchableOpacity>

            <View className="border-t border-border/50" />

            <TouchableOpacity
              className="flex-row items-center justify-between px-4 py-4"
              onPress={clearCache}
              disabled={clearing}
            >
              <View className="flex-row items-center">
                <Trash2 size={18} color="#ef4444" />
                <Typography className="ml-3 text-destructive font-medium">
                  {clearing ? "Clearing..." : "Clear Cache"}
                </Typography>
              </View>
              <ChevronRight size={16} color="#94a3b8" />
            </TouchableOpacity>
          </Card>
        </View>

        {/* About */}
        <View className="mt-6 px-4 mb-8">
          <View className="flex-row items-center mb-2 px-2">
            <Info size={16} color="#71717a" />
            <Typography className="ml-2 font-semibold text-muted-foreground uppercase text-xs tracking-wide">
              About
            </Typography>
          </View>
          <Card className="overflow-hidden">
            <TouchableOpacity
              onPress={() => router.push("/about" as any)}
              className="px-4 py-4 active:bg-secondary"
            >
              <View className="flex-row justify-between mb-2">
                <Typography className="text-muted-foreground">
                  Version
                </Typography>
                <Typography>{DataService.version}</Typography>
              </View>
              <View className="flex-row justify-between mb-2">
                <Typography className="text-muted-foreground">
                  Platform
                </Typography>
                <Typography>Android (Expo Native)</Typography>
              </View>
              <View className="flex-row justify-between">
                <Typography className="text-muted-foreground">
                  Database
                </Typography>
                <Typography>SQLite (expo-sqlite)</Typography>
              </View>
            </TouchableOpacity>
            <View className="border-t border-border/50" />
            <TouchableOpacity
              onPress={() => setWhatsNewVisible(true)}
              className="flex-row items-center justify-between px-4 py-4 active:bg-secondary"
            >
              <View className="flex-row items-center flex-1 mr-2">
                <Sparkles size={18} color="#e11d48" />
                <View className="ml-3 flex-1">
                  <Typography className="font-medium">
                    What&apos;s New
                  </Typography>
                  <Typography className="text-xs text-muted-foreground">
                    View recent Mobile release highlights
                  </Typography>
                </View>
              </View>
              <ChevronRight size={16} color="#94a3b8" />
            </TouchableOpacity>
            <View className="border-t border-border/50" />
            <TouchableOpacity
              onPress={handleCheckUpdate}
              disabled={checkingUpdate}
              className="flex-row items-center justify-between px-4 py-4 active:bg-secondary"
            >
              <View className="flex-row items-center flex-1 mr-2">
                <RefreshCw size={18} color="#e11d48" />
                <View className="ml-3 flex-1">
                  <Typography className="font-medium">
                    {checkingUpdate
                      ? "Checking for Updates..."
                      : "Check for App Updates"}
                  </Typography>
                  <Typography className="text-xs text-muted-foreground">
                    {updateInfo
                      ? updateInfo.updateAvailable
                        ? `v${updateInfo.latestVersion} available on GitHub`
                        : `Up to date (v${updateInfo.currentVersion})`
                      : "Download latest Android APK from GitHub Releases"}
                  </Typography>
                </View>
              </View>
              <ChevronRight size={16} color="#94a3b8" />
            </TouchableOpacity>
          </Card>
        </View>
      </ScrollView>

      <WhatsNewModal
        visible={whatsNewVisible}
        onClose={() => setWhatsNewVisible(false)}
        notes={mobileNotes}
        currentVersion={DataService.version}
        mode="history"
      />
    </SafeAreaView>
  );
}
