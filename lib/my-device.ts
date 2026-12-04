// DELTA. 내 컴퓨터 · 내 기기 비교 — 무설치 접속 환경 감지 · 사양 복붙 파서 · D1 실측 칩 기반 합성 DeviceSpec.
// 점수는 만들지 않는다. CPU/GPU 는 반드시 /api/v1/chips 가 돌려준 D1 chip_benchmarks 실측 행만 쓴다.

import type { Benchmark, Category, CpuOption, DeviceSpec, GpuOption, Source } from "./types";

export const MY_DEVICE_STORAGE_KEY = "delta_my_device_v1";

/** 비교 URL 의 b= 자리에 들어가는 내 기기 토큰 */
export const MY_QUERY = { pc: "my:pc", mobile: "my:mobile" } as const;
export type MyClass = keyof typeof MY_QUERY;

export const isMyQuery = (q?: string): q is (typeof MY_QUERY)[MyClass] => q === MY_QUERY.pc || q === MY_QUERY.mobile;
export const myClassOfQuery = (q: string): MyClass => (q === MY_QUERY.mobile ? "mobile" : "pc");

/** 연산 카테고리 → 내 기기 종류 (비연산 카테고리는 null) */
export function myClassOf(category: Category): MyClass | null {
  if (category === "laptop" || category === "desktop") return "pc";
  if (category === "phone" || category === "tablet") return "mobile";
  return null;
}

// ── 접속 환경 감지 ──

export type ClientOs = "windows" | "mac" | "linux" | "ios" | "android" | "other";

export interface ClientEnv {
  os: ClientOs;
  mobile: boolean;
  /** WebGL 렌더러를 정제한 GPU 이름 (마스킹이면 없음) */
  gpuName?: string;
  /** WebGL 렌더러에 잡힌 Apple Silicon 칩 (예: "M2 Pro") */
  appleChip?: string;
  /** 안드로이드 UA 모델코드 (예: "SM-S921N") */
  androidModel?: string;
  logicalCores?: number;
}

/** WebGL UNMASKED_RENDERER_WEBGL 문자열에서 ANGLE·드라이버 껍데기를 걷어낸 GPU 이름. 마스킹·무의미 값이면 null */
export function cleanWebglRenderer(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim();
  // ANGLE (Vendor, Renderer (0x...) Direct3D11 ..., D3D11) → Renderer
  const angle = s.match(/^ANGLE\s*\((.*)\)\s*$/i);
  if (angle) {
    const parts = angle[1].split(/,\s*/);
    s = parts.length >= 2 ? parts[1] : parts[0];
    s = s.replace(/^ANGLE Metal Renderer:\s*/i, "");
  }
  s = s
    .replace(/\(R\)|\(TM\)|®|™/gi, "")
    .replace(/\(0x[0-9a-f]+\)/gi, " ")
    .replace(/\b(?:Direct3D\d*|D3D\d+|vs_\d_\d|ps_\d_\d|OpenGL(?: ES)?(?: \d[\d.]*)?|Vulkan[\d. ]*)\b.*$/i, "")
    .replace(/\/PCIe\/SSE2.*$/i, "")
    .replace(/\s*\((?:[^()]*(?:radeonsi|llvm|drm|mesa|navi|gfx\d|[a-z]{2,4}\s*gt\d)[^()]*)\)/gi, "")
    .replace(/^Mesa\s+/i, "")
    .replace(/,?\s*Unspecified Version.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!s || /^(?:apple gpu|(?:google )?swiftshader|llvmpipe|software|microsoft basic render|webkit webgl|adreno \(tm\)$)/i.test(s)) return null;
  return s;
}

/** "Apple M2 Pro" → "M2 Pro" */
export function appleChipOf(gpu: string | null | undefined): string | undefined {
  const m = gpu?.match(/\bApple\s+(M\d+(?:\s+(?:Pro|Max|Ultra))?)\b/i);
  return m ? m[1].replace(/\s+/g, " ").replace(/\b(pro|max|ultra)\b/i, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()) : undefined;
}

