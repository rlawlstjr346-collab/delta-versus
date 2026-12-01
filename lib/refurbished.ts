import { extractBenchmarkMetrics, extractCompareBarMetrics, type BenchmarkBarItem, type CompareBarItem } from "./benchmarks/metrics";
import { isChinaDomestic } from "./category";
import type { SavedVerifiedDevice } from "./clientDeviceDetect";
import { parsePriceManwon } from "./constellation";
import { isVerifiedAppleProfile } from "./entityGate";
import type { PinnedMarketDevice } from "./pinnedDevice";
import { inferRamMetadata } from "./specPinning";
import type { CategoryKey, ComparisonRow, DeviceProfile, SpecGroup, SpecItem } from "./types";

export type TradeInSourceDevice = PinnedMarketDevice | SavedVerifiedDevice;

function isPinnedMarketDevice(d: TradeInSourceDevice): d is PinnedMarketDevice {
  return "usedManwon" in d && typeof d.usedManwon === "number" && "name" in d;
}

export interface RefurbGradeBand {
  grade: "S급" | "A급" | "B급";
  subtitle: string;
  minManwon: number;
  maxManwon: number;
  priceText: string;
  discountPct: number;
  discountLabel: string;
  barPct: number;
}

export interface RefurbCheckItem {
  id: string;
  label: string;
  value: string;
  note: string;
  tone: "recommended" | "caution" | "info";
}

export interface TradeInEstimate {
  myDeviceName: string;
  myUsedManwon: number;
  targetUsedManwon: number;
  deltaManwon: number;
  deltaText: string;
  detailText: string;
}

export interface RefurbishedGuide {
  baseNewManwon: number;
  releaseYear: number | null;
  grades: RefurbGradeBand[];
  checkpoints: RefurbCheckItem[];
  tradeIn: TradeInEstimate | null;
}

function findSpec(profile: DeviceProfile, key: string): SpecItem | null {
  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (item.key === key) return item;
    }
  }
  return null;
}

function parseReleaseYear(releaseDate: string | null | undefined, deviceName: string): number | null {
  const fromDate = releaseDate?.match(/(20\d{2})/)?.[1];
  if (fromDate) return Number(fromDate);
  const fromName = deviceName.match(/\b(20\d{2})\b/)?.[1];
  if (fromName) return Number(fromName);
  return null;
}

function fallbackBaseNewManwon(profile: DeviceProfile): number {
  const cat = profile.device.category;
  const ram = findSpec(profile, "ram_gb")?.rawNumber ?? 16;
  if (cat === "laptop") {
    const isWorkstation = /\b(p16|p1\b|precision|zbook|pro\s*16|max\b)\b/i.test(profile.device.name);
    const base = isWorkstation ? 280 : 175;
    return base + Math.max(0, Math.round((ram - 16) / 16) * 18);
  }
  if (cat === "phone") return 135;
  if (cat === "tablet") return 110;
  if (cat === "umpc") return 105;
  if (cat === "mini_pc") return 95;
  if (cat === "desktop_pc") return 160;
  return 120;
}

/**
 * Estimates resale value (in 만원) for the user's saved verified device (`delta:verified-my-device:v1`).
 */
