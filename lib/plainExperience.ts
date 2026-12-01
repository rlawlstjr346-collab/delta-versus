import {
  extractBenchmarkMetrics,
  extractCompareBarMetrics,
  type BenchmarkBarItem,
  type CompareBarItem,
} from "./benchmarks/metrics";
import { makeShortDeviceLabel } from "./constellation";
import type { AnalyzeResult, CompareResult, DeviceProfile, SingleResult } from "./types";

/**
 * Developer / internal prompt jargon strictly forbidden from appearing anywhere in rendered UI copy.
 */
export const FORBIDDEN_UI_TERMS = [
  "추측 0%",
  "ZERO-GUESS",
  "3D TELEMETRY",
  "TELEMETRY",
  "3초 실측",
  "즉시 착륙",
  "판독기",
  "워크벤치",
  "오픈월드",
  "wl-copy",
  "xclip",
  "xsel",
  "브라우저 보안으로 GPU 모델 숨김",
  "Lite Facade",
  "oEmbed",
  "리졸브",
  "KEPCO 누진세 TCO",
] as const;

export interface BigNumberCard {
  id: string;
  label: string;
  bigValue: string;
  sub: string;
  tone: "better" | "worse" | "neutral";
  tooltipTerm?: string;
}

export interface ExperienceItem {
  id: string;
  title: string;
  badgeText: string;
  badgeTone: "better" | "worse" | "neutral";
  /** 0..100 for bar visualization */
  percentA: number;
  percentB?: number;
  labelA: string;
  labelB?: string;
  /** Single-mode tier labels e.g. 보급형 / 중급 / 플래그십 */
  tierLabels?: [string, string, string];
  tierStatus?: string;
  lifeTip: string;
  evidenceText: string;
  sourceName: string | null;
  sourceUrl: string | null;
}

function cleanDisplay(raw: string): string {
  return raw.replace(/\s*\([^)]*\)/g, "").trim();
}

function formatRatioKr(ratio: number): string {
  const fixed = ratio >= 10 ? ratio.toFixed(0) : ratio.toFixed(1).replace(/\.0$/, "");
  return `${fixed}배`;
}

function formatWeightDiff(diffG: number): string {
  const abs = Math.abs(diffG);
  if (abs >= 1000) {
    return `${(abs / 1000).toFixed(2).replace(/\.?0+$/, "")}kg`;
  }
  return `${Math.round(abs).toLocaleString("ko-KR")}g`;
}

function formatCompactNumber(val: number): string {
  if (Math.abs(val) >= 1000) return Math.round(val).toLocaleString("ko-KR");
  return Number.isInteger(val) ? String(val) : val.toFixed(1).replace(/\.0$/, "");
}

function ratioToPercent(value: number | null, max: number): number {
  if (value === null || !Number.isFinite(value) || max <= 0) return 0;
  if (value <= 0) return 4;
  return Math.max(6, Math.min(100, Math.round((value / max) * 100)));
}

/**
 * Generates an everyday plain-Korean 1-sentence conclusion for both Single and Compare results.
 */
