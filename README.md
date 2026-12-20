<p align="center">
  <img src="./github-page/public/images/autakimi-banner.jpg" alt="AutaKimi — Fast. Native. Cross-Platform Manga & Anime." width="100%" />
</p>

<h1 align="center">AutaKimi v3</h1>

<p align="center">
  <b>Privacy-first, native cross-platform Manga, Webtoon, and Anime viewer powered by Rust, Tauri v2, and React Native (UniFFI).</b>
</p>

<p align="center">
  <a href="https://github.com/anasx07/AutaKimi/actions/workflows/ci.yml"><img src="https://github.com/anasx07/AutaKimi/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI" /></a>
  <a href="https://github.com/anasx07/AutaKimi/releases"><img src="https://img.shields.io/badge/Version-3.0.0-e11d48.svg" alt="Version" /></a>
  <a href="https://www.gnu.org/licenses/gpl-3.0"><img src="https://img.shields.io/badge/License-GPLv3-green.svg" alt="License: GPL v3" /></a>
  <a href="https://anasx07.github.io/AutaKimi/"><img src="https://img.shields.io/badge/Website-anasx07.github.io%2FAutaKimi-22d3ee" alt="Website" /></a>
  <a href="https://www.rust-lang.org/"><img src="https://img.shields.io/badge/Core-Rust-f97316.svg" alt="Rust" /></a>
  <a href="https://v2.tauri.app/"><img src="https://img.shields.io/badge/Desktop-Tauri%20v2-24C8DB.svg" alt="Tauri v2" /></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/UI-React%2019-61DAFB.svg" alt="React 19" /></a>
  <a href="https://expo.dev/"><img src="https://img.shields.io/badge/Mobile-Expo%2058-000020.svg" alt="Expo 58" /></a>
</p>

---

## ✨ Key Features

- **⚡ Native Rust + Tauri v2 Desktop:** Rebuilt from the ground up without Electron — featherweight native installer (`AutaKimi-Desktop-Windows-x64.exe`), instant startup, and low RAM usage.
- **🛡️ 100% Privacy-First & Local-First:** No accounts, no telemetry, and zero tracking. Your entire library, reading progress, watch history, and settings live locally in SQLite (WAL mode + incremental vacuum), with automatic non-destructive migration from v2.5 on first launch.
- **🎬 Advanced Anime Video Player:**
  - **Direct HLS & MP4 Streaming:** Local tokenized Rust HTTP proxy with automatic stream header injection, dead-stream probing, and mirror failover.
  - **Watch Progress & Resume:** Live `mm:ss` episode timestamps, per-episode progress bars, overall series completion tracking, AniSkip intro/outro skipping, and AniList tracking.
  - **Floating PiP & Fullscreen:** Always-on-top mini player, edge ambient glow, and Discord Rich Presence.
- **📖 Comprehensive Manga & Webtoon Reader:**
  - Continuous vertical webtoon mode, single-page, and double-page reading with Eye-Care dimming.
  - Intelligent image preloading, zip-bomb-safe offline `.cbz` archives, and concurrent batch downloads.
- **🔐 HMAC-SHA256 Local Wi-Fi Sync:** Pair and sync Library, History, Settings, and Extensions directly between Desktop and Mobile over your local Wi-Fi — no cloud servers required.
- **🧩 Decoupled "Empty Shell" Extensions:** AutaKimi bundles zero media sources. Add community `manifest.json` repositories with parallel 8-way catalog sync and on-disk snapshots.

---

## 🏗️ Monorepo Architecture

