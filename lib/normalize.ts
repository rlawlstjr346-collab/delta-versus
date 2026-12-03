// Gemini 가 웹 문서에서 뽑은 JSON 을 검증해 DeviceSpec 으로 만든다.
// 핵심 규칙: 벤치마크 수치는 실제로 받아온 웹 문서 본문에 그 숫자가 적혀 있을 때만 남긴다(지어낸 점수 0%).

import type {
  Benchmark,
  BenchKey,
  BatteryOption,
  CapacityOption,
  Category,
  CpuOption,
  DeviceSpec,
  DisplayOption,
  GpuOption,
  PhysKey,
  PhysMap,
  Source,
  SourceKind,
  SpecGroup,
  Variant,
} from "./types";

export interface Doc {
  url: string;
  title: string;
  text: string;
}

const CATEGORIES: Category[] = ["laptop", "desktop", "phone", "tablet", "camera", "audio", "wearable", "console", "other"];

export const PHYS_RANGES: Record<PhysKey, [number, number]> = {
  weightG: [1, 100000],
  thicknessMm: [1, 1000],
  batteryWh: [1, 400],
  batteryMah: [20, 60000],
  displayInch: [0.5, 100],
  brightnessNits: [50, 10000],
  refreshHz: [24, 1000],
  sensorMp: [1, 500],
  burstFps: [0.5, 1000],
  videoK: [1, 16],
  driverMm: [1, 150],
  batteryHours: [1, 1000],
  ramGb: [0.25, 4096],
  storageGb: [1, 200000],
};

type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** 상표·PDF 특수문자 노이즈 제거: (R), (TM), ®, ™, PSREF 사설 글리프 */
export function cleanNoise(s: string): string {
  return s
    .replace(/\(r\)|\(tm\)|\(c\)|®|™|[\uf000-\uf8ff]/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

const str = (v: unknown, max = 200): string | undefined => {
  if (typeof v === "number") return String(v);
  if (typeof v !== "string") return undefined;
  const s = cleanNoise(v);
  return s ? s.slice(0, max) : undefined;
};
export const num = (v: unknown, range?: [number, number]): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/,/g, "").replace(/[^\d.\-]/g, "")) : NaN;
  if (!Number.isFinite(n) || n <= 0) return undefined;
  if (range && (n < range[0] || n > range[1])) return undefined;
  return Math.round(n * 100) / 100;
};

export function slug(s: string): string {
  return (
    s
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "x"
  );
}

/** 칩 이름 비교용 키 — 상표·공백·기호를 지운다 (예: "Intel® Core™ i5-8250U" → "i58250u") */
export function chipKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(r\)|\(tm\)|®|™|[\uf000-\uf8ff]/g, "")
    .replace(/\b(intel|amd|nvidia|apple|qualcomm|mediatek|samsung|google|geforce|core|processor|cpu|gpu|graphics|laptop|mobile|generation)\b/g, " ")
    .replace(/[^a-z0-9]+/g, "");
}

/** 문서 본문에 등장하는 숫자 집합 (천 단위 콤마 · 공백 구분 모두 허용) */
const numberCache = new WeakMap<Doc, Set<number>>();
export function docNumbers(doc: Doc): Set<number> {
  let set = numberCache.get(doc);
  if (set) return set;
  set = new Set<number>();
  for (const m of doc.text.matchAll(/\d{1,3}(?:[,   ]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)) {
    const n = Number(m[0].replace(/[,   ]/g, ""));
    if (Number.isFinite(n)) set.add(n);
  }
  numberCache.set(doc, set);
  return set;
}

const tokensOf = (chip: string): string[] =>
  chip
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && /\d/.test(t));

/** 숫자가 문서에 적힌 위치들 (콤마·공백 천 단위 표기 포함) */
function numberPositions(text: string, value: number): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/\d{1,3}(?:[,\u202f\u00a0 ]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)) {
    if (Number(m[0].replace(/[,\u202f\u00a0 ]/g, "")) === value) out.push(m.index ?? 0);
  }
  return out;
}

