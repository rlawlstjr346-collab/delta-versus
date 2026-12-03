// DELTA. 스펙 스키마 — 세대(variants) × 출고 CTO 부품(프로세서 · 그래픽 · 패널 · 메모리 · 저장공간 · 배터리) 독립 선택 구조.
// 모든 정량 지표는 고정 물리 단위의 표준 metricKey 로만 저장한다.

export type Domain = "computer" | "phone" | "tablet" | "gpu" | "camera" | "audio" | "wearable" | "other";

export type MetricKey =
  | "gb6Single"
  | "gb6Multi"
  | "gb6Compute"
  | "weightG"
  | "batteryWh"
  | "batteryMah"
  | "brightnessNits"
  | "refreshHz"
  | "displayInch"
  | "thicknessMm"
  | "powerW"
  | "ramGb"
  | "storageGb"
  | "cpuCores"
  | "gpuCores"
  | "vramGb"
  | "memoryBandwidthGbs"
  | "sensorMp"
  | "burstFps"
  | "driverMm";

export interface MetricDef {
  label: string;
  unit: string;
  better: "higher" | "lower";
  /** 낮을수록 우등한 지표의 비교 문구 (예: "더 가벼움") */
  lowerPhrase?: string;
  /** 3D 축에서 낮을수록 좋은 지표를 뒤집어 부를 이름 */
  invertedAxisLabel?: string;
  hint?: string;
  /** 물리적으로 가능한 값의 범위 (범위를 벗어나면 수집값을 버린다) */
  range: [number, number];
}

export const METRICS: Record<MetricKey, MetricDef> = {
  gb6Single: { label: "싱글코어 성능", unit: "점", better: "higher", range: [100, 10000], hint: "Geekbench 6 싱글코어 점수. 앱 실행·웹 브라우징처럼 한 번에 하나씩 처리하는 작업의 빠르기입니다." },
  gb6Multi: { label: "멀티코어 성능", unit: "점", better: "higher", range: [100, 100000], hint: "Geekbench 6 멀티코어 점수. 영상 내보내기·압축처럼 여러 코어를 동시에 쓰는 작업의 빠르기입니다." },
  gb6Compute: { label: "그래픽 연산", unit: "점", better: "higher", range: [500, 1000000], hint: "Geekbench 6 GPU 연산(Metal·OpenCL) 점수. 사진·영상 효과, 3D, AI 연산 처리 능력입니다." },
  weightG: { label: "무게", unit: "g", better: "lower", lowerPhrase: "더 가벼움", invertedAxisLabel: "가벼움", range: [1, 100000] },
  batteryWh: { label: "배터리 용량", unit: "Wh", better: "higher", range: [1, 300], hint: "배터리의 물리적 저장 용량(와트시)입니다. 사용 시간 광고 수치가 아닙니다." },
  batteryMah: { label: "배터리 용량", unit: "mAh", better: "higher", range: [20, 40000], hint: "배터리의 물리적 저장 용량(밀리암페어시)입니다." },
  brightnessNits: { label: "최대 밝기", unit: "nits", better: "higher", range: [50, 10000], hint: "화면이 낼 수 있는 최대 밝기입니다. 높을수록 야외에서 잘 보입니다." },
  refreshHz: { label: "주사율", unit: "Hz", better: "higher", range: [24, 1000], hint: "화면이 1초에 새로 그려지는 횟수입니다. 높을수록 움직임이 부드럽습니다." },
  displayInch: { label: "화면 크기", unit: "인치", better: "higher", range: [0.5, 100] },
  thicknessMm: { label: "두께", unit: "mm", better: "lower", lowerPhrase: "더 얇음", invertedAxisLabel: "얇음", range: [1, 1000] },
  powerW: { label: "소비 전력", unit: "W", better: "lower", lowerPhrase: "더 낮음", invertedAxisLabel: "저전력", range: [0.5, 3000], hint: "제조사가 공개한 최대 소비 전력(TDP·TGP)입니다." },
  ramGb: { label: "메모리", unit: "GB", better: "higher", range: [0.5, 4096] },
  storageGb: { label: "저장공간", unit: "GB", better: "higher", range: [1, 131072] },
  cpuCores: { label: "CPU 코어", unit: "코어", better: "higher", range: [1, 512] },
  gpuCores: { label: "GPU 코어", unit: "코어", better: "higher", range: [1, 100000] },
  vramGb: { label: "그래픽 메모리", unit: "GB", better: "higher", range: [0.5, 512] },
  memoryBandwidthGbs: { label: "메모리 대역폭", unit: "GB/s", better: "higher", range: [1, 20000], hint: "1초에 메모리와 주고받을 수 있는 데이터 양입니다." },
  sensorMp: { label: "센서 화소", unit: "MP", better: "higher", range: [1, 400] },
  burstFps: { label: "최대 연사", unit: "fps", better: "higher", range: [0.5, 1000] },
  driverMm: { label: "드라이버 크기", unit: "mm", better: "higher", range: [1, 120] },
};

