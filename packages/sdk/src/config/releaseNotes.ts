export type ReleasePlatform = 'desktop' | 'mobile'

export type ReleaseNoteKind = 'feature' | 'improvement' | 'fix'

export interface ReleaseNoteItem {
  kind: ReleaseNoteKind
  title: string
  description: string
}

export interface ReleaseNoteEntry {
  version: string
  date: string
  summary?: string
  bannerUrl?: string
  shared?: ReleaseNoteItem[]
  desktop?: ReleaseNoteItem[]
  mobile?: ReleaseNoteItem[]
}

export interface PlatformReleaseNotes {
  version: string
  date: string
  summary?: string
  bannerUrl?: string
  items: ReleaseNoteItem[]
}

export interface WhatsNewResolution {
  shouldShow: boolean
  notes: PlatformReleaseNotes[]
  hasMoreHistory: boolean
  nextSeenVersion: string
}

export interface ResolveWhatsNewOptions {
  platform: ReleasePlatform
  currentVersion: string
  lastSeenVersion?: string | null
  hasExistingUserData?: boolean
  releaseNotes?: readonly ReleaseNoteEntry[]
  maxVersions?: number
}

/**
 * Curated per-release changelog entries ordered newest-first.
 *
 * IMPORTANT RELEASE RULE (see GEMINI.md):
 * Before every release vX.Y.Z, inspect `git log <last-tag>..HEAD` and add a
 * matching `vX.Y.Z` entry here with strictly platform-scoped `desktop`, `mobile`,
 * and `shared` items. If `currentVersion` has no matching entry here, the
 * automatic post-update "What's New" popup intentionally stays silent rather than
 * showing stale notes from an older release.
 */