export function estimateSavedDeviceUsedManwon(saved: SavedVerifiedDevice | null): number | null {
  if (!saved || !saved.displayName.trim()) return null;
  const s = `${saved.displayName} ${saved.cpu ?? ""} ${saved.gpu ?? ""}`.toLowerCase();
  const ram = saved.ramGB ?? 16;

  // Apple Silicon Macs
  if (/m4\s*max/.test(s)) return 460;
  if (/m4\s*pro/.test(s)) return 285;
  if (/macbook\s*pro.*m4|m4.*macbook\s*pro/.test(s)) return 200;
  if (/macbook\s*air.*m4|m4.*air/.test(s)) return 145;
  if (/m3\s*max/.test(s)) return 350;
  if (/m3\s*pro/.test(s)) return 215;
  if (/macbook.*m3|\bm3\b/.test(s)) return 125;
  if (/macbook.*m2|\bm2\b/.test(s)) return 95;
  if (/macbook.*m1|\bm1\b/.test(s)) return 68;

  // Discrete GPUs / Desktops
  if (/rtx\s*5090/.test(s)) return 320;
  if (/rtx\s*5080/.test(s)) return 175;
  if (/rtx\s*5070\s*ti/.test(s)) return 125;
  if (/rtx\s*5070/.test(s)) return 92;
  if (/rtx\s*4090/.test(s)) return 245;
  if (/rtx\s*4080/.test(s)) return 135;
  if (/rtx\s*4070\s*ti/.test(s)) return 92;
  if (/rtx\s*4070/.test(s)) return 68;
  if (/rtx\s*4060/.test(s)) return 42;
  if (/rtx\s*3080/.test(s)) return 52;
  if (/rtx\s*3070/.test(s)) return 34;
  if (/rtx\s*3060/.test(s)) return 25;

  // Workstation / Laptop CPUs
  if (/rtx\s*[2345]000\s*ada/.test(s)) return 240;
  if (/rtx\s*1000\s*ada/.test(s)) return 190;
  if (/ultra\s*9|hx\s*370|285h|185h/.test(s)) return 155 + Math.max(0, (ram - 16) * 0.7);
  if (/ultra\s*7|258v|255h|155h|165h|8845hs|7840hs/.test(s)) return 115 + Math.max(0, (ram - 16) * 0.6);
  if (/i9-?1[34]\d{3}|ryzen\s*9\s*[79]\d{3}/.test(s)) return 130;
  if (/i7-?1[234]\d{3}|ryzen\s*7\s*[789]\d{3}/.test(s)) return 85;
  if (/i5-?1[234]\d{3}|ryzen\s*5\s*[57]\d{3}/.test(s)) return 58;

  // Smartphones / Tablets / UMPCs
  if (/s25\s*ultra|iphone\s*16\s*pro\s*max/.test(s)) return 135;
  if (/s25|iphone\s*16/.test(s)) return 95;
  if (/s24\s*ultra|iphone\s*15\s*pro/.test(s)) return 105;
  if (/ipad\s*pro.*m4/.test(s)) return 125;
  if (/rog\s*ally\s*x|claw\s*8/.test(s)) return 98;
  if (/steam\s*deck|rog\s*ally|legion\s*go/.test(s)) return 62;

  return Math.round(65 + Math.max(0, (ram - 8) * 0.8));
}