export const METRIC_KEYS = Object.keys(METRICS) as MetricKey[];

export type MetricMap = Partial<Record<MetricKey, number>>;

export interface BenchSource {
  kind: "geekbench_table" | "geekbench_sourced" | "geekbench_chart" | "geekbench_search" | "web_grounded" | "web_sourced" | "web_backup";
  label: string;
  url?: string;
}

/** 출고 프로세서(CPU · SoC) 옵션 */
export interface CpuOption {
  id: string;
  label: string;
  /** Geekbench 표기와 맞춘 정식 이름 (예: "Intel Core Ultra 7 165H", "Apple M5 Pro") */
  name: string;
  /** cpuCores · gb6Single · gb6Multi · powerW */
  metrics: MetricMap;
  bench?: BenchSource;
}

/** 출고 그래픽 옵션 (내장 · 외장) */
export interface GpuOption {
  id: string;
  label: string;
  name: string;
  integrated: boolean;
  /** gpuCores · vramGb · gb6Compute · powerW */
  metrics: MetricMap;
  /** 특정 프로세서와만 출고될 때만 채운다 (빈 배열 = 모든 프로세서와 조합 가능) */
  compatibleCpuIds: string[];
  bench?: BenchSource;
}

/** 선택형 디스플레이 패널 */
export interface DisplayOption {
  id: string;
  label: string;
  /** displayInch · brightnessNits · refreshHz */
  metrics: MetricMap;
  resolution?: string;
  panel?: string;
}

/** 메모리 용량 옵션 */
export interface RamOption {
  gb: number;
  compatibleCpuIds: string[];
  /** true: SO-DIMM 슬롯 증설 가능 · false: 온보드(납땜) · null: 공개 정보 없음 */
  upgradeable: boolean | null;
}

export interface StorageOption {
  gb: number;
  compatibleCpuIds: string[];
}

/** 배터리 옵션 (용량에 따라 무게가 달라지면 weightG 포함) */
export interface BatteryOption {
  id: string;
  label: string;
  metrics: MetricMap;
}

/** 공식 출시 세대 · 플랫폼 · 바디 (예: "Gen 2 · 2024", "Gen 1 AMD · 2023", "14형 (2023)") */
export interface Variant {
  id: string;
  label: string;
  year: number | null;
  /** 세대 공통 본체 지표 (무게 · 두께 · 화면 크기 …) */
  metrics: MetricMap;
  cpus: CpuOption[];
  gpus: GpuOption[];
  displays: DisplayOption[];
  ramOptions: RamOption[];
  storageOptions: StorageOption[];
  batteries: BatteryOption[];
  /** 이 세대 전용 세부 제원 */
  specGroups: SpecGroup[];
}

export interface SpecRow {
  label: string;
  value: string;
}

export interface SpecGroup {
  title: string;
  rows: SpecRow[];
}

export interface SourceLink {
  title: string;
  url: string;
}

export interface Device {
  /** clean_v2: 부품 독립 선택 구조 (clean_v1 의 tiers 묶음은 읽을 때 변환) */
  schema: "clean_v2";
  slug: string;
  name: string;
  brand: string;
  domain: Domain;
  portable: boolean;
  variants: Variant[];
  /** 세대 구분 없는 기기 공통 제원 (단일 세대 기기 · 구 캐시 호환) */
  specGroups: SpecGroup[];
  sources: SourceLink[];
  /** grounded: 구글 검색 그라운딩 · sourced: 공개 자료(위키·검색 스니펫) 교차검증 · backup: 임시(저장 안 함) */
  provenance: "grounded" | "sourced" | "backup";
  fetchedAt: number;
}

export interface Selection {
  variantId: string;
  cpuId: string;
  gpuId: string | null;
  ramGb: number | null;
  storageGb: number | null;
  displayId: string | null;
  batteryId: string | null;
}

// ---------------------------------------------------------------------------
// 도메인 규격 — 핵심 요약 지표 · 3D 축 · 정규화 상한치
// ---------------------------------------------------------------------------

/** 축 하나: 후보 지표 중 기기에 존재하는 첫 번째를 쓴다 (예: 배터리 Wh 또는 mAh) */
export type AxisSlot = MetricKey[];

export interface AxisMode {
  id: string;
  label: string;
  axes: [AxisSlot, AxisSlot, AxisSlot];
}

export interface DomainDef {
  label: string;
  callouts: MetricKey[];
  modes: AxisMode[];
  caps: MetricMap;
}

const PERF_MODE: AxisMode = { id: "perf", label: "성능", axes: [["gb6Single"], ["gb6Multi"], ["gb6Compute"]] };