export const RELEASE_NOTES: readonly ReleaseNoteEntry[] = [
  {
    version: '3.0.1',
    date: '2027-01-02',
    summary:
      'Stable v3.0.1 Desktop release featuring non-blocking circular wave theme transitions, a complete Framer Motion micro-interaction suite, mouse side-button navigation, and CI/Pages hardening.',
    bannerUrl: 'https://anasx07.github.io/AutaKimi/images/winter-v3-banner.jpg',
    shared: [],
    desktop: [
      {
        kind: 'feature',
        title: 'Non-Blocking Circular Wave Theme Transition',
        description:
          'Switching themes (Dark/Light, color palettes, Studio presets, and System Sync) now expands a smooth feathered radial wave from your exact click position while keeping the cursor and rapid A -> B -> C clicks 100% live.'
      },
      {
        kind: 'feature',
        title: 'Complete Micro-Interaction & Sliding Pill Suite',
        description:
          'Added spring-animated sliding active pills across Sidebar (expanded & collapsed), BrowseIndex, BrowsePage, ChapterEpisodeList, and Settings tabs; spring Save/Heart pop; tactile card press feedback; animated Read/Unread Eye toggle; sort icon flip; smooth progress bar; Spring Switch thumb; TitleBar press feedback; and Toast slide + countdown bar.'
      },
      {
        kind: 'feature',
        title: 'Mouse Back / Forward Side Buttons & BrowserBack/Forward',
        description:
          'Mouse buttons 3/4 and BrowserBack/Forward keys now close Reader/AnimeViewer first, then MediaDetails, and then navigate React Router history — matching native browser behavior.'
      },
      {
        kind: 'fix',
        title: 'Toast Timer Sync & Optimistic Theme Updates',
        description:
          'Synchronized Toast auto-dismiss duration with ui.store.ts (3000ms default) and applied theme CSS/state updates synchronously before persisting to SQLite.'
      }
    ],
    mobile: []
  },
  {
    version: '3.0.0-beta.7',
    date: '2026-12-30',
    summary:
      'Smart Cloudflare WebView2 caching & fast fetch, reader priority waterfall loading, Mihon-style Mark Read/Unread controls, Chapter 0 & decimal support, reliable window size persistence, and in-app disclaimers.',
    bannerUrl: 'https://anasx07.github.io/AutaKimi/images/winter-v3-banner.jpg',
    shared: [],
    desktop: [
      {
        kind: 'feature',
        title: 'Smart CF Host Memory, Dedupe Cache & Fast WebView2 Fetch',
        description:
          'Remembers Cloudflare WebView2 hosts for 30 minutes to skip repeated reqwest 403s, deduplicates parallel calls with a 15s HTML cache, and uses same-origin fetch() inside warm WebView2 before falling back to full navigation.'
      },
      {
        kind: 'feature',
        title: 'Reader Priority Waterfall Loading & Loading Shimmer',
        description:
          'Prioritizes Pages 1–2 (and active/next pages on jump) with a 2-slot waterfall gate, tighter preloader concurrency (2), shared session proxy-host memory, and subtle shimmer/queued indicators.'
      },
      {
        kind: 'feature',
        title: 'Mihon-Style Mark Read / Unread Controls',
        description:
          'Added per-chapter Eye/EyeOff read/unread toggle buttons on every row and a dedicated Mark Unread / Mark Unwatched header button whenever any chapter is read or has partial page progress.'
      },
      {
        kind: 'fix',
        title: 'Chapter 0 & Decimal Chapter Support',
        description:
          'Fixed falsy-zero bugs so Chapter 0 and decimal chapters (e.g. 0.5, 4.5, 12.1) display, sort, and resume accurately across ChapterEpisodeList, ContinueBanner, and SDK parsers.'
      },
      {
        kind: 'fix',
        title: 'Reliable Main Window Size & Position Persistence',
        description:
          'Restricted window-state persistence to the main window (ignoring CF popups), ignored minimized/fullscreen states, deduplicated writes, and saved on resize/move/close.'
      },
      {
        kind: 'improvement',
        title: 'Empty-Shell Disclaimers & GPLv3 License Alignment',
        description:
          'Added clear neutrality disclaimers to About and Repositories pages and aligned the About page license badge and text with GPLv3.'
      }
    ],
    mobile: []
  },
  {
    version: '3.0.0-beta.6',
    date: '2026-12-30',
    summary:
      'Major Cloudflare bypass reliability upgrades (WebView2 GET/POST fallback, UA/cookie replay across proxy & downloads), automatic cover & reader image proxy fallbacks, extension update self-healing, and desktop UX polish.',
    bannerUrl: 'https://anasx07.github.io/AutaKimi/images/winter-v3-banner.jpg',
    shared: [],
    desktop: [
      {
        kind: 'feature',
        title: 'Mihon-Style Hidden WebView2 CF Fallback (GET & POST)',
        description:
          'Added hidden WebView2 HTML and same-origin POST fallbacks strictly for Cloudflare-challenged requests on verified domains, with a 5s challenge grace period, stale-navigation guard, and full-path matching.'
      },
      {
        kind: 'feature',
        title: 'Auto-Open Cloudflare WebView & Browse Empty-State Recovery',
        description:
          'Automatically opens the manual Cloudflare bypass WebView on sandbox 403/503 challenges (60s cooldown), waits for cf-status solved before refetching, and adds Retry + WebView recovery UI in Browse.'
      },
      {
        kind: 'feature',
        title: 'Automatic Local Proxy Fallback for Covers & Reader Pages',
        description:
          'Added reusable ProxyImage fallback for Browse, Media Details, Library, and History covers, plus automatic proxy fallback for failed reader images using captured CF cookies, WebView2 User-Agent, and Referer.'
      },
      {
        kind: 'improvement',
        title: 'Consistent WebView2 User-Agent & Cookie Clearing',
        description:
          'Replays captured WebView2 User-Agent and cached CF cookies consistently across downloads and local proxy, and clears cf-ua.txt, proxy CF state, and the hidden cf-fetcher window in cf_clear_cookies.'
      },
      {
        kind: 'improvement',
        title: 'Desktop UX Polish: Text Selection & Right-Click Suppression',
        description:
          'Disabled accidental global text selection and native browser right-click menus across the desktop shell while preserving both inside inputs, textareas, and editable fields.'
      },
      {
        kind: 'fix',
        title: 'Live Base URL Resolution & Poisoned Extension Version Self-Healing',
        description:
          'Preferred domain overrides and fresh catalog baseUrl values in Browse metadata (fixing stale domains and CF bypass host matching), enriched poisoned 0.0.0 extension versions, deduplicated chapters by URL, and stopped Desktop from switching to mobile layout.'
      }
    ],
    mobile: []
  },
  {
    version: '3.0.0-beta.5',
    date: '2026-12-29',
    summary:
      'Complete Tauri v3 Plugin System with sandboxed QuickJS runtime, compatibility badges & filters, permissions prompt, per-plugin settings, backup support, and Save button sync fix.',
    bannerUrl: 'https://anasx07.github.io/AutaKimi/images/winter-v3-banner.jpg',
    shared: [],
    desktop: [
      {
        kind: 'feature',
        title: 'Generic Plugin System & Sandboxed QuickJS Runtime',
        description:
          'Discover, install, update, toggle, uninstall, and execute plugins safely inside an isolated QuickJS sandbox (15s timeout, 32 MB memory cap, SSRF-guarded fetch) with SQLite persistence.'
      },
      {
        kind: 'feature',
        title: 'Permissions Prompt & Per-Plugin JSON Settings',
        description:
          'Plugins can declare requested permissions shown in a confirmation dialog before install, and store per-plugin JSON settings in SQLite preserved across updates.'
      },
      {
        kind: 'feature',
        title: 'Compatibility Badges & Filter Pills',
        description:
          'Added target/platform badges and All / Compatible / Incompatible filters in Browse → Repos → Plugins; legacy Electron-only plugins are automatically marked incompatible and blocked from install.'
      },
      {
        kind: 'improvement',
        title: 'Instant Plugin Loading, Caching & Integrity Checks',
        description:
          'Persisted plugin_snapshot.json with a 15-minute TTL and negative caching, stripped raw plugin code from UI IPC payloads, enforced 4 MB / 512 KB size caps, and verified optional SHA-256 digests.'
      },
      {
        kind: 'improvement',
        title: 'Per-Plugin Loading States, Toasts & Backup Support',
        description:
          'Replaced global loading locks with per-plugin busy indicators, optimistic toggle rollback, toast feedback, and included installed plugins plus enabled states in Backup & Restore.'
      },
      {
        kind: 'fix',
        title: 'Save / In Library Button State Sync',
        description:
          'Preserved canonical media IDs when merging extension details so the Save button reliably flips to Saved after adding an item to the library, with accurate error rollback and toasts.'
      }
    ],
    mobile: []
  },
  {
    version: '3.0.0-beta.4',
    date: '2026-12-28',
    summary:
      'Major Anime Viewer upgrade with CC subtitles, dual-audio tracks, speed menu, +85s skip, screenshots, Auto-Skip Intro, CF-ready chapter downloads, tracker unlink fix, and much smaller/faster Vite bundles.',
    bannerUrl: 'https://anasx07.github.io/AutaKimi/images/winter-v3-banner.jpg',
    shared: [
      {
        kind: 'fix',
        title: 'Preserve Subtitle Tracks & Keiyoushi Version Fallback',
        description:
          'Preserves valid subtitle tracks during server normalization, fixes Keiyoushi missing-version fallback from 1.0.0 to 0.0.0, and removes verbose console logging from SDK paths.'
      }
    ],
    desktop: [
      {
        kind: 'feature',
        title: 'Subtitles (CC), Dual-Audio & Video Controls Polish',
        description:
          'Added CC/Subtitles and dual-audio HLS track selectors, playback speed popover (0.5x–2x with < / > shortcuts), +85s Anime Skip (Shift+Arrow), PNG screenshot capture, scroll-wheel volume with OSD feedback, and an Auto-Skip Intro toggle in Anime Settings.'
      },
      {
        kind: 'feature',
        title: 'Theme-Adaptive ShinobiCatMark Player Badge',
        description:
          'Replaced the pulsing dot in the player bar with a reusable, theme-adaptive line-art ShinobiCatMark matching Library/Downloads.'
      },
      {
        kind: 'fix',
        title: 'Proxy Stream Stability & Cross-Origin HLS Headers',
        description:
          'Switched LocalProxyServer to connect_timeout(10s) + read_timeout(30s) so long MP4 streams never get cut off mid-episode, and propagated Origin/Cookie/User-Agent headers to cross-origin HLS CDN segments.'
      },
      {
        kind: 'fix',
        title: 'Playback Timestamp Preservation, 10s Watchdog & Iframe Sandbox',
        description:
          'Switching servers mid-episode now keeps your exact playback timestamp, the HLS startup watchdog was relaxed to 10s with timer cleanup, embed iframes are sandboxed against pop-unders, and italic player titles no longer clip.'
      },
      {
        kind: 'fix',
        title: 'Tracker Unlink, CF-Aware Downloads & Tauri Event Sync',
        description:
          'Implemented real db_delete_tracker so unlinking AniList persists, replayed cached CF cookies & default User-Agent with real image extensions on chapter downloads, and wired getSystemState, onSystemStateUpdate, and onFullScreenChange.'
      },
      {
        kind: 'improvement',
        title: 'Smaller Bundles & Cleaner Project Structure',
        description:
          'Split Vite vendor chunks (AnimeViewer 704 kB → 105 kB, main index 878 kB → 477 kB), aliased localFileInterceptor to its browser stub (0 Node warnings), decomposed AnimeViewer into focused hooks, and moved app stores to app/model.'
      }
    ],
    mobile: []
  },
  {
    version: '3.0.0-beta.3',
    date: '2026-12-27',
    summary:
      'True parallel async extension fetching, native external link opening, real Tauri bridge implementations, Sendvid placeholder filtering, and Media Details crash fix.',
    bannerUrl: 'https://anasx07.github.io/AutaKimi/images/winter-v3-banner.jpg',
    desktop: [
      {
        kind: 'feature',
        title: 'True Parallel Async Fetch in QuickJS Sandbox',
        description:
          'Replaced blocking HTTP fetch calls inside the QuickJS runtime with a cooperative async event loop so Promise.all / Promise.any inside extensions execute concurrently, and forwarded extension console logs for easier debugging.'
      },
      {
        kind: 'fix',
        title: 'Media Details Crash Fix',
        description:
          'Guarded non-array genres fields before calling .map() so titles with malformed metadata no longer crash the Media Details page.'
      },
      {
        kind: 'fix',
        title: 'Native External Link Opener',
        description:
          'Added a native open_external Tauri command replacing window.open() so external links and updater fallback URLs are never silently blocked by WebView2.'
      },
      {
        kind: 'fix',
        title: 'Real Tauri Bridge Implementations',
        description:
          'Wired clearCookies, cancelExtensionExecution, onCacheInvalidate, and offline AniList queue flushing (tracker_process_queue) to native Rust commands.'
      },
      {
        kind: 'fix',
        title: 'Sendvid Placeholder Stream Filter',
        description:
          'Rejects tiny/placeholder Sendvid MP4 streams during stream probing so unavailable videos are no longer ranked as alive/DIRECT.'
      },
      {
        kind: 'fix',
        title: 'Extension Version Fallback & Reliability Polish',
        description:
          'Updated the remaining ExtensionResolver version fallback from 1.0.0 to 0.0.0, removed panicking expect() in Discord RPC, added favicon.ico, cleaned up DevTools warnings, and updated caniuse-lite.'
      }
    ],
    mobile: []
  },
  {
    version: '3.0.0-beta.2',
    date: '2026-12-23',
    summary:
      'Signed in-app auto-updater, local HLS/MP4 stream proxy, dynamic extension feed tabs, auto Cloudflare WebView bypass, and major UI polish.',
    bannerUrl: 'https://anasx07.github.io/AutaKimi/images/winter-v3-banner.jpg',
    shared: [
      {
        kind: 'fix',
        title: 'Extension Version Self-Healing',
        description:
          'Removed the legacy 1.0.0 version fallback and added automatic DB self-healing from installed JS bundles so 0.0.x extensions always receive updates.'
      }
    ],
    desktop: [
      {
        kind: 'feature',
        title: 'Signed In-App Auto-Updater',
        description:
          'One-click download and install via tauri-plugin-updater with SemVer-aware prerelease ordering and automatic legacy Electron v1/v2 cleanup.'
      },
      {
        kind: 'feature',
        title: 'Automatic Cloudflare Cookie Reuse & WebView Popup',
        description:
          'Opens the Cloudflare verification WebView automatically on 403 challenges (Mihon/Tachiyomi style), persists cf_clearance cookies for QuickJS fetches, and auto-retries once solved.'
      },
      {
        kind: 'feature',
        title: 'Dynamic Extension Feed Tabs',
        description:
          'Extensions can now expose custom feed tabs such as Popular, Trending, Latest, and New directly inside Browse.'
      },
      {
        kind: 'fix',
        title: 'Local Video Stream Proxy with HLS Rewriting',
        description:
          'Routes direct HLS and MP4 streams through the local Tauri proxy with proper Referer headers and playlist rewriting so providers like Uqload and MP4Upload play reliably.'
      },
      {
        kind: 'improvement',
        title: 'Browse, Player & Theme Studio Polish',
        description:
          'Flattened Browse tabs (Installed | Discover | Updates | Repos), added launch-time update check with Check for Updates button, glassmorphism ServerSelector, crisp Premium Theme fonts, Crimson/Obsidian/Paper defaults, working OS System Sync, and themed uninstall dialog.'
      }
    ],
    mobile: []
  },
  {
    version: '3.0.0-beta.1',
    date: '2026-12-20',
    summary:
      '❄️ Winter Rust Edition — Rebuilt from Electron to Rust + Tauri v2 with a featherweight native installer, cinematic UI overhaul, per-episode watch progress, and shared Rust core.',
    bannerUrl: 'https://anasx07.github.io/AutaKimi/images/winter-v3-banner.jpg',
    shared: [
      {
        kind: 'feature',
        title: 'Shared Rust Core Engine (autakimi-core)',
        description:
          'Unified Rust SQLite storage, SSRF-guarded networking, CBZ reader, and constant-time HMAC-SHA256 LAN sync powering both Desktop and Android.'
      }
    ],
    desktop: [
      {
        kind: 'feature',
        title: 'Rebuilt on Rust + Tauri v2 (No More Electron)',
        description:
          'Dramatically smaller Windows installer, faster startup, and lower memory usage — with automatic migration of your v2.5 Library, History, and Progress on first launch.'
      },
      {
        kind: 'feature',
        title: 'Cinematic Media Details & Continue Watching Strip',
        description:
          'Full-bleed blurred cover backdrops on details pages and a 1-click Continue Watching / Reading strip at the top of your Library.'
      },
      {
        kind: 'feature',
        title: 'Per-Episode Watch Progress Bars & mm:ss Resume',
        description:
          'Track exact playback timestamps (mm:ss), individual episode progress bars, and overall series completion directly in the episode list.'
      },
      {
        kind: 'improvement',
        title: 'Isolated QuickJS Sandbox & Instant Catalogs',
        description:
          'Extensions run in a memory-capped QuickJS sandbox with native Rust HTML parsing, 8-way parallel catalog loading, and on-disk snapshots.'
      }
    ],
    mobile: [
      {
        kind: 'feature',
        title: 'Native Rust Core Module (UniFFI)',
        description:
          'Added Android Kotlin bindings bridging Expo directly to the shared Rust autakimi-core library for faster CBZ, SSRF, and sync crypto.'
      }
    ]
  },
  {
    version: '2.5.0',
    date: '2026-11-28',
    summary:
      'Shinobi Neko branding, runtime app icon switcher, remote announcements, and ascending sort defaults.',
    shared: [
      {
        kind: 'feature',
        title: 'Shinobi Neko Branding & 8-Icon Suite',
        description:
          'Introduced the new Shinobi Neko identity with 8 selectable light and shadow variants available in Settings.'
      },
      {
        kind: 'feature',
        title: 'Remote Announcements Popup',
        description:
          'Added lightweight one-time announcement modals for major platform updates and community news without interfering with What’s New.'
      }
    ],
    desktop: [
      {
        kind: 'feature',
        title: 'Live Window & Taskbar Icon Switching',
        description:
          'Switch app icons live across the window, Windows taskbar, titlebar, sidebar, and About screen with multi-resolution .ico and inline SVG rendering.'
      },
      {
        kind: 'improvement',
        title: 'Frosted-Glass Player Quality Menu',
        description:
          'Replaced the native browser dropdown in the anime player with a custom upward-opening frosted-glass quality popover.'
      },
      {
        kind: 'fix',
        title: 'Ascending Chapter & Episode Fallback Order',
        description:
          'Standardized chapter lists and inline anime episode panels to sort from Chapter 1 / Episode 1 by default.'
      }
    ],
    mobile: [
      {
        kind: 'feature',
        title: 'Native Android Launcher Icon Switcher',
        description:
          'Change your Android launcher icon directly from Display Settings using adaptive activity aliases and high-resolution previews.'
      },
      {
        kind: 'fix',
        title: 'Ascending Chapter & Episode Default Sort',
        description:
          'Defaulted manga chapters, anime episodes, and the in-reader chapter sheet to start from Chapter 1 / Episode 1, with a Default Sort picker in Reader Settings.'
      }
    ]
  },
  {
    version: '2.4.0',
    date: '2026-11-28',
    summary: 'Player parity, offline anime downloads, and What’s New highlights.',
    desktop: [
      {
        kind: 'feature',
        title: 'Video Aspect Fit Controls',
        description:
          'Cycle Fit (Contain), Crop (Cover), or Stretch (Fill) directly in the video player controls and Cinema dock.'
      },
      {
        kind: 'improvement',
        title: '60fps Pointer-Drag Scrubbing',
        description:
          'Added smooth live pointer-drag scrubbing to the Anime timeline, Mini-PiP seekbar, and Manga page scrubber.'
      },
      {
        kind: 'fix',
        title: 'Fullscreen Spacebar & Cinema Video Framing',
        description:
          'Fixed Spacebar pause lockups in fullscreen/controls and prevented bottom subtitle clipping in Cinema and Theater modes.'
      },
      {
        kind: 'fix',
        title: 'Stream Quality Metadata Reset',
        description:
          'Resets stale quality badges when changing episodes or servers and keeps bitrate-only HLS variants separate.'
      }
    ],
    mobile: [
      {
        kind: 'feature',
        title: 'Offline Anime Episode Downloads',
        description:
          'Download MP4 and HLS (.m3u8) anime episodes individually or in batches and watch completely offline.'
      },
      {
        kind: 'feature',
        title: 'Desktop-Parity Watch Player & Quality Selector',
        description:
          'Redesigned Watch mode with live server health probes, automatic failover, and native HLS resolution selection.'
      },
      {
        kind: 'feature',
        title: 'Multi-Select Extension Language Filter',
        description:
          'Added a persistent TachiManga-style multi-select language picker in Extensions.'
      },
      {
        kind: 'improvement',
        title: 'Full Light & Dark Theme Propagation',
        description:
          'Fixed NativeWind theme variables across all screens, modals, settings pickers, and Watch mode.'
      },
      {
        kind: 'fix',
        title: 'Sandbox Headers, Covers & Stability',
        description:
          'Hardened HTTP header encoding, nested stream URL unwrapping, cover loading, AniList sync, and APK updater checks.'
      }
    ],
    shared: [
      {
        kind: 'feature',
        title: 'Platform-Aware What’s New & Support Links',
        description:
          'Added post-update changelog highlights tailored per platform, plus GitHub Star and Ko-fi Cloud Sync support links.'
      }
    ]
  },
  {
    version: '2.3.1',
    date: '2026-04-04',
    summary: 'Desktop Watch Stage stability and updater refinements.',
    desktop: [
      {
        kind: 'improvement',
        title: 'Balanced Cinema Watch Stage Layout',
        description:
          'Enlarged poster presentation and improved viewport proportions when opening inline Watch Stage.'
      },
      {
        kind: 'fix',
        title: 'Seamless Background Server Probes',
        description:
          'Fixed background server health probes restarting active HLS video playback mid-stream.'
      },
      {
        kind: 'fix',
        title: 'Direct Catalog Browse & Updater Lock Handoff',
        description:
          'Clicking a source opens its catalog directly and Windows installer updates hand off cleanly on restart.'
      }
    ],
    mobile: []
  }
]

