// 클라이언트 0ms 연동용 순수 계산 — 선택(세대·부품) → 지표 · 비교 % · 3D 좌표. 서버 재호출 없음.

import type { Benchmark, Category, DeviceSpec, PhysKey, PhysMap, Variant } from "./types";

export const SEL_FIELDS = ["v", "cpu", "gpu", "disp", "ram", "ssd", "bat"] as const;
export type SelField = (typeof SEL_FIELDS)[number];
export type Selection = Partial<Record<SelField, string>>;

export interface Resolved {
  variant: Variant;
  cpu?: Variant["cpus"][number];
  gpu?: Variant["gpus"][number];
  display?: Variant["displays"][number];
  ram?: Variant["rams"][number];
  storage?: Variant["storages"][number];
  battery?: Variant["batteries"][number];
  phys: PhysMap;
}

const pick = <T extends { id: string }>(list: T[], id?: string): T | undefined => list.find((x) => x.id === id) ?? list[0];

/** 선택이 없으면 Geekbench 6 점수가 가장 많이 확인된 부품을 기본으로 고른다 (같으면 목록 순서) */
const pickScored = <T extends { id: string; benchmarks: Benchmark[] }>(list: T[], id?: string): T | undefined => {
  const hit = list.find((x) => x.id === id);
  if (hit) return hit;
  const score = (x: T) => x.benchmarks.filter((b) => b.key !== "other").length;
  return list.reduce<T | undefined>((best, x) => (!best || score(x) > score(best) ? x : best), undefined);
};

export function resolve(spec: DeviceSpec, sel: Selection): Resolved {
  const variant = pick(spec.variants, sel.v)!;
  const cpu = pickScored(variant.cpus, sel.cpu);
  const gpu = pickScored(variant.gpus, sel.gpu);
  const display = pick(variant.displays, sel.disp);
  const ram = pick(variant.rams, sel.ram);
  const storage = pick(variant.storages, sel.ssd);
  const battery = pick(variant.batteries, sel.bat);
  const phys: PhysMap = { ...variant.physical };
  if (display?.sizeInch) phys.displayInch = display.sizeInch;
  if (display?.refreshHz) phys.refreshHz = display.refreshHz;
  if (display?.brightnessNits) phys.brightnessNits = display.brightnessNits;
  if (battery?.wh) phys.batteryWh = battery.wh;
  if (battery?.mah) phys.batteryMah = battery.mah;
  if (ram?.gb) phys.ramGb = ram.gb;
  if (storage?.gb) phys.storageGb = storage.gb;
  return { variant, cpu, gpu, display, ram, storage, battery, phys };
}

/** 세대를 바꾸면 그 세대에 없는 부품 선택은 지운다 */
export function withVariant(spec: DeviceSpec, sel: Selection, v: string): Selection {
  const variant = pick(spec.variants, v)!;
  const keep = (field: SelField, list: Array<{ id: string }>) => (sel[field] && list.some((x) => x.id === sel[field]) ? sel[field] : undefined);
  return {
    v: variant.id,
    cpu: keep("cpu", variant.cpus),
    gpu: keep("gpu", variant.gpus),
    disp: keep("disp", variant.displays),
    ram: keep("ram", variant.rams),
    ssd: keep("ssd", variant.storages),
    bat: keep("bat", variant.batteries),
  };
}

export interface Metric {
  id: string;
  label: string;
  unit: string;
  value: number;
  better: "higher" | "lower";
  group: "perf" | "phys";
  /** 벤치 기준명 (예: Geekbench 6) */
  basis?: string;
  part?: string;
  url?: string;
  hint?: string;
}

interface Def {
  label: string;
  unit: string;
  better: "higher" | "lower";
  /** 3D 로그 스케일 범위 */
  scale: [number, number];
  hint?: string;
  axis?: string;
}

export const PERF_DEFS: Record<"gb6Single" | "gb6Multi" | "gb6Gpu", Def> = {
  gb6Single: { label: "싱글코어 성능", unit: "점", better: "higher", scale: [400, 5000], hint: "Geekbench 6 싱글코어 점수. 앱 실행·웹 서핑처럼 한 가지 일을 처리하는 빠르기입니다." },
  gb6Multi: { label: "멀티코어 성능", unit: "점", better: "higher", scale: [800, 32000], hint: "Geekbench 6 멀티코어 점수. 영상 내보내기·압축처럼 여러 코어를 함께 쓰는 작업의 빠르기입니다." },
  gb6Gpu: { label: "그래픽 성능", unit: "점", better: "higher", scale: [2000, 300000], hint: "Geekbench 6 GPU 연산(OpenCL·Vulkan·Metal) 점수. 사진·영상 효과, 3D, AI 처리 능력입니다." },
};

