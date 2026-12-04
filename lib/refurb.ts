// DELTA. KREAM 리퍼비시 전용 사전 검증 스펙 DB
//   - data/kream-refurb-specs.json(제조사 공식 출고 사양 고정값)만 사용한다. 런타임 웹 크롤링·LLM 합성 0%.
//   - 벤치마크는 D1 chip_benchmarks 의 지정 chip_key 실측 점수만 결합한다.
//   - 시드 스크립트(scripts/seed-refurb.mjs)와 런타임이 같은 코드로 스펙을 만든다.

import catalog from "@/data/kream-refurb-specs.json";
import { rowToBenchmarks, type ChipBenchRow } from "./bench";
import { readCache, writeCache } from "./cache";
import type { D1Like } from "./env";
import { parseKreamQuery } from "./kream";
import { slug } from "./normalize";
import type { Benchmark, Category, DeviceSpec, PhysMap, Source, SpecResponse } from "./types";

export const REFURB_ONLY_MESSAGE =
  "KREAM 리퍼비시 대상 기기만 지원합니다. 검색창에서 리퍼비시 취급 모델(맥북·아이폰·아이패드·갤럭시·그램·씽크패드 등)을 검색해 보세요.";

interface RefurbPart {
  name: string;
  detail?: string;
  bench: string[];
}

export interface RefurbDevice {
  id: string;
  name: string;
  nameKo: string;
  brand: string;
  category: string;
  year: number;
  src: string;
  aliases: string[];
  cpus: RefurbPart[];
  gpus: RefurbPart[];
  displays: Array<{ label: string; sizeInch?: number; resolution?: string; refreshHz?: number; brightnessNits?: number }>;
  ram: { type: string; gb: number[] };
  storage: number[];
  batteries: Array<{ label: string; wh?: number; mah?: number }>;
  physical: PhysMap;
}

interface RefurbCatalog {
  version: string;
  sources: Record<string, { title: string; url: string }>;
  devices: RefurbDevice[];
}

export const REFURB_CATALOG = catalog as unknown as RefurbCatalog;
export const REFURB_DEVICES: readonly RefurbDevice[] = REFURB_CATALOG.devices;

// ── 검색어 정규화 ──
// 한글·영문·리퍼 접두어·브랜드·단위 표기 차이를 하나의 압축 키로 맞춘다.
// 예) "[S등급] 리퍼비시 맥북 프로 14인치 M4" = "MacBook Pro 14 M4" → "macbookpro14m4"

const KO_TOKENS: Array<[string, string]> = [
  ["갤럭시북", " galaxy book "],
  ["갤럭시", " galaxy "],
  ["맥북", " macbook "],
  ["맥 미니", " mac mini "],
  ["맥미니", " mac mini "],
  ["아이폰", " iphone "],
  ["아이패드", " ipad "],
  ["에어팟", " airpods "],
  ["애플워치", " apple watch "],
  ["애플 워치", " apple watch "],
  ["씽크패드", " thinkpad "],
  ["싱크패드", " thinkpad "],
  ["띵크패드", " thinkpad "],
  ["닌텐도", " nintendo "],
  ["스위치", " switch "],
  ["오라 에디션", " aura edition "],
  ["플러스", " plus "],
  ["울트라", " ultra "],
  ["프로", " pro "],
  ["에어", " air "],
  ["미니", " mini "],
  ["맥스", " max "],
  ["엣지", " edge "],
  ["카본", " carbon "],
  ["그램", " gram "],
  ["워치", " watch "],
  ["플립", " flip "],
  ["폴드", " fold "],
  ["탭", " tab "],
  ["북", " book "],
  ["애플", " apple "],
  ["삼성", " samsung "],
  ["레노버", " lenovo "],
  ["엘지", " lg "],
  ["소니", " sony "],
];

const YEAR_RE = /\b20[12]\d\b/g;