function parseSemverTuple(raw: string): [number, number, number] {
  const clean = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0]
    .split('+')[0]
  if (!clean) return [0, 0, 0]
  const parts = clean.split('.').map((part) => {
    const n = Number.parseInt(part, 10)
    return Number.isFinite(n) && n >= 0 ? n : 0
  })
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0]
}

export function normalizeSemver(version: string): string {
  const [major, minor, patch] = parseSemverTuple(version)
  return `${major}.${minor}.${patch}`
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemverTuple(a)
  const pb = parseSemverTuple(b)
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i]
  }
  return 0
}

export function getReleaseItemsForPlatform(
  entry: ReleaseNoteEntry,
  platform: ReleasePlatform
): ReleaseNoteItem[] {
  const platformItems = Array.isArray(entry[platform]) ? entry[platform]! : []
  const sharedItems = Array.isArray(entry.shared) ? entry.shared! : []
  return [...platformItems, ...sharedItems]
}

export function getAllReleaseNotesForPlatform(
  platform: ReleasePlatform,
  releaseNotes: readonly ReleaseNoteEntry[] = RELEASE_NOTES
): PlatformReleaseNotes[] {
  return [...releaseNotes]
    .sort((a, b) => compareSemver(b.version, a.version))
    .map((entry) => ({
      version: normalizeSemver(entry.version),
      date: entry.date,
      summary: entry.summary,
      bannerUrl: entry.bannerUrl,
      items: getReleaseItemsForPlatform(entry, platform)
    }))
    .filter((entry) => entry.items.length > 0)
}