export const DOMAINS: Record<Domain, DomainDef> = {
  computer: {
    label: "컴퓨터",
    callouts: ["gb6Single", "gb6Multi", "gb6Compute", "batteryWh", "weightG", "brightnessNits", "ramGb"],
    modes: [PERF_MODE, { id: "body", label: "본체", axes: [["brightnessNits"], ["batteryWh"], ["weightG"]] }],
    caps: { gb6Single: 4500, gb6Multi: 32000, gb6Compute: 260000, brightnessNits: 2000, batteryWh: 100, weightG: 5000 },
  },
  phone: {
    label: "스마트폰",
    callouts: ["gb6Single", "gb6Multi", "gb6Compute", "batteryMah", "weightG", "brightnessNits"],
    modes: [PERF_MODE, { id: "body", label: "본체", axes: [["brightnessNits"], ["batteryMah"], ["weightG"]] }],
    caps: { gb6Single: 4500, gb6Multi: 14000, gb6Compute: 60000, brightnessNits: 5000, batteryMah: 7500, weightG: 300 },
  },
  tablet: {
    label: "태블릿",
    callouts: ["gb6Single", "gb6Multi", "gb6Compute", "batteryWh", "batteryMah", "weightG", "brightnessNits"],
    modes: [PERF_MODE, { id: "body", label: "본체", axes: [["brightnessNits"], ["batteryWh", "batteryMah"], ["weightG"]] }],
    caps: { gb6Single: 4500, gb6Multi: 18000, gb6Compute: 100000, brightnessNits: 2000, batteryWh: 60, batteryMah: 12000, weightG: 1000 },
  },
  gpu: {
    label: "그래픽카드",
    callouts: ["gb6Compute", "vramGb", "memoryBandwidthGbs", "powerW"],
    modes: [{ id: "perf", label: "성능", axes: [["gb6Compute"], ["vramGb"], ["memoryBandwidthGbs"]] }],
    caps: { gb6Compute: 450000, vramGb: 32, memoryBandwidthGbs: 1800 },
  },
  camera: {
    label: "카메라",
    callouts: ["sensorMp", "burstFps", "weightG", "batteryMah", "batteryWh"],
    modes: [{ id: "body", label: "촬영", axes: [["sensorMp"], ["burstFps"], ["weightG"]] }],
    caps: { sensorMp: 100, burstFps: 120, weightG: 2000 },
  },
  audio: {
    label: "오디오",
    callouts: ["driverMm", "batteryMah", "weightG"],
    modes: [{ id: "body", label: "본체", axes: [["driverMm"], ["batteryMah"], ["weightG"]] }],
    caps: { driverMm: 60, batteryMah: 1000, weightG: 400 },
  },
  wearable: {
    label: "웨어러블",
    callouts: ["brightnessNits", "batteryMah", "weightG", "displayInch"],
    modes: [{ id: "body", label: "본체", axes: [["brightnessNits"], ["batteryMah"], ["weightG"]] }],
    caps: { brightnessNits: 3500, batteryMah: 700, weightG: 120 },
  },
  other: {
    label: "기기",
    callouts: ["gb6Single", "gb6Multi", "batteryWh", "batteryMah", "brightnessNits", "weightG", "powerW"],
    modes: [{ id: "body", label: "본체", axes: [["brightnessNits"], ["batteryWh", "batteryMah"], ["weightG"]] }],
    caps: { gb6Single: 4500, gb6Multi: 32000, brightnessNits: 3000, batteryWh: 100, batteryMah: 8000, weightG: 5000 },
  },
};

const DOMAIN_IDS = Object.keys(DOMAINS) as Domain[];

// ---------------------------------------------------------------------------
// 정규화 — 수집 원본(JSON) → Device. 물리 단위 위반 값은 버린다.
// ---------------------------------------------------------------------------

const HOURS_RE = /(시간|hours?|hrs?\b|\bh\b)/i;

/** 문자열/숫자 → 지정 metricKey 의 표준 단위 숫자. 단위가 맞지 않으면 null. */
export function coerceMetric(key: MetricKey, raw: unknown): number | null {
  let n: number | null = null;
  if (typeof raw === "number") n = raw;
  else if (typeof raw === "string") {
    const s = raw.replace(/,/g, "").trim();
    if (!s) return null;
    if ((key === "batteryWh" || key === "batteryMah") && HOURS_RE.test(s)) return null;
    const m = s.match(/-?\d+(?:\.\d+)?/);
    if (!m) return null;
    n = Number(m[0]);
    const lower = s.toLowerCase();
    if (key === "weightG") {
      if (/kg|킬로/.test(lower)) n *= 1000;
      else if (/lb|pound|파운드/.test(lower)) n *= 453.592;
      else if (/oz/.test(lower)) n *= 28.3495;
    }
    if (key === "batteryWh" && /mah/.test(lower)) return null;
    if (key === "batteryMah" && /wh/.test(lower) && !/mah/.test(lower)) return null;
    if ((key === "storageGb" || key === "ramGb" || key === "vramGb") && /tb/.test(lower)) n *= 1024;
  }
  if (n === null || !Number.isFinite(n)) return null;
  const [lo, hi] = METRICS[key].range;
  if (n < lo || n > hi) return null;
  return key === "displayInch" || key === "thicknessMm" || key === "batteryWh" || key === "memoryBandwidthGbs" ? Math.round(n * 100) / 100 : Math.round(n * 10) / 10;
}