export function detectClient(input: { userAgent: string; maxTouchPoints?: number; hardwareConcurrency?: number; renderer?: string | null }): ClientEnv {
  const ua = input.userAgent;
  let os: ClientOs = "other";
  if (/android/i.test(ua)) os = "android";
  else if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && (input.maxTouchPoints ?? 0) > 1)) os = "ios";
  else if (/windows/i.test(ua)) os = "windows";
  else if (/mac os x|macintosh/i.test(ua)) os = "mac";
  else if (/linux|x11|cros/i.test(ua)) os = "linux";
  const mobile = os === "ios" || os === "android" || /mobile|; wv\)/i.test(ua);
  const gpuName = cleanWebglRenderer(input.renderer) ?? undefined;
  const env: ClientEnv = { os, mobile };
  if (gpuName) env.gpuName = gpuName;
  const chip = os === "mac" ? appleChipOf(gpuName) : undefined;
  if (chip) env.appleChip = chip;
  const model = os === "android" ? ua.match(/Android [\d.]+;\s*(?:[a-z]{2}-[a-z]{2};\s*)?([^;)]+?)(?:\s+Build\/[^;)]*)?\s*[;)]/i)?.[1]?.trim() : undefined;
  if (model && !/^(k|mobile|tablet)$/i.test(model)) env.androidModel = model;
  if (input.hardwareConcurrency && input.hardwareConcurrency > 0) env.logicalCores = input.hardwareConcurrency;
  return env;
}

// ── Windows 「설정 › 시스템 › 정보」 · 시스템 사양 복붙 파서 ──

