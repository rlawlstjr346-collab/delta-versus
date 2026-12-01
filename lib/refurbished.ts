import { extractBenchmarkMetrics, extractCompareBarMetrics, type BenchmarkBarItem, type CompareBarItem } from "./benchmarks/metrics";
import { detectStandaloneSiliconKind } from "./benchmarks/siliconDb";
import { isChinaDomestic } from "./category";
import { isVerifiedAppleProfile } from "./entityGate";
import { inferRamMetadata } from "./specPinning";
import type { CategoryKey, ComparisonRow, DeviceProfile, SpecGroup, SpecItem } from "./types";

export type PanelTypeKind = "OLED" | "Mini-LED" | "IPS" | "LCD" | "none";

export interface RefurbCheckItem {
  id: string;
  label: string;
  value: string;
  note: string;
  tone: "recommended" | "caution" | "info";
}

export interface RefurbishedGuide {
  releaseYear: number | null;
  panelType: PanelTypeKind;
  checkpoints: RefurbCheckItem[];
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

/**
 * Strictly classifies a device's real display panel technology from verified spec items.
 * Guarantees IPS/LCD/Mini-LED devices NEVER receive OLED burn-in inspection checkpoints.
 */
export function detectDevicePanelType(profile: DeviceProfile): PanelTypeKind {
  const cat = profile.device.category;
  if (cat === "mini_pc" || cat === "desktop_pc" || detectStandaloneSiliconKind(profile) !== null) {
    return "none";
  }

  const dispSize = findSpec(profile, "display_size")?.value ?? "";
  const dispPanel = findSpec(profile, "display_panel")?.value ?? "";
  const dispPwm = findSpec(profile, "display_pwm_hz")?.value ?? "";
  const corpus = `${dispPanel} ${dispSize} ${dispPwm}`.trim();
  const fullFallback = `${corpus} ${profile.device.name} ${profile.device.oneLiner ?? ""}`;

  // Order matters: Mini-LED first (e.g., Liquid Retina XDR), then OLED/AMOLED, then IPS, then LCD/TN
  if (/mini[\s-]?led|liquid\s*retina\s*xdr/i.test(corpus)) return "Mini-LED";
  if (/oled|amoled|tandem|super\s*retina\s*xdr|dynamic\s*amoled|ltpo\s*oled|lumina/i.test(corpus)) return "OLED";
  if (/\bips\b|liquid\s*retina|pixelSense|retina/i.test(corpus)) return "IPS";
  if (/\blcd\b|\btn\b|\bva\b|\btft\b/i.test(corpus)) return "LCD";

  if (/mini[\s-]?led/i.test(fullFallback)) return "Mini-LED";
  if (/oled|amoled/i.test(fullFallback)) return "OLED";
  if (/\bips\b|lcd/i.test(fullFallback)) return "IPS";

  return "IPS";
}

function buildDisplayCheckpoint(
  profile: DeviceProfile,
  panelType: PanelTypeKind,
  isApple: boolean,
  isMobile: boolean
): RefurbCheckItem {
  const nits = findSpec(profile, "brightness_nits")?.rawNumber ?? null;

  if (panelType === "OLED") {
    if (isMobile) {
      return {
        id: "panel-check",
        label: "디스플레이 · 생체인증",
        value: isApple
          ? "OLED 번인(잔상) · 녹조 · 트루톤 · Face ID 확인"
          : "OLED 번인(잔상) · 녹조 · 지문인식 확인",
        note: "회색·흰색 단색 화면에서 상태바/키보드 잔상 및 사설 패널 교체(트루톤·생체인증 미작동) 여부 확인",
        tone: "caution",
      };
    }
    return {
      id: "panel-check",
      label: "디스플레이 패널 검수",
      value: "OLED 번인(잔상) · 녹조 점검",
      note: "회색·흰색 단색 화면에서 작업표시줄 잔상·색 균일도·반사방지 코팅 벗겨짐 확인",
      tone: "caution",
    };
  }

  if (panelType === "Mini-LED") {
    return {
      id: "panel-check",
      label: "디스플레이 패널 검수",
      value: "불량화소 · 빛샘 · 반사방지 코팅 점검",
      note: "흰색·검정 단색 화면에서 불량화소·로컬디밍 균일도·키보드 자국 및 코팅 손상 확인",
      tone: "info",
    };
  }

  // IPS / LCD
  if (isMobile) {
    return {
      id: "panel-check",
      label: "디스플레이 패널 · 생체인증",
      value: "불량화소 · 빛샘 · 화이트스팟 점검",
      note: isApple
        ? "IPS/LCD 패널 특성상 모서리 빛샘·황변·화이트스팟 및 Touch ID·트루톤 정상 여부 확인"
        : "IPS/LCD 패널 특성상 모서리 빛샘·화이트스팟·잔상 및 지문인식 정상 여부 확인",
      tone: "info",
    };
  }

  const lowNitsCaution = nits !== null && nits <= 320;
  return {
    id: "panel-check",
    label: "디스플레이 패널 검수",
    value: lowNitsCaution
      ? `불량화소 · 빛샘 · 화이트스팟 점검 (${Math.round(nits)} nits 패널)`
      : "불량화소 · 빛샘 · 화이트스팟 점검",
    note: lowNitsCaution
      ? "보급형 IPS/TN(45% NTSC) 옵션 혼재 가능 · 어두운/흰 단색 화면에서 빛샘·화이트스팟·키보드 자국 확인"
      : "IPS 패널 특성상 어두운/흰 단색 화면에서 모서리 빛샘·화이트스팟·키보드 자국 및 힌지 유격 확인",
    tone: lowNitsCaution ? "caution" : "info",
  };
}

function buildDomainCheckpoints(profile: DeviceProfile, panelType: PanelTypeKind): RefurbCheckItem[] {
  const cat: CategoryKey = profile.device.category;
  const name = profile.device.name;
  const isApple = isVerifiedAppleProfile(profile);
  const isChina = isChinaDomestic(name);
  const ramItem = findSpec(profile, "ram_gb");
  const chargeItem = findSpec(profile, "charging_w");
  const portsItem = findSpec(profile, "ports");
  const ramMeta = inferRamMetadata(profile);
  const ramGb = ramItem?.rawNumber ?? null;
  const standaloneKind = detectStandaloneSiliconKind(profile);

  if (cat === "laptop") {
    const isPowerBridge = /thinkpad\s*t480\b(?!s)/i.test(name);
    const items: RefurbCheckItem[] = [
      {
        id: "battery-health",
        label: "배터리 효율 · 사이클",
        value: isPowerBridge
          ? "내장(24Wh) + 외장 탈착식 듀얼 배터리 효율 각각 확인"
          : "설계 용량 대비 85% 이상 권장",
        note: isPowerBridge
          ? "PowerBridge 구조 특성상 내장/외장 배터리 2개 모두 Vantage·배터리 리포트에서 잔여 용량과 부풀음 점검"
          : isApple
          ? "설정 > 배터리 성능 상태 · 사이클 300회 미만 매물 우선 확인"
          : "Windows 배터리 리포트 기준 설계 용량 대비 85% 이상 및 배터리 팽창 여부 확인",
        tone: "recommended",
      },
      ramMeta.slotType === "sodimm_upgradeable"
        ? {
            id: "ram-upgrade",
            label: "메모리 확장성",
            value: `SODIMM 슬롯 증설 가능${ramMeta.maxRamGb ? ` (최대 ${ramMeta.maxRamGb}GB)` : ""}`,
            note: `${ramMeta.ramStandard} 슬롯 교체형 — 기본 용량 매물 구매 후 자가 증설 가능`,
            tone: "recommended",
          }
        : {
            id: "ram-upgrade",
            label: "메모리 확장성",
            value: "온보드 납땜 · 출고 후 증설 불가",
            note: `온보드 고정형 (${ramMeta.ramStandard})${ramGb && ramGb <= 8 ? " — 8GB 매물은 멀티태스킹 한계 주의" : " — 구매 시 목표 RAM 용량 확정 필수"}`,
            tone: "caution",
          },
      buildDisplayCheckpoint(profile, panelType, isApple, false),
    ];

    const chargeW = chargeItem?.rawNumber ?? null;
    const portsText = `${portsItem?.value ?? ""} ${isApple ? "usb-c thunderbolt" : ""}`;
    const hasThunderbolt = /thunderbolt|썬더볼트|tb[345]/i.test(portsText);
    const hasUsbC = /usb-?c|pd/i.test(portsText) || hasThunderbolt;
    const isT480Era = /thinkpad\s*(?:t480|t480s|t490|x1\s*carbon\s*gen\s*[67])/i.test(name);

    items.push({
      id: "charging-ports",
      label: "충전 · 포트 단자 점검",
      value: isT480Era
        ? "Thunderbolt 3 펌웨어 패치 · USB-C 충전 단자 유격 필수 확인"
        : chargeW && chargeW >= 140
        ? `정품 ${chargeW}W 어댑터 동봉 + USB-C PD 보조 충전 확인`
        : hasUsbC || !chargeW
        ? "USB-C PD 충전 인식 · 포트 유격 확인"
        : `전용 ${chargeW}W 어댑터 호환 및 단자 유격 확인`,
      note: isT480Era
        ? "8세대 ThinkPad는 구형 Thunderbolt 펌웨어 결함 이력이 있어 USB-C 충전·영상 출력 및 BIOS 잠금(Computrace) 해제 여부 필수 점검"
        : chargeW && chargeW >= 140
        ? "고부하 작업 시 USB-C 100W만으로는 출력 제한 가능 · 정품 어댑터 포함 및 단자 유격 확인"
        : "충전 단자 헐거움·HDMI/USB 전 포트 인식·키보드 입력 및 힌지 유격 점검",
      tone: isT480Era ? "caution" : "info",
    });

    return items;
  }

  if (cat === "phone" || cat === "tablet") {
    const items: RefurbCheckItem[] = [
      {
        id: "battery-health",
        label: "배터리 효율 · 사이클",
        value: "최대 성능치 85% 이상 권장",
        note: "80% 미만 매물은 공식 서비스센터 배터리 교체 필요 여부를 미리 감안하세요",
        tone: "recommended",
      },
      buildDisplayCheckpoint(profile, panelType, isApple, true),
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
            label: cat === "phone" ? "정상해지 · IMEI 확인" : "충전 단자 · 펜슬 호환",
            value:
              cat === "phone"
                ? "IMEI 도난/분실 조회 · 선택약정 가능 여부"
                : isApple
                ? "Apple Pencil 페어링·필압 및 USB-C 단자 유격 확인"
                : "S펜/스타일러스 필압 및 USB-C 단자 유격 확인",
            note:
              cat === "phone"
                ? "자급제 또는 정상해지(확정기변 가능) 단말기 여부 거래 전 필수 확인"
                : "모서리 찍힘·휘어짐 여부와 스피커·충전 단자 접촉 불량 점검",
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
      buildDisplayCheckpoint(profile, panelType, false, false),
      {
        id: "battery-health",
        label: "배터리 효율 · 충전 단자",
        value: "설계 용량 대비 85% 이상 · USB-C 유격 확인",
        note: "고출력 상시 충전 이력이 많아 USB-C 포트 유격과 배터리 팽창 여부 필수 점검",
        tone: "recommended",
      },
      {
        id: "ssd-thermal",
        label: "SSD 교체 이력 · 쿨링 팬",
        value: "자가 SSD 업그레이드 매물은 방열판·나사 마모 확인",
        note: "MicroSD 슬롯 정상 인식 및 고부하 팬 베어링 잡음 점검",
        tone: "info",
      },
    ];
  }

  // Standalone GPU
  if (standaloneKind === "gpu") {
    return [
      {
        id: "warranty-history",
        label: "무상 A/S · 부하 이력",
        value: "시리얼 기준 국내 유통사 잔여 보증기간 확인",
        note: "장시간 풀로드(채굴·AI 학습) 이력 여부 및 3DMark 20분 스트레스 온도·고주파 점검",
        tone: "caution",
      },
      {
        id: "ports-pcb",
        label: "출력 포트 · 봉인 씰",
        value: "HDMI/DP 전 포트 출력 · 백플레이트 봉인 씰 확인",
        note: "임의 분해·서멀 재도포 시 공식 A/S 거절 가능성 및 PCB 휨·보조전원 커넥터 변색 확인",
        tone: "recommended",
      },
      {
        id: "thermal-power",
        label: "전력 · 쿨링 팬 상태",
        value: "부하 온도 80℃ 이하 · 팬 베어링 소음 확인",
        note: "권장 정격 파워서플라이 용량과 케이스 장착 길이 대조 필수",
        tone: "info",
      },
    ];
  }

  // Standalone CPU
  if (standaloneKind === "cpu") {
    return [
      {
        id: "warranty-history",
        label: "정품 보증 · 핀/접점 상태",
        value: "정품 시리얼 조회 · 하단 접점/핀 휨 여부 확인",
        note: "멀티팩/벌크 제품은 보증 기간(1년 vs 3년)이 다르므로 시리얼 기준 정품 여부 확인",
        tone: "recommended",
      },
      {
        id: "socket-ram",
        label: "소켓 · 메모리 규격 호환",
        value: "메인보드 소켓 · DDR4/DDR5 호환 대조 필수",
        note: "사용 중인 메인보드 BIOS 업데이트 지원 여부 및 쿨러 TDP 여유 확인",
        tone: "info",
      },
      {
        id: "stability-check",
        label: "안정성 · 온도 검수",
        value: "Cinebench 멀티 루프 통과 · 코어 온도 편차 확인",
        note: "오버클럭·전압 인가 이력 여부 및 IHS(히트스프레더) 손상 점검",
        tone: "caution",
      },
    ];
  }

  // Mini PC / Desktop PC (Mac mini, Mac Studio, etc.)
  return [
    {
      id: "slot-expand",
      label: "메모리 확장성",
      value:
        ramMeta.slotType === "soldered_fixed"
          ? "온보드 납땜 · 출고 후 증설 불가"
          : "메모리 슬롯 · NVMe 확장 상태 확인",
      note:
        ramMeta.slotType === "soldered_fixed"
          ? `온보드 고정형 (${ramMeta.ramStandard}) — 구매 시 목표 RAM 용량 확정 필수`
          : "HDMI/DP/Thunderbolt 전 포트 출력 및 메모리·SSD 슬롯 정상 인식 테스트",
      tone: ramMeta.slotType === "soldered_fixed" ? "caution" : "recommended",
    },
    {
      id: "ports-account",
      label: isApple ? "Apple 계정 잠금 · 포트 점검" : "포트 · 무상 A/S 확인",
      value: isApple
        ? "나의 찾기(활성화 잠금) 해제 · 전 포트 인식 확인"
        : "시리얼 잔여 보증 · HDMI/USB-C 전 포트 출력 확인",
      note: isApple
        ? "초기화 후 활성화 잠금·MDM(기업 관리) 등록 여부와 Thunderbolt/HDMI/이더넷 단자 점검"
        : "장시간 풀로드 온도·팬 소음 및 정품 전원 어댑터 동봉 여부 확인",
      tone: "recommended",
    },
    {
      id: "thermal-power",
      label: "발열 · 쿨링 팬 상태",
      value: "연속 부하 시 팬 베어링 소음 · 먼지 유입 확인",
      note: "흡기구 먼지 누적이나 고주파(코일 울음) 여부 확인",
      tone: "info",
    },
  ];
}

/**
 * Generates deterministic hardware-attribute-based refurbished/used inspection checkpoints.
 * Zero fabricated or estimated prices.
 */
export function buildRefurbishedGuide(profile: DeviceProfile): RefurbishedGuide {
  const releaseYear = parseReleaseYear(profile.device.releaseDate, profile.device.name);
  const panelType = detectDevicePanelType(profile);
  return {
    releaseYear,
    panelType,
    checkpoints: buildDomainCheckpoints(profile, panelType),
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
