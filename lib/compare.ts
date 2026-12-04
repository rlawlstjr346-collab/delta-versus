// 시트용 순수 계산 — 실측 지표 선별 · 카테고리 현실 상한 대비 막대 비율 · 성향 태그 · 1:1 배수 배지.
// 가짜 환산 점수는 만들지 않는다. 모든 값은 metricsOf()가 돌려준 실측 수치 그대로다.

import { physOrder, pickAxes, type GraphMode, type Metric, type Resolved } from "./derive";
import type { Category, PhysKey } from "./types";

const MOBILE: Category[] = ["phone", "tablet", "wearable"];

export const isR23 = (id: string) => /cinebench r23/i.test(id);
export const isTimeSpy = (id: string) => /time spy/i.test(id);

/** 연산 기기: 대표 벤치 4종 + 핵심 물리 2행 / 비연산 기기: 핵심 물리 4행 */
export function sheetMetrics(category: Category, metrics: Metric[]): Metric[] {
  const perf = metrics.filter((m) => m.group === "perf");
  const pick = (f: (m: Metric) => boolean) => perf.find(f);
  const gpu = pick((m) => m.id === "gb6Gpu") ?? pick((m) => isTimeSpy(m.id));
  const bench = [pick((m) => m.id === "gb6Single"), pick((m) => m.id === "gb6Multi"), pick((m) => isR23(m.id)), gpu].filter((m): m is Metric => !!m);
  const phys = metrics.filter((m) => m.group === "phys");
  // 벤치가 하나라도 있을 때만 성능 중심 구성 — 전부 비면 확보된 물리 스펙 막대로 채운다
  if (bench.length > 0) {
    const core: PhysKey[] = ["weightG", "batteryWh", "batteryMah", "batteryHours", "brightnessNits"];
    const ph = core.map((k) => phys.find((m) => m.id === k)).filter((m): m is Metric => !!m);
    // 배터리는 한 줄만 (Wh 우선)
    const oneBattery = ph.filter((m, i, all) => !(m.id.startsWith("battery") && all.findIndex((x) => x.id.startsWith("battery")) !== i));
    return [...bench, ...oneBattery.slice(0, 2)];
  }
  const order = physOrder(category);
  return phys.filter((m) => m.id !== "ramGb" && m.id !== "storageGb").sort((a, b) => order.indexOf(a.id as PhysKey) - order.indexOf(b.id as PhysKey)).slice(0, 4);
}

/** 카테고리 현실 상한치 — 단독 막대가 무조건 100%가 되지 않도록 체급을 절대 눈금으로 그린다 */
export function barCeiling(id: string, category: Category, discreteGpu = false): number {
  if (id === "gb6Single") return 5000;
  if (id === "gb6Multi") return 32_000;
  if (isR23(id)) return 40_000;
  if (id === "gb6Gpu") {
    if (MOBILE.includes(category)) return 25_000;
    if (category === "desktop" && discreteGpu) return 320_000;
    return 120_000;
  }
  if (isTimeSpy(id)) return category === "desktop" && discreteGpu ? 50_000 : 25_000;
  const mobile = MOBILE.includes(category);
  switch (id) {
    case "weightG":
      return mobile ? 800 : category === "camera" || category === "console" ? 2000 : category === "desktop" ? (discreteGpu ? 15_000 : 5000) : 3500;
    case "batteryWh":
      return 100;
    case "batteryMah":
      return mobile || category === "console" ? 10_000 : 30_000;
    case "batteryHours":
      return 60;
    case "brightnessNits":
      return mobile ? 3000 : 1600;
    case "sensorMp":
      return 100;
    case "burstFps":
      return 120;
    case "videoK":
      return 8;
    case "refreshHz":
      return 240;
    case "displayInch":
      return mobile ? 13 : 18;
    case "thicknessMm":
      return 40;
    case "driverMm":
      return 50;
    default:
      return 0;
  }
}