function coerceMetricMap(raw: unknown): MetricMap {
  const out: MetricMap = {};
  if (!raw || typeof raw !== "object") return out;
  const obj = raw as Record<string, unknown>;
  for (const key of METRIC_KEYS) {
    if (!(key in obj)) continue;
    const v = coerceMetric(key, obj[key]);
    if (v !== null) out[key] = v;
  }
  // 무게는 kg 표기로 들어오는 경우도 허용
  if (out.weightG === undefined && obj.weightKg !== undefined) {
    const kg = typeof obj.weightKg === "number" ? obj.weightKg : Number(String(obj.weightKg).replace(/[^\d.]/g, ""));
    if (Number.isFinite(kg) && kg > 0) {
      const g = coerceMetric("weightG", kg * 1000);
      if (g !== null) out.weightG = g;
    }
  }
  return out;
}

function str(raw: unknown, max = 160): string {
  return typeof raw === "string" ? raw.replace(/[™®]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : typeof raw === "number" ? String(raw) : "";
}

function numList(raw: unknown, key: "ramGb" | "storageGb"): number[] {
  // 배열 또는 "16,24,32" 형태 문자열 (그라운딩 응답은 숫자 배열을 인용 표시로 오인해 지우는 경우가 있어 문자열로 받는다)
  const arr = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,/]+/).map((x) => x.trim()).filter(Boolean) : raw === undefined || raw === null ? [] : [raw];
  const vals = arr.map((v) => coerceMetric(key, v)).filter((v): v is number => v !== null);
  return [...new Set(vals)].sort((a, b) => a - b);
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[()[\]{}·,]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);
}

export function isSafeHttpUrl(u: unknown): u is string {
  if (typeof u !== "string") return false;
  try {
    const p = new URL(u);
    return p.protocol === "https:" || p.protocol === "http:";
  } catch {
    return false;
  }
}

export interface NormalizeInput {
  raw: unknown;
  provenance: Device["provenance"];
  sources: SourceLink[];
  now?: number;
}

