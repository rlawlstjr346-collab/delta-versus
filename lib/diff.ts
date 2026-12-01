export type DiffSide = "a" | "b" | "tie";

export interface NumericDiffOptions {
  /** True when higher value is better (benchmarks, nits, Hz, RAM, battery Wh/mAh, charging W). False for weight (g/kg) & TDP (W). */
  higherIsBetter?: boolean;
  /** Display unit appended to delta value (e.g. "", "nits", "Hz", "GB", "Wh", "mAh", "W", "GB/s", "g", "형") */
  unit?: string;
  /** Put space between number and unit (e.g. " Wh", " nits", " mAh") */
  spaceBeforeUnit?: boolean;
  /** Semantic suffix inside parentheses when lowerIsBetter or exact multiplier (e.g. "가벼움", "저전력", "주사율", "용량") */
  suffix?: string;
  /** Show "(2배 주사율)" / "(2배 용량)" when winner is cleanly >= 1.98x and <= 2.02x or integer multiple >= 2 */
  useMultiplierOnExactMultiple?: boolean;
  /** Absolute tolerance below which two numbers are treated as tied */
  tolerance?: number;
}

export interface NumericDiffResult {
  winner: DiffSide;
  aBetter: boolean;
  bBetter: boolean;
  isTie: boolean;
  /** Formatted badge displayed ONLY on the winning side (e.g. "+1,050 (+7.6%)", "-50g (-3.1% 가벼움)") */
  winnerBadge: string | null;
  /** Neutral caption displayed when tied */
  tieLabel: string;
  /** Signed numeric delta of winner relative to loser */
  delta: number;
  /** Signed percentage delta of winner relative to loser */
  pct: number;
}

function fmtDeltaNumber(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 100) return Math.round(abs).toLocaleString("ko-KR");
  if (Number.isInteger(abs)) return String(abs);
  return abs.toFixed(1).replace(/\.0$/, "");
}

/**
 * Pure, deterministic numeric diff engine for 1:1 hardware comparisons.
 * - Higher-is-better metrics award winner to larger number with `+` delta.
 * - Lower-is-better metrics (weight, GPU TDP) award winner to smaller number with `-` delta.
 * - Exact ties (within tolerance) return `winner: "tie"` with both sides neutral (`aBetter: false, bBetter: false`).
 */
export function compareNumericMetric(
  valA: number | null | undefined,
  valB: number | null | undefined,
  opts: NumericDiffOptions = {}
): NumericDiffResult {
  const {
    higherIsBetter = true,
    unit = "",
    spaceBeforeUnit = false,
    suffix = "",
    useMultiplierOnExactMultiple = false,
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

  const signedDelta = winVal - loseVal; // positive if higherIsBetter, negative if lowerIsBetter
  const signedPct = ((winVal - loseVal) / loseVal) * 100;
  const sign = signedDelta > 0 ? "+" : "-";
  const unitStr = unit ? `${spaceBeforeUnit ? " " : ""}${unit}` : "";
  const absDeltaFormatted = fmtDeltaNumber(signedDelta);

  // Format parenthetical detail
  let paren = "";
  const ratio = Math.max(valA, valB) / Math.min(valA, valB);
  const roundedMult = Math.round(ratio);
  if (
    higherIsBetter &&
    useMultiplierOnExactMultiple &&
    roundedMult >= 2 &&
    Math.abs(ratio - roundedMult) < 0.04
  ) {
    paren = suffix ? `${roundedMult}배 ${suffix}` : `${roundedMult}배`;
  } else {
    const pctAbs = Math.abs(signedPct);
    const pctText = `${sign}${pctAbs >= 100 ? Math.round(pctAbs) : pctAbs.toFixed(1).replace(/\.0$/, "")}%`;
    paren = suffix ? `${pctText} ${suffix}` : pctText;
  }

  return {
    winner,
    aBetter,
    bBetter: !aBetter,
    isTie: false,
    winnerBadge: `${sign}${absDeltaFormatted}${unitStr} (${paren})`,
    tieLabel: "동일",
    delta: Math.round(signedDelta * 100) / 100,
    pct: Math.round(signedPct * 10) / 10,
  };
}

/** Extracts memory bandwidth in GB/s from standard string (e.g. "LPDDR5 통합 메모리 (200GB/s)" -> 200). */
export function extractBandwidthGbps(standard: string): number | null {
  const m = standard.match(/(\d+(?:\.\d+)?)\s*GB\/s/i);
  return m ? Number(m[1]) : null;
}

/** Extracts maximum supported charging wattage in W from chargingSpec (e.g. "MagSafe 3 · USB-C PD 96W" -> 96). */
export function extractChargingWatts(chargingSpec: string): number | null {
  const matches = [...chargingSpec.matchAll(/(\d+)\s*W\b/gi)].map((m) => Number(m[1]));
  if (matches.length === 0) return null;
  // Use the primary included/standard wattage (first match) rather than optional higher-wattage compatibility note
  return matches[0];
}