/** 프로세서 문자열에서 칩 모델명만 뽑는다 (예: "12th Gen Intel(R) Core(TM) i5-12400F 2.50 GHz" → "Intel Core i5-12400F") */
export function extractCpuModel(text: string): string | undefined {
  const t = text.replace(/\(R\)|\(TM\)|®|™/gi, "").replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  let m = t.match(/Core\s*Ultra\s*([3579])\s*(\d{3}[A-Z]{0,2})\b/i);
  if (m) return `Intel Core Ultra ${m[1]} ${m[2].toUpperCase()}`;
  m = t.match(/\b(i[3579])[- ](\d{4,5}[A-Z]{0,3})\b/i);
  if (m) return `Intel Core ${m[1].toLowerCase()}-${m[2].toUpperCase()}`;
  m = t.match(/Ryzen\s*AI\s*([579])\s*(?:(HX|PRO)\s*)?(\d{3})\b/i);
  if (m) return `AMD Ryzen AI ${m[1]} ${m[2] ? `${m[2].toUpperCase()} ` : ""}${m[3]}`;
  m = t.match(/Ryzen\s*(Threadripper\s*)?(?:(PRO)\s*)?(\d)\s*(?:(PRO)\s*)?(\d{3,4}[A-Z0-9]{0,3})\b/i);
  if (m) return `AMD Ryzen ${m[1] ? "Threadripper " : ""}${m[3]} ${m[2] || m[4] ? "PRO " : ""}${m[5].toUpperCase()}`;
  m = t.match(/\bApple\s+(M\d+(?:\s+(?:Pro|Max|Ultra))?)\b/i);
  if (m) return `Apple ${m[1]}`;
  m = t.match(/\bSnapdragon\s*\(?(?:TM\))?\s*(X\s*(?:Elite|Plus)?\s*-?\s*X\d[\w-]*|X\s*(?:Elite|Plus))/i);
  if (m) return `Snapdragon ${m[1].replace(/\s+/g, " ").trim()}`;
  m = t.match(/\b(?:Pentium|Celeron)\s*(?:Silver|Gold)?\s*[A-Z]?\d{4}[A-Z]?\b/i);
  if (m) return `Intel ${m[0]}`;
  const fallback = t
    .replace(/\b\d+(?:st|nd|rd|th)\s*Gen\b/gi, "")
    .replace(/@.*$/, "")
    .replace(/\s+\d+(?:\.\d+)?\s*GHz.*$/i, "")
    .replace(/\bw\/.*$/i, "")
    .replace(/\b\d+-Core Processor\b/i, "")
    .replace(/\b(?:CPU|Processor)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  // 모델번호(숫자 4자리 이상 포함 토큰)가 없으면 추정하지 않는다 — 예: "6코어 Intel Core i7"
  return fallback.length >= 3 && /\b[a-z-]*\d{4,}[a-z]*\b/i.test(fallback) ? fallback : undefined;
}

export interface ParsedSystemInfo {
  /** D1 검색용 CPU 모델명 (모델번호가 확인될 때만) */
  cpu?: string;
  ramGb?: number;
  /** 정제된 GPU 이름 (외장 우선) */
  gpu?: string;
  /** Apple Silicon 칩 (예: "M3 Pro") — CPU·GPU 를 칩 하나로 매칭한다 */
  appleChip?: string;
  /** 시스템 리포트의 총 코어 개수 */
  cpuCores?: number;
  /** 모델번호 없이 계열만 보이는 CPU (예: 인텔 Mac "6코어 Intel Core i7") — 검색창 시드로만 쓴다 */
  cpuHint?: string;
}

const SEP = String.raw`\s*[:：]\s*|\t+\s*|\s+`;
const CPU_LABELS = String.raw`processor name|프로세서 이름|프로세서|processor|chip|칩|model name|모델 이름|cpu`;
const RAM_LABELS = String.raw`installed ram|설치된 ram|installed memory|설치된 메모리|memory|메모리|ram|mem`;
const GPU_LABELS = String.raw`chipset model|칩셋 모델|graphics card|그래픽 카드|graphics|그래픽|gpu|display adapter|디스플레이 어댑터`;
const CORE_LABELS = String.raw`total number of cores|총 코어 개수|코어 개수`;

const DISCRETE_RE = /nvidia|geforce|rtx|gtx|quadro|radeon\s*(?:rx|pro|r9|vii)|arc\s*a\d/i;

/** 라벨로 시작하는 줄의 값들 (라벨 다음에 콜론·탭·공백 구분) */
function valuesOf(lines: string[], labels: string): string[] {
  const re = new RegExp(`^(?:${labels})(?:${SEP})(.+)$`, "i");
  return lines.map((l) => l.match(re)?.[1]?.trim()).filter((v): v is string => !!v);
}

/** lspci 한 줄 → GPU 이름 (예: "... NVIDIA Corporation GA104 [GeForce RTX 3070] (rev a1)" → "NVIDIA GeForce RTX 3070") */
export function lspciGpu(line: string): string | undefined {
  const m = line.match(/(?:VGA compatible controller|3D controller|Display controller)\s*:\s*(.+)$/i);
  if (!m) return undefined;
  const t = m[1].replace(/\(rev [0-9a-f]+\)/i, "").trim();
  const brackets = [...t.matchAll(/\[([^\]]+)\]/g)].map((x) => x[1]).filter((b) => !/^AMD\/ATI$/i.test(b));
  const model = brackets[brackets.length - 1]?.split("/")[0].trim();
  if (!model) return undefined;
  if (/nvidia/i.test(t)) return /^nvidia/i.test(model) ? model : `NVIDIA ${model}`;
  if (/intel/i.test(t)) return /^intel/i.test(model) ? model : `Intel ${model}`;
  if (/advanced micro devices|amd|ati/i.test(t)) return /^(amd|radeon)/i.test(model) ? (/^amd/i.test(model) ? model : `AMD ${model}`) : undefined;
  return model;
}

/** 사양 창의 GPU 표기 정리 — 용량·Max-Q·Mobile 꼬리표 제거 */
function cleanGpuText(v: string): string | undefined {
  const t = v
    .replace(/\(\s*\d+(?:\.\d+)?\s*(?:GB|MB)\s*\)/gi, " ")
    .replace(/\b\d+(?:\.\d+)?\s*(?:GB|MB)\b/gi, " ")
    .replace(/\b(?:Max-Q|Mobile|Laptop GPU)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!t || /^apple\s+m\d/i.test(t)) return undefined;
  return cleanWebglRenderer(t) ?? undefined;
}