function buildDomainCheckpoints(profile: DeviceProfile): RefurbCheckItem[] {
  const cat: CategoryKey = profile.device.category;
  const name = profile.device.name;
  const isApple = isVerifiedAppleProfile(profile);
  const isChina = isChinaDomestic(name);
  const ramItem = findSpec(profile, "ram_gb");
  const nitsItem = findSpec(profile, "brightness_nits");
  const chargeItem = findSpec(profile, "charging_w");
  const portsItem = findSpec(profile, "ports");
  const ramMeta = inferRamMetadata(profile);
  const ramGb = ramItem?.rawNumber ?? null;

  if (cat === "laptop") {
    const items: RefurbCheckItem[] = [
      {
        id: "battery-health",
        label: "배터리 권장 효율",
        value: "최대 용량 85% 이상 권장",
        note: isApple
          ? "설정 > 배터리 성능 상태 · 사이클 300회 미만 매물 우선"
          : "PowerShell 배터리 리포트 기준 설계 용량 대비 85% 이상 확인",
        tone: "recommended",
      },
      ramMeta.slotType === "sodimm_upgradeable"
        ? {
            id: "ram-upgrade",
            label: "메모리 업그레이드 판정",
            value: "기본 16GB 구매 후 자가 증설 가성비 우수",
            note: `SODIMM 2슬롯${ramMeta.maxRamGb ? ` · 최대 ${ramMeta.maxRamGb}GB` : ""} 지원 (32GB 출고 매물 프리미엄 대신 자가 증설 유리)`,
            tone: "recommended",
          }
        : {
            id: "ram-upgrade",
            label: "메모리 업그레이드 판정",
            value: "출고 후 증설 불가 · 처음부터 목표 RAM 선택 필수",
            note: `온보드 고정형 (${ramMeta.ramStandard})${ramGb && ramGb <= 8 ? " — 8GB 매물은 향후 재판매·작업 한계 주의" : ""}`,
            tone: "caution",
          },
    ];

    const chargeW = chargeItem?.rawNumber ?? null;
    const hasUsbC = /usb-?c|thunderbolt|썬더볼트|pd/i.test(`${portsItem?.value ?? ""} ${isApple ? "usb-c" : ""}`);
    items.push({
      id: "charging-compat",
      label: "충전 규격 · USB-C PD",
      value:
        chargeW && chargeW >= 140
          ? `정품 ${chargeW}W 어댑터 포함 확인 + USB-C PD 보조 충전`
          : hasUsbC || !chargeW
          ? "USB-C PD 충전 지원 (65~100W GaN 어댑터 호환)"
          : `전용 ${chargeW}W 어댑터 호환 확인`,
      note:
        chargeW && chargeW >= 140
          ? "풀로드 작업 시 USB-C 100W만으로는 성능 제한 가능 · 정품 어댑터 동봉 여부 필수 확인"
          : "중고 거래 시 정품 충전기·케이블 누락 여부 및 단자 유격 확인",
      tone: "info",
    });

    const nits = nitsItem?.rawNumber ?? null;
    if (nits !== null && nits <= 320) {
      items.push({
        id: "panel-gamut",
        label: "패널 밝기 · 색역 주의",
        value: `${Math.round(nits)} nits 기본 패널 — 45% NTSC 여부 확인 필요`,
        note: "보급형 45% NTSC 패널은 물 빠진 색감 · sRGB 100% 또는 400nits+ 옵션 매물 권장",
        tone: "caution",
      });
    } else {
      items.push({
        id: "panel-gamut",
        label: "디스플레이 · 코팅 검수",
        value: nits ? `${Math.round(nits)} nits 패널 · 빛샘·코팅 벗겨짐 확인` : "패널 색역(sRGB 100%) · 불량화소 확인",
        note: "흰/검은 단색 화면에서 키보드 자국·반사방지 코팅 손상 및 힌지 유격 점검",
        tone: "info",
      });
    }

    return items;
  }

  if (cat === "phone" || cat === "tablet") {
    const items: RefurbCheckItem[] = [
      {
        id: "battery-health",
        label: "배터리 권장 효율",
        value: "최대 성능치 85% 이상 권장",
        note: "80% 미만 매물은 공식 배터리 교체 비용(약 10~15만원) 감안 필수",
        tone: "recommended",
      },
      {
        id: "display-biometric",
        label: "화면 잔상 · 생체인증",
        value: isApple ? "OLED 번인 · 트루톤 · Face ID 정상 확인" : "OLED 잔상 · 터치 감도 · 지문인식 확인",
        note: "사설 수리 패널 교체 시 트루톤/생체인증 미작동 및 방수 성능 저하 주의",
        tone: "caution",
      },
      isChina
        ? {
            id: "drm-rom",
            label: "직구 ROM · Widevine L1",
            value: "순정롬 유지 · Widevine L1(HD 재생) 확인",
            note: "판매자 임의 글로벌롬(반글화) 기기는 OTA 업데이트·넷플릭스 HD 제한 주의",
            tone: "caution",
          }
        : {
            id: "carrier-imei",
            label: "정상해지 · 선택약정 확인",
            value: "IMEI 도난/분실 조회 · 선택약정 25% 가능 여부",
            note: cat === "phone" ? "자급제 또는 확정기변 가능 단말기 여부 거래 전 필수 확인" : "Apple Pencil/S펜 필압 및 충전 단자 정상 인식 확인",
            tone: "info",
          },
    ];
    return items;
  }

  if (cat === "umpc") {
    return [
      {
        id: "stick-drift",
        label: "조작부 · 아날로그 스틱",
        value: "스틱 데드존 · 쏠림(드리프트) · 트리거 압력 확인",
        note: "게임패드 테스터에서 좌우 스틱 원형 오차 및 범퍼(LB/RB) 더블클릭 점검",
        tone: "caution",
      },
      {
        id: "battery-health",
        label: "배터리 효율 · 충전 단자",
        value: "설계 용량 대비 85% 이상 · USB-C 유격 확인",
        note: "고출력(65W) 상시 충전 사용 이력이 많아 포트 헐거움과 배터리 스웰링 확인 필수",
        tone: "recommended",
      },
      {
        id: "ssd-thermal",
        label: "SSD 교체 이력 · 쿨링 팬",
        value: "자가 SSD 업그레이드 매물은 방열판·나사 마모 확인",
        note: "MicroSD 슬롯 인식 여부 및 고부하 팬 베어링 잡음 점검",
        tone: "info",
      },
    ];
  }

  // Desktop PC / Mini PC / Standalone CPU & GPU
  return [
    {
      id: "warranty-history",
      label: "무상 A/S · 부하 이력",
      value: "시리얼 기준 유통사 잔여 보증기간 확인",
      note: "장시간 풀로드(채굴·AI 학습) 이력 여부 및 3DMark 20분 스트레스 온도·고주파 점검",
      tone: "caution",
    },
    {
      id: "slot-expand",
      label: "메모리 · 확장 슬롯",
      value: ramMeta.slotType === "soldered_fixed" ? "온보드 고정형 · 구매 시 목표 용량 확정 필수" : "메모리 슬롯·단자 전체 인식 테스트",
      note: "HDMI/DP 전 포트 출력 및 PCIe/NVMe 슬롯 정상 인식 확인",
      tone: "recommended",
    },
    {
      id: "thermal-power",
      label: "전력 · 서멀 상태",
      value: "부하 온도 80℃ 이하 · 팬 베어링 소음 확인",
      note: "봉인 씰 훼손 시 공식 A/S 거절 가능성 및 권장 정격 파워 용량 대조",
      tone: "info",
    },
  ];
}

