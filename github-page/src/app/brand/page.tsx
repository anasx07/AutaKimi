"use client";

import { useState } from "react";
import { Download, Check, Copy, Sparkles } from "lucide-react";

type MascotMood =
  | "angry"
  | "crying"
  | "offline"
  | "sleeping"
  | "searching"
  | "happy";

const HEAD_PATH =
  "M72 132 C64 114 65 86 72 56 C73 50 78 48 83 52 L103 68 C114 65 126 65 137 68 L157 52 C162 48 167 50 168 56 C175 86 176 114 168 132 C159 149 140 156 120 156 C100 156 81 149 72 132 Z";

const ACCENT_PRESETS = [
  { id: "crimson", name: "Crimson", hex: "#e11d48" },
  { id: "emerald", name: "Emerald", hex: "#10b981" },
  { id: "winter", name: "Winter Ice", hex: "#38bdf8" },
  { id: "indigo", name: "Indigo", hex: "#6366f1" },
  { id: "amber", name: "Amber", hex: "#f59e0b" },
];

const MASCOT_MOODS: {
  id: MascotMood;
  title: string;
  context: string;
  description: string;
}[] = [
  {
    id: "angry",
    title: "Frustrated Shinobi",
    context: "Fetch / Server Error",
    description:
      "Appears when a source throws an HTTP error, Cloudflare challenge, or unexpected crash.",
  },
  {
    id: "crying",
    title: "Teary Shinobi",
    context: "404 / Not Found",
    description:
      "Shown when an extension, chapter, or episode cannot be found.",
  },
  {
    id: "offline",
    title: "Offline Nap",
    context: "No Internet / Timeout",
    description:
      "Displayed when network requests time out or the device is offline.",
  },
  {
    id: "sleeping",
    title: "Peaceful Snooze",
    context: "Empty History / Downloads",
    description:
      "Rests quietly on empty History and Offline Downloads shelves.",
  },
  {
    id: "searching",
    title: "Curious Scout",
    context: "Empty Library / Search",
    description:
      "Peeks out with a magnifying glass when a library or search query has no matches.",
  },
  {
    id: "happy",
    title: "All Caught Up",
    context: "Zero Unread Items",
    description:
      "Celebrates with sparkles when every episode or chapter in a series is completed.",
  },
];

const SHINOBIDEX_EDITIONS = [
  {
    number: "#001",
    name: "Winter Shinobi",
    edition: "v3.0 Winter Rust",
    image: "/AutaKimi/images/shinobidex/001-winter-shinobi.jpg",
    filename: "autakimi-001-winter-shinobi.jpg",
    description:
      "Commemorating the v3.0 Tauri + Rust rewrite — cozy fur-trimmed haori, crimson knit scarf, and a frosty lantern.",
  },
];

const BRAND_COLORS = [
  { name: "AutaKimi Crimson", role: "Primary Signature", hex: "#E11D48" },
  { name: "Winter Rust Ice", role: "v3.0 Accent", hex: "#38BDF8" },
  { name: "Shinobi Emerald", role: "Success / Progress", hex: "#10B981" },
  { name: "Obsidian Canvas", role: "Dark Surface", hex: "#09090B" },
];

const MARK_HEAD_PATH =
  "M10.2 19.6C5.4 19.6 3 16.8 3 12.2c0-2.6.4-5.4 1-7.3.25-.8 1.1-1 1.75-.5L7.8 6.3c1.5-.35 3.3-.35 4.8 0l2.05-1.9c.65-.5 1.5-.3 1.75.5.6 1.9 1 4.7 1 7.3 0 4.6-2.4 7.4-7.2 7.4Z";

const MARK_BAND_PATH =
  "M3.15 9.5Q10.2 8.7 17.25 9.5L21.5 8.1L19.8 10.6L21.5 13L17.38 11.7Q10.2 10.9 3.02 11.7Z";