/** Windows 「장치 사양」 · macOS 「이 Mac에 관하여」/시스템 리포트 · Linux lscpu+lspci+free 복붙 텍스트(한/영)에서 CPU·RAM·GPU 추출 */
export function parseSystemInfo(text: string): ParsedSystemInfo {
  const out: ParsedSystemInfo = {};
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);

  // CPU · Apple 칩
  const cpuVals = valuesOf(lines, CPU_LABELS);
  if (cpuVals.length === 0 && lines.length === 1) cpuVals.push(lines[0]);
  for (const v of cpuVals) {
    const chip = appleChipOf(v.replace(/\(R\)|\(TM\)/gi, ""));
    if (chip) {
      out.appleChip = chip;
      out.cpu = `Apple ${chip}`;
      break;
    }
    const model = extractCpuModel(v);
    if (model) {
      out.cpu = model;
      break;
    }
    const fam = v.match(/\b(Intel\s+Core\s+i[3579]|AMD\s+Ryzen\s+[3579])\b/i);
    if (fam && !out.cpuHint) out.cpuHint = fam[1].replace(/\s+/g, " ");
  }

  // 코어 수 (시스템 리포트)
  const cores = valuesOf(lines, CORE_LABELS).map((v) => Number(v.match(/\d+/)?.[0])).find((n) => n > 0);
  if (cores) out.cpuCores = cores;

  // RAM — 용량 단위가 있는 첫 값 (free -h 의 "31Gi" 포함)
  for (const v of valuesOf(lines, RAM_LABELS)) {
    const rm = v.match(/(\d+(?:[.,]\d+)?)\s*(TB|TiB|GB|GiB|Gi|G|기가)\b/i) ?? v.match(/(\d+(?:[.,]\d+)?)\s*(TB|TiB|GB|GiB|Gi|G|기가)/i);
    if (!rm) continue;
    const n = Number(rm[1].replace(",", "."));
    const gb = /^t/i.test(rm[2]) ? n * 1024 : n;
    if (gb >= 1 && gb <= 4096) {
      out.ramGb = Math.round(gb);
      break;
    }
  }

  // GPU — 사양 창 라벨 줄 + lspci 줄, 외장 그래픽 우선
  const gpus = [
    ...valuesOf(lines, GPU_LABELS).flatMap((v) => v.split(/,\s*(?=[A-Z])/)).map(cleanGpuText),
    ...lines.map(lspciGpu).map((g) => (g ? cleanGpuText(g) : undefined)),
  ].filter((g): g is string => !!g);
  if (!out.appleChip && gpus.length) out.gpu = gpus.find((g) => DISCRETE_RE.test(g)) ?? gpus[0];
  return out;
}

/** 입력이 복붙 사양 텍스트인지(여러 줄 또는 사양 라벨) */
export const looksLikeSystemInfo = (text: string) =>
  /\n/.test(text.trim()) || /(프로세서|processor|설치된\s*RAM|installed\s*RAM|model name|모델 이름|^\s*(?:칩|chip)\s)/i.test(text);

// ── 대표 기준점 · 원터치 프리셋 (모두 D1 chip_benchmarks 실측 행 키) ──

export interface ChipPreset {
  id: string;
  label: string;
  /** 합성 기기 이름 */
  name: string;
  /** D1 chip_benchmarks 키 ("cpu:m18", "gpu:a14@metal") */
  keys: string[];
  sub?: string;
}

export interface ModelPreset {
  id: string;
  label: string;
  /** 리퍼 카탈로그 검색어 — /api/v1/spec 실사양 */
  query: string;
}

export type Preset = ChipPreset | ModelPreset;
export const isModelPreset = (p: Preset): p is ModelPreset => "query" in p;

