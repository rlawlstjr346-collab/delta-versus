import type {
  CategoryKey,
  ComparisonRow,
  DeviceProfile,
  PowerTcoNote,
  RegionSku,
  SpecItem,
  Verdict,
  Winner,
} from "./types";

type Direction = "higher" | "lower" | "context";

const KEY_DIRECTION: Record<string, Direction> = {
  // Benchmarks (Higher is better)
  cinebench_r23_single: "higher",
  cinebench_r23_multi: "higher",
  cinebench_2024_single: "higher",
  cinebench_2024_multi: "higher",
  geekbench6_single: "higher",
  geekbench6_multi: "higher",
  geekbench6_gpu: "higher",
  threemark_wle: "higher",
  threemark_timespy: "higher",
  stability_pct: "higher",
  mem_bandwidth_gbs: "higher",
  vram_gb: "higher",
  // Higher is better
  ram_gb: "higher",
  storage_gb: "higher",
  battery_hours: "higher",
  battery_wh: "higher",
  battery_mah: "higher",
  brightness_nits: "higher",
  refresh_hz: "higher",
  display_pwm_hz: "higher",
  charging_w: "higher",
  mic_count: "higher",
  step_sequencer: "higher",
  audio_io: "higher",
  pad_tech: "context",
  driver_mm: "context",
  impedance_ohm: "context",
  resolution_ppi: "higher",
  cpu_multi: "higher",
  cpu_single: "higher",
  gpu_perf: "higher",
  usb_gbps: "higher",
  sensor_area_mm2: "higher",
  sensor_mp: "higher",
  burst_fps: "higher",
  battery_shots: "higher",
  shutter_speed: "higher",
  iso_max: "higher",
  // Lower is better
  weight_g: "lower",
  thickness_mm: "lower",
  price_krw: "lower",
  power_idle_w: "lower",
  power_load_w: "lower",
  noise_dba: "lower",
  display_delta_e: "lower",
  aperture_f: "lower",
  latency_ms: "lower",
  charge_time_min: "lower",
  temp_c: "lower",
  min_focus: "lower",
};

const CROSS_CATEGORY_PRIORITY = [
  "weight_g",
  "price_krw",
  "battery_hours",
  "battery_wh",
  "battery_mah",
  "display_size",
  "ram_gb",
  "storage_gb",
  "power_idle_w",
  "power_load_w",
  "ports",
  "chipset",
];

const ALWAYS_ON_POWER_CATEGORIES = new Set<CategoryKey>(["desktop_pc", "mini_pc", "nas"]);

function flattenSpecs(profile: DeviceProfile): Map<string, { group: string; item: SpecItem }> {
  const map = new Map<string, { group: string; item: SpecItem }>();
  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (!map.has(item.key)) {
        map.set(item.key, { group: g.group, item });
      }
    }
  }
  return map;
}

function formatNumber(n: number): string {
  if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString("ko-KR");
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(1).replace(/\.0$/, "");
}

/**
 * Korean particle (조사) helper based on final Hangul batchim or alphanumeric pronunciation.
 */
export function josa(word: string, pair: "은/는" | "이/가" | "을/를" | "와/과"): string {
  const [withBatchim, withoutBatchim] = pair.split("/") as [string, string];
  // Strip trailing parentheticals & punctuation to inspect the spoken noun head
  const cleaned = word
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^\p{L}\p{N}]+$/gu, "")
    .trim();
  if (!cleaned) return withoutBatchim;

  const lastChar = cleaned[cleaned.length - 1];
  const code = lastChar.charCodeAt(0);

  // Hangul syllables (가 ~ 힣)
  if (code >= 0xac00 && code <= 0xd7a3) {
    return (code - 0xac00) % 28 !== 0 ? withBatchim : withoutBatchim;
  }
  // Digits: 0(영), 1(일), 3(삼), 6(육), 7(칠), 8(팔) have batchim; 2, 4, 5, 9 do not
  if (/[013678]/.test(lastChar)) return withBatchim;
  if (/[2459]/.test(lastChar)) return withoutBatchim;
  // Common Latin consonant endings with Korean batchim reading (L, M, N, R, B, P, K, C, T, G)
  if (/[lmnrbpkctg]/i.test(lastChar)) return withBatchim;
  return withoutBatchim;
}

