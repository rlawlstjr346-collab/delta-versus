import fs from "node:fs";
import path from "node:path";

interface CacheEntry<T = unknown> {
  value: T;
  expiresAt: number;
  updatedAt: string;
}

const DEFAULT_CACHE_PATH = ".cache/device-intel.json";
export const CACHE_VERSION = "v2";
export const MAX_LRU_ENTRIES = 250;

const lruStore = new Map<string, CacheEntry>();
let loadedFromPath: string | null = null;

interface CfCacheStorage {
  default?: Cache;
}

export function isCloudflareWorkersRuntime(): boolean {
  if (typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers") {
    return true;
  }
  const cfCaches = (globalThis as unknown as { caches?: CfCacheStorage }).caches;
  if (cfCaches && typeof cfCaches.default !== "undefined") {
    return true;
  }
  if (typeof process === "undefined" || !process.versions?.node) {
    return true;
  }
  return false;
}

function isLocalNodeDiskAllowed(): boolean {
  if (isCloudflareWorkersRuntime()) return false;
  // Local Node dev / test only (never write disk on production serverless/Workers)
  if (process.env.DELTA_CACHE_FILE) return true;
  return process.env.NODE_ENV !== "production";
}

function getCacheFilePath(): string {
  const configured = process.env.DELTA_CACHE_FILE || DEFAULT_CACHE_PATH;
  return path.isAbsolute(configured)
    ? configured
    : path.join(/* turbopackIgnore: true */ process.cwd(), configured);
}

function ensureLocalDiskLoaded(): void {
  if (!isLocalNodeDiskAllowed()) return;
  const filePath = getCacheFilePath();
  if (loadedFromPath === filePath) return;
  loadedFromPath = filePath;
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const now = Date.now();
        for (const [k, entry] of Object.entries(parsed as Record<string, CacheEntry>)) {
          if (!entry || (typeof entry.expiresAt === "number" && now > entry.expiresAt)) continue;
          lruStore.set(k, entry);
          if (lruStore.size > MAX_LRU_ENTRIES) {
            const oldestKey = lruStore.keys().next().value;
            if (oldestKey !== undefined) lruStore.delete(oldestKey);
          }
        }
      }
    }
  } catch {
    // Ignore read/corrupt/EROFS errors safely; memory LRU remains active
  }
}

function persistLocalDisk(): void {
  if (!isLocalNodeDiskAllowed()) return;
  try {
    const filePath = getCacheFilePath();
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const obj: Record<string, CacheEntry> = {};
    for (const [k, v] of lruStore.entries()) {
      obj[k] = v;
    }
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
    fs.renameSync(tmp, filePath);
  } catch {
    // Read-only or restricted runtime (workerd/serverless) — ignore cleanly
  }
}

function enforceLruCap(): void {
  while (lruStore.size > MAX_LRU_ENTRIES) {
    const oldestKey = lruStore.keys().next().value;
    if (oldestKey === undefined) break;
    lruStore.delete(oldestKey);
  }
}

export function getCached<T>(key: string): T | null {
  ensureLocalDiskLoaded();
  const entry = lruStore.get(key);
  if (!entry) return null;
  if (typeof entry.expiresAt === "number" && Date.now() > entry.expiresAt) {
    lruStore.delete(key);
    persistLocalDisk();
    return null;
  }
  // Refresh LRU recency
  lruStore.delete(key);
  lruStore.set(key, entry);
  return entry.value as T;
}

export function setCached<T>(key: string, value: T, ttlMs = 7 * 24 * 60 * 60 * 1000): void {
  ensureLocalDiskLoaded();
  const entry: CacheEntry<T> = {
    value,
    expiresAt: Date.now() + ttlMs,
    updatedAt: new Date().toISOString(),
  };
  if (lruStore.has(key)) lruStore.delete(key);
  lruStore.set(key, entry);
  enforceLruCap();
  persistLocalDisk();
}

export function deleteCached(key: string): void {
  ensureLocalDiskLoaded();
  if (lruStore.delete(key)) {
    persistLocalDisk();
  }
}

export function getLruCacheSize(): number {
  return lruStore.size;
}

/**
 * Cloudflare Workers Cache API (`caches.default`) read helper.
 * Zero-KV safe: cleanly returns null in Node/non-Workers environments.
 */
export async function getEdgeCached<T>(key: string): Promise<T | null> {
  try {
    const cfCache = (globalThis as unknown as { caches?: CfCacheStorage }).caches?.default;
    if (!cfCache) return null;
    const req = new Request(`https://delta-cache.internal/${encodeURIComponent(key)}`, { method: "GET" });
    const res = await cfCache.match(req);
    if (!res) return null;
    const data = (await res.json()) as T;
    // Promote into warm worker isolate LRU
    setCached(key, data, 30 * 60 * 1000);
    return data;
  } catch {
    return null;
  }
}

/**
 * Cloudflare Workers Cache API (`caches.default`) write helper.
 * Zero-KV safe: cleanly no-ops in Node/non-Workers environments.
 */
export async function setEdgeCached<T>(key: string, value: T, ttlSec = 3600): Promise<void> {
  try {
    const cfCache = (globalThis as unknown as { caches?: CfCacheStorage }).caches?.default;
    if (!cfCache) return;
    const req = new Request(`https://delta-cache.internal/${encodeURIComponent(key)}`, { method: "GET" });
    const res = new Response(JSON.stringify(value), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${Math.max(60, Math.round(ttlSec))}`,
      },
    });
    await cfCache.put(req, res);
  } catch {
    // Ignore edge cache put failures safely
  }
}

export function normalizeCacheKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s\-_/+]+/g, " ")
    .replace(/\s+/g, " ");
}