export function getWhatsNewNotes({
  platform,
  currentVersion,
  lastSeenVersion,
  hasExistingUserData = false,
  releaseNotes = RELEASE_NOTES,
  maxVersions = 3
}: ResolveWhatsNewOptions): WhatsNewResolution {
  const normalizedCurrent = normalizeSemver(currentVersion)
  const trimmedLastSeen = String(lastSeenVersion || '').trim()
  const normalizedLastSeen = trimmedLastSeen ? normalizeSemver(trimmedLastSeen) : null

  if (normalizedCurrent === '0.0.0') {
    return {
      shouldShow: false,
      notes: [],
      hasMoreHistory: false,
      nextSeenVersion: normalizedLastSeen || normalizedCurrent
    }
  }

  // Never show popup on same version or downgrade, and preserve higher seen version
  if (normalizedLastSeen && compareSemver(normalizedCurrent, normalizedLastSeen) <= 0) {
    return {
      shouldShow: false,
      notes: [],
      hasMoreHistory: false,
      nextSeenVersion: normalizedLastSeen
    }
  }

  // Fresh install guard: brand-new users with empty data silently record current version
  if (!normalizedLastSeen && !hasExistingUserData) {
    return {
      shouldShow: false,
      notes: [],
      hasMoreHistory: false,
      nextSeenVersion: normalizedCurrent
    }
  }

  const sortedEntries = [...releaseNotes].sort((a, b) => compareSemver(b.version, a.version))
  const currentEntry = sortedEntries.find(
    (entry) => normalizeSemver(entry.version) === normalizedCurrent
  )

  // Strict guard: if developer released without adding an entry for currentVersion
  // (or currentVersion has 0 items for this platform), never fall back to stale notes.
  if (!currentEntry || getReleaseItemsForPlatform(currentEntry, platform).length === 0) {
    return {
      shouldShow: false,
      notes: [],
      hasMoreHistory: false,
      nextSeenVersion: normalizedCurrent
    }
  }

  const missedEntries = sortedEntries
    .filter((entry) => {
      const entryVersion = normalizeSemver(entry.version)
      if (compareSemver(entryVersion, normalizedCurrent) > 0) return false
      if (!normalizedLastSeen) {
        // Existing user upgrading from a build before last_seen_version existed:
        // show only the current release rather than dumping all historical versions.
        return entryVersion === normalizedCurrent
      }
      return compareSemver(entryVersion, normalizedLastSeen) > 0
    })
    .map((entry) => ({
      version: normalizeSemver(entry.version),
      date: entry.date,
      summary: entry.summary,
      bannerUrl: entry.bannerUrl,
      items: getReleaseItemsForPlatform(entry, platform)
    }))
    .filter((entry) => entry.items.length > 0)

  const limited = missedEntries.slice(0, Math.max(1, maxVersions))
  return {
    shouldShow: limited.length > 0,
    notes: limited,
    hasMoreHistory: missedEntries.length > limited.length,
    nextSeenVersion: normalizedCurrent
  }
}