function cleanLabelForSentence(label: string): string {
  return label
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s*\/\s*폼팩터/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatCompactVal(raw: number | null | undefined, unit: string | null | undefined, fallback: string | null): string {
  if (raw !== null && raw !== undefined && Number.isFinite(raw)) {
    const u = unit ?? "";
    if (u === "g" && raw >= 1000) {
      return `${(raw / 1000).toFixed(2).replace(/\.?0+$/, "")}kg`;
    }
    if (u === "f/") return `f/${raw}`;
    const uSuffix = u ? (u.length <= 2 ? u : ` ${u}`) : "";
    return `${formatNumber(raw)}${uSuffix}`;
  }
  if (!fallback) return "미계측";
  // Strip nested parenthetical notes for crisp summary copy
  return fallback.replace(/\s*\([^)]*\)/g, "").trim().slice(0, 42);
}

function computeDeltaAndWinner(
  key: string,
  itemA: SpecItem | null,
  itemB: SpecItem | null
): { deltaText: string | null; ratioText: string | null; winner: Winner } {
  const numA = itemA?.rawNumber ?? null;
  const numB = itemB?.rawNumber ?? null;
  const dir: Direction = KEY_DIRECTION[key] ?? "context";

  if (numA === null || numB === null) {
    return { deltaText: null, ratioText: null, winner: "context" };
  }

  const diff = numB - numA;
  if (Math.abs(diff) < 1e-6) {
    return { deltaText: "동일 (0%)", ratioText: "1.00×", winner: "tie" };
  }

  const unit = itemB?.unit ?? itemA?.unit ?? "";
  const unitSuffix = unit ? (unit.length <= 2 ? unit : ` ${unit}`) : "";
  const sign = diff > 0 ? "+" : "";
  const ratioText = numA > 0 && numB > 0 ? `${(numB / numA).toFixed(2)}×` : null;

  // Special physically-accurate formatting for weight_g so decrease never exceeds -100%
  let deltaText: string;
  if (key === "weight_g" && numA > 0 && numB > 0) {
    const absDiff = Math.abs(diff);
    const diffDisp =
      absDiff >= 1000
        ? `${sign}${(diff / 1000).toFixed(2).replace(/\.?0+$/, "")}kg`
        : `${sign}${formatNumber(diff)}g`;
    if (diff < 0) {
      // B is lighter than A -> reduction percentage strictly in (0, 100)%
      const lighterPct = Math.min(99, Math.round((absDiff / numA) * 100));
      const lighterFactor = numA / numB;
      deltaText =
        lighterFactor >= 1.35
          ? `${diffDisp} (${lighterFactor.toFixed(1).replace(/\.0$/, "")}× 경량)`
          : `${diffDisp} (-${lighterPct}%)`;
    } else {
      // B is heavier than A
      const heavierFactor = numB / numA;
      const heavierPct = Math.round((absDiff / numA) * 100);
      deltaText =
        heavierFactor >= 1.5
          ? `${diffDisp} (${heavierFactor.toFixed(2).replace(/\.?0+$/, "")}× 무거움)`
          : `${diffDisp} (+${heavierPct}%)`;
    }
  } else {
    const rawPct = numA !== 0 ? Math.round((diff / Math.abs(numA)) * 100) : null;
    // Guard against physically impossible < -99% decrease on positive quantities
    const safePct =
      rawPct !== null && numA > 0 && numB >= 0 && rawPct < -99 ? -99 : rawPct;
    const pctText = safePct !== null ? ` (${safePct > 0 ? "+" : ""}${safePct}%)` : "";
    deltaText = `${sign}${formatNumber(diff)}${unitSuffix}${pctText}`;
  }

  if (dir === "context") {
    return { deltaText, ratioText, winner: "context" };
  }
  if (dir === "higher") {
    return { deltaText, ratioText, winner: diff > 0 ? "B" : "A" };
  }
  return { deltaText, ratioText, winner: diff < 0 ? "B" : "A" };
}