/** LLM 원본 JSON(또는 구 clean_v1 tiers 캐시)을 검증·정규화한다. 기기 정보가 성립하지 않으면 null. */
export function normalizeDevice({ raw, provenance, sources, now = Date.now() }: NormalizeInput): Device | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const name = str(r.name, 120);
  if (!name) return null;
  const domain = DOMAIN_IDS.includes(r.domain as Domain) ? (r.domain as Domain) : "other";
  const benchKind: BenchSource["kind"] = provenance === "grounded" ? "web_grounded" : provenance === "sourced" ? "web_sourced" : "web_backup";
  const benchLabel = provenance === "grounded" ? "웹 검색 근거" : provenance === "sourced" ? "공개 자료 근거" : "백업 검색 근거";
  const benchOf = (m: MetricMap, keys: MetricKey[], prev: unknown): BenchSource | undefined => {
    const p = prev as BenchSource | undefined;
    if (p && typeof p === "object" && typeof p.kind === "string" && typeof p.label === "string") return p;
    return keys.some((k) => m[k] !== undefined) ? { kind: benchKind, label: benchLabel } : undefined;
  };

  const variants: Variant[] = [];
  (Array.isArray(r.variants) ? r.variants : []).slice(0, 8).forEach((rv, vi) => {
    if (!rv || typeof rv !== "object") return;
    const v = rv as Record<string, unknown>;
    const parts = Array.isArray(v.tiers) && !Array.isArray(v.cpus) ? { ...legacyParts(v.tiers, domain), displays: v.displays, batteries: v.batteries } : (v as RawParts);
    const idMap = new Map<string, string>();
    const cpus: CpuOption[] = [];
    (Array.isArray(parts.cpus) ? parts.cpus : []).slice(0, 16).forEach((rc) => {
      if (!rc || typeof rc !== "object") return;
      const c = rc as Record<string, unknown>;
      const label = str(c.label, 80) || str(c.name, 80);
      if (!label) return;
      const id = `c${cpus.length}`;
      for (const k of [str(c.id, 40), label, str(c.name, 80)]) if (k && !idMap.has(k)) idMap.set(k, id);
      const metrics = pick(coerceMetricMap(c.metrics ?? c), CPU_KEYS);
      cpus.push({ id, label, name: str(c.name, 80) || label, metrics, bench: benchOf(metrics, ["gb6Single", "gb6Multi"], c.bench) });
    });
    const ids = (raw: unknown): string[] => [...new Set(idList(raw).map((x) => idMap.get(x)).filter((x): x is string => !!x))];
    const gpus: GpuOption[] = [];
    (Array.isArray(parts.gpus) ? parts.gpus : []).slice(0, 12).forEach((rg) => {
      if (!rg || typeof rg !== "object") return;
      const g = rg as Record<string, unknown>;
      const label = str(g.label, 80) || str(g.name, 80);
      if (!label) return;
      const gname = str(g.name, 80) || label;
      const metrics = pick(coerceMetricMap(g.metrics ?? g), GPU_KEYS);
      const type = str(g.type, 20).toLowerCase();
      const integrated = typeof g.integrated === "boolean" ? g.integrated : type ? /integr|내장|shared/.test(type) : !DISCRETE_GPU.test(gname);
      gpus.push({ id: `g${gpus.length}`, label, name: gname, integrated, metrics, compatibleCpuIds: ids(g.compatibleCpuIds ?? g.cpuIds), bench: benchOf(metrics, ["gb6Compute"], g.bench) });
    });
    const displays: DisplayOption[] = [];
    (Array.isArray(parts.displays) ? parts.displays : []).slice(0, 8).forEach((rd) => {
      if (!rd || typeof rd !== "object") return;
      const d = rd as Record<string, unknown>;
      const label = str(d.label, 80);
      if (!label) return;
      displays.push({ id: `d${displays.length}`, label, metrics: pick(coerceMetricMap(d.metrics ?? d), DISPLAY_KEYS), resolution: str(d.resolution, 40) || undefined, panel: str(d.panel, 40) || undefined });
    });
    const ramOptions: RamOption[] = [];
    for (const ro of optionList(parts.ramOptions ?? parts.ram)) {
      const up = ro.upgradeable === true || /so-?dimm|증설|upgrad/i.test(str(ro.type, 40)) ? true : ro.upgradeable === false || /onboard|soldered|온보드|lpddr/i.test(str(ro.type, 40)) ? false : null;
      for (const gb of numList(ro.gb, "ramGb")) ramOptions.push({ gb, compatibleCpuIds: ids(ro.compatibleCpuIds ?? ro.cpuIds), upgradeable: up });
    }
    const storageOptions: StorageOption[] = [];
    for (const so of optionList(parts.storageOptions ?? parts.storage)) for (const gb of numList(so.gb, "storageGb")) storageOptions.push({ gb, compatibleCpuIds: ids(so.compatibleCpuIds ?? so.cpuIds) });
    const batteries: BatteryOption[] = [];
    (Array.isArray(parts.batteries) ? parts.batteries : []).slice(0, 6).forEach((rb) => {
      if (!rb || typeof rb !== "object") return;
      const b = rb as Record<string, unknown>;
      const metrics = pick(coerceMetricMap(b.metrics ?? b), BATTERY_KEYS);
      const label = str(b.label, 60) || (metrics.batteryWh !== undefined ? `${metrics.batteryWh}Wh` : metrics.batteryMah !== undefined ? `${metrics.batteryMah}mAh` : "");
      if (label) batteries.push({ id: `b${batteries.length}`, label, metrics });
    });
    const yearNum = Number(v.year);
    variants.push({
      id: `v${vi}`,
      label: str(v.label, 80) || name,
      year: Number.isInteger(yearNum) && yearNum > 1970 && yearNum < 2100 ? yearNum : null,
      metrics: coerceMetricMap(v.metrics),
      cpus,
      gpus,
      displays,
      ramOptions: dedupeOptions(ramOptions),
      storageOptions: dedupeOptions(storageOptions),
      batteries,
      specGroups: groups(v.specGroups),
    });
  });
  if (variants.length === 0) return null;

  const seen = new Set<string>();
  const cleanSources = sources.filter((s) => {
    if (!isSafeHttpUrl(s.url) || seen.has(s.url)) return false;
    seen.add(s.url);
    return true;
  });

  return {
    schema: "clean_v2",
    slug: slugify(name),
    name,
    brand: str(r.brand, 60),
    domain,
    portable: r.portable === true || domain === "phone" || domain === "tablet" || domain === "wearable" || domain === "audio" || domain === "camera",
    variants,
    specGroups: groups(r.specGroups),
    sources: cleanSources.slice(0, 12),
    provenance,
    fetchedAt: now,
  };
}