export const PHYS_DEFS: Record<PhysKey, Def> = {
  weightG: { label: "무게", unit: "g", better: "lower", scale: [40, 6000], axis: "가벼움" },
  thicknessMm: { label: "두께", unit: "mm", better: "lower", scale: [4, 80], axis: "얇음" },
  batteryWh: { label: "배터리 용량", unit: "Wh", better: "higher", scale: [10, 130], hint: "배터리가 담을 수 있는 전기의 양(와트시)입니다." },
  batteryMah: { label: "배터리 용량", unit: "mAh", better: "higher", scale: [100, 12000], hint: "배터리가 담을 수 있는 전기의 양(밀리암페어시)입니다." },
  displayInch: { label: "화면 크기", unit: "인치", better: "higher", scale: [1, 34] },
  brightnessNits: { label: "최대 밝기", unit: "nits", better: "higher", scale: [150, 3500], hint: "nits(니트)는 화면 밝기 단위입니다. 높을수록 햇빛 아래에서 잘 보입니다." },
  refreshHz: { label: "주사율", unit: "Hz", better: "higher", scale: [30, 500], hint: "Hz(헤르츠)는 화면이 1초에 새로 그려지는 횟수입니다. 높을수록 부드럽습니다." },
  sensorMp: { label: "센서 화소", unit: "MP", better: "higher", scale: [8, 200], hint: "MP(메가픽셀)는 사진 한 장을 이루는 점의 수(백만 단위)입니다." },
  burstFps: { label: "최대 연사", unit: "장/초", better: "higher", scale: [2, 120] },
  videoK: { label: "최대 영상 해상도", unit: "K", better: "higher", scale: [1, 12] },
  driverMm: { label: "드라이버 크기", unit: "mm", better: "higher", scale: [5, 60] },
  batteryHours: { label: "배터리 사용 시간", unit: "시간", better: "higher", scale: [2, 120], hint: "제조사가 공개한 사용 시간입니다." },
  ramGb: { label: "메모리", unit: "GB", better: "higher", scale: [2, 512] },
  storageGb: { label: "저장공간", unit: "GB", better: "higher", scale: [32, 16000] },
};

const PHYS_ORDER: Record<Category | "default", PhysKey[]> = {
  laptop: ["batteryWh", "weightG", "brightnessNits", "displayInch", "refreshHz", "thicknessMm", "ramGb", "storageGb"],
  desktop: ["ramGb", "storageGb", "weightG", "thicknessMm"],
  phone: ["batteryMah", "brightnessNits", "weightG", "refreshHz", "displayInch", "thicknessMm", "storageGb", "ramGb"],
  tablet: ["batteryWh", "batteryMah", "brightnessNits", "weightG", "displayInch", "refreshHz", "thicknessMm"],
  camera: ["sensorMp", "burstFps", "weightG", "videoK", "displayInch", "batteryMah"],
  audio: ["batteryHours", "driverMm", "weightG", "batteryMah"],
  wearable: ["batteryHours", "brightnessNits", "weightG", "batteryMah", "displayInch"],
  console: ["batteryWh", "weightG", "displayInch", "refreshHz", "brightnessNits", "storageGb"],
  other: [],
  default: ["weightG", "batteryWh", "batteryMah", "brightnessNits", "displayInch", "refreshHz", "sensorMp", "batteryHours", "thicknessMm", "ramGb", "storageGb", "burstFps", "videoK", "driverMm"],
};

export function physOrder(category: Category): PhysKey[] {
  return [...new Set([...PHYS_ORDER[category], ...PHYS_ORDER.default])];
}

const benchId = (b: Benchmark) => (b.key === "other" ? `other:${b.name.toLowerCase()}` : b.key);

