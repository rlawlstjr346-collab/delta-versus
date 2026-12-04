#!/usr/bin/env node
/**
 * DELTA. KREAM 리퍼비시 전용 스펙 DB → D1 동기화
 *  1) device_cache · alias_dictionary 의 기존 레코드(런타임 웹 수집으로 쌓인 오염 캐시 포함) 전량 삭제
 *  2) data/kream-refurb-specs.json 의 기기별 한/영/리퍼 접두어 별칭을 alias_dictionary 에 적재
 *  3) 각 기기 사양 + D1 chip_benchmarks 실측 점수를 결합한 payload 를 device_cache 에 적재
 *     (lib/refurb.ts 를 esbuild 로 번들해 런타임과 100% 같은 코드로 조립)
 *
 * 사용법: node scripts/seed-refurb.mjs [--local] [--remote]   (생략 시 둘 다)
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DB_NAME = "delta-versus-db";
const args = new Set(process.argv.slice(2));
const targets = args.has("--local") || args.has("--remote") ? ["local", "remote"].filter((t) => args.has(`--${t}`)) : ["local", "remote"];

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "delta-refurb-"));

async function loadRefurbModule() {
  const out = path.join(tmp, "refurb.mjs");
  await build({
    stdin: {
      contents: `export * from "./lib/refurb"; export { cacheKey } from "./lib/cache";`,
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    outfile: out,
    alias: { "@": ROOT },
    logLevel: "error",
  });
  return import(pathToFileURL(out).href);
}

function d1(target, extra) {
  return execFileSync("npx", ["wrangler", "d1", "execute", DB_NAME, `--${target}`, ...extra], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function d1Json(target, sql) {
  const raw = d1(target, ["--json", "--command", sql]);
  const parsed = JSON.parse(raw.slice(raw.indexOf("[")));
  return parsed.flatMap((x) => x.results ?? []);
}

const sqlStr = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const aliasKey = (s) => String(s).normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

const mod = await loadRefurbModule();
const devices = mod.REFURB_DEVICES;
const allKeys = [...new Set(devices.flatMap((d) => mod.benchKeysOf(d).map((x) => x.key)))];
console.log(`[catalog] ${devices.length}종 · 벤치 키 ${allKeys.length}개 · 버전 ${mod.REFURB_CATALOG.version}`);

for (const target of targets) {
  console.log(`\n== ${target} D1 ==`);
  const before = d1Json(target, "SELECT (SELECT COUNT(*) FROM device_cache) AS cache, (SELECT COUNT(*) FROM alias_dictionary) AS alias");
  console.log(`[before] device_cache ${before[0].cache} · alias_dictionary ${before[0].alias}`);

  const rows = d1Json(
    target,
    `SELECT chip_key, part, display_name, cores_info, gb6_single, gb6_multi, gb6_opencl, gb6_metal, gb6_vulkan, cinebench_r23_multi, timespy_graphics, blender_median, source_url, source_name FROM chip_benchmarks WHERE chip_key IN (${allKeys.map(sqlStr).join(",")})`,
  );
  const benchMap = new Map(rows.map((r) => [`${r.chip_key}|${r.part}`, r]));

  const now = Date.now();
  const lines = ["DELETE FROM device_cache;", "DELETE FROM alias_dictionary;"];
  const missing = [];
  let aliasCount = 0;
  for (const d of devices) {
    for (const { key, part } of mod.benchKeysOf(d)) if (!benchMap.has(`${key}|${part}`)) missing.push(`${d.id}:${part}:${key}`);
    const spec = { ...mod.buildRefurbSpec(d, benchMap), fetchedAt: now };
    lines.push(
      `INSERT INTO device_cache (cache_key, payload, updated_at) VALUES (${sqlStr(mod.cacheKey(mod.refurbCacheQuery(d)))}, ${sqlStr(JSON.stringify(spec))}, ${now});`,
    );
    const forms = new Set([d.nameKo, d.name, ...d.aliases, `[S등급] 리퍼비시 ${d.nameKo}`]);
    for (const f of forms) {
      lines.push(
        `INSERT OR IGNORE INTO alias_dictionary (alias_key, alias_text, canonical_en, brand, kind, updated_at) VALUES (${sqlStr(aliasKey(f))}, ${sqlStr(f)}, ${sqlStr(d.name)}, ${sqlStr(d.brand)}, 'model', ${now});`,
      );
      aliasCount++;
    }
  }
  if (missing.length) console.log(`[bench] 폴백 키(첫 키 미존재, 다음 키 또는 점수 없음): ${missing.join(", ")}`);

  const file = path.join(tmp, `seed-${target}.sql`);
  fs.writeFileSync(file, lines.join("\n") + "\n");
  d1(target, ["--file", file, ...(target === "remote" ? ["--yes"] : [])]);

  const after = d1Json(target, "SELECT (SELECT COUNT(*) FROM device_cache) AS cache, (SELECT COUNT(*) FROM alias_dictionary) AS alias");
  console.log(`[after]  device_cache ${after[0].cache} · alias_dictionary ${after[0].alias} (별칭 후보 ${aliasCount})`);
}

fs.rmSync(tmp, { recursive: true, force: true });