export function buildPlainConclusion(result: AnalyzeResult): string {
  if (result.mode === "single") {
    if (result.device.oneLiner) {
      return result.device.oneLiner;
    }
    return `${result.device.name}의 주요 성능과 체감 스펙을 알기 쉽게 정리했습니다.`;
  }

  const nameA = makeShortDeviceLabel(result.a.device.name);
  const nameB = makeShortDeviceLabel(result.b.device.name);
  const bars = extractCompareBarMetrics(result.a, result.b);
  const byKey = new Map(bars.map((b) => [b.key, b]));

  const highlights: string[] = [];

  // 1. Heavy work / multi-core
  const multi = byKey.get("cinebench_r23_multi") ?? byKey.get("geekbench6_multi");
  if (multi && multi.valueA && multi.valueB) {
    const ratio = multi.valueB / multi.valueA;
    if (ratio >= 1.15) {
      highlights.push(`무거운 작업이 ${formatRatioKr(ratio)} 빨라지고`);
    } else if (ratio <= 0.85) {
      highlights.push(`무거운 작업은 ${nameA} 쪽이 ${formatRatioKr(1 / ratio)} 더 빠르고`);
    }
  }

  // 2. Graphics / gaming (when no multi-core, e.g. standalone GPUs)
  const gpu = byKey.get("threemark_timespy") ?? byKey.get("threemark_wle") ?? byKey.get("geekbench6_gpu");
  if (highlights.length === 0 && gpu && gpu.valueA && gpu.valueB) {
    const ratio = gpu.valueB / gpu.valueA;
    if (ratio >= 1.08) {
      highlights.push(`그래픽·게임 성능이 약 ${Math.round((ratio - 1) * 100)}% 높아졌고`);
    } else if (ratio <= 0.92) {
      highlights.push(`그래픽 성능은 ${nameA} 쪽이 약 ${Math.round((1 / ratio - 1) * 100)}% 앞서고`);
    }
  }

  // 3. RAM / storage for music instruments or big RAM jump
  const ram = byKey.get("ram_gb");
  if (ram && ram.valueA && ram.valueB && ram.valueB / ram.valueA >= 1.9) {
    highlights.push(`메모리가 ${formatRatioKr(ram.valueB / ram.valueA)} 넉넉해졌으며`);
  }

  // 4. Display brightness
  const bright = byKey.get("brightness_nits");
  if (bright && bright.valueA && bright.valueB && Math.abs(bright.valueB - bright.valueA) >= 60) {
    const diff = Math.round(bright.valueB - bright.valueA);
    highlights.push(diff > 0 ? `화면이 약 ${diff} 니트 더 밝아졌으며` : `화면 밝기는 ${nameA}가 ${Math.abs(diff)} 니트 더 밝고`);
  }

  // 5. Charging speed (e.g. Xiaoxin 2023 20W -> 2025 45W)
  const charge = byKey.get("charging_w");
  if (charge && charge.valueA && charge.valueB && charge.valueB / charge.valueA >= 1.5) {
    highlights.push(`충전 속도가 ${formatRatioKr(charge.valueB / charge.valueA)} 빨라졌고`);
  }

  // 6. Microphones (headphones)
  const mic = byKey.get("mic_count");
  if (mic && mic.valueA && mic.valueB && mic.valueB > mic.valueA) {
    highlights.push(`마이크가 ${mic.valueB}개로 늘어 소음 차단과 통화 품질이 좋아졌으며`);
  }

  // 7. Battery
  const bat = byKey.get("battery_hours");
  if (highlights.length < 3 && bat && bat.valueA && bat.valueB && Math.abs(bat.valueB - bat.valueA) >= 1) {
    const diff = Number((bat.valueB - bat.valueA).toFixed(1));
    highlights.push(diff > 0 ? `배터리가 약 ${diff}시간 더 오래가고` : `배터리는 ${nameA}가 약 ${Math.abs(diff)}시간 더 길고`);
  }

  // 8. Weight
  const weight = byKey.get("weight_g");
  if (highlights.length < 3 && weight && weight.valueA && weight.valueB && Math.abs(weight.valueB - weight.valueA) >= 20) {
    const diff = weight.valueB - weight.valueA;
    highlights.push(diff < 0 ? `무게가 ${formatWeightDiff(diff)} 더 가벼워졌습니다.` : `무게는 ${formatWeightDiff(diff)} 더 묵직합니다.`);
  }

  if (highlights.length > 0) {
    const trimmed = highlights.slice(0, 3);
    const last = trimmed[trimmed.length - 1]
      .replace(/고$/, "습니다.")
      .replace(/며$/, "습니다.")
      .replace(/\.+$/, ".");
    trimmed[trimmed.length - 1] = last;
    return `${nameB} 기준으로 보면 ${trimmed.join(", ")}`;
  }

  const bWins = result.comparisonRows.filter((r) => r.winner === "B").length;
  const aWins = result.comparisonRows.filter((r) => r.winner === "A").length;
  if (bWins > aWins) {
    return `${nameB}가 주요 체감 항목 ${bWins}곳에서 더 앞서며, 세부 차이는 아래 항목별 바에서 바로 확인할 수 있습니다.`;
  }
  if (aWins > bWins) {
    return `${nameA}가 핵심 항목 ${aWins}곳에서 여전히 강점을 지키고 있어 용도에 맞춰 비교해 보세요.`;
  }
  return `${nameA}와 ${nameB}의 핵심 스펙과 실생활 체감 차이를 항목별로 알기 쉽게 비교했습니다.`;
}

/**
 * Builds 3~4 Apple Bento Big Number summary cards.
 */
export function buildBigNumberCards(result: AnalyzeResult): BigNumberCard[] {
  if (result.mode === "single") {
    return buildSingleBigCards(result);
  }
  return buildCompareBigCards(result);
}