/**
 * Generates deterministic refurbished/used market price bands (S/A/B grades),
 * domain-specific inspection checkpoints, and trade-in net upgrade delta.
 */
export function buildRefurbishedGuide(
  profile: DeviceProfile,
  pinnedOrSaved: TradeInSourceDevice | null = null
): RefurbishedGuide {
  const parsedNew = parsePriceManwon(profile.device.priceBands);
  const baseNewManwon = parsedNew && parsedNew >= 15 ? parsedNew : fallbackBaseNewManwon(profile);
  const releaseYear = parseReleaseYear(profile.device.releaseDate, profile.device.name);
  const currentYear = 2026;
  const ageYears = releaseYear !== null ? Math.max(0, Math.min(6, currentYear - releaseYear)) : 1;
  const isApple = isVerifiedAppleProfile(profile);

  // Realistic annual depreciation factor (Apple holds slightly stronger resale value)
  const annualDrop = isApple ? 0.065 : 0.095;
  const ageFactor = Math.max(0.45, 1 - ageYears * annualDrop);

  const sLow = Math.max(10, Math.round(baseNewManwon * Math.min(0.92, ageFactor * 0.91)));
  const sHigh = Math.max(sLow + 3, Math.round(baseNewManwon * Math.min(0.96, ageFactor * 0.96)));
  const aLow = Math.max(8, Math.round(baseNewManwon * ageFactor * 0.77));
  const aHigh = Math.max(aLow + 3, Math.round(baseNewManwon * ageFactor * 0.85));
  const bLow = Math.max(6, Math.round(baseNewManwon * ageFactor * 0.62));
  const bHigh = Math.max(bLow + 3, Math.round(baseNewManwon * ageFactor * 0.72));

  const makeGrade = (
    grade: "S급" | "A급" | "B급",
    subtitle: string,
    minM: number,
    maxM: number
  ): RefurbGradeBand => {
    const mid = (minM + maxM) / 2;
    const discountPct = Math.max(4, Math.min(70, Math.round((1 - mid / baseNewManwon) * 100)));
    return {
      grade,
      subtitle,
      minManwon: minM,
      maxManwon: maxM,
      priceText: `${minM.toLocaleString("ko-KR")}~${maxM.toLocaleString("ko-KR")}만원`,
      discountPct,
      discountLabel: `-${discountPct}%`,
      barPct: Math.max(25, Math.min(98, Math.round((mid / baseNewManwon) * 100))),
    };
  };

  const grades: RefurbGradeBand[] = [
    makeGrade("S급", "미개봉 · 리퍼", sLow, sHigh),
    makeGrade("A급", "외관 우수", aLow, aHigh),
    makeGrade("B급", "실사용 생활감", bLow, bHigh),
  ];

  let tradeIn: TradeInEstimate | null = null;
  if (pinnedOrSaved) {
    const isPinned = isPinnedMarketDevice(pinnedOrSaved);
    const myDeviceName = isPinned ? pinnedOrSaved.name : pinnedOrSaved.displayName;
    const isSameDevice = myDeviceName.trim().toLowerCase() === profile.device.name.trim().toLowerCase();

    if (!isSameDevice) {
      const myUsedManwon = isPinned
        ? pinnedOrSaved.usedManwon
        : estimateSavedDeviceUsedManwon(pinnedOrSaved);

      if (myUsedManwon !== null && myUsedManwon > 0) {
        const targetUsedManwon = Math.round((aLow + aHigh) / 2);
        const deltaManwon = targetUsedManwon - myUsedManwon;
        const absDelta = Math.abs(deltaManwon).toLocaleString("ko-KR");
        const deltaText =
          Math.abs(deltaManwon) <= 5
            ? "추가금 거의 없음 (±5만원 이내)"
            : deltaManwon > 0
            ? `예상 추가금 약 +${absDelta}만원`
            : `예상 차액 약 -${absDelta}만원 (여유)`;
        const optSuffix = isPinned && pinnedOrSaved.optionSummary ? ` (${pinnedOrSaved.optionSummary})` : "";
        tradeIn = {
          myDeviceName,
          myUsedManwon,
          targetUsedManwon,
          deltaManwon,
          deltaText,
          detailText: `${myDeviceName}${optSuffix} 예상 매각가 약 ${myUsedManwon.toLocaleString("ko-KR")}만원 차감 · 대상 A급 시세(약 ${targetUsedManwon.toLocaleString("ko-KR")}만원) 기준`,
        };
      }
    }
  }

  return {
    baseNewManwon,
    releaseYear,
    grades,
    checkpoints: buildDomainCheckpoints(profile),
    tradeIn,
  };
}