/**
 * KEPCO Korean residential progressive tariff (주택용 저압, 기타계절 기준)
 * Tier 1 (0~200 kWh): 120.0 KRW/kWh
 * Tier 2 (201~400 kWh): 214.6 KRW/kWh
 * Tier 3 (401+ kWh): 307.3 KRW/kWh
 * + Climate/Env charge 9.0 KRW/kWh + Fuel adjustment 5.0 KRW/kWh
 * + VAT 10% + Electric power industry basis fund 3.7% (× 1.137)
 */
function calcKepcoMonthlyBillKrw(totalKwh: number): number {
  const kwh = Math.max(0, totalKwh);
  let energyCharge = 0;
  let baseFee = 910;
  if (kwh <= 200) {
    baseFee = 910;
    energyCharge = kwh * 120.0;
  } else if (kwh <= 400) {
    baseFee = 1600;
    energyCharge = 200 * 120.0 + (kwh - 200) * 214.6;
  } else {
    baseFee = 7300;
    energyCharge = 200 * 120.0 + 200 * 214.6 + (kwh - 400) * 307.3;
  }
  const climateAndFuel = kwh * (9.0 + 5.0);
  const subtotal = baseFee + energyCharge + climateAndFuel;
  return Math.round(subtotal * 1.137);
}

export function computePowerTcoNote(a: DeviceProfile, b: DeviceProfile): PowerTcoNote | null {
  const isPowerRelevant =
    ALWAYS_ON_POWER_CATEGORIES.has(a.device.category) || ALWAYS_ON_POWER_CATEGORIES.has(b.device.category);
  if (!isPowerRelevant) return null;

  const mapA = flattenSpecs(a);
  const mapB = flattenSpecs(b);

  const idleA = mapA.get("power_idle_w")?.item.rawNumber ?? null;
  const loadA = mapA.get("power_load_w")?.item.rawNumber ?? null;
  const idleB = mapB.get("power_idle_w")?.item.rawNumber ?? null;
  const loadB = mapB.get("power_load_w")?.item.rawNumber ?? null;

  if ((idleA === null && loadA === null) || (idleB === null && loadB === null)) {
    return null;
  }

  const isNas = a.device.category === "nas" || b.device.category === "nas";
  // Monthly hours: NAS = 24h/day (20h idle + 4h active); Desktop/Mini PC = 8h/day active (5h idle + 3h mixed load @ 65%)
  const effIdleA = idleA ?? (loadA !== null ? loadA * 0.25 : 0);
  const effLoadA = loadA ?? (idleA !== null ? idleA * 2.5 : 0);
  const effIdleB = idleB ?? (loadB !== null ? loadB * 0.25 : 0);
  const effLoadB = loadB ?? (idleB !== null ? idleB * 2.5 : 0);

  const monthlyKwhA = isNas
    ? Number((((effIdleA * 20 + effLoadA * 4) * 30) / 1000).toFixed(1))
    : Number((((effIdleA * 5 + effLoadA * 0.65 * 3) * 30) / 1000).toFixed(1));
  const monthlyKwhB = isNas
    ? Number((((effIdleB * 20 + effLoadB * 4) * 30) / 1000).toFixed(1))
    : Number((((effIdleB * 5 + effLoadB * 0.65 * 3) * 30) / 1000).toFixed(1));

  // Baseline Korean household monthly consumption = 300 kWh (Tier 2 -> Tier 3 boundary reflects real progressive impact)
  const baselineKwh = 300;
  const marginalCostA = calcKepcoMonthlyBillKrw(baselineKwh + monthlyKwhA) - calcKepcoMonthlyBillKrw(baselineKwh);
  const marginalCostB = calcKepcoMonthlyBillKrw(baselineKwh + monthlyKwhB) - calcKepcoMonthlyBillKrw(baselineKwh);
  const monthlyCostDeltaKrw = marginalCostB - marginalCostA;
  const yearlyDelta = Math.abs(monthlyCostDeltaKrw) * 12;

  const cheaperName = monthlyCostDeltaKrw > 0 ? a.device.name : b.device.name;
  const costText =
    Math.abs(monthlyCostDeltaKrw) < 500
      ? `월 전기요금 차이는 500원 미만으로 무시 가능한 수준입니다 (A ${monthlyKwhA}kWh vs B ${monthlyKwhB}kWh).`
      : `한국 주택용 누진세(기본 300kWh 가구 합산 기준) 반영 시 ${cheaperName} 쪽이 월 약 ${Math.abs(
          monthlyCostDeltaKrw
        ).toLocaleString("ko-KR")}원(연 약 ${yearlyDelta.toLocaleString("ko-KR")}원) 전기요금을 절약합니다 (A 월 ${monthlyKwhA}kWh · 약 ${marginalCostA.toLocaleString(
          "ko-KR"
        )}원 vs B 월 ${monthlyKwhB}kWh · 약 ${marginalCostB.toLocaleString("ko-KR")}원).`;

  return {
    assumptions: [
      isNas
        ? "NAS/상시서버 기준: 1일 24시간 가동 (유휴 20시간 + 부하 4시간, 월 30일)"
        : "데스크톱 작업 기준: 1일 8시간 가동 (유휴/웹 5시간 + 중부하 65% 3시간, 월 30일)",
      "한국전력 주택용(저압) 기타계절 누진표 적용 (가구 기본 사용량 300kWh/월 합산 증분)",
      "기후환경요금 9원/kWh + 연료비조정 5원/kWh + 부가세 10% + 전력기금 3.7% 포함",
    ],
    monthlyKwhA,
    monthlyKwhB,
    monthlyCostDeltaKrw,
    text: costText,
    sourceName: "한국전력공사 전기요금표 (주택용 저압)",
    sourceUrl: "https://online.kepco.co.kr/PRM004D00",
  };
}

