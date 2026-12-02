// DELTA. 1:1 비교 엔진 — 동일 metricKey 끼리만 비교하고, 원시 차이값 없이 정수 반올림 % 하나만 표기한다.
import { METRICS, type MetricKey, type MetricMap } from "./schema";

export const COLORS = {
  blue: "#0071E3",
  ink: "#1D1D1F",
  loserText: "#86868B",
  loserBar: "#D2D2D7",
  loserDot: "#8E8E93",
} as const;

export type Tone = "win" | "lose" | "tie" | "none";

export const TONE_STYLE: Record<Tone, { text: string; bar: string }> = {
  win: { text: COLORS.blue, bar: COLORS.blue },
  lose: { text: COLORS.loserText, bar: COLORS.loserBar },
  tie: { text: COLORS.ink, bar: COLORS.ink },
  none: { text: COLORS.ink, bar: COLORS.loserBar },
};

export interface MetricComparison {
  key: MetricKey;
  a: number | null;
  b: number | null;
  winner: "a" | "b" | "tie" | null;
  pct: number | null;
  /** 우등 쪽에만 붙는 배지 문구. 동률이면 "동일". */
  badge: string | null;
  tone: { a: Tone; b: Tone };
}

export function compareMetric(key: MetricKey, a: number | null | undefined, b: number | null | undefined): MetricComparison {
  const av = a ?? null;
  const bv = b ?? null;
  if (av === null || bv === null || av <= 0 || bv <= 0) {
    return { key, a: av, b: bv, winner: null, pct: null, badge: null, tone: { a: "none", b: "none" } };
  }
  const better = METRICS[key].better;
  const aWins = better === "higher" ? av > bv : av < bv;
  const hi = Math.max(av, bv);
  const lo = Math.min(av, bv);
  const pct = better === "higher" ? Math.round((hi / lo - 1) * 100) : Math.round((1 - lo / hi) * 100);
  if (av === bv || pct === 0) {
    return { key, a: av, b: bv, winner: "tie", pct: 0, badge: "동일", tone: { a: "tie", b: "tie" } };
  }
  const badge = better === "higher" ? `+${pct}%` : `${pct}% ${METRICS[key].lowerPhrase ?? "더 낮음"}`;
  return aWins
    ? { key, a: av, b: bv, winner: "a", pct, badge, tone: { a: "win", b: "lose" } }
    : { key, a: av, b: bv, winner: "b", pct, badge, tone: { a: "lose", b: "win" } };
}

/** 두 기기 모두 보유한 동일 metricKey 만 비교한다 (Wh ↔ mAh 교차 비교 금지). */
export function compareMaps(keys: MetricKey[], a: MetricMap, b: MetricMap): MetricComparison[] {
  return keys.map((k) => compareMetric(k, a[k], b[k]));
}

/** 3D 공간 합산 좌표 비교: 각 축 [0,1] 정규화 값의 합 */
export function compareComposite(a: Array<number | null>, b: Array<number | null>): { winner: "a" | "b" | "tie" | null; pct: number | null } {
  const pairs = a.map((v, i) => [v, b[i]] as const).filter(([x, y]) => x !== null && y !== null) as Array<readonly [number, number]>;
  if (pairs.length === 0) return { winner: null, pct: null };
  const sa = pairs.reduce((s, [x]) => s + x, 0);
  const sb = pairs.reduce((s, [, y]) => s + y, 0);
  if (sa <= 0 || sb <= 0) return { winner: null, pct: null };
  const pct = Math.round((Math.max(sa, sb) / Math.min(sa, sb) - 1) * 100);
  if (pct === 0) return { winner: "tie", pct: 0 };
  return { winner: sa > sb ? "a" : "b", pct };
}