const CPU_KEYS: MetricKey[] = ["cpuCores", "gb6Single", "gb6Multi", "powerW"];
const GPU_KEYS: MetricKey[] = ["gpuCores", "vramGb", "gb6Compute", "powerW", "memoryBandwidthGbs"];
const DISPLAY_KEYS: MetricKey[] = ["displayInch", "brightnessNits", "refreshHz", "weightG"];
const BATTERY_KEYS: MetricKey[] = ["batteryWh", "batteryMah", "weightG"];
/** 외장 그래픽 이름 (type 이 없을 때 내장/외장 판정) */
const DISCRETE_GPU = /\b(rtx|gtx|geforce|quadro|radeon\s+(rx|pro\s+w)|arc\s+(a|b)\d{3}|laptop gpu|\d+\s*gb\s*gddr)/i;

type RawParts = { cpus?: unknown; gpus?: unknown; displays?: unknown; ramOptions?: unknown; ram?: unknown; storageOptions?: unknown; storage?: unknown; batteries?: unknown };

function pick(m: MetricMap, keys: MetricKey[]): MetricMap {
  const out: MetricMap = {};
  for (const k of keys) if (m[k] !== undefined) out[k] = m[k];
  return out;
}

function idList(raw: unknown): string[] {
  const arr = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,/]+/) : [];
  return arr.map((x) => str(x, 80)).filter(Boolean);
}

/** [{gb:"16,32", cpuIds:[…]}] · "16,32" · [16, 32] 모두 받는다 */
function optionList(raw: unknown): Array<Record<string, unknown>> {
  if (typeof raw === "string" || typeof raw === "number") return [{ gb: raw }];
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 24).map((x) => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : { gb: x }));
}

/** 같은 용량은 호환 프로세서를 합친다 (한쪽이 '모든 프로세서'면 그대로 모두) */
function dedupeOptions<T extends { gb: number; compatibleCpuIds: string[] }>(xs: T[]): T[] {
  const out = new Map<number, T>();
  for (const x of xs) {
    const prev = out.get(x.gb);
    if (!prev) out.set(x.gb, { ...x, compatibleCpuIds: [...x.compatibleCpuIds] });
    else prev.compatibleCpuIds = prev.compatibleCpuIds.length === 0 || x.compatibleCpuIds.length === 0 ? [] : [...new Set([...prev.compatibleCpuIds, ...x.compatibleCpuIds])];
  }
  return [...out.values()].sort((a, b) => a.gb - b.gb);
}

/** 세대 간 중복 '주요 사양' 요약 묶음은 버린다 (선택 구성 · 핵심 요약과 겹친다) */
const SUMMARY_GROUP = /^(주요\s*사양|핵심\s*사양|요약|개요|주요\s*특징)$/;

function groups(raw: unknown): SpecGroup[] {
  const out: SpecGroup[] = [];
  (Array.isArray(raw) ? raw : []).slice(0, 10).forEach((rg) => {
    if (!rg || typeof rg !== "object") return;
    const g = rg as Record<string, unknown>;
    const title = str(g.title, 40);
    const rows = (Array.isArray(g.rows) ? g.rows : [])
      .slice(0, 12)
      .map((row) => {
        const o = (row ?? {}) as Record<string, unknown>;
        return { label: str(o.label, 40), value: str(o.value, 240) };
      })
      .filter((row) => row.label && row.value);
    if (title && rows.length && !SUMMARY_GROUP.test(title)) out.push({ title, rows });
  });
  return out;
}

/** 구 clean_v1 tiers(칩셋 = CPU+GPU 묶음) → 독립 부품 목록. tier i → 프로세서 c{i} + 그 칩 전용 그래픽 · 메모리 · 저장공간 */
function legacyParts(tiers: unknown[], domain: Domain): RawParts {
  const cpus: unknown[] = [];
  const gpus: unknown[] = [];
  const ram: unknown[] = [];
  const storage: unknown[] = [];
  tiers.slice(0, 16).forEach((rt, i) => {
    if (!rt || typeof rt !== "object") return;
    const t = rt as Record<string, unknown>;
    const m = coerceMetricMap(t.metrics ?? t);
    const label = str(t.label, 80) || str(t.processor, 80);
    if (!label || label === "기본 구성") return;
    const id = `t${i}`;
    const processor = str(t.processor, 80);
    const bench = t.bench as BenchSource | undefined;
    if (domain !== "gpu" || processor) cpus.push({ id, label, name: processor || label, metrics: pick(m, CPU_KEYS), bench: bench && (m.gb6Single !== undefined || m.gb6Multi !== undefined) ? bench : undefined });
    const gpuText = str(t.gpu, 80);
    if (gpuText || m.gpuCores !== undefined || m.gb6Compute !== undefined) {
      const apple = /^apple\s|^m\d/i.test(processor);
      const glabel = gpuText && !/^\d+\s*-?\s*core$/i.test(gpuText) ? gpuText : m.gpuCores !== undefined ? `${m.gpuCores}코어 GPU` : `${processor} GPU`;
      gpus.push({
        label: glabel,
        name: apple || !gpuText ? `${processor}${m.gpuCores ? ` ${m.gpuCores}-core GPU` : ""}` : gpuText,
        integrated: apple || !DISCRETE_GPU.test(gpuText),
        metrics: pick(m, GPU_KEYS),
        compatibleCpuIds: domain === "gpu" && !processor ? [] : [id],
        bench: bench && m.gb6Compute !== undefined ? bench : undefined,
      });
    }
    ram.push({ gb: t.ramGb, compatibleCpuIds: [id] });
    storage.push({ gb: t.storageGb, compatibleCpuIds: [id] });
  });
  return { cpus, gpus, ramOptions: ram, storageOptions: storage };
}