export function compareDevices(
  a: DeviceProfile,
  b: DeviceProfile,
  regionSku: RegionSku
): {
  verdict: Verdict;
  comparisonRows: ComparisonRow[];
  powerTcoNote: PowerTcoNote | null;
} {
  const mapA = flattenSpecs(a);
  const mapB = flattenSpecs(b);
  const crossCategory = a.device.category !== b.device.category;

  const allKeys = new Set<string>([...mapA.keys(), ...mapB.keys()]);
  const orderedKeys = [...allKeys].sort((k1, k2) => {
    const both1 = mapA.has(k1) && mapB.has(k1) ? 0 : 1;
    const both2 = mapA.has(k2) && mapB.has(k2) ? 0 : 1;
    if (both1 !== both2) return both1 - both2;
    if (crossCategory) {
      const p1 = CROSS_CATEGORY_PRIORITY.indexOf(k1);
      const p2 = CROSS_CATEGORY_PRIORITY.indexOf(k2);
      const r1 = p1 === -1 ? 999 : p1;
      const r2 = p2 === -1 ? 999 : p2;
      if (r1 !== r2) return r1 - r2;
    }
    return 0;
  });

  const comparisonRows: ComparisonRow[] = [];

  for (const key of orderedKeys) {
    const entryA = mapA.get(key) ?? null;
    const entryB = mapB.get(key) ?? null;
    const itemA = entryA?.item ?? null;
    const itemB = entryB?.item ?? null;
    const primary = itemB ?? itemA;
    if (!primary) continue;

    const { deltaText, ratioText, winner } = computeDeltaAndWinner(key, itemA, itemB);
    const dataKind =
      itemA?.dataKind === "measured" || itemB?.dataKind === "measured"
        ? "measured"
        : itemA?.dataKind === "claimed" || itemB?.dataKind === "claimed"
        ? "claimed"
        : "fact";

    comparisonRows.push({
      key,
      group: entryA && entryB ? entryA.group : crossCategory ? "공통 목적 · 고유 축" : entryB?.group ?? entryA?.group ?? "스펙",
      label: primary.label,
      valueA: itemA ? itemA.value : null,
      valueB: itemB ? itemB.value : null,
      rawNumberA: itemA?.rawNumber ?? null,
      rawNumberB: itemB?.rawNumber ?? null,
      unit: itemB?.unit ?? itemA?.unit ?? null,
      deltaText,
      ratioText,
      winner,
      dataKind,
      lifeTip: itemB?.lifeTip ?? itemA?.lifeTip ?? null,
      sourceName: itemB?.sourceName ?? itemA?.sourceName ?? null,
      sourceUrl: itemB?.sourceUrl ?? itemA?.sourceUrl ?? null,
    });
  }

  const upgrades: string[] = [];
  const holdReasons: string[] = [];

  for (const row of comparisonRows) {
    const cleanLabel = cleanLabelForSentence(row.label);
    const valA = formatCompactVal(row.rawNumberA, row.unit, row.valueA);
    const valB = formatCompactVal(row.rawNumberB, row.unit, row.valueB);
    if (row.winner === "B" && row.deltaText) {
      upgrades.push(`${cleanLabel}: ${row.deltaText} (${valA} → ${valB})`);
    } else if (row.winner === "A" && row.deltaText) {
      holdReasons.push(`${cleanLabel}${josa(cleanLabel, "은/는")} ${a.device.name} 우세 (${row.deltaText})`);
    } else if (row.winner === "tie" && row.valueA && row.valueB) {
      holdReasons.push(`${cleanLabel}: 두 기기 동일 (${valA})`);
    }
  }

  // Add non-numeric qualitative differences if numeric upgrades are sparse
  if (upgrades.length === 0) {
    for (const row of comparisonRows) {
      if (row.valueA && row.valueB && row.valueA !== row.valueB) {
        upgrades.push(`${row.label}: ${row.valueA} → ${row.valueB}`);
        if (upgrades.length >= 3) break;
      }
    }
  }

  if (holdReasons.length === 0 && a.device.name !== b.device.name) {
    holdReasons.push(`현재 사용 중인 ${a.device.name}로 핵심 작업에 불편이 없다면 추가 지출 대비 체감을 먼저 점검하세요.`);
  }

  const localWarnings: string[] = [];
  for (const cp of b.checkpoints) {
    if (cp.severity === "critical" || cp.severity === "warn") {
      if (!cp.regions || cp.regions.includes(regionSku)) {
        localWarnings.push(`[${b.device.name}] ${cp.title}: ${cp.detail}`);
      }
    }
  }
  for (const cp of a.checkpoints) {
    if (cp.severity === "critical") {
      if (!cp.regions || cp.regions.includes(regionSku)) {
        localWarnings.push(`[${a.device.name}] ${cp.title}: ${cp.detail}`);
      }
    }
  }

  const powerTcoNote = computePowerTcoNote(a, b);
  if (powerTcoNote && Math.abs(powerTcoNote.monthlyCostDeltaKrw) >= 1500) {
    if (powerTcoNote.monthlyCostDeltaKrw < 0) {
      upgrades.push(`월 전기요금 절감: 약 ${Math.abs(powerTcoNote.monthlyCostDeltaKrw).toLocaleString("ko-KR")}원/월 (누진세 반영)`);
    } else {
      holdReasons.push(`월 전기요금 증가: 약 +${powerTcoNote.monthlyCostDeltaKrw.toLocaleString("ko-KR")}원/월 (누진세 반영)`);
    }
  }

  const bWins = comparisonRows.filter((r) => r.winner === "B").length;
  const aWins = comparisonRows.filter((r) => r.winner === "A").length;
  const summary = crossCategory
    ? `${a.device.name}(${a.device.categoryLabel})와 ${b.device.name}(${b.device.categoryLabel})의 이종 폼팩터 비교입니다. 공통 계측 축 기준 ${b.device.name} 우세 ${bWins}개, ${a.device.name} 우세 ${aWins}개 항목이 확인되었습니다.`
    : `${a.device.name} → ${b.device.name} 비교 결과, 정량 계측 축에서 ${b.device.name} 우세 ${bWins}개 · ${a.device.name} 유지 우세 ${aWins}개가 확인되었습니다. ${
        upgrades[0] ? `핵심 변화는 ${upgrades[0]}입니다.` : "체감 차이는 아래 세부 스펙 행과 실사용 리뷰를 함께 확인하세요."
      }`;

  return {
    verdict: {
      summary,
      upgrades: upgrades.slice(0, 6),
      holdReasons: holdReasons.slice(0, 5),
      localWarnings: localWarnings.slice(0, 5),
    },
    comparisonRows,
    powerTcoNote,
  };
}