/** 모바일에서 laptop·desktop 매물을 볼 때 — 집에 있는 내 컴퓨터 대표 기준점 */
export const PC_BASELINES: ChipPreset[] = [
  { id: "old-office", label: "구형 인텔 사무용 노트북", sub: "Core i5-10210U", name: "구형 인텔 사무용 노트북", keys: ["cpu:i510210u", "gpu:uhdcmlgt2"] },
  { id: "thin-2022", label: "3~4년 전 경량 노트북", sub: "Core i5-1240P · Iris Xe", name: "3~4년 전 경량 노트북", keys: ["cpu:i51240p", "gpu:irisxe"] },
  { id: "mac-m1", label: "맥북 M1 기본형", sub: "Apple M1", name: "맥북 M1 기본형", keys: ["cpu:m18", "gpu:m17"] },
  { id: "gaming-entry", label: "보급형 게이밍 PC", sub: "Core i5-12400F · RTX 3060", name: "보급형 게이밍 PC", keys: ["cpu:i512400f", "gpu:rtx3060"] },
];

/** Apple Silicon 칩 → D1 키 (기본 구성 기준) */
const APPLE_KEYS: Record<string, [string, string]> = {
  M1: ["m18", "m1"],
  "M1 Pro": ["m1pro", "m1pro"],
  "M1 Max": ["m1max10", "m1max"],
  "M1 Ultra": ["m1ultra", "m1ultra"],
  M2: ["m28", "m2"],
  "M2 Pro": ["m2pro", "m2pro"],
  "M2 Max": ["m2max", "m2max"],
  "M2 Ultra": ["m2ultra", "m2ultra"],
  M3: ["m3", "m3"],
  "M3 Pro": ["m3pro11", "m3pro14"],
  "M3 Max": ["m3max14", "m3max"],
  M4: ["m410", "m410"],
  "M4 Pro": ["m4pro12", "m4pro16"],
  "M4 Max": ["m4max", "m4max"],
};

/** 시스템 리포트 총 코어 수로 정확한 CPU 구성 키 (D1 에 있는 것만) */
const APPLE_CORE_CPU: Record<string, Record<number, string>> = {
  M1: { 8: "m18" },
  "M1 Pro": { 8: "m1pro8", 10: "m1pro10" },
  "M1 Max": { 10: "m1max10" },
  M2: { 8: "m28" },
  "M2 Pro": { 10: "m2pro10" },
  "M3 Pro": { 11: "m3pro11", 12: "m3pro12" },
  "M3 Max": { 14: "m3max14", 16: "m3max16" },
  M4: { 8: "m48", 9: "m49", 10: "m410" },
  "M4 Pro": { 12: "m4pro12", 14: "m4pro14" },
  "M4 Max": { 14: "m4max14", 16: "m4max16" },
};

export function applePreset(chip: string, cores?: number): ChipPreset | null {
  const base = APPLE_KEYS[chip];
  if (!base) return null;
  const exact = cores ? APPLE_CORE_CPU[chip]?.[cores] : undefined;
  const k: [string, string] = exact ? [exact, base[1]] : base;
  return { id: `mac-${chip.toLowerCase().replace(/\s+/g, "-")}${exact ? `-${cores}` : ""}`, label: chip, name: `내 Mac (Apple ${chip}${exact ? ` ${cores}코어` : ""})`, keys: [`cpu:${k[0]}`, `gpu:${k[1]}`] };
}

/** Safari 마스킹 시 원터치 알약 */
export const MAC_PILLS: ChipPreset[] = ["M1", "M1 Pro", "M2", "M2 Pro", "M3", "M3 Pro", "M4", "M4 Pro"].map((c) => applePreset(c)!);