function buildSingleBigCards(result: SingleResult): BigNumberCard[] {
  const bars = extractBenchmarkMetrics(result);
  const byKey = new Map(bars.map((b) => [b.key, b]));
  const cards: BigNumberCard[] = [];

  const pushIf = (
    key: string,
    label: string,
    formatVal: (item: BenchmarkBarItem) => string,
    sub: (item: BenchmarkBarItem) => string,
    tooltipTerm?: string
  ) => {
    if (cards.length >= 4) return;
    const item = byKey.get(key);
    if (!item) return;
    cards.push({
      id: key,
      label,
      bigValue: formatVal(item),
      sub: sub(item),
      tone: "neutral",
      tooltipTerm,
    });
  };

  // Compute / domain headline numbers
  pushIf(
    "cinebench_r23_multi",
    "무거운 작업 속도",
    (i) => `${formatCompactNumber(i.value)}점`,
    () => "Cinebench R23 멀티 기준",
    "Cinebench"
  );
  if (!byKey.has("cinebench_r23_multi")) {
    pushIf(
      "geekbench6_multi",
      "멀티 작업 속도",
      (i) => `${formatCompactNumber(i.value)}점`,
      () => "Geekbench 6 멀티 기준",
      "Geekbench"
    );
  }
  pushIf(
    "threemark_timespy",
    "게임·그래픽 점수",
    (i) => `${formatCompactNumber(i.value)}점`,
    () => "3DMark Time Spy 기준",
    "3DMark"
  );
  pushIf("vram_gb", "그래픽 메모리", (i) => `${i.value}GB`, () => "VRAM 용량", "VRAM");
  pushIf("sensor_area_mm2", "이미지 센서", (i) => `${i.value}mm²`, () => "빛을 받는 센서 크기", "센서 면적");
  pushIf("mic_count", "마이크 개수", (i) => `${i.value}개`, () => "소음 차단·통화용", "ANC");
  pushIf("brightness_nits", "화면 밝기", (i) => `${Math.round(i.value)} 니트`, () => "최대 밝기 기준", "nits");
  pushIf("battery_hours", "배터리 시간", (i) => `약 ${i.value}시간`, () => "1회 충전 실사용 기준");
  if (!byKey.has("battery_hours")) {
    pushIf("battery_wh", "배터리 용량", (i) => `${formatCompactNumber(i.value)} Wh`, () => "배터리 전력량");
    if (!byKey.has("battery_wh")) {
      pushIf(
        "battery_mah",
        "배터리 용량",
        (i) => (i.unit && /wh/i.test(i.unit) ? `${formatCompactNumber(i.value)} Wh` : `${formatCompactNumber(i.value)}mAh`),
        () => "대용량 배터리"
      );
    }
  }
  pushIf("ram_gb", "기본 메모리", (i) => `${i.value}GB`, () => "동시 작업 여유 공간", "RAM");
  pushIf("storage_gb", "내장 저장공간", (i) => `${i.value}GB`, () => "기본 탑재 용량");
  pushIf("weight_g", "무게", (i) => cleanDisplay(i.displayValue), () => "본체 기준 무게");
  pushIf("power_load_w", "소비 전력", (i) => `${Math.round(i.value)}W`, () => "최대 부하 기준", "TDP");

  // Fill any remaining slots up to 4 from remaining bars
  for (const b of bars) {
    if (cards.length >= 4) break;
    if (cards.some((c) => c.id === b.key)) continue;
    cards.push({
      id: b.key,
      label: b.label.replace(/\s*\([^)]*\)/g, ""),
      bigValue: cleanDisplay(b.displayValue),
      sub: b.sourceName ? `${b.sourceName} 기준` : "공식 제원",
      tone: "neutral",
    });
  }

  return cards.slice(0, 4);
}