const MONOCHROME_MARKS = [
  {
    id: "outline" as const,
    name: "Shinobi Solid-Band Mark",
    badge: "24×24 · Outline + Solid Band",
    filename: "shinobi-cat-mark-outline.svg",
    href: "/AutaKimi/images/brand/shinobi-cat-mark-outline.svg",
    description:
      "High-contrast vector outline with a filled shinobi headband and swallowtail ribbon — ideal for buttons, navbars, and Lucide-style UI icons.",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${MARK_HEAD_PATH}" /><path d="${MARK_BAND_PATH}" fill="currentColor" stroke="none" /></svg>`,
  },
  {
    id: "glyph" as const,
    name: "Shinobi Brand Glyph",
    badge: "24×24 · Negative-Space Solid",
    filename: "shinobi-cat-mark-glyph.svg",
    href: "/AutaKimi/images/brand/shinobi-cat-mark-glyph.svg",
    description:
      "Single-color solid silhouette with a negative-space headband cutout — built for maximum legibility in favicons, badges, and GitHub-style brand marks.",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="${MARK_HEAD_PATH} M3.1 9.45Q10.2 8.65 17.3 9.45L17.4 11.75Q10.2 10.95 3.0 11.75Z" /><path d="M17.25 9.45L21.6 8.05L19.85 10.6L21.6 13.05L17.35 11.7Z" /></svg>`,
  },
];

function ShinobiMarkSvg({
  variant,
  size = 24,
}: {
  variant: "outline" | "glyph";
  size?: number;
}) {
  if (variant === "outline") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={MARK_HEAD_PATH} />
        <path d={MARK_BAND_PATH} fill="currentColor" stroke="none" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d={`${MARK_HEAD_PATH} M3.1 9.45Q10.2 8.65 17.3 9.45L17.4 11.75Q10.2 10.95 3.0 11.75Z`}
      />
      <path d="M17.25 9.45L21.6 8.05L19.85 10.6L21.6 13.05L17.35 11.7Z" />
    </svg>
  );
}

function getTailPath(mood: MascotMood): string {
  if (mood === "angry") return "M170 84 L204 66 L193 82 L208 90 L170 95 Z";
  if (mood === "crying" || mood === "sleeping" || mood === "offline") {
    return "M170 86 L200 100 L188 104 L196 116 L169 97 Z";
  }
  return "M170 85 L202 75 L192 87 L203 96 L170 95 Z";
}

function buildStandaloneSvg(mood: MascotMood, accent: string): string {
  const tail = getTailPath(mood);
  let expr = "";
  if (mood === "angry") {
    expr = `
      <path d="M88 113 L107 119 C106 126 100 129 94 128 C89 127 87 120 88 113 Z" fill="${accent}" fill-opacity="0.25" stroke="${accent}" stroke-width="2.4" stroke-linejoin="round" />
      <path d="M152 113 L133 119 C134 126 140 129 146 128 C151 127 153 120 152 113 Z" fill="${accent}" fill-opacity="0.25" stroke="${accent}" stroke-width="2.4" stroke-linejoin="round" />
      <path d="M111 140 L115.5 136.5 L120 140 L124.5 136.5 L129 140" stroke="#e4e4e7" stroke-opacity="0.75" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      <g stroke="${accent}" transform="translate(174 28)">
        <path d="M3 10 C8 10 10 8 10 3 M21 10 C16 10 14 8 14 3 M3 14 C8 14 10 16 10 21 M21 14 C16 14 14 16 14 21" stroke-width="2.4" stroke-linecap="round" />
      </g>`;
  } else if (mood === "crying") {
    expr = `
      <path d="M86 108 Q96 106 105 101" stroke="#e4e4e7" stroke-opacity="0.45" stroke-width="2.2" stroke-linecap="round" />
      <path d="M154 108 Q144 106 135 101" stroke="#e4e4e7" stroke-opacity="0.45" stroke-width="2.2" stroke-linecap="round" />
      <ellipse cx="97" cy="120" rx="7.5" ry="8.5" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-width="2.4" />
      <ellipse cx="143" cy="120" rx="7.5" ry="8.5" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-width="2.4" />
      <circle cx="94.5" cy="117" r="2" fill="#fafafa" />
      <circle cx="140.5" cy="117" r="2" fill="#fafafa" />
      <path d="M91 131 C91 131 87 138 87 141 A4 4 0 0 0 95 141 C95 138 91 131 91 131 Z" fill="${accent}" fill-opacity="0.3" stroke="${accent}" stroke-width="1.8" />
      <path d="M149 131 C149 131 145 138 145 141 A4 4 0 0 0 153 141 C153 138 149 131 149 131 Z" fill="${accent}" fill-opacity="0.3" stroke="${accent}" stroke-width="1.8" />
      <path d="M113 141 Q120 135 127 141" stroke="#e4e4e7" stroke-opacity="0.65" stroke-width="2.2" stroke-linecap="round" />`;
  } else if (mood === "sleeping" || mood === "offline") {
    const extra =
      mood === "sleeping"
        ? `<path d="M52 46 A10 10 0 1 0 64 58 A8 8 0 1 1 52 46 Z" stroke="#e4e4e7" stroke-opacity="0.35" stroke-width="2" stroke-linejoin="round" />`
        : `<g transform="translate(174 122)">
             <circle cx="18" cy="18" r="17" fill="#09090b" stroke="${accent}" stroke-width="2" />
             <path d="M10 15 C14.5 11 21.5 11 26 15 M13 19 C16 16.5 20 16.5 23 19" stroke="#a1a1aa" stroke-width="2" stroke-linecap="round" />
             <circle cx="18" cy="23.5" r="1.5" fill="#a1a1aa" />
             <line x1="10" y1="26" x2="26" y2="10" stroke="${accent}" stroke-width="2.2" stroke-linecap="round" />
           </g>`;
    expr = `
      <path d="M87 118 Q96 127 105 118" stroke="#e4e4e7" stroke-opacity="0.85" stroke-width="2.75" stroke-linecap="round" />
      <path d="M135 118 Q144 127 153 118" stroke="#e4e4e7" stroke-opacity="0.85" stroke-width="2.75" stroke-linecap="round" />
      <path d="M116 138 Q120 142 124 138" stroke="#e4e4e7" stroke-opacity="0.45" stroke-width="2" stroke-linecap="round" />
      <g fill="${accent}" font-family="system-ui, sans-serif" font-weight="700">
        <text x="176" y="56" font-size="12" opacity="0.65">z</text>
        <text x="188" y="42" font-size="16" opacity="0.82">Z</text>
        <text x="202" y="26" font-size="20" opacity="0.95">Z</text>
      </g>
      ${extra}`;
  } else if (mood === "searching") {
    expr = `
      <rect x="92" y="110" width="11" height="16" rx="5.5" fill="${accent}" fill-opacity="0.2" stroke="${accent}" stroke-width="2.4" />
      <rect x="138" y="110" width="11" height="16" rx="5.5" fill="${accent}" fill-opacity="0.2" stroke="${accent}" stroke-width="2.4" />
      <circle cx="99" cy="115" r="2" fill="#fafafa" />
      <circle cx="145" cy="115" r="2" fill="#fafafa" />
      <path d="M115 138 Q120 142 125 138" stroke="#e4e4e7" stroke-opacity="0.6" stroke-width="2.2" stroke-linecap="round" />
      <g transform="translate(168 112)">
        <circle cx="18" cy="18" r="15" fill="#09090b" stroke="${accent}" stroke-width="2.6" />
        <path d="M12 14 C14 11 17 10 20 11" stroke="#e4e4e7" stroke-opacity="0.4" stroke-width="2" stroke-linecap="round" />
        <line x1="29" y1="29" x2="40" y2="40" stroke="${accent}" stroke-width="3.2" stroke-linecap="round" />
      </g>`;
  } else {
    expr = `
      <path d="M87 122 Q96 111 105 122" stroke="${accent}" stroke-width="3" stroke-linecap="round" />
      <path d="M135 122 Q144 111 153 122" stroke="${accent}" stroke-width="3" stroke-linecap="round" />
      <path d="M112 136 Q116 142 120 137 Q124 142 128 136" stroke="#e4e4e7" stroke-opacity="0.75" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M48 48 L50.5 55 L57.5 57.5 L50.5 60 L48 67 L45.5 60 L38.5 57.5 L45.5 55 Z" fill="${accent}" fill-opacity="0.75" />
      <path d="M192 38 L194 43.5 L199.5 45.5 L194 47.5 L192 53 L190 47.5 L184.5 45.5 L190 43.5 Z" fill="${accent}" fill-opacity="0.6" />`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 195" fill="none">
  <defs><clipPath id="clip"><path d="${HEAD_PATH}" /></clipPath></defs>
  <circle cx="120" cy="104" r="76" stroke="#e4e4e7" stroke-opacity="0.1" stroke-width="1.5" stroke-dasharray="4 6" />
  <line x1="28" y1="166" x2="212" y2="166" stroke="#e4e4e7" stroke-opacity="0.18" stroke-width="1.75" stroke-linecap="round" />
  <path d="${tail}" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
  <path d="${HEAD_PATH}" fill="#09090b" />
  <path d="M78 64 L82 77 L93 72" stroke="#e4e4e7" stroke-opacity="0.22" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M162 64 L158 77 L147 72" stroke="#e4e4e7" stroke-opacity="0.22" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  <path d="${HEAD_PATH}" fill="#ffffff" fill-opacity="0.045" stroke="#e4e4e7" stroke-opacity="0.82" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round" />
  <g clip-path="url(#clip)">
    <path d="M58 84 Q120 73 182 84 L182 99 Q120 88 58 99 Z" fill="${accent}" fill-opacity="0.2" stroke="${accent}" stroke-width="2.4" stroke-linejoin="round" />
    <rect x="105" y="80" width="30" height="12" rx="3.5" fill="${accent}" fill-opacity="0.25" stroke="${accent}" stroke-width="1.8" />
    <line x1="114" y1="86" x2="126" y2="86" stroke="${accent}" stroke-width="1.8" stroke-linecap="round" />
  </g>
  <path d="M84 166 C84 157 92 153 98 156 C103 158 105 162 105 166" fill="#09090b" stroke="#e4e4e7" stroke-opacity="0.72" stroke-width="2.5" stroke-linecap="round" />
  <path d="M135 166 C135 162 137 158 142 156 C148 153 156 157 156 166" fill="#09090b" stroke="#e4e4e7" stroke-opacity="0.72" stroke-width="2.5" stroke-linecap="round" />
  <g stroke="#e4e4e7" stroke-opacity="0.28" stroke-width="1.8" stroke-linecap="round">
    <line x1="52" y1="118" x2="64" y2="120" />
    <line x1="50" y1="127" x2="64" y2="127" />
    <line x1="176" y1="120" x2="188" y2="118" />
    <line x1="176" y1="127" x2="190" y2="127" />
  </g>
  ${expr}
</svg>`;
}

function NinjaCatPreview({
  mood,
  accent,
}: {
  mood: MascotMood;
  accent: string;
}) {
  const clipId = `brand_clip_${mood}`;
  const tail = getTailPath(mood);

  return (
    <svg
      viewBox="0 0 240 195"
      className="w-40 h-[132px] overflow-visible text-zinc-100"
      fill="none"
      role="img"
      aria-label={`AutaKimi Ninja Cat — ${mood}`}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={HEAD_PATH} />
        </clipPath>
      </defs>

      <circle
        cx="120"
        cy="104"
        r="76"
        stroke="currentColor"
        strokeOpacity="0.08"
        strokeWidth="1.5"
        strokeDasharray="4 6"
      />
      <line
        x1="28"
        y1="166"
        x2="212"
        y2="166"
        stroke="currentColor"
        strokeOpacity="0.18"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <ellipse cx="120" cy="112" rx="62" ry="44" fill={accent} fillOpacity="0.07" />
      <path
        d={tail}
        fill={accent}
        fillOpacity="0.16"
        stroke={accent}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d={HEAD_PATH} fill="#111114" />
      <path
        d="M78 64 L82 77 L93 72"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M162 64 L158 77 L147 72"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={HEAD_PATH}
        fill="currentColor"
        fillOpacity="0.045"
        stroke="currentColor"
        strokeOpacity="0.8"
        strokeWidth="2.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g clipPath={`url(#${clipId})`}>
        <path
          d="M58 84 Q120 73 182 84 L182 99 Q120 88 58 99 Z"
          fill={accent}
          fillOpacity="0.2"
          stroke={accent}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <rect
          x="105"
          y="80"
          width="30"
          height="12"
          rx="3.5"
          fill={accent}
          fillOpacity="0.25"
          stroke={accent}
          strokeWidth="1.8"
        />
        <line
          x1="114"
          y1="86"
          x2="126"
          y2="86"
          stroke={accent}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </g>
      <path
        d="M84 166 C84 157 92 153 98 156 C103 158 105 162 105 166"
        fill="#111114"
        stroke="currentColor"
        strokeOpacity="0.72"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M135 166 C135 162 137 158 142 156 C148 153 156 157 156 166"
        fill="#111114"
        stroke="currentColor"
        strokeOpacity="0.72"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <g stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.8" strokeLinecap="round">
        <line x1="52" y1="118" x2="64" y2="120" />
        <line x1="50" y1="127" x2="64" y2="127" />
        <line x1="176" y1="120" x2="188" y2="118" />
        <line x1="176" y1="127" x2="190" y2="127" />
      </g>

      {mood === "angry" && (
        <g>
          <path
            d="M88 113 L107 119 C106 126 100 129 94 128 C89 127 87 120 88 113 Z"
            fill={accent}
            fillOpacity="0.25"
            stroke={accent}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M152 113 L133 119 C134 126 140 129 146 128 C151 127 153 120 152 113 Z"
            fill={accent}
            fillOpacity="0.25"
            stroke={accent}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M111 140 L115.5 136.5 L120 140 L124.5 136.5 L129 140"
            stroke="currentColor"
            strokeOpacity="0.72"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <g className="animate-pulse" stroke={accent} transform="translate(174 28)">
            <path
              d="M3 10 C8 10 10 8 10 3 M21 10 C16 10 14 8 14 3 M3 14 C8 14 10 16 10 21 M21 14 C16 14 14 16 14 21"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </g>
        </g>
      )}

      {mood === "crying" && (
        <g>
          <path
            d="M86 108 Q96 106 105 101"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M154 108 Q144 106 135 101"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <ellipse
            cx="97"
            cy="120"
            rx="7.5"
            ry="8.5"
            fill={accent}
            fillOpacity="0.16"
            stroke={accent}
            strokeWidth="2.4"
          />
          <ellipse
            cx="143"
            cy="120"
            rx="7.5"
            ry="8.5"
            fill={accent}
            fillOpacity="0.16"
            stroke={accent}
            strokeWidth="2.4"
          />
          <circle cx="94.5" cy="117" r="2" fill="currentColor" fillOpacity="0.85" />
          <circle cx="140.5" cy="117" r="2" fill="currentColor" fillOpacity="0.85" />
          <path
            d="M91 131 C91 131 87 138 87 141 A4 4 0 0 0 95 141 C95 138 91 131 91 131 Z"
            fill={accent}
            fillOpacity="0.3"
            stroke={accent}
            strokeWidth="1.8"
            className="animate-pulse"
          />
          <path
            d="M149 131 C149 131 145 138 145 141 A4 4 0 0 0 153 141 C153 138 149 131 149 131 Z"
            fill={accent}
            fillOpacity="0.3"
            stroke={accent}
            strokeWidth="1.8"
            className="animate-pulse"
            style={{ animationDelay: "300ms" }}
          />
          <path
            d="M113 141 Q120 135 127 141"
            stroke="currentColor"
            strokeOpacity="0.65"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </g>
      )}

      {(mood === "sleeping" || mood === "offline") && (
        <g>
          <path
            d="M87 118 Q96 127 105 118"
            stroke="currentColor"
            strokeOpacity="0.82"
            strokeWidth="2.75"
            strokeLinecap="round"
          />
          <path
            d="M135 118 Q144 127 153 118"
            stroke="currentColor"
            strokeOpacity="0.82"
            strokeWidth="2.75"
            strokeLinecap="round"
          />
          <path
            d="M116 138 Q120 142 124 138"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <g fill={accent} fontWeight="700">
            <text x="176" y="56" fontSize="12" opacity="0.65" className="animate-pulse">
              z
            </text>
            <text
              x="188"
              y="42"
              fontSize="16"
              opacity="0.82"
              className="animate-pulse"
              style={{ animationDelay: "250ms" }}
            >
              Z
            </text>
            <text
              x="202"
              y="26"
              fontSize="20"
              opacity="0.95"
              className="animate-pulse"
              style={{ animationDelay: "500ms" }}
            >
              Z
            </text>
          </g>
          {mood === "sleeping" ? (
            <path
              d="M52 46 A10 10 0 1 0 64 58 A8 8 0 1 1 52 46 Z"
              stroke="currentColor"
              strokeOpacity="0.35"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          ) : (
            <g transform="translate(174 122)">
              <circle cx="18" cy="18" r="17" fill="#111114" stroke={accent} strokeWidth="2" />
              <path
                d="M10 15 C14.5 11 21.5 11 26 15 M13 19 C16 16.5 20 16.5 23 19"
                stroke="currentColor"
                strokeOpacity="0.55"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="18" cy="23.5" r="1.5" fill="currentColor" fillOpacity="0.6" />
              <line
                x1="10"
                y1="26"
                x2="26"
                y2="10"
                stroke={accent}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </g>
          )}
        </g>
      )}

      {mood === "searching" && (
        <g>
          <rect
            x="92"
            y="110"
            width="11"
            height="16"
            rx="5.5"
            fill={accent}
            fillOpacity="0.2"
            stroke={accent}
            strokeWidth="2.4"
          />
          <rect
            x="138"
            y="110"
            width="11"
            height="16"
            rx="5.5"
            fill={accent}
            fillOpacity="0.2"
            stroke={accent}
            strokeWidth="2.4"
          />
          <circle cx="99" cy="115" r="2" fill="currentColor" fillOpacity="0.9" />
          <circle cx="145" cy="115" r="2" fill="currentColor" fillOpacity="0.9" />
          <path
            d="M115 138 Q120 142 125 138"
            stroke="currentColor"
            strokeOpacity="0.6"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <g transform="translate(168 112)">
            <circle cx="18" cy="18" r="15" fill="#111114" stroke={accent} strokeWidth="2.6" />
            <path
              d="M12 14 C14 11 17 10 20 11"
              stroke="currentColor"
              strokeOpacity="0.4"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <line
              x1="29"
              y1="29"
              x2="40"
              y2="40"
              stroke={accent}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </g>
          <path
            d="M49 52 L51 57 L56 59 L51 61 L49 66 L47 61 L42 59 L47 57 Z"
            fill={accent}
            fillOpacity="0.55"
          />
        </g>
      )}

      {mood === "happy" && (
        <g>
          <path
            d="M87 122 Q96 111 105 122"
            stroke={accent}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M135 122 Q144 111 153 122"
            stroke={accent}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M112 136 Q116 142 120 137 Q124 142 128 136"
            stroke="currentColor"
            strokeOpacity="0.75"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M48 48 L50.5 55 L57.5 57.5 L50.5 60 L48 67 L45.5 60 L38.5 57.5 L45.5 55 Z"
            fill={accent}
            fillOpacity="0.75"
            className="animate-pulse"
          />
          <path
            d="M192 38 L194 43.5 L199.5 45.5 L194 47.5 L192 53 L190 47.5 L184.5 45.5 L190 43.5 Z"
            fill={accent}
            fillOpacity="0.6"
            className="animate-pulse"
            style={{ animationDelay: "300ms" }}
          />
        </g>
      )}
    </svg>
  );
}

export default function BrandArtPage() {
  const [accent, setAccent] = useState(ACCENT_PRESETS[0].hex);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [copiedMark, setCopiedMark] = useState<string | null>(null);

  const handleCopyMark = (id: string, svg: string) => {
    navigator.clipboard?.writeText(svg);
    setCopiedMark(id);
    setTimeout(() => setCopiedMark(null), 1600);
  };

  const handleDownloadSvg = (mood: MascotMood) => {
    const svg = buildStandaloneSvg(mood, accent);
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `autakimi-ninja-cat-${mood}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyHex = (hex: string) => {
    navigator.clipboard?.writeText(hex);
    setCopiedHex(hex);
    setTimeout(() => setCopiedHex(null), 1600);
  };

  return (
    <main className="min-h-screen bg-[#09090b] text-zinc-100 pt-28 pb-24">
      <div className="max-w-6xl mx-auto px-5 space-y-20">
        {/* Hero */}
        <section className="max-w-3xl space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-white/[0.08] bg-white/[0.03] text-xs font-medium text-zinc-300">
            <Sparkles className="w-3.5 h-3.5 text-rose-400" />
            <span>AutaKimi Brand &amp; Mascot Art</span>
          </div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white">
            Meet the Shinobi Cat.
          </h1>
          <p className="text-base sm:text-lg text-zinc-400 leading-relaxed">
            Our duotone line-art Ninja Cat adapts to every theme inside AutaKimi
            v3 — expressing error, offline, empty, search, and completion states
            with clean vector strokes. Preview all moods below or download the
            official assets.
          </p>
        </section>

        {/* Shinobidex Collectibles (Octodex-style Editions) */}
        <section className="space-y-6">
          <div className="border-b border-white/[0.08] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-semibold text-white">
                Shinobidex Collectibles
              </h2>
              <p className="text-sm text-zinc-400">
                Limited seasonal &amp; milestone editions of the AutaKimi Shinobi Cat.
              </p>
            </div>
            <span className="text-xs font-mono text-zinc-500">
              {SHINOBIDEX_EDITIONS.length} Edition{SHINOBIDEX_EDITIONS.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {SHINOBIDEX_EDITIONS.map((item) => (
              <div
                key={item.number}
                className="group rounded-2xl border border-white/[0.08] bg-[#111114] overflow-hidden hover:border-white/[0.18] transition-all flex flex-col"
              >
                <div className="aspect-square bg-[#0e131f] overflow-hidden relative">
                  <img
                    src={item.image}
                    alt={`${item.number} ${item.name}`}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-[11px] font-medium text-sky-300">
                    {item.edition}
                  </span>
                </div>
                <div className="p-4 flex flex-col gap-3 flex-1 justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span className="text-xs font-mono text-zinc-500 shrink-0">
                        {item.number}:
                      </span>
                      <h3 className="text-sm font-semibold text-white truncate">
                        {item.name}
                      </h3>
                    </div>
                    <a
                      href={item.image}
                      download={item.filename}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.09] text-xs font-medium text-zinc-300 hover:text-white transition-colors shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Art</span>
                    </a>
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Monochrome Brand Marks */}
        <section className="space-y-6">
          <div className="border-b border-white/[0.08] pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-semibold text-white">
                Monochrome Brand Marks
              </h2>
              <p className="text-sm text-zinc-400">
                Minimal 24×24 vector marks engineered for navbars, badges, favicons, and monochrome surfaces.
              </p>
            </div>
            <span className="text-xs font-mono text-zinc-500">
              currentColor · SVG
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {MONOCHROME_MARKS.map((mark) => {
              const isCopied = copiedMark === mark.id;
              return (
                <div
                  key={mark.id}
                  className="rounded-2xl border border-white/[0.08] bg-[#111114] p-6 flex flex-col justify-between gap-5 hover:border-white/[0.16] transition-colors"
                >
                  <div className="grid grid-cols-2 gap-3">
                    <div className="h-32 rounded-xl border border-white/[0.08] bg-[#09090b] text-white flex flex-col items-center justify-center gap-2">
                      <ShinobiMarkSvg variant={mark.id} size={56} />
                      <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                        Dark
                      </span>
                    </div>
                    <div className="h-32 rounded-xl border border-zinc-200 bg-[#fafafa] text-[#09090b] flex flex-col items-center justify-center gap-2">
                      <ShinobiMarkSvg variant={mark.id} size={56} />
                      <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                        Light
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-white">
                          {mark.name}
                        </h3>
                        <p className="text-xs font-mono text-zinc-500">
                          {mark.badge}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 text-zinc-300 bg-white/[0.03] border border-white/[0.06] rounded-lg px-2.5 py-1.5">
                        <span title="16px" className="inline-flex">
                          <ShinobiMarkSvg variant={mark.id} size={16} />
                        </span>
                        <span title="20px" className="inline-flex">
                          <ShinobiMarkSvg variant={mark.id} size={20} />
                        </span>
                        <span title="24px" className="inline-flex">
                          <ShinobiMarkSvg variant={mark.id} size={24} />
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {mark.description}
                    </p>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleCopyMark(mark.id, mark.svg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                      >
                        {isCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied SVG</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy SVG</span>
                          </>
                        )}
                      </button>
                      <a
                        href={mark.href}
                        download={mark.filename}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-xs font-medium text-zinc-200 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download SVG</span>
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Mascot Gallery */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-4">
            <div>
              <h2 className="text-xl font-semibold text-white">
                Mascot Moods (6)
              </h2>
              <p className="text-sm text-zinc-400">
                Switch theme accent to preview how the duotone strokes adapt live.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {ACCENT_PRESETS.map((preset) => {
                const active = accent === preset.hex;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setAccent(preset.hex)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                      active
                        ? "border-white/30 bg-white/[0.08] text-white"
                        : "border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:text-white"
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span className="hidden sm:inline">{preset.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {MASCOT_MOODS.map((item) => (
              <div
                key={item.id}
                className="group rounded-2xl border border-white/[0.08] bg-[#111114] p-6 flex flex-col justify-between gap-5 hover:border-white/[0.16] transition-colors"
              >
                <div className="flex items-center justify-center py-4">
                  <NinjaCatPreview mood={item.id} accent={accent} />
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-semibold text-white">
                        {item.title}
                      </h3>
                      <p className="text-xs font-mono text-zinc-500">
                        {item.context}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadSvg(item.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
                      title={`Download ${item.id} SVG`}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>SVG</span>
                    </button>
                  </div>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Official Banners */}
        <section className="space-y-6">
          <div className="border-b border-white/[0.08] pb-4">
            <h2 className="text-xl font-semibold text-white">
              Official Banners &amp; Key Art
            </h2>
            <p className="text-sm text-zinc-400">
              High-resolution 16:9 artwork for articles, reviews, and community posts.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-white/[0.08] bg-[#111114] overflow-hidden">
              <div className="aspect-video bg-black overflow-hidden">
                <img
                  src="/AutaKimi/images/autakimi-banner.jpg"
                  alt="AutaKimi Official Hero Banner"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    AutaKimi Core Banner
                  </h3>
                  <p className="text-xs text-zinc-500">16:9 · Crimson Shinobi Edition</p>
                </div>
                <a
                  href="/AutaKimi/images/autakimi-banner.jpg"
                  download="autakimi-banner.jpg"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-xs font-medium text-zinc-200 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
              </div>
            </div>

            <div className="rounded-2xl border border-white/[0.08] bg-[#111114] overflow-hidden">
              <div className="aspect-video bg-black overflow-hidden">
                <img
                  src="/AutaKimi/images/winter-v3-banner.jpg"
                  alt="AutaKimi v3.0 Winter Rust Banner"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Winter v3.0 Rust Rewrite Banner
                  </h3>
                  <p className="text-xs text-zinc-500">16:9 · Tauri v2 + Rust Core</p>
                </div>
                <a
                  href="/AutaKimi/images/winter-v3-banner.jpg"
                  download="winter-v3-banner.jpg"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.09] text-xs font-medium text-zinc-200 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Signature Palette */}
        <section className="space-y-6">
          <div className="border-b border-white/[0.08] pb-4">
            <h2 className="text-xl font-semibold text-white">Brand Palette</h2>
            <p className="text-sm text-zinc-400">
              Click any swatch to copy its hex value.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {BRAND_COLORS.map((color) => {
              const isCopied = copiedHex === color.hex;
              return (
                <button
                  key={color.hex}
                  type="button"
                  onClick={() => handleCopyHex(color.hex)}
                  className="text-left rounded-2xl border border-white/[0.08] bg-[#111114] p-3 hover:border-white/20 transition-colors cursor-pointer"
                >
                  <div
                    className="h-20 rounded-xl border border-white/[0.08] mb-3"
                    style={{ backgroundColor: color.hex }}
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">
                        {color.name}
                      </div>
                      <div className="text-[11px] text-zinc-500">{color.role}</div>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-400 shrink-0">
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {color.hex}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