```text
AutaKimi/
├── crates/
│   ├── autakimi-core/        # Shared Rust engine (SQLite, DiskCache, CBZ, Downloader, HTTP Proxy, QuickJS Sandbox, AniList/AniSkip, HMAC Sync)
│   └── autakimi-uniffi/      # UniFFI bindings exposing autakimi-core to Android (Kotlin) & iOS (Swift)
├── apps/
│   ├── desktop-tauri/        # Tauri v2 Desktop app (Rust backend + React 19, Vite, TailwindCSS)
│   └── mobile/               # Mobile app (Expo SDK 58, React Native, NativeWind + local autakimi-core Expo module)
├── packages/
│   └── sdk/                  # Shared TypeScript types, client facade, and release/announcement configs
├── github-page/              # Next.js official landing page and documentation
└── scripts/                  # Tauri v3, Rust, UniFFI Android, and APK build scripts
```

---

## 🛡️ Security & Sandbox Architecture

Untrusted third-party extension code runs inside a locked-down Rust sandbox:

1. **Embedded QuickJS Sandbox:** Memory-capped (`64 MB` heap, `2 MB` stack) with an execution timeout interrupt handler and zero Node.js/filesystem globals.
2. **Native HTML Parsing:** `cheerio.load(html)` is backed natively by Rust's `scraper` crate.
3. **SSRF Protection:** Every extension `fetch`, redirect hop, repository manifest, icon fetch, and local HTTP proxy request is validated against private/loopback/link-local IPv4 & IPv6 ranges.
4. **Tokenized Local Proxy & Constant-Time LAN Auth:** Ephemeral per-session proxy tokens and single-use challenge nonces with constant-time HMAC-SHA256 verification.

---

## 📖 Adding Extensions (Repositories)

AutaKimi does not bundle any media sources or scrapers by default. To add a repository:

1. Open **AutaKimi** and go to **Browse** ➔ **Repositories**.
2. Enter a compatible `manifest.json` URL (for example `https://example.com/manifest.json`) and click **Add Repository**.
3. Open **Browse** ➔ **Extensions** to browse and install sources.

> [!NOTE]
> AutaKimi only provides the empty viewer shell and sandboxed extension runtime; repository maintainers are solely responsible for the sources they publish.

---

## 🛠️ Developer Setup & Local Building

### Prerequisites

- **Rust**: `stable` (`1.92+` via `rustup`)
- **Node.js**: `v22.x` LTS & **npm** `v10+`
- **Android Builds (optional)**: Android SDK + NDK (`cargo-ndk`, `aarch64-linux-android` target)

### Installation

```bash
git clone https://github.com/anasx07/AutaKimi.git
cd AutaKimi
npm install
```

### Development & Testing

```bash
# Launch Tauri v2 Desktop in dev mode (or double-click scripts\Start_v3_tauri.bat)
npm run dev:desktop

# Launch Expo Mobile dev server
npm run dev:mobile

# Launch Documentation Website
npm run dev:page

# Run full test & quality suite
cargo test --workspace
cargo clippy --workspace -- -D warnings
npm test
npm run lint
```

### Production Builds

```bash
# Build Tauri v2 Windows NSIS installer (AutaKimi-Desktop-Windows-x64.exe)
scripts\Build_v3_tauri.bat

# Build Android UniFFI Kotlin bindings & .so libraries
scripts\Build_uniffi_android.bat

# Build Android release APK
npm run build:apk
```

---

## 🛡️ Legal Notice & Neutrality

**AutaKimi** is a **neutral media framework and open-source viewer utility**.

- It does not host, provide, cache, stream, or distribute any copyrighted media content.
- It does not come pre-packaged with any content repositories or media links.
- Users have sole discretion and responsibility over the third-party extension repositories they choose to add.

---

## ⚖️ License

AutaKimi is distributed under the terms of the **GNU General Public License v3.0 (GPLv3)**. See [LICENSE](./LICENSE) for details.

## 🔐 Code Signing

Windows release binaries are prepared for free open-source code signing provided by [SignPath.io](https://signpath.io), certificate by the **SignPath Foundation**. See our [Code Signing Policy](./CODE_SIGNING_POLICY.md) for details.

---

<p align="center">
  Crafted with ❤️ by the <b>AutaKimi Team</b> &bull; <a href="https://github.com/anasx07/AutaKimi">GitHub Repository</a>
</p>