/** 모바일 매물을 볼 때 — 지금 쓰는 내 폰 세대 알약 (카탈로그 실사양 우선, 없으면 실측 칩 프로필) */
export const PHONE_PILLS: Preset[] = [
  { id: "iphone-12", label: "아이폰 12", name: "내 폰 (아이폰 12 · A14 Bionic)", keys: ["cpu:a14", "gpu:a14@metal"] },
  { id: "iphone-13", label: "아이폰 13", name: "내 폰 (아이폰 13 · A15 Bionic)", keys: ["cpu:a15", "gpu:a15@metal"] },
  { id: "iphone-14", label: "아이폰 14", query: "아이폰 14" },
  { id: "iphone-15", label: "아이폰 15", query: "아이폰 15" },
  { id: "iphone-16", label: "아이폰 16", query: "아이폰 16" },
  { id: "galaxy-s21", label: "갤럭시 S21", name: "내 폰 (갤럭시 S21 · Exynos 2100)", keys: ["cpu:exynos2100", "gpu:malig78"] },
  { id: "galaxy-s22", label: "갤럭시 S22", name: "내 폰 (갤럭시 S22 · Snapdragon 8 Gen 1)", keys: ["cpu:snapdragon8gen1", "gpu:adreno730"] },
  { id: "galaxy-s23", label: "갤럭시 S23", query: "갤럭시 S23" },
  { id: "galaxy-s24", label: "갤럭시 S24", query: "갤럭시 S24" },
];

// ── 합성 DeviceSpec ──

/** /api/v1/chips 응답 항목 */
export interface ChipItem {
  id: string;
  chipKey: string;
  part: "cpu" | "gpu";
  name: string;
  detail?: string;
  kind: "integrated" | "discrete";
  benchmarks: Benchmark[];
  sourceUrl: string;
  sourceName: string;
}

/** 검색 결과 정렬 — 입력한 모델번호와 정확히 같은 칩을 맨 앞으로 (예: "RTX 4060" 이 "RTX 4060 Ti" 보다 먼저) */
export function rankChips(query: string, items: ChipItem[], key: (s: string) => string): ChipItem[] {
  const k = key(query);
  if (!k) return items;
  const rank = (x: ChipItem) => (x.chipKey === k ? 0 : x.chipKey.startsWith(k) && !/^(ti|super|xt|max|pro)/.test(x.chipKey.slice(k.length)) ? 1 : 2);
  return [...items].sort((a, b) => rank(a) - rank(b));
}

/** 검색어와 가장 정확히 맞는 칩 (chipKey 완전 일치 → 모델번호 포함 → 첫 항목) */
export function bestChipMatch(query: string, items: ChipItem[], key: (s: string) => string): ChipItem | undefined {
  const k = key(query);
  if (!k) return items[0];
  return items.find((x) => x.chipKey === k) ?? items.find((x) => key(x.name) === k) ?? items.find((x) => x.chipKey.startsWith(k)) ?? items.find((x) => x.chipKey.includes(k));
}

export function buildMyDeviceSpec(input: { name: string; category: Category; cpu?: ChipItem; gpu?: ChipItem; ramGb?: number }): DeviceSpec | null {
  const { cpu, gpu } = input;
  if (!cpu && !gpu) return null;
  if ([cpu, gpu].some((c) => c && c.benchmarks.length === 0)) return null;
  // D1 cores_info 가 숫자만 있으면(예: "12") 코어 수로 읽히게 표기한다
  const det = (d?: string, part?: "cpu" | "gpu") => (d && /^\d+$/.test(d.trim()) ? (part === "cpu" ? `${d.trim()}코어` : undefined) : d);
  const cd = det(cpu?.detail, "cpu");
  const gd = det(gpu?.detail, "gpu");
  const cpus: CpuOption[] = cpu ? [{ id: cpu.id, name: cpu.name, ...(cd ? { detail: cd } : {}), benchmarks: cpu.benchmarks }] : [];
  const gpus: GpuOption[] = gpu ? [{ id: gpu.id, name: gpu.name, kind: gpu.kind, ...(gd ? { detail: gd } : {}), benchmarks: gpu.benchmarks }] : [];
  const sources: Source[] = [];
  for (const c of [cpu, gpu]) {
    if (c?.sourceUrl && !sources.some((s) => s.url === c.sourceUrl)) sources.push({ title: c.sourceName || "Benchmark DB", url: c.sourceUrl, kind: "benchmark" });
  }
  const ram = input.ramGb && input.ramGb > 0 ? [{ id: `ram-${input.ramGb}`, label: `${input.ramGb}GB`, gb: input.ramGb }] : [];
  return {
    query: MY_QUERY[myClassOf(input.category) ?? "pc"],
    name: input.name,
    brand: "",
    category: input.category,
    variants: [{ id: "v-my", label: "내 기기", cpus, gpus, displays: [], rams: ram, storages: [], batteries: [], physical: {}, specGroups: [] }],
    sources,
    fetchedAt: Date.now(),
  };
}