export function metricsOf(spec: DeviceSpec, r: Resolved): Metric[] {
  const out: Metric[] = [];
  const addBench = (list: Benchmark[] | undefined, part: string | undefined) => {
    for (const b of list ?? []) {
      const id = benchId(b);
      if (out.some((m) => m.id === id)) continue;
      const def = b.key !== "other" ? PERF_DEFS[b.key] : undefined;
      out.push({
        id,
        label: def?.label ?? b.name,
        unit: "점",
        value: b.value,
        better: "higher",
        group: "perf",
        basis: b.name,
        part,
        url: b.url,
        hint: def?.hint,
      });
    }
  };
  addBench(r.cpu?.benchmarks, r.cpu?.name);
  addBench(r.gpu?.benchmarks, r.gpu?.name);
  const rank = (m: Metric) => (m.id === "gb6Single" ? 0 : m.id === "gb6Multi" ? 1 : m.id === "gb6Gpu" ? 2 : 3);
  out.sort((a, b) => rank(a) - rank(b));
  const std = out.filter((m) => rank(m) < 3);
  const others = out.filter((m) => rank(m) === 3);
  const phys: Metric[] = [];
  for (const k of physOrder(spec.category)) {
    const v = r.phys[k];
    if (v === undefined) continue;
    const d = PHYS_DEFS[k];
    phys.push({ id: k, label: d.label, unit: d.unit, value: v, better: d.better, group: "phys", hint: d.hint });
  }
  // Geekbench 6 → 물리 지표 → 그 밖의 벤치마크 순
  return [...std, ...phys, ...others];
}

export interface CompareRow {
  id: string;
  label: string;
  unit: string;
  group: "perf" | "phys";
  hint?: string;
  basis?: string;
  a?: Metric;
  b?: Metric;
  winner: "a" | "b" | "tie" | null;
  /** 우위 쪽이 앞서는 정수 % */
  pct: number;
}

/** 우위 % — 높을수록 좋으면 큰 값/작은 값, 낮을수록 좋으면 작은 쪽 기준 */
export function advantage(a: number, b: number, better: "higher" | "lower"): { winner: "a" | "b" | "tie"; pct: number } {
  if (a === b) return { winner: "tie", pct: 0 };
  const aWins = better === "higher" ? a > b : a < b;
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  const pct = Math.round((hi / lo - 1) * 100);
  if (pct === 0) return { winner: "tie", pct: 0 };
  return { winner: aWins ? "a" : "b", pct };
}

export function compareMetrics(a: Metric[], b: Metric[]): CompareRow[] {
  const ids = [...new Set([...a.map((m) => m.id), ...b.map((m) => m.id)])];
  const rows = ids.map((id): CompareRow => {
    const ma = a.find((m) => m.id === id);
    const mb = b.find((m) => m.id === id);
    const base = (ma ?? mb)!;
    const adv = ma && mb ? advantage(ma.value, mb.value, base.better) : null;
    return { id, label: base.label, unit: base.unit, group: base.group, hint: base.hint, basis: base.basis, a: ma, b: mb, winner: adv?.winner ?? null, pct: adv?.pct ?? 0 };
  });
  // 양쪽에 다 있는 지표 먼저
  return rows.sort((x, y) => Number(!(x.a && x.b)) - Number(!(y.a && y.b)) || Number(x.group === "phys") - Number(y.group === "phys"));
}

export type GraphMode = "perf" | "phys";

export interface Axis {
  id: string;
  label: string;
  unit: string;
  better: "higher" | "lower";
  scale: [number, number];
}

function axisOf(m: Metric, all: Metric[]): Axis {
  const perf = (PERF_DEFS as Record<string, Def>)[m.id];
  const phys = (PHYS_DEFS as Record<string, Def>)[m.id];
  const d = perf ?? phys;
  if (d) return { id: m.id, label: d.axis ?? d.label, unit: d.unit, better: d.better, scale: d.scale };
  const vals = all.filter((x) => x.id === m.id).map((x) => x.value);
  return { id: m.id, label: m.label, unit: m.unit, better: m.better, scale: [Math.min(...vals) * 0.4, Math.max(...vals) * 1.6] };
}

/**
 * 3D 축 3개를 고른다. 비교 시 두 기기에 모두 있는 지표만 쓴다.
 * 성능 지표가 하나도 없으면(카메라·음향기기 등) 물리 축으로 자동 전환한다.
 */