// ---------------------------------------------------------------------------
// 0ms 컴파일러 — 선택 상태 → 화면에 쓰는 수치 묶음 (순수 동기 함수)
// ---------------------------------------------------------------------------

const fits = (ids: string[], cpuId: string | undefined) => ids.length === 0 || !cpuId || ids.includes(cpuId);

/** 선택한 프로세서와 함께 출고되는 그래픽 */
export function gpuChoices(v: Variant, cpuId: string | undefined): GpuOption[] {
  return v.gpus.filter((g) => fits(g.compatibleCpuIds, cpuId));
}
export function ramChoices(v: Variant, cpuId: string | undefined): RamOption[] {
  return v.ramOptions.filter((o) => fits(o.compatibleCpuIds, cpuId));
}
export function storageChoices(v: Variant, cpuId: string | undefined): StorageOption[] {
  return v.storageOptions.filter((o) => fits(o.compatibleCpuIds, cpuId));
}

export function defaultSelection(device: Device, variantId?: string): Selection {
  return clampSelection(device, { variantId });
}

/** 선택값을 실제 공식 출고 구성 범위 안으로 고정한다 (세상에 없는 조합 생성 금지). */
export function clampSelection(device: Device, sel: Partial<Selection>): Selection {
  const variant = device.variants.find((v) => v.id === sel.variantId) ?? device.variants[0];
  const cpu = variant.cpus.find((c) => c.id === sel.cpuId) ?? variant.cpus[0];
  const gpus = gpuChoices(variant, cpu?.id);
  const gpu = gpus.find((g) => g.id === sel.gpuId) ?? gpus[0];
  const rams = ramChoices(variant, cpu?.id).map((o) => o.gb);
  const storages = storageChoices(variant, cpu?.id).map((o) => o.gb);
  const display = variant.displays.find((d) => d.id === sel.displayId) ?? variant.displays[0];
  const battery = variant.batteries.find((b) => b.id === sel.batteryId) ?? variant.batteries[0];
  return {
    variantId: variant.id,
    cpuId: cpu?.id ?? "",
    gpuId: gpu?.id ?? null,
    ramGb: sel.ramGb != null && rams.includes(sel.ramGb) ? sel.ramGb : (rams[0] ?? null),
    storageGb: sel.storageGb != null && storages.includes(sel.storageGb) ? sel.storageGb : (storages[0] ?? null),
    displayId: display?.id ?? null,
    batteryId: battery?.id ?? null,
  };
}

export interface Resolved {
  device: Device;
  selection: Selection;
  variant: Variant;
  cpu: CpuOption | null;
  gpu: GpuOption | null;
  display: DisplayOption | null;
  battery: BatteryOption | null;
  metrics: MetricMap;
  configLabel: string;
}

export function compileSelection(device: Device, partial: Partial<Selection>): Resolved {
  const selection = clampSelection(device, partial);
  const variant = device.variants.find((v) => v.id === selection.variantId)!;
  const cpu = variant.cpus.find((c) => c.id === selection.cpuId) ?? null;
  const gpu = variant.gpus.find((g) => g.id === selection.gpuId) ?? null;
  const display = variant.displays.find((d) => d.id === selection.displayId) ?? null;
  const battery = variant.batteries.find((b) => b.id === selection.batteryId) ?? null;
  // 세대 공통 → 패널 → 배터리(무게 포함) → 프로세서 → 그래픽 순으로 덮어쓴다
  const metrics: MetricMap = { ...variant.metrics, ...(display?.metrics ?? {}), ...(battery?.metrics ?? {}), ...(cpu?.metrics ?? {}), ...(gpu?.metrics ?? {}) };
  if (cpu?.metrics.powerW !== undefined && gpu?.metrics.powerW === undefined) metrics.powerW = cpu.metrics.powerW;
  if (selection.ramGb !== null) metrics.ramGb = selection.ramGb;
  if (selection.storageGb !== null) metrics.storageGb = selection.storageGb;
  const parts = [
    device.variants.length > 1 ? variant.label : "",
    cpu?.label ?? "",
    gpu && gpuChoices(variant, cpu?.id).length > 1 ? gpu.label : "",
    selection.ramGb !== null ? formatCapacity(selection.ramGb) : "",
    selection.storageGb !== null ? formatCapacity(selection.storageGb) : "",
    variant.displays.length > 1 ? (display?.label ?? "") : "",
    variant.batteries.length > 1 ? (battery?.label ?? "") : "",
  ].filter(Boolean);
  return { device, selection, variant, cpu, gpu, display, battery, metrics, configLabel: parts.join(" · ") };
}