function buildCompareBigCards(result: CompareResult): BigNumberCard[] {
  const bars = extractCompareBarMetrics(result.a, result.b);
  const byKey = new Map(bars.map((b) => [b.key, b]));
  const cards: BigNumberCard[] = [];

  const addCompareCard = (
    keys: string[],
    label: string,
    formatter: (item: CompareBarItem) => { bigValue: string; sub: string; tone: "better" | "worse" | "neutral" },
    tooltipTerm?: string
  ) => {
    if (cards.length >= 4) return;
    for (const k of keys) {
      const item = byKey.get(k);
      if (item && item.valueA !== null && item.valueB !== null) {
        const res = formatter(item);
        cards.push({
          id: item.key,
          label,
          bigValue: res.bigValue,
          sub: res.sub,
          tone: res.tone,
          tooltipTerm,
        });
        return;
      }
    }
  };

  // 1. Work speed (multi-core or GPU)
  addCompareCard(
    ["cinebench_r23_multi", "geekbench6_multi"],
    "작업 속도",
    (item) => {
      const a = item.valueA!;
      const b = item.valueB!;
      const ratio = b / a;
      if (Math.abs(ratio - 1) < 0.04) {
        return { bigValue: "거의 동일", sub: `${formatCompactNumber(a)} → ${formatCompactNumber(b)}점`, tone: "neutral" };
      }
      if (ratio > 1) {
        return {
          bigValue: ratio >= 1.25 ? `${formatRatioKr(ratio)} 빠름` : `+${Math.round((ratio - 1) * 100)}% 빠름`,
          sub: `${formatCompactNumber(a)} → ${formatCompactNumber(b)}점`,
          tone: "better",
        };
      }
      return {
        bigValue: `${formatRatioKr(1 / ratio)} 느림`,
        sub: `${formatCompactNumber(a)} → ${formatCompactNumber(b)}점`,
        tone: "worse",
      };
    },
    "Cinebench"
  );

  // 2. Graphics (especially for GPUs or gaming)
  addCompareCard(
    ["threemark_timespy", "threemark_wle", "geekbench6_gpu"],
    "그래픽 성능",
    (item) => {
      const a = item.valueA!;
      const b = item.valueB!;
      const ratio = b / a;
      if (Math.abs(ratio - 1) < 0.04) {
        return { bigValue: "거의 동일", sub: `${formatCompactNumber(a)} → ${formatCompactNumber(b)}점`, tone: "neutral" };
      }
      if (ratio > 1) {
        return {
          bigValue: ratio >= 1.25 ? `${formatRatioKr(ratio)} 높음` : `+${Math.round((ratio - 1) * 100)}% 높음`,
          sub: `${formatCompactNumber(a)} → ${formatCompactNumber(b)}점`,
          tone: "better",
        };
      }
      return {
        bigValue: `${Math.round((1 - ratio) * 100)}% 낮음`,
        sub: `${formatCompactNumber(a)} → ${formatCompactNumber(b)}점`,
        tone: "worse",
      };
    },
    "3DMark"
  );

  // 3. Domain specials (RAM for instruments, mic for headphones, sensor for cameras)
  if (result.b.device.category === "music_instrument" || result.a.device.category === "music_instrument") {
    addCompareCard(
      ["ram_gb"],
      "작업 메모리",
      (item) => {
        const ratio = item.valueB! / item.valueA!;
        return {
          bigValue: ratio >= 1.2 ? `${formatRatioKr(ratio)} 확장` : `${item.valueB}GB`,
          sub: `${item.valueA}GB → ${item.valueB}GB`,
          tone: item.winner === "B" ? "better" : item.winner === "A" ? "worse" : "neutral",
        };
      },
      "RAM"
    );
    addCompareCard(
      ["storage_gb"],
      "내장 용량",
      (item) => {
        const ratio = item.valueB! / item.valueA!;
        return {
          bigValue: ratio >= 1.5 ? `${formatRatioKr(ratio)} 넉넉` : `${item.valueB}GB`,
          sub: `${item.valueA}GB → ${item.valueB}GB`,
          tone: item.winner === "B" ? "better" : item.winner === "A" ? "worse" : "neutral",
        };
      }
    );
  }

  addCompareCard(
    ["mic_count"],
    "마이크 개수",
    (item) => {
      const diff = item.valueB! - item.valueA!;
      return {
        bigValue: diff > 0 ? `+${diff}개 증가` : diff < 0 ? `${diff}개` : `${item.valueB}개 동일`,
        sub: `${item.valueA}개 → ${item.valueB}개`,
        tone: diff > 0 ? "better" : diff < 0 ? "worse" : "neutral",
      };
    },
    "ANC"
  );

  addCompareCard(
    ["sensor_area_mm2"],
    "센서 크기",
    (item) => {
      const ratio = item.valueB! / item.valueA!;
      return {
        bigValue: ratio >= 1.15 ? `${formatRatioKr(ratio)} 큼` : `${item.valueB}mm²`,
        sub: `${item.valueA} → ${item.valueB}mm²`,
        tone: item.winner === "B" ? "better" : item.winner === "A" ? "worse" : "neutral",
      };
    },
    "센서 면적"
  );

  // 4. Display brightness
  addCompareCard(
    ["brightness_nits"],
    "화면 밝기",
    (item) => {
      const diff = Math.round(item.valueB! - item.valueA!);
      if (Math.abs(diff) < 15) {
        return { bigValue: `${Math.round(item.valueB!)} 니트`, sub: "두 기기 비슷한 밝기", tone: "neutral" };
      }
      return {
        bigValue: diff > 0 ? `+${diff} 니트` : `${diff} 니트`,
        sub: `${Math.round(item.valueA!).toLocaleString("ko-KR")} → ${Math.round(item.valueB!).toLocaleString("ko-KR")} 니트 · ${diff > 0 ? "더 밝음" : "다소 어두움"}`,
        tone: diff > 0 ? "better" : "worse",
      };
    },
    "nits"
  );

  // 5. Battery or Charging
  addCompareCard(["battery_hours"], "배터리 시간", (item) => {
    const diff = Number((item.valueB! - item.valueA!).toFixed(1));
    if (Math.abs(diff) < 0.3) {
      return { bigValue: `${item.valueB}시간 동일`, sub: "비슷한 사용 시간", tone: "neutral" };
    }
    return {
      bigValue: diff > 0 ? `+${diff}시간` : `${diff}시간`,
      sub: `${item.valueA} → ${item.valueB}시간 · ${diff > 0 ? "더 오래감" : "다소 짧음"}`,
      tone: diff > 0 ? "better" : "worse",
    };
  });

  if (!byKey.has("battery_hours")) {
    addCompareCard(["charging_w"], "충전 속도", (item) => {
      const ratio = item.valueB! / item.valueA!;
      return {
        bigValue: ratio >= 1.25 ? `${formatRatioKr(ratio)} 빠름` : `${item.valueB}W`,
        sub: `${item.valueA}W → ${item.valueB}W`,
        tone: item.winner === "B" ? "better" : item.winner === "A" ? "worse" : "neutral",
      };
    });
  }

  // 6. Weight (or VRAM / Power for desktop GPU)
  addCompareCard(["weight_g"], "무게", (item) => {
    const diff = item.valueB! - item.valueA!;
    if (Math.abs(diff) < 5) {
      return { bigValue: "무게 동일", sub: cleanDisplay(item.displayB), tone: "neutral" };
    }
    return {
      bigValue: diff < 0 ? `${formatWeightDiff(diff)} 가벼움` : `+${formatWeightDiff(diff)} 무거움`,
      sub: `${cleanDisplay(item.displayA)} → ${cleanDisplay(item.displayB)}`,
      tone: diff < 0 ? "better" : "worse",
    };
  });

  addCompareCard(
    ["vram_gb"],
    "그래픽 메모리",
    (item) => {
      const diff = item.valueB! - item.valueA!;
      return {
        bigValue: diff === 0 ? `${item.valueB}GB 동일` : diff > 0 ? `+${diff}GB 증가` : `${diff}GB`,
        sub: `${item.valueA}GB → ${item.valueB}GB`,
        tone: diff > 0 ? "better" : diff < 0 ? "worse" : "neutral",
      };
    },
    "VRAM"
  );

  addCompareCard(
    ["power_load_w"],
    "소비 전력",
    (item) => {
      const diff = Math.round(item.valueB! - item.valueA!);
      return {
        bigValue: diff === 0 ? `${Math.round(item.valueB!)}W 동일` : diff < 0 ? `${Math.abs(diff)}W 절전` : `+${diff}W 증가`,
        sub: `${Math.round(item.valueA!)}W → ${Math.round(item.valueB!)}W`,
        tone: diff < 0 ? "better" : diff > 0 ? "worse" : "neutral",
      };
    },
    "TDP"
  );

  addCompareCard(
    ["ram_gb"],
    "기본 메모리",
    (item) => {
      const diff = item.valueB! - item.valueA!;
      return {
        bigValue: diff === 0 ? `${item.valueB}GB 동일` : diff > 0 ? `${item.valueB}GB (+${diff}GB)` : `${item.valueB}GB`,
        sub: `${item.valueA}GB → ${item.valueB}GB`,
        tone: diff > 0 ? "better" : diff < 0 ? "worse" : "neutral",
      };
    },
    "RAM"
  );

  return cards.slice(0, 4);
}