export function pickAxes(mode: GraphMode, sets: Metric[][]): { mode: GraphMode; axes: Axis[]; perfAvailable: boolean } {
  const common = (group: "perf" | "phys") => sets[0].filter((m) => m.group === group && sets.every((s) => s.some((x) => x.id === m.id)));
  const perf = common("perf");
  const phys = common("phys");
  const perfAvailable = perf.length > 0;
  const eff: GraphMode = mode === "perf" && !perfAvailable ? "phys" : mode;
  // 성능 축과 물리 축은 섞지 않는다 — 공통 지표가 3개 미만이면 있는 축만 쓴다
  const chosen = (eff === "perf" ? perf : phys).slice(0, 3);
  const all = sets.flat();
  return { mode: eff, axes: chosen.map((m) => axisOf(m, all)), perfAvailable };
}

/** 0..1 좌표 (로그 스케일, 낮을수록 좋은 지표는 뒤집는다) */
export function coord(value: number, axis: Axis): number {
  const [lo, hi] = axis.scale;
  const t = (Math.log(value) - Math.log(lo)) / (Math.log(hi) - Math.log(lo));
  const c = Math.min(1, Math.max(0.03, axis.better === "lower" ? 1 - t : t));
  return Number.isFinite(c) ? c : 0.5;
}

export function coordsOf(metrics: Metric[], axes: Axis[]): Array<number | null> {
  return axes.map((ax) => {
    const m = metrics.find((x) => x.id === ax.id);
    return m ? coord(m.value, ax) : null;
  });
}

/** 3축 합산 우위 — 축별 우위 비율의 기하평균 */
export function combinedAdvantage(a: Metric[], b: Metric[], axes: Axis[]): { winner: "a" | "b" | "tie"; pct: number } | null {
  const logs: number[] = [];
  for (const ax of axes) {
    const ma = a.find((m) => m.id === ax.id);
    const mb = b.find((m) => m.id === ax.id);
    if (!ma || !mb) continue;
    const r = ax.better === "higher" ? ma.value / mb.value : mb.value / ma.value;
    logs.push(Math.log(r));
  }
  if (logs.length === 0) return null;
  const g = Math.exp(logs.reduce((s, x) => s + x, 0) / logs.length);
  const pct = Math.round((Math.max(g, 1 / g) - 1) * 100);
  if (pct === 0) return { winner: "tie", pct: 0 };
  return { winner: g > 1 ? "a" : "b", pct };
}

export function formatValue(v: number, unit: string): string {
  if (unit === "g" && v >= 1000) return `${(v / 1000).toLocaleString("ko-KR", { maximumFractionDigits: 2 })}kg`;
  if (unit === "GB" && v >= 1024 && v % 1024 === 0) return `${v / 1024}TB`;
  const s = v.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
  return unit === "점" ? s : `${s}${unit === "인치" || unit === "시간" || unit === "장/초" ? " " : ""}${unit}`;
}

// ── URL 쿼리 ↔ 선택 상태 ──

export type Side = "a" | "b";

export interface ViewState {
  a?: string;
  b?: string;
  sel: Record<Side, Selection>;
}

/** 단독: ?q=…&v=…&cpu=…  ·  비교: ?a=…&b=…&a.v=…&b.cpu=… */
export function parseView(params: URLSearchParams | Record<string, string | string[] | undefined>): ViewState {
  const get = (k: string): string | undefined => {
    if (params instanceof URLSearchParams) return params.get(k) ?? undefined;
    const v = params[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const q = get("q")?.trim();
  const a = get("a")?.trim();
  const b = get("b")?.trim();
  const sel: Record<Side, Selection> = { a: {}, b: {} };
  if (a && b) {
    for (const side of ["a", "b"] as const) for (const f of SEL_FIELDS) { const v = get(`${side}.${f}`); if (v) sel[side][f] = v; }
    return { a, b, sel };
  }
  const single = q || a || b;
  if (!single) return { sel };
  for (const f of SEL_FIELDS) { const v = get(f); if (v) sel.a[f] = v; }
  return { a: single, sel };
}

export function viewToSearch(view: ViewState): string {
  const p = new URLSearchParams();
  if (view.a && view.b) {
    p.set("a", view.a);
    p.set("b", view.b);
    for (const side of ["a", "b"] as const) for (const f of SEL_FIELDS) { const v = view.sel[side][f]; if (v) p.set(`${side}.${f}`, v); }
  } else if (view.a) {
    p.set("q", view.a);
    for (const f of SEL_FIELDS) { const v = view.sel.a[f]; if (v) p.set(f, v); }
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}