/** 상한 대비 막대 길이 비율(0~1). 상한이 없으면 보조값(비교 상대 최댓값)으로 그린다. */
export function barRatio(value: number, ceiling: number, fallbackMax?: number): number {
  const base = ceiling > 0 ? Math.max(ceiling, value) : fallbackMax ?? value;
  if (!(base > 0) || !(value > 0)) return 0;
  return Math.min(1, Math.max(0.02, value / base));
}

/** 각 지표의 체감 역할 한 줄 */
export function roleOf(id: string): string | undefined {
  if (id === "gb6Single") return "앱 실행·웹 반응";
  if (id === "gb6Multi") return "렌더링·다중 작업";
  if (isR23(id)) return "장시간 렌더링";
  if (id === "gb6Gpu") return "3D·GPU 가속";
  if (isTimeSpy(id)) return "게임 그래픽";
  const map: Partial<Record<string, string>> = {
    weightG: "휴대성",
    batteryWh: "사용 시간",
    batteryMah: "사용 시간",
    batteryHours: "사용 시간",
    brightnessNits: "야외 시인성",
    sensorMp: "사진 해상력",
    burstFps: "움직임 포착",
    videoK: "영상 화질",
    refreshHz: "화면 부드러움",
    displayInch: "화면 크기",
    thicknessMm: "휴대성",
    driverMm: "소리 크기",
  };
  return map[id];
}

const LIGHT_LIMIT: Partial<Record<Category, number>> = { laptop: 1300, tablet: 520, phone: 180, desktop: 1500, console: 450, camera: 600 };

/** 실측 비율 기반 객관 성향 태그 (최대 2개) */
export function deriveTags(category: Category, metrics: Metric[], r?: Pick<Resolved, "gpu">): string[] {
  const val = (f: (m: Metric) => boolean) => metrics.find(f)?.value;
  const discrete = r?.gpu?.kind === "discrete";
  const ratio = (id: string, v?: number) => (v ? v / barCeiling(id, category, discrete) : undefined);
  const s = ratio("gb6Single", val((m) => m.id === "gb6Single"));
  const mc = ratio("gb6Multi", val((m) => m.id === "gb6Multi"));
  const gId = metrics.some((m) => m.id === "gb6Gpu") ? "gb6Gpu" : metrics.find((m) => isTimeSpy(m.id))?.id;
  const g = gId ? ratio(gId, val((m) => m.id === gId)) : undefined;

  const tags: string[] = [];
  const all: Array<[string, number | undefined]> = [["단일 반응속도 특화", s], ["멀티 작업 특화", mc], ["그래픽 연산 특화", g]];
  const dims = all.filter((d): d is [string, number] => d[1] !== undefined);
  if (dims.length >= 3 && dims.every((d) => d[1] >= 0.6)) tags.push("고성능 올라운드");
  else if (dims.length >= 2) {
    const sorted = [...dims].sort((x, y) => y[1] - x[1]);
    if (sorted[0][1] >= 0.35 && sorted[0][1] - sorted[1][1] >= 0.08) tags.push(sorted[0][0]);
  }

  const w = val((m) => m.id === "weightG");
  const lim = LIGHT_LIMIT[category];
  const efficient = s !== undefined && s >= 0.6 && (g === undefined || !discrete);
  if (w !== undefined && lim && w <= lim && (efficient || dims.length === 0)) tags.push("전성비 · 경량 특화");
  return tags.slice(0, 2);
}

export interface Multiplier {
  winner: "a" | "b" | "tie";
  /** 배지 문구 (예: "1.8배 빠름", "240g 더 가벼움") — 차이가 작으면 undefined */
  label?: string;
}

const HIGHER_WORD: Partial<Record<string, string>> = {
  batteryWh: "배 큼",
  batteryMah: "배 큼",
  batteryHours: "배 김",
  brightnessNits: "배 밝음",
  sensorMp: "배 높음",
  burstFps: "배 빠름",
  videoK: "배 높음",
  refreshHz: "배 부드러움",
  displayInch: "배 큼",
  driverMm: "배 큼",
};

