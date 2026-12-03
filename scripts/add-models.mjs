#!/usr/bin/env node
/**
 * DELTA. 선언형 모델 추가 & 로컬·원격 D1 자동 동기화 스크립트
 *
 * 사용법:
 *   node scripts/add-models.mjs "모델명1" "모델명2"   # data/kream-models.json 추가 + 검증 + 로컬/원격 D1 적재
 *   npm run models:sync                                # data/kream-models.json 전체 미적재 모델 일괄 동기화
 *   node scripts/add-models.mjs --refresh "모델명"     # 강제 재수집 후 로컬·원격 D1 갱신
 *   node scripts/add-models.mjs --dry-run              # JSON 등록 목록만 확인
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const MODELS_FILE = path.join(ROOT, "data", "kream-models.json");
const BASE_URL = process.env.DELTA_SYNC_BASE_URL || "https://delta-versus.rlawlstjr346.workers.dev";
const CACHE_VERSION = "t2";

function normKey(s) {
  return String(s ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

/** lib/kream.ts parseKreamQuery 의 cleanQuery 핵심 규칙과 일치 */
function cleanQueryOf(raw) {
  const clean = String(raw ?? "")
    .replace(/\[[^\]]*(?:등급|Grade|쿠폰|사은품|무료배송|빠른배송)[^\]]*\]/gi, " ")
    .replace(/\((?:국내\s*정식\s*발매[^)]*|Korean\s*Ver\.?|SIEK[^)]*|소니\s*코리아[^)]*|\d+colors?)\)/gi, " ")
    .replace(/(?:리퍼비시|refurbished|미개통|자급제|풀박스|납품취소|미개봉|새상품|스탠다드\s*글래스|Standard\s*Glass|나노\s*텍스처|와이파이|Wi-?Fi|셀룰러|Cellular|GPS|4포트|70W\s*USB-?C|96W\s*USB-?C|노이즈\s*캔슬링\s*헤드폰|무선\s*블루투스\s*스피커|블루투스\s*스피커|포터블\s*블루투스\s*스피커|미러리스\s*바디|바디|Body)/gi, " ")
    .replace(/(?:RAM|램|메모리)\s*\d{1,3}\s*(?:GB|G|기가)/gi, " ")
    .replace(/\d{1,3}\s*(?:GB|G|기가)\s*(?:RAM|램|메모리)/gi, " ")
    .replace(/(?:SSD\s*)?\d+(?:\.\d+)?\s*(?:TB|테라|GB|G|기가)\s*(?:SSD)?/gi, " ")
    .replace(/\b(?:SSD|GDDR7|GDDR6X?|FE)\b/gi, " ")
    .replace(/\b\d{1,2}\s*(?:코어|-?core|c)\b/gi, " ")
    .replace(/\b(silver|space\s*gray|space\s*black|midnight|starlight|sky\s*blue|graphite|white|black|blue|pink|green|yellow|purple|red|gold|beige)\b|(?:실버|스페이스\s*그레이|스페이스\s*블랙|미드나이트|스타라이트|스카이블루|그래파이트|화이트|블랙|블루|핑크|그린|옐로우|퍼플|골드|베이지)/gi, " ")
    .replace(/[\/·|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length >= 3 ? clean : raw.replace(/\[[^\]]+\]/g, " ").replace(/\s+/g, " ").trim();
}

function sqlStr(v) {
  return `'${String(v).replace(/'/g, "''")}'`;
}

function execD1Sql(sqlLines, targetFlag) {
  if (sqlLines.length === 0) return;
  const tmp = path.join(os.tmpdir(), `delta_models_${targetFlag.replace(/[^a-z]/g, "")}_${Date.now()}.sql`);
  fs.writeFileSync(tmp, sqlLines.join("\n"), "utf8");
  try {
    execFileSync("npx", ["wrangler", "d1", "execute", "delta-versus-db", targetFlag, "--yes", `--file=${tmp}`], {
      cwd: ROOT,
      stdio: "pipe",
      env: { ...process.env, CI: "1" },
    });
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const refresh = argv.includes("--refresh");
  const dryRun = argv.includes("--dry-run");
  const skipLocal = argv.includes("--remote-only");
  const cliModels = argv.filter((a) => !a.startsWith("--")).map((s) => s.trim()).filter(Boolean);

  const store = JSON.parse(fs.readFileSync(MODELS_FILE, "utf8"));
  const list = Array.isArray(store.models) ? store.models : [];

  // CLI로 새 모델명이 주어지면 data/kream-models.json 에 중복 없이 추가
  let added = 0;
  for (const m of cliModels) {
    const exists = list.some((it) => normKey(it.query) === normKey(m));
    if (!exists) {
      const gradeM = m.match(/\[(S\+|S|A|B)등급\]/i);
      const entry = { query: m };
      if (gradeM) entry.grade = `${gradeM[1].toUpperCase()}등급`;
      list.push(entry);
      added++;
    }
  }
  if (added > 0) {
    store.models = list;
    fs.writeFileSync(MODELS_FILE, JSON.stringify(store, null, 2) + "\n", "utf8");
    console.log(`[JSON] data/kream-models.json 에 신규 모델 ${added}종 추가 (총 ${list.length}종)`);
  }

  const targets = cliModels.length > 0 ? cliModels : list.map((x) => x.query);
  console.log(`[SYNC] 대상 ${targets.length}종 (${refresh ? "강제 재수집" : "캐시 활용 + 미등록 수집"}) -> ${BASE_URL}`);
  if (dryRun) {
    for (const t of targets) console.log("  -", t);
    return;
  }

  const localSql = [];
  let ok = 0;
  let miss = 0;

  for (let i = 0; i < targets.length; i += 3) {
    const batch = targets.slice(i, i + 3);
    await Promise.all(
      batch.map(async (q) => {
        const t0 = Date.now();
        try {
          const url = `${BASE_URL}/api/v1/spec?q=${encodeURIComponent(q)}${refresh ? "&refresh=1" : ""}`;
          const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
          const j = await res.json();
          const ms = Date.now() - t0;
          if (j?.found && j.spec) {
            ok++;
            const cacheKey = `${CACHE_VERSION}:${normKey(cleanQueryOf(q))}`;
            const payload = JSON.stringify({ ...j.spec, query: cleanQueryOf(q) });
            localSql.push(
              `INSERT INTO device_cache (cache_key, payload, updated_at) VALUES (${sqlStr(cacheKey)}, ${sqlStr(payload)}, ${Date.now()}) ON CONFLICT(cache_key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at;`,
            );
            console.log(`  [OK] ${q} (${ms}ms, remote_cached=${j.cached}) -> ${j.spec.name}`);
          } else {
            miss++;
            console.log(`  [MISS] ${q} (${ms}ms) -> ${j?.message ?? res.status}`);
          }
        } catch (e) {
          miss++;
          console.log(`  [ERR] ${q} -> ${e.message}`);
        }
      }),
    );
  }

  // 원격 D1 은 실서버 /api/v1/spec 호출 시 이미 자동 적재됨; 로컬 D1 에도 동일 payload 동기화
  if (!skipLocal && localSql.length > 0) {
    execD1Sql(localSql, "--local");
    console.log(`[D1] 로컬 D1 device_cache ${localSql.length}건 동기화 완료 (원격 D1 자동 반영 완료)`);
  }

  console.log(`\n완료: 성공 ${ok} / 실패 ${miss}`);
  if (miss > 0 && cliModels.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("MODEL SYNC FAILED:", err);
  process.exit(1);
});