/** 리퍼 카탈로그 실사양을 내 기기로 저장할 때 — 이름 앞에 표식을 붙이고 비교 토큰으로 바꾼다 */
export function asMyDevice(spec: DeviceSpec, cls: MyClass): DeviceSpec {
  const prefix = cls === "pc" ? "내 컴퓨터" : "내 기기";
  return { ...spec, query: MY_QUERY[cls], name: spec.name.startsWith(prefix) ? spec.name : `${prefix} (${spec.name})` };
}

/** CPU·GPU 이름으로 합성 기기 이름 */
export function myDeviceName(cls: MyClass, cpu?: { name: string }, gpu?: { name: string }, mac = false): string {
  const short = (s: string) => s.replace(/^(Intel|AMD|NVIDIA|Apple|Qualcomm)\s+/i, "").replace(/^GeForce\s+/i, "").replace(/\s+Graphics$/i, "");
  const parts = [cpu, gpu].filter((x): x is { name: string } => !!x).map((x) => short(x.name));
  const head = mac ? "내 Mac" : cls === "pc" ? "내 컴퓨터" : "내 기기";
  return `${head} (${[...new Set(parts)].join(" · ")})`;
}

// ── localStorage ──

interface StoredMyDevice {
  v: 1;
  pc?: DeviceSpec;
  mobile?: DeviceSpec;
}

// 저장소를 쓸 수 없을 때(사생활 보호 모드 등) 이번 세션 동안만 쓰는 메모리 사본
let memoryStore: StoredMyDevice = { v: 1 };

function readStore(): StoredMyDevice {
  try {
    const raw = window.localStorage.getItem(MY_DEVICE_STORAGE_KEY);
    const j = raw ? (JSON.parse(raw) as StoredMyDevice) : null;
    return j && j.v === 1 ? { ...memoryStore, ...j } : memoryStore;
  } catch {
    return memoryStore;
  }
}

export function loadMyDevice(cls: MyClass): DeviceSpec | null {
  const spec = readStore()[cls];
  return spec && Array.isArray(spec.variants) && spec.variants.length > 0 ? spec : null;
}

export function saveMyDevice(cls: MyClass, spec: DeviceSpec): void {
  try {
    const cur = readStore();
    memoryStore = { ...memoryStore, v: 1, [cls]: spec };
    window.localStorage.setItem(MY_DEVICE_STORAGE_KEY, JSON.stringify({ ...cur, v: 1, [cls]: spec }));
  } catch {
    // 저장 불가(사생활 보호 모드 등) 시에도 이번 비교는 진행한다
  }
}

// ── 사양 열기 · 명령어 ──

export const WINDOWS_ABOUT_URL = "ms-settings:about";
export const MAC_ABOUT_URL = "x-apple.systempreferences:com.apple.SystemProfiler.AboutExtension";

/** 터미널에 결과를 그대로 보여주면서 Wayland/X11 클립보드에도 복사하는 원라이너 (클립보드 도구가 없으면 출력만) */
export const LINUX_SPEC_COMMAND =
  "{ lscpu | grep -iE 'Model name|모델 이름'; lspci 2>/dev/null | grep -iE 'vga|3d|display'; free -h | awk '/^Mem:/ {print \"RAM:\", $2}'; } | tee /dev/tty | (wl-copy 2>/dev/null || xclip -selection clipboard 2>/dev/null || xsel -b 2>/dev/null || cat >/dev/null)";

export type DesktopOs = "windows" | "mac" | "linux";
