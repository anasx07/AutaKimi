import { DataService } from "@autakimi/sdk";
import {
  extractRawStreamUrls,
  normalizeStreamServers,
  sharedEpisodeStreamCache,
  type EpisodeStreamCacheEntry,
  type NormalizedStreamServer,
  type ServerProbeResult,
} from "@common/services/episodePrefetch.service";

export function normalizeEpisodeMatchKey(value?: string | null): string {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    return decodeURIComponent(raw).replace(/\/+$/, "").toLowerCase();
  } catch {
    return raw.replace(/\/+$/, "").toLowerCase();
  }
}

export function formatEpisodeTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? "0" : ""}${rem}`;
}

export type ServerOption = NormalizedStreamServer & {
  status?: "alive" | "dead" | "checking" | "untested";
  pingMs?: number;
  error?: string;
};

export function mapEntryToServerOptions(
  entry: EpisodeStreamCacheEntry,
): ServerOption[] {
  return entry.servers.map((srv, idx) => {
    const probe = entry.probeResults?.find((p) => p.index === idx);
    return {
      ...srv,
      status: probe ? probe.status : "checking",
      pingMs: probe?.pingMs,
      error: probe?.error,
    };
  });
}

export function resolveEffectiveServerIndex(
  items: ServerOption[],
  preferredIndex: number,
): number {
  const candidate = items[preferredIndex];
  if (candidate && candidate.status === "dead") {
    const aliveDirectIdx = items.findIndex(
      (srv) =>
        srv.status === "alive" && (srv.type === "hls" || srv.type === "mp4"),
    );
    if (aliveDirectIdx !== -1) return aliveDirectIdx;
    const aliveIdx = items.findIndex((srv) => srv.status === "alive");
    if (aliveIdx !== -1) return aliveIdx;
  }
  return preferredIndex;
}

export async function probeMobileServers(
  cacheKey: string,
  entry: EpisodeStreamCacheEntry,
): Promise<ServerProbeResult[]> {
  const results = await Promise.all(
    entry.servers.map(async (srv, i): Promise<ServerProbeResult> => {
      try {
        const probeRes = await DataService.probeStream(
          srv.url,
          srv.headers,
          3000,
        );
        return {
          index: i,
          status: probeRes.alive ? "alive" : "dead",
          pingMs: probeRes.pingMs,
          error: probeRes.error,
        };
      } catch {
        return {
          index: i,
          status: "dead",
          error: "Probe error",
        };
      }
    }),
  );
  sharedEpisodeStreamCache.updateProbeResults(cacheKey, results);
  return results;
}

export async function fetchAndNormalizeMobileEpisode(
  pkg: string,
  targetEpisodeUrl: string,
): Promise<EpisodeStreamCacheEntry> {
  const allExts = await DataService.db.getExtensions();
  const extList = (allExts as any)?.value || allExts || [];
  const ext = extList.find((e: any) => e.pkg === pkg);
  if (!ext?.code) throw new Error("Extension not found");

  const result: any = await DataService.executeExtension({
    pkg,
    code: ext.code,
    contextArgs: { type: "fetchPages", chapterUrl: targetEpisodeUrl },
  });

  if (result && typeof result === "object" && result.ok === false) {
    throw new Error(
      result.error || "Extension failed to resolve episode streams",
    );
  }

  const rawUrls = extractRawStreamUrls(result);
  if (!rawUrls || rawUrls.length === 0) {
    const debugInfo = result?.pages?.debug || result?.debug;
    if (debugInfo?.isBlocked) {
      throw new Error(
        "Cloudflare challenge blocked this episode page. Tap Resolve CF to continue.",
      );
    }
    throw new Error("No streaming servers found for this episode");
  }

  const parsedServers = normalizeStreamServers(rawUrls);
  if (parsedServers.length === 0) {
    throw new Error(
      "No playable video streams found (ad-only feeds filtered)",
    );
  }

  return {
    servers: parsedServers,
    fetchedAt: Date.now(),
  };
}