function tokenize(input: string): string {
  let t = input.normalize("NFKC").toLowerCase();
  t = t
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/[sab]\+?\s*등급/g, " ")
    .replace(/리퍼비시|리퍼|refurbished|refurb|자급제|공기계|미개봉|새상품|정품|국내\s*정식\s*발매/g, " ");
  for (const [ko, en] of KO_TOKENS) t = t.split(ko).join(en);
  t = t
    .replace(/(\d+)\s*세대/g, " gen $1 ")
    .replace(/(\d+)(?:st|nd|rd|th)\s*generation/g, " gen $1 ")
    .replace(/\bgen(?:eration)?\s*(\d+)/g, " gen$1 ")
    .replace(/\bg(\d{1,2})\b/g, " gen$1 ")
    .replace(/(\d+(?:\.\d)?)\s*(?:인치|형|-?\s*inch(?:es)?\b|["”])/g, "$1 ")
    .replace(/\+/g, " plus ")
    .replace(/\b(?:apple|samsung|lenovo|lg|sony|nintendo|electronics|5g|lte|wi-?fi|cellular|셀룰러|와이파이|model|모델)\b/g, " ");
  return t.replace(/\s+/g, " ").trim();
}

const compact = (t: string) => t.replace(/[^a-z0-9가-힣]+/g, "");

/** 검색어 → 압축 매칭 키 (연식 포함 / 연식 제외) */
export function refurbKeys(input: string): { full: string; noYear: string } {
  const t = tokenize(input);
  return { full: compact(t), noYear: compact(t.replace(YEAR_RE, " ")) };
}

/** 한글 원문 부분 입력(자동완성)용 압축 키 */
const rawCompact = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^a-z0-9가-힣]+/g, "");

function surfaceForms(d: RefurbDevice): string[] {
  return [d.name, d.nameKo, ...d.aliases];
}

interface AliasIndex {
  full: Map<string, RefurbDevice>;
  noYear: Map<string, RefurbDevice>;
}

let indexMemo: AliasIndex | null = null;

/** 별칭 인덱스 — 연식 없는 키가 여러 기기와 겹치면 가장 최신 연식 기기로 확정한다 */
export function aliasIndex(): AliasIndex {
  if (indexMemo) return indexMemo;
  const full = new Map<string, RefurbDevice>();
  const noYear = new Map<string, RefurbDevice>();
  for (const d of REFURB_DEVICES) {
    for (const s of surfaceForms(d)) {
      const k = refurbKeys(s);
      if (k.full && !full.has(k.full)) full.set(k.full, d);
      if (k.noYear) {
        const prev = noYear.get(k.noYear);
        if (!prev || (prev.id !== d.id && d.year > prev.year)) noYear.set(k.noYear, d);
      }
    }
  }
  indexMemo = { full, noYear };
  return indexMemo;
}

/** 검색어 → 리퍼비시 등록 기기 (KREAM 상품명 노이즈 제거 후 정확 별칭 매칭) */
export function findRefurbDevice(query: string): RefurbDevice | null {
  const raw = query.replace(/\s+/g, " ").trim();
  if (!raw) return null;
  const idx = aliasIndex();
  const clean = parseKreamQuery(raw).cleanQuery || raw;
  for (const cand of [clean, raw]) {
    const k = refurbKeys(cand);
    const hit = idx.full.get(k.full) ?? idx.noYear.get(k.noYear) ?? idx.full.get(k.noYear);
    if (hit) return hit;
  }
  return null;
}

/** 자동완성 — 입력 일부가 기기 별칭(정규화 키 또는 한글 원문)에 포함되면 추천한다 */
export function suggestRefurb(input: string, limit = 8): RefurbDevice[] {
  const raw = input.replace(/\s+/g, " ").trim();
  if (!raw) return [];
  const clean = parseKreamQuery(raw).cleanQuery || raw;
  const qKey = refurbKeys(clean).full;
  const qRaw = rawCompact(clean);
  if (!qKey && !qRaw) return [];
  const scored: Array<{ d: RefurbDevice; score: number }> = [];
  for (const d of REFURB_DEVICES) {
    let best = 0;
    for (const s of surfaceForms(d)) {
      const k = refurbKeys(s).full;
      const r = rawCompact(s);
      if (qKey && k === qKey) best = Math.max(best, 4);
      else if (qKey && k.startsWith(qKey)) best = Math.max(best, 3);
      else if (qRaw && r.startsWith(qRaw)) best = Math.max(best, 3);
      else if (qKey && qKey.length >= 2 && k.includes(qKey)) best = Math.max(best, 2);
      else if (qRaw && r.includes(qRaw)) best = Math.max(best, 1);
    }
    if (best > 0) scored.push({ d, score: best });
  }
  scored.sort((a, b) => b.score - a.score || b.d.year - a.d.year);
  return scored.slice(0, limit).map((x) => x.d);
}

// ── DeviceSpec 조립 ──

const CATEGORIES: Category[] = ["laptop", "desktop", "phone", "tablet", "camera", "audio", "wearable", "console", "other"];

/** bench 항목 "chip_key" 또는 "chip_key@metal|opencl|vulkan" */
function parseBenchSpec(spec: string): { key: string; api?: "metal" | "opencl" | "vulkan" } {
  const [key, api] = spec.split("@");
  return api === "metal" || api === "opencl" || api === "vulkan" ? { key, api } : { key };
}

