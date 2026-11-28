import { Stack, router } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { MobileApi } from '../src/mobile/api.native';
import { View, ActivityIndicator } from 'react-native';
import { cssInterop } from 'nativewind';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { DataService } from '@renderer/shared/api';
import {
  getWhatsNewNotes,
  getAllReleaseNotesForPlatform,
  type PlatformReleaseNotes,
} from '@common/config/releaseNotes';
import {
  DISMISSED_ANNOUNCEMENTS_SETTING_KEY,
  appendDismissedAnnouncementId,
  fetchRemoteAnnouncements,
  parseDismissedAnnouncementIds,
  resolvePendingAnnouncement,
  type AnnouncementActionRoute,
  type ResolvedAnnouncement,
} from '@common/config/announcements';
import { syncClient } from '../src/mobile/sync-client.native';
import { useAppTheme } from '../src/mobile/theme';
import { WhatsNewModal } from '../src/components/WhatsNewModal';
import { AnnouncementModal } from '../src/components/AnnouncementModal';
import '../global.css';

cssInterop(Image, { className: 'style' });
cssInterop(LinearGradient, { className: 'style' });

const queryClient = new QueryClient();

export default function RootLayout() {
  const [initialized, setInitialized] = useState(false);
  const [whatsNewVisible, setWhatsNewVisible] = useState(false);
  const [whatsNewNotes, setWhatsNewNotes] = useState<PlatformReleaseNotes[]>([]);
  const [whatsNewMode, setWhatsNewMode] = useState<'update' | 'history'>('update');
  const [whatsNewHasMore, setWhatsNewHasMore] = useState(false);
  const [announcement, setAnnouncement] = useState<ResolvedAnnouncement | null>(null);
  const [announcementVisible, setAnnouncementVisible] = useState(false);
  const dismissedAnnouncementsRef = useRef<string | null>(null);
  const { isDark, setColorScheme, themeVars, themeClassName, palette } = useAppTheme();

  useEffect(() => {
    // Register MobileApi as the platform bridge so shared DataService
    // (used by hooks like useInfiniteLibraryItems) works via window.api
    ;(window as any).api = MobileApi

    // Initialize Database and Services
    MobileApi.init().then(async () => {
      let whatsNewShowing = false;
      let dismissedRaw: string | null = null;
      const currentVersion = DataService.version;

      try {
        const settings = await DataService.db.getSettings();
        const theme = settings?.theme;
        if (theme === 'light' || theme === 'dark' || theme === 'system') {
          setColorScheme(theme);
        } else {
          setColorScheme('system');
        }
        dismissedRaw =
          typeof settings?.[DISMISSED_ANNOUNCEMENTS_SETTING_KEY] === 'string'
            ? settings[DISMISSED_ANNOUNCEMENTS_SETTING_KEY]
            : null;
        dismissedAnnouncementsRef.current = dismissedRaw;

        const lastSeenVersion =
          typeof settings?.last_seen_version === 'string'
            ? settings.last_seen_version
            : null;
        const [libSample, histSample] = await Promise.all([
          DataService.db.getLibrary({ limit: 1 }).catch(() => []),
          DataService.db.getHistory({ limit: 1 }).catch(() => []),
        ]);
        const hasExistingUserData =
          (Array.isArray(libSample) && libSample.length > 0) ||
          (Array.isArray(histSample) && histSample.length > 0);

        const resolution = getWhatsNewNotes({
          platform: 'mobile',
          currentVersion,
          lastSeenVersion,
          hasExistingUserData,
        });

        if (
          resolution.nextSeenVersion &&
          resolution.nextSeenVersion !== lastSeenVersion
        ) {
          await DataService.db
            .setSetting('last_seen_version', resolution.nextSeenVersion)
            .catch(() => {});
        }

        if (resolution.shouldShow && resolution.notes.length > 0) {
          whatsNewShowing = true;
          setWhatsNewNotes(resolution.notes);
          setWhatsNewHasMore(resolution.hasMoreHistory);
          setWhatsNewMode('update');
          setWhatsNewVisible(true);
        }
      } catch (e) {
        console.error('Failed to initialize theme or release notes:', e);
      }
      setInitialized(true);

      // Trigger silent background sync on launch
      syncClient.autoSyncBackground();

      // Defer announcements to the next launch if What's New is shown
      if (!whatsNewShowing) {
        fetchRemoteAnnouncements()
          .then((list) => {
            const resolved = resolvePendingAnnouncement({
              announcements: list,
              dismissedIds: parseDismissedAnnouncementIds(dismissedRaw),
              platform: 'mobile',
              currentVersion,
            });
            if (resolved) {
              setAnnouncement(resolved);
              setAnnouncementVisible(true);
            }
          })
          .catch(() => {});
      }
    });
  }, [setColorScheme]);

  const handleDismissAnnouncement = () => {
    setAnnouncementVisible(false);
    if (!announcement) return;
    const nextValue = appendDismissedAnnouncementId(
      dismissedAnnouncementsRef.current,
      announcement.id,
    );
    dismissedAnnouncementsRef.current = nextValue;
    DataService.db
      .setSetting(DISMISSED_ANNOUNCEMENTS_SETTING_KEY, nextValue)
      .catch(() => {});
  };

  const handleAnnouncementNavigate = (route: AnnouncementActionRoute) => {
    const routeMap: Record<AnnouncementActionRoute, string> = {
      settings: '/(tabs)/settings',
      about: '/about',
      extensions: '/extensions',
      repositories: '/repositories',
    };
    router.push((routeMap[route] || '/(tabs)/settings') as any);
  };

  if (!initialized) {
    return (
      <View
        className={`${themeClassName} flex-1 items-center justify-center bg-background`}
        style={[{ flex: 1, backgroundColor: palette.background }, themeVars]}
      >
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ActivityIndicator size="large" color="#e11d48" />
      </View>
    );
  }

  return (
    <View
      className={`${themeClassName} flex-1 bg-background`}
      style={[{ flex: 1, backgroundColor: palette.background }, themeVars]}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <QueryClientProvider client={queryClient}>
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: palette.background },
          }}
        >
          <Stack.Screen name="(tabs)" />
        </Stack>
        <WhatsNewModal
          visible={whatsNewVisible}
          onClose={() => setWhatsNewVisible(false)}
          notes={whatsNewNotes}
          currentVersion={DataService.version}
          mode={whatsNewMode}
          hasMoreHistory={whatsNewHasMore}
          onViewAllHistory={() => {
            setWhatsNewNotes(getAllReleaseNotesForPlatform('mobile'));
            setWhatsNewMode('history');
            setWhatsNewHasMore(false);
          }}
        />
        <AnnouncementModal
          visible={announcementVisible}
          announcement={announcement}
          onDismiss={handleDismissAnnouncement}
          onNavigate={handleAnnouncementNavigate}
        />
      </QueryClientProvider>
    </View>
  );
}