interface PlainGroupRule {
  id: string;
  title: string;
  keys: string[];
  defaultTip: string;
  tierLabels: [string, string, string];
}

const COMPUTE_GROUPS: PlainGroupRule[] = [
  {
    id: "daily_speed",
    title: "앱 실행 · 일상 빠릿함",
    keys: ["geekbench6_single", "cinebench_r23_single", "cinebench_2024_single"],
    defaultTip: "앱을 켜고 웹 브라우저 탭을 전환할 때 느껴지는 즉각적인 반응 속도입니다.",
    tierLabels: ["보급형", "중급", "플래그십"],
  },
  {
    id: "heavy_work",
    title: "영상 편집 · 무거운 작업",
    keys: ["cinebench_r23_multi", "geekbench6_multi", "cinebench_2024_multi"],
    defaultTip: "고화질 영상 내보내기, 사진 일괄 보정, 코딩 빌드처럼 여러 코어를 동시에 쓰는 작업 속도입니다.",
    tierLabels: ["보급형", "중급", "플래그십"],
  },
  {
    id: "graphics_game",
    title: "게임 · 그래픽 성능",
    keys: ["threemark_timespy", "threemark_wle", "geekbench6_gpu"],
    defaultTip: "3D 게임 프레임과 그래픽 효과, AI 이미지·영상 가속을 부드럽게 처리하는 힘입니다.",
    tierLabels: ["보급형", "중급", "플래그십"],
  },
  {
    id: "display_eye",
    title: "화면 밝기 · 눈 편안함",
    keys: ["brightness_nits", "refresh_hz", "display_delta_e", "display_pwm_hz"],
    defaultTip: "맑은 날 낮 카페 창가나 밝은 실내에서도 글씨와 영상이 선명하게 보이는 정도입니다.",
    tierLabels: ["실내 위주", "창가 쾌적", "야외 선명"],
  },
  {
    id: "battery_power",
    title: "배터리 · 사용 시간",
    keys: ["battery_hours", "charging_w", "battery_mah", "power_load_w"],
    defaultTip: "충전기 없이 외출했을 때 버티는 시간과 충전 편의성을 보여줍니다.",
    tierLabels: ["반나절", "하루 충분", "초장시간"],
  },
  {
    id: "portability_mem",
    title: "휴대성 · 무게",
    keys: ["weight_g", "vram_gb", "ram_gb", "mem_bandwidth_gbs"],
    defaultTip: "가방에 넣어 매일 들고 다니거나 손에 쥐고 쓸 때 느껴지는 무게감입니다.",
    tierLabels: ["가벼움", "표준", "묵직함"],
  },
];