const storageLabel =(gb: number, pc: boolean) => `${gb >= 1024 && gb % 1024 === 0 ? `${gb / 1024}TB` : `${gb}GB`}${pc ? " SSD" : ""}`;

/** 출고 실사양만으로 단일 세대 DeviceSpec 을 만든다 (상단 타 기종 라인업 · 임의 RAM 단계 없음) */
export function buildRefurbSpec(d: RefurbDevice, benches: Map<string, ChipBenchRow> = new Map()): DeviceSpec {
  const category = CATEGORIES.includes(d.category as Category) ? (d.category as Category) : "other";
  const pc = category === "laptop" || category === "desktop";
  const benchUrls = new Map<string, string>();

  const partBench = (p: RefurbPart, part: "cpu" | "gpu"): Benchmark[] => {
    for (const spec of p.bench) {
      const { key, api } = parseBenchSpec(spec);
      const found = benches.get(`${key}|${part}`);
      if (!found) continue;
      // "a16@metal" 처럼 API 를 지정하면 그 열만 쓴다 (iOS 칩에 섞인 OpenCL·Vulkan 표본으로 인한 세대 역전 방지)
      const row: ChipBenchRow = api
        ? { ...found, gb6_opencl: api === "opencl" ? found.gb6_opencl : null, gb6_vulkan: api === "vulkan" ? found.gb6_vulkan : null, gb6_metal: api === "metal" ? found.gb6_metal : null }
        : found;
      const list = rowToBenchmarks(row);
      if (list.length === 0) continue;
      if (row.source_url) benchUrls.set(row.source_url, row.source_name || "Benchmark DB");
      return list;
    }
    return [];
  };

  const official = REFURB_CATALOG.sources[d.src];
  const sources: Source[] = official ? [{ title: official.title, url: official.url, kind: "official" }] : [];

  const variant = {
    id: `v-${d.id}`,
    label: String(d.year),
    year: d.year,
    cpus: d.cpus.map((c) => ({ id: slug(c.name), name: c.name, ...(c.detail ? { detail: c.detail } : {}), benchmarks: partBench(c, "cpu") })),
    gpus: d.gpus.map((g) => ({
      id: slug(g.name),
      name: g.name,
      kind: "integrated" as const,
      ...(g.detail ? { detail: g.detail } : {}),
      benchmarks: partBench(g, "gpu"),
    })),
    displays: d.displays.map((x) => ({ id: slug(x.label), ...x })),
    rams: d.ram.gb.map((gb) => {
      const label = `${gb}GB${d.ram.type ? ` ${d.ram.type}` : ""}`;
      return { id: slug(label), label, gb };
    }),
    storages: d.storage.map((gb) => {
      const label = storageLabel(gb, pc);
      return { id: slug(label), label, gb };
    }),
    batteries: d.batteries.map((b) => ({ id: slug(b.label), ...b })),
    physical: { ...d.physical },
    specGroups: [],
  };

  for (const [url, title] of benchUrls) {
    if (!sources.some((s) => s.url === url)) sources.push({ title, url, kind: "benchmark" });
  }

  return {
    query: d.nameKo,
    name: d.name,
    brand: d.brand,
    category,
    variants: [variant],
    sources,
    fetchedAt: 0,
  };
}

/** 기기가 참조하는 chip_benchmarks (chip_key, part) 목록 */
export function benchKeysOf(d: RefurbDevice): Array<{ key: string; part: "cpu" | "gpu" }> {
  const out: Array<{ key: string; part: "cpu" | "gpu" }> = [];
  for (const c of d.cpus) for (const k of c.bench) out.push({ key: parseBenchSpec(k).key, part: "cpu" });
  for (const g of d.gpus) for (const k of g.bench) out.push({ key: parseBenchSpec(k).key, part: "gpu" });
  return out;
}

/** D1 chip_benchmarks 0ms 조회 → `${chip_key}|${part}` 맵 */
export async function loadBenchRows(db: D1Like | undefined, keys: string[]): Promise<Map<string, ChipBenchRow>> {
  const out = new Map<string, ChipBenchRow>();
  const uniq = [...new Set(keys)].filter(Boolean);
  if (!db || uniq.length === 0) return out;
  for (let i = 0; i < uniq.length; i += 60) {
    const slice = uniq.slice(i, i + 60);
    const res = await db
      .prepare(
        `SELECT chip_key, part, display_name, cores_info, gb6_single, gb6_multi, gb6_opencl, gb6_metal, gb6_vulkan, cinebench_r23_multi, timespy_graphics, blender_median, source_url, source_name FROM chip_benchmarks WHERE chip_key IN (${slice.map(() => "?").join(",")})`,
      )
      .bind(...slice)
      .all<ChipBenchRow>();
    for (const r of res.results ?? []) out.set(`${r.chip_key}|${r.part}`, r);
  }
  return out;
}

