// D1 device_cache — 검색 확인된 { found: true } 결과만 저장한다.

import type { D1Like } from "./env";
import type { DeviceSpec } from "./types";

export const CACHE_VERSION = "t1";

export function cacheKey(query: string): string {
  return `${CACHE_VERSION}:${query.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim()}`;
}

export async function readCache(db: D1Like | undefined, query: string): Promise<DeviceSpec | null> {
  if (!db) return null;
  try {
    const row = await db.prepare("SELECT payload FROM device_cache WHERE cache_key = ?").bind(cacheKey(query)).first<{ payload: string }>();
    if (!row) return null;
    const spec = JSON.parse(row.payload) as DeviceSpec;
    return Array.isArray(spec.variants) && spec.variants.length > 0 ? spec : null;
  } catch {
    return null;
  }
}

export async function writeCache(db: D1Like | undefined, query: string, spec: DeviceSpec): Promise<void> {
  if (!db) return;
  try {
    await db
      .prepare("INSERT INTO device_cache (cache_key, payload, updated_at) VALUES (?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at")
      .bind(cacheKey(query), JSON.stringify(spec), Date.now())
      .run();
  } catch {
    // 캐시 실패는 응답을 막지 않는다
  }
}
