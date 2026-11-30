import { getCached, getEdgeCached, normalizeCacheKey, setCached, setEdgeCached } from "./cache";
import { detectCategory } from "./category";
import { buildVideoQueries } from "./videoQueries";
import type { CategoryKey, VideoBucketResult, VideoItem, VideosResponse } from "./types";

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";

const PIPED_INSTANCES = [
  "https://pipedapi.kavin.rocks",
  "https://pipedapi.adminforge.de",
];

const INVIDIOUS_INSTANCES = [
  "https://inv.nadeko.net",
  "https://yewtu.be",
];

function parseDurationToSec(text: string | null | undefined): number | null {
  if (!text) return null;
  const trimmed = text.trim();
  // ISO 8601 (PT12M34S)
  if (/^PT/i.test(trimmed)) {
    const h = Number(trimmed.match(/(\d+)H/i)?.[1] ?? 0);
    const m = Number(trimmed.match(/(\d+)M/i)?.[1] ?? 0);
    const s = Number(trimmed.match(/(\d+)S/i)?.[1] ?? 0);
    const total = h * 3600 + m * 60 + s;
    return total > 0 ? total : null;
  }
  // Colon format (1:02:03 or 12:34)
  const parts = trimmed.split(":").map((p) => Number(p.replace(/[^\d]/g, "")));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function formatDurationFromSec(sec: number | null): string | null {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return null;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function getYoutubeApiKey(): string | null {
  const k = (process.env.YOUTUBE_API_KEY || "").trim();
  return k.length > 10 ? k : null;
}

function extractText(node: unknown): string | null {
  if (!node || typeof node !== "object") return null;
  const obj = node as { simpleText?: string; runs?: Array<{ text?: string }> };
  if (typeof obj.simpleText === "string" && obj.simpleText.trim()) return obj.simpleText.trim();
  if (Array.isArray(obj.runs)) {
    const joined = obj.runs.map((r) => r.text ?? "").join("").trim();
    return joined || null;
  }
  return null;
}

function collectVideoRenderers(
  root: unknown,
  resolver: "innertube" | "html",
  out: VideoItem[] = [],
  seen = new Set<string>()
): VideoItem[] {
  if (!root || typeof root !== "object") return out;
  if (Array.isArray(root)) {
    for (const el of root) collectVideoRenderers(el, resolver, out, seen);
    return out;
  }

  const rec = root as Record<string, unknown>;
  if (rec.videoRenderer && typeof rec.videoRenderer === "object") {
    const vr = rec.videoRenderer as Record<string, unknown>;
    const videoId = typeof vr.videoId === "string" ? vr.videoId : "";
    if (VIDEO_ID_RE.test(videoId) && !seen.has(videoId)) {
      const title = extractText(vr.title);
      if (title) {
        seen.add(videoId);
        const durationText = extractText(vr.lengthText);
        const durationSec = parseDurationToSec(durationText);
        const channelName = extractText(vr.ownerText) ?? extractText(vr.longBylineText) ?? extractText(vr.shortBylineText);
        const publishedText = extractText(vr.publishedTimeText);
        const viewCountText = extractText(vr.shortViewCountText) ?? extractText(vr.viewCountText);
        out.push({
          videoId,
          title,
          channelName,
          publishedText,
          durationText,
          durationSec,
          viewCountText,
          thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          verified: false,
          resolver,
        });
      }
    }
  }

  for (const val of Object.values(rec)) {
    if (val && typeof val === "object") {
      collectVideoRenderers(val, resolver, out, seen);
    }
  }
  return out;
}

async function resolveViaYoutubeDataApi(query: string, lang: "ko" | "global"): Promise<VideoItem[]> {
  const apiKey = getYoutubeApiKey();
  if (!apiKey) return [];

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const searchUrl = new URL("https://www.googleapis.com/youtube/v3/search");
    searchUrl.searchParams.set("part", "snippet");
    searchUrl.searchParams.set("type", "video");
    searchUrl.searchParams.set("maxResults", "10");
    searchUrl.searchParams.set("q", query);
    searchUrl.searchParams.set("relevanceLanguage", lang === "ko" ? "ko" : "en");
    searchUrl.searchParams.set("regionCode", lang === "ko" ? "KR" : "US");

    const res = await fetch(searchUrl, {
      signal: ctrl.signal,
      headers: { "X-Goog-Api-Key": apiKey },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{
        id?: { videoId?: string };
        snippet?: { title?: string; channelTitle?: string; publishedAt?: string };
      }>;
    };
    const rawItems = (data.items ?? []).filter((it) => VIDEO_ID_RE.test(it.id?.videoId ?? ""));
    if (rawItems.length === 0) return [];

    const ids = rawItems.map((it) => it.id!.videoId!).join(",");
    const detailUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
    detailUrl.searchParams.set("part", "contentDetails,statistics");
    detailUrl.searchParams.set("id", ids);

    const detailsMap = new Map<string, { durationSec: number | null; viewCountText: string | null }>();
    try {
      const dRes = await fetch(detailUrl, {
        signal: ctrl.signal,
        headers: { "X-Goog-Api-Key": apiKey },
      });
      if (dRes.ok) {
        const dData = (await dRes.json()) as {
          items?: Array<{
            id?: string;
            contentDetails?: { duration?: string };
            statistics?: { viewCount?: string };
          }>;
        };
        for (const d of dData.items ?? []) {
          if (!d.id) continue;
          const sec = parseDurationToSec(d.contentDetails?.duration);
          const vc = d.statistics?.viewCount ? `${Number(d.statistics.viewCount).toLocaleString("ko-KR")} views` : null;
          detailsMap.set(d.id, { durationSec: sec, viewCountText: vc });
        }
      }
    } catch {
      // Optional enrichment
    }

    return rawItems.map((it) => {
      const videoId = it.id!.videoId!;
      const det = detailsMap.get(videoId);
      const durationSec = det?.durationSec ?? null;
      return {
        videoId,
        title: it.snippet?.title ?? "",
        channelName: it.snippet?.channelTitle ?? null,
        publishedText: it.snippet?.publishedAt ? it.snippet.publishedAt.slice(0, 10) : null,
        durationText: formatDurationFromSec(durationSec),
        durationSec,
        viewCountText: det?.viewCountText ?? null,
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        verified: false,
        resolver: "youtube-api",
      };
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function resolveViaInnerTube(query: string, lang: "ko" | "global"): Promise<VideoItem[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        "User-Agent": UA,
        "Accept-Language": lang === "ko" ? "ko-KR,ko;q=0.9,en;q=0.5" : "en-US,en;q=0.9",
        Origin: "https://www.youtube.com",
        Referer: "https://www.youtube.com/",
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: "WEB",
            clientVersion: "2.20250215.01.00",
            hl: lang === "ko" ? "ko" : "en",
            gl: lang === "ko" ? "KR" : "US",
          },
        },
        query,
      }),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    return collectVideoRenderers(data, "innertube");
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function resolveViaHtml(query: string, lang: "ko" | "global"): Promise<VideoItem[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": UA,
        "Accept-Language": lang === "ko" ? "ko-KR,ko;q=0.9,en;q=0.5" : "en-US,en;q=0.9",
        Cookie: "CONSENT=YES+cb.20230531-04-p0.en+FX+908",
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match =
      html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/) ??
      html.match(/window\["ytInitialData"\]\s*=\s*(\{[\s\S]*?\});/);
    if (!match) return [];
    const parsed = JSON.parse(match[1]) as unknown;
    return collectVideoRenderers(parsed, "html");
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function resolveViaPiped(query: string): Promise<VideoItem[]> {
  for (const base of PIPED_INSTANCES) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(`${base}/search?q=${encodeURIComponent(query)}&filter=videos`, {
        signal: ctrl.signal,
        headers: { "User-Agent": UA },
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        items?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          uploadedDate?: string;
          duration?: number;
          views?: number;
        }>;
      };
      const out: VideoItem[] = [];
      for (const it of data.items ?? []) {
        const id = it.url?.match(/[?&]v=([A-Za-z0-9_-]{11})/)?.[1] ?? "";
        if (!VIDEO_ID_RE.test(id) || !it.title) continue;
        const sec = typeof it.duration === "number" && it.duration > 0 ? it.duration : null;
        out.push({
          videoId: id,
          title: it.title,
          channelName: it.uploaderName ?? null,
          publishedText: it.uploadedDate ?? null,
          durationText: formatDurationFromSec(sec),
          durationSec: sec,
          viewCountText: typeof it.views === "number" && it.views > 0 ? `${it.views.toLocaleString("ko-KR")} views` : null,
          thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          verified: false,
          resolver: "piped",
        });
      }
      if (out.length > 0) return out;
    } catch {
      // Try next instance
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

async function resolveViaInvidious(query: string): Promise<VideoItem[]> {
  for (const base of INVIDIOUS_INSTANCES) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(`${base}/api/v1/search?q=${encodeURIComponent(query)}&type=video`, {
        signal: ctrl.signal,
        headers: { "User-Agent": UA },
      });
      if (!res.ok) continue;
      const data = (await res.json()) as Array<{
        videoId?: string;
        title?: string;
        author?: string;
        publishedText?: string;
        lengthSeconds?: number;
        viewCountText?: string;
      }>;
      const out: VideoItem[] = [];
      for (const it of Array.isArray(data) ? data : []) {
        if (!VIDEO_ID_RE.test(it.videoId ?? "") || !it.title) continue;
        const sec = typeof it.lengthSeconds === "number" && it.lengthSeconds > 0 ? it.lengthSeconds : null;
        out.push({
          videoId: it.videoId!,
          title: it.title,
          channelName: it.author ?? null,
          publishedText: it.publishedText ?? null,
          durationText: formatDurationFromSec(sec),
          durationSec: sec,
          viewCountText: it.viewCountText ?? null,
          thumbnailUrl: `https://i.ytimg.com/vi/${it.videoId}/hqdefault.jpg`,
          verified: false,
          resolver: "invidious",
        });
      }
      if (out.length > 0) return out;
    } catch {
      // Try next instance
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
}

async function verifyVideoOEmbed(videoId: string): Promise<boolean> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4500);
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      {
        signal: ctrl.signal,
        headers: { "User-Agent": UA },
      }
    );
    return res.status === 200;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function extractDeviceTokens(targets: string[]): string[] {
  const stopWords = new Set(["the", "and", "pro", "plus", "ultra", "max", "mini", "gen", "조립", "pc", "데스크톱"]);
  const tokens = new Set<string>();
  for (const t of targets) {
    for (const part of t.toLowerCase().split(/[\s\-_/()+]+/)) {
      const clean = part.trim();
      if (clean.length >= 2 && !stopWords.has(clean)) tokens.add(clean);
    }
  }
  return [...tokens];
}

function filterAndRankVideos(
  items: VideoItem[],
  relevanceTargets: string[],
  excludeShorts: boolean
): VideoItem[] {
  const deduped: VideoItem[] = [];
  const seen = new Set<string>();

  for (const it of items) {
    if (!VIDEO_ID_RE.test(it.videoId) || seen.has(it.videoId)) continue;
    if (excludeShorts) {
      if (it.durationSec !== null && it.durationSec < 60) continue;
      if (/#shorts\b/i.test(it.title)) continue;
    }
    seen.add(it.videoId);
    deduped.push(it);
  }

  const tokens = extractDeviceTokens(relevanceTargets);
  if (tokens.length === 0) return deduped;

  const scored = deduped.map((it) => {
    const hay = `${it.title} ${it.channelName ?? ""}`.toLowerCase();
    let hits = 0;
    for (const tok of tokens) {
      if (hay.includes(tok)) hits++;
    }
    return { item: it, hits };
  });

  const relevant = scored.filter((s) => s.hits > 0).sort((a, b) => b.hits - a.hits);
  return relevant.length > 0 ? relevant.map((s) => s.item) : deduped;
}

export async function searchRealYouTubeVideos(
  query: string,
  options: {
    lang?: "ko" | "global";
    limit?: number;
    excludeShorts?: boolean;
    relevanceTargets?: string[];
  } = {}
): Promise<VideoItem[]> {
  const lang = options.lang ?? "ko";
  const limit = options.limit ?? 4;
  const excludeShorts = options.excludeShorts ?? true;
  const relevanceTargets = options.relevanceTargets ?? [query];

  // Multi-tier resolution pipeline
  let candidates = await resolveViaYoutubeDataApi(query, lang);
  if (candidates.length === 0) candidates = await resolveViaInnerTube(query, lang);
  if (candidates.length === 0) candidates = await resolveViaHtml(query, lang);
  if (candidates.length === 0) candidates = await resolveViaPiped(query);
  if (candidates.length === 0) candidates = await resolveViaInvidious(query);

  if (candidates.length === 0) return [];

  const filtered = filterAndRankVideos(candidates, relevanceTargets, excludeShorts);
  const topPool = filtered.slice(0, Math.max(limit * 2, 6));

  // Verify real existence via oEmbed HTTP 200 in parallel
  const verifiedChecks = await Promise.all(
    topPool.map(async (item) => ({
      item,
      ok: await verifyVideoOEmbed(item.videoId),
    }))
  );

  const verified: VideoItem[] = [];
  for (const { item, ok } of verifiedChecks) {
    if (ok) {
      verified.push({ ...item, verified: true });
      if (verified.length >= limit) break;
    }
  }

  return verified;
}

export async function resolveVideoBuckets(params: {
  mode: "single" | "compare";
  a: string;
  b?: string | null;
  category?: CategoryKey;
  lang?: "ko" | "global";
  excludeShorts?: boolean;
  forceRefresh?: boolean;
  limitPerBucket?: number;
}): Promise<VideosResponse> {
  const lang = params.lang ?? "ko";
  const category = params.category ?? detectCategory(params.a);
  const excludeShorts = params.excludeShorts ?? true;
  const limit = params.limitPerBucket ?? 4;
  const qLabel = params.mode === "compare" && params.b ? `${params.a} vs ${params.b}` : params.a;

  const cacheKey = `videos:v1:${params.mode}:${lang}:${category}:${excludeShorts ? "noshort" : "all"}:${normalizeCacheKey(
    qLabel
  )}`;

  if (!params.forceRefresh) {
    const cached = getCached<VideosResponse>(cacheKey) ?? (await getEdgeCached<VideosResponse>(cacheKey));
    if (cached && cached.buckets.some((b) => b.videos.length > 0)) {
      return { ...cached, cached: true };
    }
  }

  const specs = buildVideoQueries({
    mode: params.mode,
    a: params.a,
    b: params.b,
    category,
    lang,
  });

  const resolvedBuckets: VideoBucketResult[] = await Promise.all(
    specs.map(async (spec) => {
      const videos = await searchRealYouTubeVideos(spec.query, {
        lang,
        limit,
        excludeShorts,
        relevanceTargets: spec.relevanceTargets,
      });
      return {
        bucket: spec.bucket,
        label: spec.label,
        query: spec.query,
        videos,
      };
    })
  );

  // Deduplicate videoIds across buckets so users don't see identical cards repeated
  const globalSeen = new Set<string>();
  for (const bucket of resolvedBuckets) {
    bucket.videos = bucket.videos.filter((v) => {
      if (globalSeen.has(v.videoId)) return false;
      globalSeen.add(v.videoId);
      return true;
    });
  }

  const response: VideosResponse = {
    q: qLabel,
    mode: params.mode,
    lang,
    category,
    buckets: resolvedBuckets,
    cached: false,
  };

  if (resolvedBuckets.some((b) => b.videos.length > 0)) {
    setCached(cacheKey, response, 24 * 60 * 60 * 1000);
    void setEdgeCached(cacheKey, response, 24 * 60 * 60);
  }

  return response;
}