const NON_COMPUTE_GROUPS: Record<string, PlainGroupRule[]> = {
  headphone: [
    {
      id: "bat",
      title: "배터리 사용 시간",
      keys: ["battery_hours"],
      defaultTip: "출퇴근이나 장거리 비행 중 충전 없이 음악을 들을 수 있는 시간입니다.",
      tierLabels: ["보통", "우수", "초장시간"],
    },
    {
      id: "mic",
      title: "소음 차단 · 통화 마이크",
      keys: ["mic_count"],
      defaultTip: "주변 소음을 감지해 줄이고 바람 부는 야외에서도 내 목소리를 또렷하게 잡아줍니다.",
      tierLabels: ["기본", "상급", "플래그십"],
    },
    {
      id: "weight",
      title: "착용 무게 · 편안함",
      keys: ["weight_g"],
      defaultTip: "오래 쓰고 있어도 정수리와 목에 부담이 적은지 가늠할 수 있습니다.",
      tierLabels: ["가벼움", "표준", "묵직함"],
    },
    {
      id: "driver",
      title: "사운드 드라이버 · 출력 특성",
      keys: ["driver_mm", "impedance_ohm"],
      defaultTip: "저음의 울림과 스마트폰 직결 시 볼륨 확보 여유를 확인할 수 있습니다.",
      tierLabels: ["직결형", "모니터", "전용 앰프"],
    },
  ],
  music_instrument: [
    {
      id: "ram",
      title: "동시 트랙 · 샘플 메모리",
      keys: ["ram_gb"],
      defaultTip: "무거운 가상 악기와 긴 오디오 샘플을 끊김 없이 동시에 띄우는 여유 공간입니다.",
      tierLabels: ["입문", "중급", "프로급"],
    },
    {
      id: "storage",
      title: "내장 사운드 저장공간",
      keys: ["storage_gb"],
      defaultTip: "외장 드라이브 없이 본체에 바로 넣어둘 수 있는 샘플·프로젝트 용량입니다.",
      tierLabels: ["기본", "여유", "대용량"],
    },
    {
      id: "io",
      title: "오디오 입출력 · 시퀀서",
      keys: ["audio_io", "step_sequencer"],
      defaultTip: "마이크·외장 악기 연결 채널과 직관적인 비트 입력 편의성입니다.",
      tierLabels: ["기본", "확장", "스튜디오급"],
    },
    {
      id: "battery",
      title: "배터리 이동 작업",
      keys: ["battery_hours"],
      defaultTip: "전원 콘센트 없이 카페나 이동 중에 아이디어를 스케치할 수 있는 시간입니다.",
      tierLabels: ["짧음", "스케치 충분", "장시간"],
    },
    {
      id: "weight",
      title: "본체 무게 · 휴대성",
      keys: ["weight_g"],
      defaultTip: "백팩에 넣고 작업실과 집을 오갈 때 체감되는 무게입니다.",
      tierLabels: ["초경량", "휴대형", "거치형"],
    },
  ],
  camera: [
    {
      id: "sensor",
      title: "빛을 받는 센서 크기",
      keys: ["sensor_area_mm2"],
      defaultTip: "센서가 클수록 밤이나 실내에서 노이즈가 적고 자연스러운 배경 흐림이 나옵니다.",
      tierLabels: ["컴팩트", "APS-C", "풀프레임"],
    },
    {
      id: "mp",
      title: "사진 해상도 (화소)",
      keys: ["sensor_mp"],
      defaultTip: "사진을 크게 확대하거나 잘라내도(크롭) 디테일이 또렷하게 남는 정도입니다.",
      tierLabels: ["표준", "고화소", "초고화소"],
    },
    {
      id: "burst",
      title: "연사 속도 · 순간 포착",
      keys: ["burst_fps"],
      defaultTip: "움직이는 인물이나 반려동물의 결정적인 순간을 놓치지 않고 찍는 속도입니다.",
      tierLabels: ["스냅", "표준", "고속"],
    },
    {
      id: "bat",
      title: "배터리 촬영 매수",
      keys: ["battery_shots", "battery_hours"],
      defaultTip: "하루 여행 동안 예비 배터리 없이 촬영할 수 있는 여유입니다.",
      tierLabels: ["가벼운 출사", "표준", "장시간"],
    },
    {
      id: "weight",
      title: "휴대 무게",
      keys: ["weight_g"],
      defaultTip: "목에 걸거나 가방에 매일 챙겨 다닐 때 느껴지는 부담입니다.",
      tierLabels: ["포켓", "컴팩트", "묵직함"],
    },
  ],
};

function pickGroupRules(category: DeviceProfile["device"]["category"]): PlainGroupRule[] {
  if (category === "headphone" || category === "earbuds") return NON_COMPUTE_GROUPS.headphone;
  if (category === "music_instrument") return NON_COMPUTE_GROUPS.music_instrument;
  if (category === "camera_digital" || category === "camera_film" || category === "action_cam") {
    return NON_COMPUTE_GROUPS.camera;
  }
  return COMPUTE_GROUPS;
}

