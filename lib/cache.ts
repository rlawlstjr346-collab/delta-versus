import fs from "node:fs";
import path from "node:path";

interface CacheEntry<T = unknown> {
  value: T;
  expiresAt: number;
  updatedAt: string;
}

type CacheFileMap = Record<string, CacheEntry>;

const DEFAULT_CACHE_PATH = ".cache/device-intel.json";
export const CACHE_VERSION = "v2";

function getCacheFilePath(): string {
  const configured = process.env.DELTA_CACHE_FILE || DEFAULT_CACHE_PATH;
  return path.isAbsolute(configured)
    ? configured
    : path.join(/* turbopackIgnore: true */ process.cwd(), configured);
}

let memoryStore: CacheFileMap | null = null;
let loadedFromPath: string | null = null;

function ensureLoaded(): CacheFileMap {
  const filePath = getCacheFilePath();
  if (memoryStore && loadedFromPath === filePath) return memoryStore;
  loadedFromPath = filePath;
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        memoryStore = parsed as CacheFileMap;
        return memoryStore;
      }
    }
  } catch {
    // Corrupted cache file — start fresh safely
  }
  memoryStore = {};
  return memoryStore;
}

function persist(store: CacheFileMap): void {
  const filePath = getCacheFilePath();
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, filePath);
  } catch {
    // Ignore write failures on read-only environments; memory cache remains active
  }
}

export function getCached<T>(key: string): T | null {
  const store = ensureLoaded();
  const entry = store[key];
  if (!entry) return null;
  if (typeof entry.expiresAt === "number" && Date.now() > entry.expiresAt) {
    delete store[key];
    persist(store);
    return null;
  }
  return entry.value as T;
}

export function setCached<T>(key: string, value: T, ttlMs = 7 * 24 * 60 * 60 * 1000): void {
  const store = ensureLoaded();
  store[key] = {
    value,
    expiresAt: Date.now() + ttlMs,
    updatedAt: new Date().toISOString(),
  };
  persist(store);
}

export function deleteCached(key: string): void {
  const store = ensureLoaded();
  if (key in store) {
    delete store[key];
    persist(store);
  }
}

export function normalizeCacheKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s\-_/+]+/g, " ")
    .replace(/\s+/g, " ");
}