// ============================================================================
// STRICT ZERO-DUPLICATION SPEC PARTITIONING FOR FULL-SPECS ACCORDION
// ============================================================================

const BENCHMARK_ONLY_SECTIONS = new Set<BenchmarkBarItem["section"]>(["compute", "graphics"]);

const BENCHMARK_KEY_SET = new Set<string>([
  "cinebench_r23_single",
  "cinebench_r23_multi",
  "cinebench_2024_single",
  "cinebench_2024_multi",
  "geekbench6_single",
  "geekbench6_multi",
  "geekbench6_gpu",
  "threemark_wle",
  "threemark_timespy",
  "stability_pct",
  "mem_bandwidth_gbs",
  "vram_gb",
]);

/**
 * Splits a single device profile into strictly disjoint:
 * 1) `benchmarkRows`: pure compute/graphics benchmark scores (deduped by key)
 * 2) `hardwareGroups`: physical, display, battery, ports, memory, storage specs (ZERO benchmark key overlap)
 */
export function partitionSingleAccordionSpecs(profile: DeviceProfile): {
  benchmarkRows: BenchmarkBarItem[];
  hardwareGroups: SpecGroup[];
} {
  const allBars = extractBenchmarkMetrics(profile);
  const seenBench = new Set<string>();
  const benchmarkRows: BenchmarkBarItem[] = [];

  for (const bar of allBars) {
    if (!BENCHMARK_ONLY_SECTIONS.has(bar.section)) continue;
    if (seenBench.has(bar.key)) continue;
    seenBench.add(bar.key);
    benchmarkRows.push(bar);
  }

  const excludedKeys = new Set<string>([...BENCHMARK_KEY_SET, ...seenBench]);
  const seenHardware = new Set<string>();
  const hardwareGroups: SpecGroup[] = [];

  for (const g of profile.specGroups) {
    const items: SpecItem[] = [];
    for (const item of g.items) {
      if (excludedKeys.has(item.key) || seenHardware.has(item.key)) continue;
      if (item.value === null && item.rawNumber === null) continue;
      seenHardware.add(item.key);
      items.push(item);
    }
    if (items.length > 0) {
      hardwareGroups.push({ group: g.group, items });
    }
  }

  return { benchmarkRows, hardwareGroups };
}

/**
 * Splits a 2-device comparison into strictly disjoint:
 * 1) `benchmarkRows`: pure compute/graphics benchmark comparison rows
 * 2) `hardwareRows`: physical/expansion/connectivity comparison rows (ZERO key overlap with Table 1)
 */
export function partitionCompareAccordionSpecs(
  a: DeviceProfile,
  b: DeviceProfile,
  comparisonRows: ComparisonRow[]
): {
  benchmarkRows: CompareBarItem[];
  hardwareRows: ComparisonRow[];
} {
  const allBars = extractCompareBarMetrics(a, b);
  const seenBench = new Set<string>();
  const benchmarkRows: CompareBarItem[] = [];

  for (const bar of allBars) {
    if (!BENCHMARK_ONLY_SECTIONS.has(bar.section)) continue;
    if (seenBench.has(bar.key)) continue;
    seenBench.add(bar.key);
    benchmarkRows.push(bar);
  }

  const excludedKeys = new Set<string>([...BENCHMARK_KEY_SET, ...seenBench]);
  const seenHardware = new Set<string>();
  const hardwareRows: ComparisonRow[] = [];

  for (const row of comparisonRows) {
    if (excludedKeys.has(row.key) || seenHardware.has(row.key)) continue;
    if (row.valueA === null && row.valueB === null) continue;
    seenHardware.add(row.key);
    hardwareRows.push(row);
  }

  return { benchmarkRows, hardwareRows };
}