/**
 * Geekbench 6 로 표시된 점수가 실제로 GB6 점수인지 — 숫자 바로 앞(최대 600자)에서 가장 가까운 "Geekbench N" 표기가 6 이어야 한다.
 * Geekbench 브라우저 v6 결과 페이지는 그 자체로 GB6 이다.
 */
export function isGb6Context(doc: Doc, value: number): boolean {
  if (/browser\.geekbench\.com\/(v6\/|processors|macs|ios|android|opencl|vulkan|metal|search)/.test(doc.url) && !/\/v[45]\//.test(doc.url)) return true;
  for (const pos of numberPositions(doc.text, value)) {
    const before = doc.text.slice(Math.max(0, pos - 600), pos);
    const ms = [...before.matchAll(/geekbench\s*v?(\d)|\bgb\s?(\d)\b/gi)];
    const last = ms[ms.length - 1];
    if (last && (last[1] ?? last[2]) === "6") return true;
  }
  return false;
}

/** 벤치마크 수치가 실제 문서에 적혀 있는지 확인하고, 확인된 문서 URL 을 돌려준다 */
export function verifyBenchmark(value: number, chip: string, claimedUrl: string | undefined, docs: Doc[], gb6 = false): string | undefined {
  // 가장 구체적인 모델 토큰 (예: "Intel Core i7-8550U" → "8550u", "GeForce MX150" → "mx150")
  const key = tokensOf(chip).sort((a, b) => b.length - a.length)[0];
  // 숫자가 있고(GB6 표기면 GB6 문맥이고) 그 문서가 이 칩의 모델 번호를 언급해야 한다 — 다른 칩 점수가 붙는 것을 막는다
  const ok = (d: Doc) => {
    if (!docNumbers(d).has(value) || (gb6 && !isGb6Context(d, value))) return false;
    const low = `${d.title}\n${d.text}`.toLowerCase();
    return !key || low.includes(key);
  };
  const claimed = claimedUrl ? docs.find((d) => d.url === claimedUrl) : undefined;
  if (claimed && ok(claimed)) return claimed.url;
  return docs.find(ok)?.url;
}

export function benchKeyOf(name: string, rawKey?: unknown): BenchKey {
  if (rawKey === "gb6Single" || rawKey === "gb6Multi" || rawKey === "gb6Gpu") return rawKey;
  const n = name.toLowerCase();
  if (!/geekbench\s*6|gb6/.test(n)) return "other";
  if (/single/.test(n)) return "gb6Single";
  if (/multi/.test(n)) return "gb6Multi";
  if (/opencl|vulkan|metal|compute|gpu/.test(n)) return "gb6Gpu";
  return "other";
}

const BENCH_NAME: Record<Exclude<BenchKey, "other">, string> = {
  gb6Single: "Geekbench 6 싱글코어",
  gb6Multi: "Geekbench 6 멀티코어",
  gb6Gpu: "Geekbench 6 GPU",
};

export interface RawBench {
  chip?: unknown;
  key?: unknown;
  name?: unknown;
  api?: unknown;
  value?: unknown;
  url?: unknown;
}

/** 칩별 검증된 벤치마크 목록 (chipKey → Benchmark[]) */
export function collectBenchmarks(raw: unknown[], docs: Doc[]): Map<string, Benchmark[]> {
  const out = new Map<string, Benchmark[]>();
  for (const r of raw) {
    if (!isObj(r)) continue;
    const b = r as RawBench;
    const chip = str(b.chip);
    const name0 = str(b.name, 80);
    const value = num(b.value, [1, 10_000_000]);
    if (!chip || !name0 || !value) continue;
    const key = benchKeyOf(name0, b.key);
    const url = verifyBenchmark(value, chip, str(b.url, 500), docs, key !== "other");
    if (!url) continue;
    const api = key === "gb6Gpu" ? str(b.api, 20) : undefined;
    const name = key === "other" ? name0 : api ? `${BENCH_NAME[key]} (${api})` : BENCH_NAME[key];
    const k = chipKey(chip);
    const list = out.get(k) ?? [];
    // 같은 기준이 여럿이면 처음 확인된 값 하나만 둔다
    if (!list.some((x) => x.key === key && (key !== "other" || x.name.toLowerCase() === name.toLowerCase()))) {
      list.push({ key, name, value, url });
    }
    out.set(k, list);
  }
  return out;
}

function uniqueIds<T extends { id: string }>(items: T[]): T[] {
  const seen = new Map<string, number>();
  return items.map((it) => {
    const c = seen.get(it.id) ?? 0;
    seen.set(it.id, c + 1);
    return c ? { ...it, id: `${it.id}-${c + 1}` } : it;
  });
}

function dedupeBy<T>(items: T[], key: (t: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((t) => {
    const k = key(t);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function physical(v: unknown): PhysMap {
  const out: PhysMap = {};
  if (!isObj(v)) return out;
  for (const k of Object.keys(PHYS_RANGES) as PhysKey[]) {
    const n = num(v[k], PHYS_RANGES[k]);
    if (n !== undefined) out[k] = n;
  }
  return out;
}

function specGroups(v: unknown): SpecGroup[] {
  return arr(v)
    .filter(isObj)
    .map((g) => ({
      title: str(g.title, 40) ?? "",
      rows: arr(g.rows)
        .filter(isObj)
        .map((r) => ({ label: str(r.label, 40) ?? "", value: str(r.value, 300) ?? "" }))
        .filter((r) => r.label && r.value),
    }))
    .filter((g) => g.title && g.rows.length > 0)
    .slice(0, 12);
}

/** 부품 이름에 맞는 벤치 — 정확히 같거나, 앞에 3글자 이상의 영문 접두어만 더 붙은 경우(예: 브랜드명)만 같은 칩으로 본다.
 *  "uhd620" ↔ "hd620" 처럼 한두 글자 차이는 다른 칩이다. */
export function findBench<T>(name: string, benches: Map<string, T[]>): T[] {
  const k = chipKey(name);
  const exact = benches.get(k);
  if (exact) return exact;
  for (const [bk, list] of benches) {
    const [long, short] = bk.length > k.length ? [bk, k] : [k, bk];
    if (short.length >= 4 && /\d/.test(short) && long.endsWith(short) && /^[a-z]{3,}$/.test(long.slice(0, long.length - short.length))) return list;
  }
  return [];
}

function attach(name: string, benches: Map<string, Benchmark[]>): Benchmark[] {
  return findBench(name, benches);
}

function variant(raw: Raw, i: number, benches: Map<string, Benchmark[]>): Variant | null {
  const label = str(raw.label, 60);
  if (!label) return null;
  const cpus: CpuOption[] = dedupeBy(
    arr(raw.cpus)
      .filter(isObj)
      .map((c) => ({ name: str(c.name, 80) ?? "", detail: str(c.detail, 120) }))
      .filter((c) => c.name),
    (c) => chipKey(c.name),
  ).map((c) => ({ id: slug(c.name), ...c, benchmarks: attach(c.name, benches).filter((b) => b.key !== "gb6Gpu") }));
  const gpus: GpuOption[] = dedupeBy(
    arr(raw.gpus)
      .filter(isObj)
      .map((g) => ({
        name: str(g.name, 80) ?? "",
        kind: (g.kind === "discrete" ? "discrete" : "integrated") as GpuOption["kind"],
        detail: str(g.detail, 120),
      }))
      .filter((g) => g.name),
    (g) => chipKey(g.name),
  ).map((g) => ({ id: slug(g.name), ...g, benchmarks: attach(g.name, benches).filter((b) => b.key !== "gb6Single" && b.key !== "gb6Multi") }));
  const displays: DisplayOption[] = arr(raw.displays)
    .filter(isObj)
    .map((d) => ({
      id: "",
      label: str(d.label, 120) ?? "",
      sizeInch: num(d.sizeInch, PHYS_RANGES.displayInch),
      resolution: str(d.resolution, 40),
      refreshHz: num(d.refreshHz, PHYS_RANGES.refreshHz),
      brightnessNits: num(d.brightnessNits, PHYS_RANGES.brightnessNits),
    }))
    .filter((d) => d.label)
    .map((d) => ({ ...d, id: slug(d.label) }));
  const cap = (v: unknown, range: [number, number]): CapacityOption[] =>
    dedupeBy(
      arr(v)
        .filter(isObj)
        .map((c) => ({ id: "", label: str(c.label, 60) ?? "", gb: num(c.gb, range) }))
        .filter((c) => c.label),
      (c) => c.label.toLowerCase(),
    ).map((c) => ({ ...c, id: slug(c.label) }));
  const batteries: BatteryOption[] = arr(raw.batteries)
    .filter(isObj)
    .map((b) => ({ id: "", label: str(b.label, 80) ?? "", wh: num(b.wh, PHYS_RANGES.batteryWh), mah: num(b.mah, PHYS_RANGES.batteryMah) }))
    .filter((b) => b.label)
    .map((b) => ({ ...b, id: slug(b.label) }));
  const year = num(raw.year, [1970, 2100]);
  return {
    id: slug(label) || `v${i + 1}`,
    label,
    year: year ? Math.round(year) : undefined,
    cpus: uniqueIds(cpus),
    gpus: uniqueIds(gpus),
    displays: uniqueIds(displays),
    rams: uniqueIds(cap(raw.rams, PHYS_RANGES.ramGb)),
    storages: uniqueIds(cap(raw.storages, PHYS_RANGES.storageGb)),
    batteries: uniqueIds(batteries),
    physical: physical(raw.physical),
    specGroups: specGroups(raw.specGroups),
  };
}

/** 정리 결과에서 벤치마크가 비어 있는 CPU·GPU 이름 */
export function missingBenchChips(spec: DeviceSpec): Array<{ name: string; part: "cpu" | "gpu" }> {
  const out = new Map<string, { name: string; part: "cpu" | "gpu" }>();
  for (const v of spec.variants) {
    for (const c of v.cpus) {
      const keys = new Set(c.benchmarks.map((b) => b.key));
      if (!keys.has("gb6Single") || !keys.has("gb6Multi")) out.set(`cpu:${chipKey(c.name)}`, { name: c.name, part: "cpu" });
    }
    for (const g of v.gpus) {
      if (!g.benchmarks.some((b) => b.key === "gb6Gpu")) out.set(`gpu:${chipKey(g.name)}`, { name: g.name, part: "gpu" });
    }
  }
  return [...out.values()];
}

/** 보강 검색으로 얻은 벤치를 비어 있는 부품에 합친다 */
export function mergeBenchmarks(spec: DeviceSpec, extra: Map<string, Benchmark[]>): DeviceSpec {
  const merge = (name: string, cur: Benchmark[]): Benchmark[] => {
    const add = findBench(name, extra);
    const out = [...cur];
    for (const b of add) {
      if (!out.some((x) => x.key === b.key && (b.key !== "other" || x.name.toLowerCase() === b.name.toLowerCase()))) out.push(b);
    }
    return out;
  };
  return {
    ...spec,
    variants: spec.variants.map((v) => ({
      ...v,
      cpus: v.cpus.map((c) => ({ ...c, benchmarks: merge(c.name, c.benchmarks).filter((b) => b.key !== "gb6Gpu") })),
      gpus: v.gpus.map((g) => ({ ...g, benchmarks: merge(g.name, g.benchmarks).filter((b) => b.key !== "gb6Single" && b.key !== "gb6Multi") })),
    })),
  };
}

export function classifySourceKind(url: string): SourceKind {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase().replace(/^www\./, "");
    const p = u.pathname.toLowerCase();
    if (h === "browser.geekbench.com" || h === "opendata.blender.org" || (h === "notebookcheck.net" && /benchmark-list/i.test(p))) return "benchmark";
    if (h.endsWith("wikipedia.org") || h.endsWith("wikidata.org")) return "wiki";
    if (
      h === "psref.lenovo.com" ||
      p.endsWith(".pdf") ||
      /^(support\.)?(apple|samsung|sony|lenovo|dell|hp|asus|lg|lge|microsoft|canon|nikon|fujifilm|nintendo|acer|msi|razer)\./.test(h)
    ) {
      return "official";
    }
    if (
      [
        "notebookcheck.net",
        "everymac.com",
        "gsmarena.com",
        "dpreview.com",
        "cameradecision.com",
        "displayspecifications.com",
        "laptopmedia.com",
        "techpowerup.com",
        "danawa.com",
        "prod.danawa.com",
      ].some((d) => h === d || h.endsWith(`.${d}`))
    ) {
      return "encyclopedia";
    }
    return "web";
  } catch {
    return "web";
  }
}

export function sourcesFrom(docs: Doc[], used: Set<string>): Source[] {
  return dedupeBy(
    docs.filter((d) => used.has(d.url)),
    (d) => d.url,
  ).map((d) => ({ title: cleanNoise(d.title) || new URL(d.url).hostname, url: d.url, kind: classifySourceKind(d.url) }));
}

/** Gemini 1차 정리 JSON → DeviceSpec. 근거 부족·미존재 판정이면 null */
export function buildSpec(raw: unknown, docs: Doc[], query: string): DeviceSpec | null {
  if (!isObj(raw) || raw.found !== true) return null;
  const docUrls = new Set(docs.map((d) => d.url));
  const evidence = arr(raw.evidenceUrls)
    .map((u) => str(u, 500))
    .filter((u): u is string => !!u && docUrls.has(u));
  if (evidence.length === 0) return null;
  const name = str(raw.name, 100);
  if (!name) return null;
  const benches = collectBenchmarks(arr(raw.benchmarks), docs);
  const variants = arr(raw.variants)
    .filter(isObj)
    .map((v, i) => variant(v, i, benches))
    .filter((v): v is Variant => !!v)
    .slice(0, 12);
  if (variants.length === 0) return null;
  const used = new Set(evidence);
  for (const v of variants) for (const p of [...v.cpus, ...v.gpus]) for (const b of p.benchmarks) used.add(b.url);
  const category = CATEGORIES.includes(raw.category as Category) ? (raw.category as Category) : "other";
  return {
    query,
    name,
    brand: str(raw.brand, 40) ?? "",
    category,
    variants: uniqueIds(variants),
    sources: sourcesFrom(docs, used),
    fetchedAt: Date.now(),
  };
}

export function addSources(spec: DeviceSpec, docs: Doc[]): DeviceSpec {
  const used = new Set(spec.sources.map((s) => s.url));
  for (const v of spec.variants) for (const p of [...v.cpus, ...v.gpus]) for (const b of p.benchmarks) used.add(b.url);
  const all = dedupeBy([...spec.sources.map((s) => ({ url: s.url, title: s.title, text: "" })), ...docs], (d) => d.url);
  return { ...spec, sources: sourcesFrom(all, used) };
}

// ── RAM 드롭다운 개방 ──
// 사양서가 "Up to 64GB DDR5" · "최대 32GB" · "8GB DDR4" 처럼 한 줄만 주면 메모리가 고정 텍스트로 잠긴다.
// 노트북·데스크톱(미니PC·워크스테이션 포함)은 규격을 보존한 채 현실 표준 용량 단계로 펼친다.

const RAM_STEPS = [8, 16, 24, 32, 48, 64, 96, 128];

/** Apple Silicon 칩별 실출고 통합 메모리 단계 (긴 이름 먼저 매칭) */
const APPLE_RAM: Array<[RegExp, number[]]> = [
  [/\bM1\s*Max\b/i, [32, 64]],
  [/\bM1\s*Pro\b/i, [16, 32]],
  [/\bM1\s*Ultra\b/i, [64, 128]],
  [/\bM1\b/i, [8, 16]],
  [/\bM2\s*Max\b/i, [32, 64, 96]],
  [/\bM2\s*Pro\b/i, [16, 32]],
  [/\bM2\s*Ultra\b/i, [64, 128, 192]],
  [/\bM2\b/i, [8, 16, 24]],
  [/\bM3\s*Max\b/i, [36, 48, 64, 96, 128]],
  [/\bM3\s*Pro\b/i, [18, 36]],
  [/\bM3\s*Ultra\b/i, [96, 256, 512]],
  [/\bM3\b/i, [8, 16, 24]],
  [/\bM4\s*Max\b/i, [36, 48, 64, 128]],
  [/\bM4\s*Pro\b/i, [24, 48, 64]],
  [/\bM4\b/i, [16, 24, 32]],
];

const UPTO_RE = /up\s*to|최대|max(?:imum)?|so-?dimm|slot|슬롯|확장/i;

function ramType(labels: string[]): string {
  const all = labels.join(" ");
  const t = all.match(/\b(LPDDR5X|LPDDR5|LPDDR4X|LPDDR4|DDR5|DDR4|DDR3)\b/i);
  if (t) return t[1].toUpperCase().replace(/X$/, "x");
  if (/통합|unified/i.test(all)) return "통합 메모리";
  return "";
}

/** 한 세대의 RAM 옵션을 표준 단계로 펼친다. 바꿀 필요가 없으면 그대로 돌려준다. */
export function expandRams(category: Category, v: Variant): CapacityOption[] {
  const rams = v.rams;
  if (category !== "laptop" && category !== "desktop") return rams;
  if (rams.length === 0) return rams;
  const labels = rams.map((r) => r.label);
  const upTo = labels.some((l) => UPTO_RE.test(l));
  if (rams.length > 1 && !upTo) return rams;

  const gbs = [...new Set([...rams.map((r) => r.gb ?? 0), ...labels.flatMap((l) => [...l.matchAll(/(\d{1,3})\s*(?:GB|기가)/gi)].map((m) => Number(m[1])))])].filter((g) => g >= 4 && g <= 512);
  if (gbs.length === 0) return rams;
  const type = ramType(labels);
  const label = (gb: number) => `${gb}GB${type ? ` ${type}` : ""}`;

  const apple = v.cpus.some((c) => /^apple\s+m\d/i.test(c.name)) || type === "통합 메모리";
  let steps: number[];
  if (apple) {
    const chips = v.cpus.map((c) => c.name).join(" ");
    const hit = APPLE_RAM.find(([re]) => re.test(chips));
    if (!hit) return rams; // 미등재 신형 칩은 사양서 값을 그대로 둔다
    steps = hit[1];
  } else {
    const hi = Math.max(...gbs);
    const lo = upTo ? 8 : Math.min(...gbs);
    // 상한이 명시되지 않은 단일 표기는 규격별 현실 상한으로 (SO-DIMM DDR4 32GB · DDR5 64GB, 데스크톱은 2배)
    const typeCap = /DDR4/.test(type) ? 32 : /DDR5/.test(type) && !/LP/.test(type) ? 64 : hi;
    const cap = upTo ? hi : category === "desktop" ? typeCap * 2 : typeCap;
    steps = RAM_STEPS.filter((g) => g >= lo && g <= Math.max(cap, lo));
  }
  if (steps.length < 2) return rams;
  return steps.map((gb) => ({ id: slug(label(gb)), label: label(gb), gb }));
}

/** 신규 수집 결과와 D1 캐시 읽기 결과 모두에 적용 (재검색 없이 기존 캐시도 즉시 보정) */
export function expandRamOptions(spec: DeviceSpec): DeviceSpec {
  let changed = false;
  const variants = spec.variants.map((v) => {
    const rams = expandRams(spec.category, v);
    if (rams === v.rams) return v;
    changed = true;
    return { ...v, rams };
  });
  return changed ? { ...spec, variants } : spec;
}