function getTierStatus(
  val: number,
  scaleMax: number,
  direction: "higher" | "lower" | "context",
  labels: [string, string, string],
  markers?: Array<{ label: string; value: number }>
): string {
  if (markers && markers.length >= 3) {
    if (direction === "lower") {
      if (val <= markers[0].value) return labels[0];
      if (val <= markers[1].value) return labels[1];
      return labels[2];
    }
    if (val >= markers[2].value) return labels[2];
    if (val >= markers[1].value) return labels[1];
    return labels[0];
  }
  const ratio = scaleMax > 0 ? val / scaleMax : 0.5;
  if (direction === "lower") {
    if (ratio <= 0.42) return labels[0];
    if (ratio <= 0.72) return labels[1];
    return labels[2];
  }
  if (ratio >= 0.72) return labels[2];
  if (ratio >= 0.4) return labels[1];
  return labels[0];
}

function makeCompareBadge(item: CompareBarItem): { text: string; tone: "better" | "worse" | "neutral" } {
  if (item.valueA === null || item.valueB === null) {
    return { text: "참고 항목", tone: "neutral" };
  }
  const a = item.valueA;
  const b = item.valueB;
  if (Math.abs(b - a) < 1e-6) {
    return { text: "두 기기 동일", tone: "neutral" };
  }

  if (item.key === "weight_g") {
    const diff = b - a;
    return diff < 0
      ? { text: `${formatWeightDiff(diff)} 가벼움`, tone: "better" }
      : { text: `+${formatWeightDiff(diff)} 무거움`, tone: "worse" };
  }
  if (item.key === "brightness_nits") {
    const diff = Math.round(b - a);
    return diff > 0
      ? { text: `+${diff} 니트 더 밝음`, tone: "better" }
      : { text: `${diff} 니트`, tone: "worse" };
  }
  if (item.key === "battery_hours") {
    const diff = Number((b - a).toFixed(1));
    return diff > 0
      ? { text: `+${diff}시간 더 오래감`, tone: "better" }
      : { text: `${diff}시간 짧음`, tone: "worse" };
  }
  if (item.key === "power_load_w" || item.key === "power_idle_w") {
    const diff = Math.round(b - a);
    return diff < 0
      ? { text: `${Math.abs(diff)}W 절전`, tone: "better" }
      : { text: `+${diff}W 더 소비`, tone: "worse" };
  }

  const ratio = a > 0 && b > 0 ? b / a : null;
  if (ratio !== null && item.direction === "higher") {
    if (ratio >= 1.25) return { text: `${formatRatioKr(ratio)} 빠름`, tone: "better" };
    if (ratio >= 1.04) return { text: `+${Math.round((ratio - 1) * 100)}% 높음`, tone: "better" };
    if (ratio <= 0.8) return { text: `${formatRatioKr(1 / ratio)} 낮음`, tone: "worse" };
    if (ratio <= 0.96) return { text: `-${Math.round((1 - ratio) * 100)}%`, tone: "worse" };
    return { text: "비슷한 수준", tone: "neutral" };
  }

  return {
    text: item.deltaBadge ?? "차이 참고",
    tone: item.winner === "B" ? "better" : item.winner === "A" ? "worse" : "neutral",
  };
}

/**
 * Builds the 5~6 plain-Korean experiential cards for Tier 2.
 */
