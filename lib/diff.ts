export type DiffSide = "a" | "b" | "tie";
export type DiffVisualState = "winner" | "loser" | "tie";

export interface NumericDiffOptions {
  /** True when higher value is better (benchmarks, nits, Hz, RAM, battery Wh/mAh). False for weight (kg/g), TDP (W), response (ms), thickness (mm). */
  higherIsBetter?: boolean;
  /** Physical unit ("", "nits", "Hz", "GB", "Wh", "mAh", "W", "kg", "g", "ms", "mm") */
  unit?: string;
  spaceBeforeUnit?: boolean;
  /** Optional semantic hint ("가벼움" | "낮음") for lower-is-better badges */
  suffix?: string;
  useMultiplierOnExactMultiple?: boolean;
  /** Absolute tolerance below which two numbers are treated as tied */
  tolerance?: number;
}

export interface NumericDiffResult {
  winner: DiffSide;
  aBetter: boolean;
  bBetter: boolean;
  aState: DiffVisualState;
  bState: DiffVisualState;
  isTie: boolean;
  /** Clean single integer percentage badge displayed ONLY on the winning side (e.g. "+93%", "+363%", "7% 더 가벼움", "18% 더 낮음") */
  winnerBadge: string | null;
  /** Neutral caption displayed when tied */
  tieLabel: string;
  /** Signed numeric delta of winner relative to loser */
  delta: number;
  /** Rounded integer percentage magnitude */
  pct: number;
}

/**
 * Pure, deterministic numeric diff engine for 1:1 hardware comparisons (V3.2).
 * - Higher-is-better: winner gets Apple Blue `#0071E3` + `+{pct}%`, loser gets Gray `#86868B`.
 * - Lower-is-better (weight, TDP, response time): smaller number wins with `{pct}% 더 가벼움` or `{pct}% 더 낮음`.
 * - Exact ties (or < 0.5% difference): both neutral `#1D1D1F`, `동일` badge.
 */
export function compareNumericMetric(
  valA: number | null | undefined,
  valB: number | null | undefined,
  opts: NumericDiffOptions = {}
): NumericDiffResult {
  const {
    higherIsBetter = true,
    unit = "",
    suffix = "",
    tolerance = 0.001,
  } = opts;

  if (
    valA === null ||
    valA === undefined ||
    valB === null ||
    valB === undefined ||
    !Number.isFinite(valA) ||
    !Number.isFinite(valB) ||
    valA <= 0 ||
    valB <= 0
  ) {
    return {
      winner: "tie",
      aBetter: false,
      bBetter: false,
      aState: "tie",
      bState: "tie",
      isTie: false,
      winnerBadge: null,
      tieLabel: "",
      delta: 0,
      pct: 0,
    };
  }

  const rawDiff = valA - valB;
  if (Math.abs(rawDiff) <= tolerance) {
    return {
      winner: "tie",
      aBetter: false,
      bBetter: false,
      aState: "tie",
      bState: "tie",
      isTie: true,
      winnerBadge: null,
      tieLabel: "동일",
      delta: 0,
      pct: 0,
    };
  }

  const aBetter = higherIsBetter ? valA > valB : valA < valB;
  const winner: DiffSide = aBetter ? "a" : "b";
  const winVal = aBetter ? valA : valB;
  const loseVal = aBetter ? valB : valA;

  const signedDelta = winVal - loseVal;
  const rawPct = higherIsBetter
    ? ((winVal - loseVal) / loseVal) * 100
    : ((loseVal - winVal) / loseVal) * 100;
  const pctInt = Math.round(rawPct);

  // Treat sub-0.5% rounding differences as practically identical
  if (pctInt <= 0) {
    return {
      winner: "tie",
      aBetter: false,
      bBetter: false,
      aState: "tie",
      bState: "tie",
      isTie: true,
      winnerBadge: null,
      tieLabel: "동일",
      delta: 0,
      pct: 0,
    };
  }

  let winnerBadge: string;
  if (higherIsBetter) {
    winnerBadge = `+${pctInt.toLocaleString("ko-KR")}%`;
  } else {
    const isWeight = unit === "kg" || unit === "g" || /가벼움|무게/.test(suffix);
    winnerBadge = isWeight
      ? `${pctInt.toLocaleString("ko-KR")}% 더 가벼움`
      : `${pctInt.toLocaleString("ko-KR")}% 더 낮음`;
  }

  return {
    winner,
    aBetter,
    bBetter: !aBetter,
    aState: aBetter ? "winner" : "loser",
    bState: aBetter ? "loser" : "winner",
    isTie: false,
    winnerBadge,
    tieLabel: "동일",
    delta: Math.round(signedDelta * 100) / 100,
    pct: pctInt,
  };
}

export function extractBandwidthGbps(standard: string): number | null {
  const m = standard.match(/(\d+(?:\.\d+)?)\s*GB\/s/i);
  return m ? Number(m[1]) : null;
}

export function extractChargingWatts(chargingSpec: string): number | null {
  const matches = [...chargingSpec.matchAll(/(\d+)\s*W\b/gi)].map((m) => Number(m[1]));
  if (matches.length === 0) return null;
  return matches[0];
}