export function encodeSelection(sel: Selection): string {
  return [sel.variantId, sel.cpuId, sel.gpuId ?? "", sel.ramGb ?? "", sel.storageGb ?? "", sel.displayId ?? "", sel.batteryId ?? ""].join(".");
}

export function decodeSelection(s: string | null | undefined): Partial<Selection> {
  if (!s) return {};
  const p = s.split(".");
  const num = (x: string | undefined) => (x && Number.isFinite(Number(x)) ? Number(x) : null);
  // 구 URL (v.t.ram.storage.display): 칩셋 tN → 프로세서 cN
  if (p.length === 5) return { variantId: p[0], cpuId: p[1]?.replace(/^t/, "c"), ramGb: num(p[2]), storageGb: num(p[3]), displayId: p[4] || null };
  const [variantId, cpuId, gpuId, ram, storage, displayId, batteryId] = p;
  return { variantId, cpuId, gpuId: gpuId || null, ramGb: num(ram), storageGb: num(storage), displayId: displayId || null, batteryId: batteryId || null };
}

// ---------------------------------------------------------------------------
// 표기 포맷
// ---------------------------------------------------------------------------

const nf0 = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
const nf1 = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 });

export function formatCapacity(gb: number): string {
  return gb >= 1024 && gb % 1024 === 0 ? `${gb / 1024}TB` : `${nf0.format(gb)}GB`;
}

export function formatMetric(key: MetricKey, value: number): { value: string; unit: string } {
  if (key === "weightG") return value >= 1000 ? { value: nf2.format(value / 1000), unit: "kg" } : { value: nf0.format(value), unit: "g" };
  if (key === "ramGb" || key === "storageGb" || key === "vramGb") {
    const c = formatCapacity(value);
    return { value: c.replace(/[A-Z]+$/, ""), unit: c.replace(/^[\d,.]+/, "") };
  }
  if (key === "displayInch" || key === "thicknessMm" || key === "batteryWh") return { value: nf2.format(value), unit: METRICS[key].unit };
  if (key === "burstFps" || key === "sensorMp" || key === "powerW") return { value: nf1.format(value), unit: METRICS[key].unit };
  return { value: nf0.format(value), unit: METRICS[key].unit };
}

export function formatMetricText(key: MetricKey, value: number): string {
  const f = formatMetric(key, value);
  return f.unit === "점" ? `${f.value}점` : `${f.value} ${f.unit}`;
}

/** 도메인 규격에 따라 기기가 실제 보유한 지표만 골라 핵심 요약 4종을 만든다. */
export function pickCallouts(domain: Domain, metrics: MetricMap, count = 4): MetricKey[] {
  const list = DOMAINS[domain].callouts.filter((k) => metrics[k] !== undefined);
  const extra = METRIC_KEYS.filter((k) => !list.includes(k) && metrics[k] !== undefined && k !== "cpuCores" && k !== "gpuCores");
  return [...list, ...extra].slice(0, count);
}

/** 축 슬롯에서 실제 사용할 지표 키 선택 */
export function resolveAxisKey(slot: AxisSlot, ...maps: MetricMap[]): MetricKey {
  return slot.find((k) => maps.every((m) => m[k] !== undefined)) ?? slot.find((k) => maps.some((m) => m[k] !== undefined)) ?? slot[0];
}

/** 도메인 상한치 대비 [0,1] 정규화. 낮을수록 우등한 지표는 뒤집어 '높을수록 좋음' 방향으로 맞춘다. */
export function normalizeAxis(domain: Domain, key: MetricKey, value: number | undefined): number | null {
  if (value === undefined) return null;
  const cap = DOMAINS[domain].caps[key] ?? DOMAINS.other.caps[key] ?? value * 1.25;
  const r = Math.min(1, Math.max(0, value / cap));
  return METRICS[key].better === "lower" ? Math.max(0, 1 - r) : r;
}

export function axisLabel(key: MetricKey): string {
  const d = METRICS[key];
  return d.better === "lower" && d.invertedAxisLabel ? d.invertedAxisLabel : d.label;
}