export function buildExperienceItems(result: AnalyzeResult): ExperienceItem[] {
  if (result.mode === "single") {
    const bars = extractBenchmarkMetrics(result);
    const byKey = new Map(bars.map((b) => [b.key, b]));
    const rules = pickGroupRules(result.device.category);
    const usedKeys = new Set<string>();
    const out: ExperienceItem[] = [];

    for (const rule of rules) {
      const matched = rule.keys.map((k) => byKey.get(k)).find(Boolean);
      if (!matched) continue;
      usedKeys.add(matched.key);

      // Adjust title and tier labels dynamically if a fallback key matched
      let title = rule.title;
      let tierLabels: [string, string, string] = rule.tierLabels;
      if (matched.key === "vram_gb") {
        title = "그래픽 메모리 (VRAM)";
        tierLabels = ["보급 (8GB)", "여유 (16GB)", "전문 (24GB+)"];
      } else if (matched.key === "mem_bandwidth_gbs") {
        title = "메모리 데이터 전송 속도";
        tierLabels = ["표준", "고속", "워크스테이션"];
      } else if (matched.key === "power_load_w") {
        title = "소비 전력 · 전기 부담";
        tierLabels = ["저전력", "표준", "고전력"];
      } else if (matched.key === "charging_w") {
        title = "충전 속도";
        tierLabels = ["기본 충전", "고속 충전", "초고속"];
      } else if (matched.key === "battery_wh" || matched.key === "battery_mah") {
        title = "배터리 용량";
        tierLabels = ["소형", "표준", "대용량"];
      }

      const pct = ratioToPercent(matched.value, matched.scaleMax);
      const tierStatus = getTierStatus(
        matched.value,
        matched.scaleMax,
        matched.direction,
        tierLabels,
        matched.markers
      );
      const evidenceParts = [
        `${matched.label.replace(/\s*\([^)]*\)/g, "")} ${cleanDisplay(matched.displayValue)}`,
        matched.sourceName ? `출처 ${matched.sourceName}` : null,
      ].filter(Boolean);

      out.push({
        id: rule.id,
        title,
        badgeText: tierStatus,
        badgeTone: tierStatus === tierLabels[2] && matched.direction === "higher" ? "better" : "neutral",
        percentA: pct,
        labelA: cleanDisplay(matched.displayValue),
        tierLabels,
        tierStatus,
        lifeTip: matched.lifeTip || rule.defaultTip,
        evidenceText: evidenceParts.join(" · "),
        sourceName: matched.sourceName,
        sourceUrl: matched.sourceUrl,
      });
    }

    // Ensure at least 4 cards if additional metrics exist
    for (const b of bars) {
      if (out.length >= 6) break;
      if (usedKeys.has(b.key)) continue;
      usedKeys.add(b.key);
      const pct = ratioToPercent(b.value, b.scaleMax);
      const tierLabels: [string, string, string] = ["보급형", "중급", "플래그십"];
      const tierStatus = getTierStatus(b.value, b.scaleMax, b.direction, tierLabels);
      out.push({
        id: b.key,
        title: b.label.replace(/\s*\([^)]*\)/g, ""),
        badgeText: tierStatus,
        badgeTone: "neutral",
        percentA: pct,
        labelA: cleanDisplay(b.displayValue),
        tierLabels,
        tierStatus,
        lifeTip: b.lifeTip || "해당 기기의 핵심 성능 지표입니다.",
        evidenceText: [b.label, cleanDisplay(b.displayValue), b.sourceName ? `출처 ${b.sourceName}` : null]
          .filter(Boolean)
          .join(" · "),
        sourceName: b.sourceName,
        sourceUrl: b.sourceUrl,
      });
    }

    return out.slice(0, 6);
  }

  // Compare mode
  const bars = extractCompareBarMetrics(result.a, result.b);
  const byKey = new Map(bars.map((b) => [b.key, b]));
  const rules = pickGroupRules(result.b.device.category);
  const usedKeys = new Set<string>();
  const out: ExperienceItem[] = [];

  for (const rule of rules) {
    const matched = rule.keys
      .map((k) => byKey.get(k))
      .find((item) => item && item.valueA !== null && item.valueB !== null);
    if (!matched) continue;
    usedKeys.add(matched.key);

    const maxVal = Math.max(matched.valueA ?? 0, matched.valueB ?? 0) * 1.08;
    const badge = makeCompareBadge(matched);

    let title = rule.title;
    if (matched.key === "vram_gb") title = "그래픽 메모리 (VRAM)";
    else if (matched.key === "mem_bandwidth_gbs") title = "메모리 데이터 전송 속도";
    else if (matched.key === "power_load_w") title = "소비 전력 · 전기 부담";
    else if (matched.key === "charging_w") title = "충전 속도";

    const cleanLabel = matched.label.replace(/\s*\([^)]*\)/g, "");
    const evidenceParts = [
      `${cleanLabel} ${cleanDisplay(matched.displayA)} → ${cleanDisplay(matched.displayB)}`,
      matched.sourceName ? `출처 ${matched.sourceName}` : null,
    ].filter(Boolean);

    out.push({
      id: rule.id,
      title,
      badgeText: badge.text,
      badgeTone: badge.tone,
      percentA: ratioToPercent(matched.valueA, maxVal),
      percentB: ratioToPercent(matched.valueB, maxVal),
      labelA: cleanDisplay(matched.displayA),
      labelB: cleanDisplay(matched.displayB),
      lifeTip: matched.lifeTip || rule.defaultTip,
      evidenceText: evidenceParts.join(" · "),
      sourceName: matched.sourceName,
      sourceUrl: matched.sourceUrl,
    });
  }

  // Fill up to 6 with any remaining dual-measured metrics
  for (const b of bars) {
    if (out.length >= 6) break;
    if (usedKeys.has(b.key) || b.valueA === null || b.valueB === null) continue;
    usedKeys.add(b.key);
    const maxVal = Math.max(b.valueA, b.valueB) * 1.08;
    const badge = makeCompareBadge(b);
    const cleanLabel = b.label.replace(/\s*\([^)]*\)/g, "");
    out.push({
      id: b.key,
      title: cleanLabel,
      badgeText: badge.text,
      badgeTone: badge.tone,
      percentA: ratioToPercent(b.valueA, maxVal),
      percentB: ratioToPercent(b.valueB, maxVal),
      labelA: cleanDisplay(b.displayA),
      labelB: cleanDisplay(b.displayB),
      lifeTip: b.lifeTip || "두 기기의 체감 차이를 확인할 수 있는 핵심 수치입니다.",
      evidenceText: [
        `${cleanLabel} ${cleanDisplay(b.displayA)} → ${cleanDisplay(b.displayB)}`,
        b.sourceName ? `출처 ${b.sourceName}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      sourceName: b.sourceName,
      sourceUrl: b.sourceUrl,
    });
  }

  return out.slice(0, 6);
}