/** device_cache 키 — 카탈로그 버전이 바뀌면 자동으로 새 키를 쓴다 */
export const refurbCacheQuery = (d: RefurbDevice) => `refurb:${REFURB_CATALOG.version}:${d.id}`;

/**
 * /api/v1/spec 리퍼비시 전용 해석기 — 외부 웹 수집 없이
 *   ① 별칭 매칭 → ② D1 device_cache(시드 적재본) → ③ 없으면 카탈로그 + D1 chip_benchmarks 결합 후 저장
 */
export async function resolveRefurbSpec(
  db: D1Like | undefined,
  query: string,
  opts: { refresh?: boolean; onStage?: (stage: number) => void } = {},
): Promise<SpecResponse> {
  const rawQ = query.replace(/\s+/g, " ").trim().slice(0, 140);
  opts.onStage?.(1);
  const d = findRefurbDevice(rawQ);
  if (!d) return { found: false, message: REFURB_ONLY_MESSAGE };

  const ck = refurbCacheQuery(d);
  if (!opts.refresh) {
    const hit = await readCache(db, ck);
    if (hit) return { found: true, spec: { ...hit, query: rawQ }, cached: true };
  }

  opts.onStage?.(4);
  let rows = new Map<string, ChipBenchRow>();
  try {
    rows = await loadBenchRows(
      db,
      benchKeysOf(d).map((x) => x.key),
    );
  } catch {
    // 벤치 DB 장애 시 사양만으로 응답
  }
  const spec = buildRefurbSpec(d, rows);
  opts.onStage?.(5);
  if (rows.size > 0) await writeCache(db, ck, spec);
  return { found: true, spec: { ...spec, query: rawQ }, cached: false };
}

const PC_CATS = ["laptop", "desktop"];
const MOBILE_CATS = ["phone"];
const TABLET_CATS = ["tablet"];

/**
 * 리퍼 매물 비교 알약 — 지금 보는 기기와 같은 군(노트북·데스크톱 / 폰 / 태블릿 / 기타)의 경쟁·전작 매물.
 * 같은 카테고리 → 같은 라인(이름 앞 두 단어) → 같은 브랜드 → 연식이 가까운 순.
 */
export function relatedRefurb(current: string, category: string, limit = 8): RefurbDevice[] {
  const cur = findRefurbDevice(current);
  const cat = cur?.category ?? category;
  const group = [PC_CATS, MOBILE_CATS, TABLET_CATS].find((g) => g.includes(cat)) ?? REFURB_DEVICES.map((d) => d.category).filter((c) => ![...PC_CATS, ...MOBILE_CATS, ...TABLET_CATS].includes(c));
  const line = (d: RefurbDevice) => d.name.split(" ").slice(0, 3).join(" ").replace(/\s+(?:\d+|M\d.*)$/, "");
  const year = cur?.year ?? new Date().getFullYear();
  // 기본형 Apple Mx 칩 기기라면, 같은 세대 상위 칩(Mx Pro) 맥북 프로 14 를 맨 앞에 — 기본형 vs Pro 격차를 바로 비교
  const chipOf = (d: RefurbDevice) => d.name.match(/\bM(\d+)(?:\s+(Pro|Max|Ultra))?\b/);
  const curChip = cur && /^Apple\b/.test(cur.name) ? chipOf(cur) : null;
  const isTierUp = (d: RefurbDevice) => {
    const m = chipOf(d);
    return !!curChip && !curChip[2] && !!m && m[1] === curChip[1] && m[2] === "Pro" && /^Apple MacBook Pro 14\b/.test(d.name);
  };
  return REFURB_DEVICES.filter((d) => d.id !== cur?.id && group.includes(d.category))
    .map((d) => ({
      d,
      score:
        (isTierUp(d) ? 5000 : 0) +
        (d.category === cat ? 1000 : 0) +
        (cur && line(d) === line(cur) ? 400 : 0) +
        (cur && d.brand === cur.brand ? 200 : 0) -
        Math.abs(d.year - year) * 40 -
        (d.year > year ? 10 : 0),
    }))
    .sort((a, b) => b.score - a.score || b.d.year - a.d.year)
    .slice(0, limit)
    .map((x) => x.d);
}