const LOWER_WORD: Partial<Record<string, [string, string]>> = { weightG: ["g", "더 가벼움"], thicknessMm: ["mm", "더 얇음"] };

export const MULTIPLIER_MIN = 1.15;

function fmtRatio(x: number): string {
  return x >= 10 ? `${Math.round(x)}` : x.toFixed(1);
}

/** 1:1 비교 배수 — 성능은 1.15배 이상 벌어질 때만 `N배 빠름`, 무게·두께는 차이를 단위로 */
export function multiplier(id: string, a: number, b: number, better: "higher" | "lower"): Multiplier {
  if (!(a > 0) || !(b > 0) || a === b) return { winner: "tie" };
  const aWins = better === "higher" ? a > b : a < b;
  const winner = aWins ? "a" : "b";
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  const lower = LOWER_WORD[id];
  if (better === "lower" && lower) {
    const diff = hi - lo;
    if (diff / hi < 0.03) return { winner: "tie" };
    const n = lower[0] === "g" && diff >= 1000 ? `${(diff / 1000).toLocaleString("ko-KR", { maximumFractionDigits: 2 })}kg` : `${diff.toLocaleString("ko-KR", { maximumFractionDigits: 1 })}${lower[0]}`;
    return { winner, label: `${n} ${lower[1]}` };
  }
  const ratio = hi / lo;
  if (ratio < MULTIPLIER_MIN) return { winner: ratio < 1.03 ? "tie" : winner };
  const word = better === "lower" ? "배 낮음" : (HIGHER_WORD[id] ?? "배 빠름");
  return { winner, label: `${fmtRatio(ratio)}${word}` };
}

/** 출처 도메인 칩 — 같은 도메인은 하나로 묶고, 벤치마크 DB는 기준명으로 표기 */
export function sourceChips(urls: string[]): Array<{ label: string; url: string }> {
  const out = new Map<string, { label: string; url: string }>();
  for (const url of urls) {
    let h: string;
    try {
      h = new URL(url).hostname.replace(/^www\./, "");
    } catch {
      continue;
    }
    const label = /geekbench/.test(h) ? "Geekbench 6" : /wikipedia\.org$/.test(h) ? "Wikipedia" : h;
    if (!out.has(label)) out.set(label, { label, url });
  }
  return [...out.values()];
}

/** 3D 기본 모드 — 공통 성능 축이 2개 미만(벤치 미매칭 신형·비연산 기기)이면 상세 스펙(물리) 3D로 시작 */
export function defaultGraphMode(sets: Metric[][]): GraphMode {
  const perf = pickAxes("perf", sets);
  if (perf.mode !== "perf" || perf.axes.length >= 2) return perf.mode;
  return pickAxes("phys", sets).axes.length >= 2 ? "phys" : "perf";
}

/** 두 기기명에 공통 브랜드 접두어가 있으면 떼어 막대 라벨을 짧게 (예: "Lenovo ThinkPad T14 Gen 2" → "ThinkPad T14 Gen 2") */
export function shortNames(a: string, b: string): [string, string] {
  const wa = a.split(" ");
  const wb = b.split(" ");
  if (wa.length > 1 && wb.length > 1 && wa[0].toLowerCase() === wb[0].toLowerCase()) return [wa.slice(1).join(" "), wb.slice(1).join(" ")];
  return [a, b];
}

/** 1:1 비교 행 중 양쪽 모두 실제 측정값이 있는 지표만 — 한쪽이 비는 '정보 없음' 행은 숨긴다 */
export function commonRows<T extends { a?: unknown; b?: unknown }>(rows: T[]): T[] {
  return rows.filter((row) => row.a !== undefined && row.a !== null && row.b !== undefined && row.b !== null);
}
