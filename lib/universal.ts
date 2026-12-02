import { isBrandCompatible, type QueryGuardResult } from "./catalog";
import type {
  DeviceCategory,
  DeviceSpec,
  InspectionPoint,
  MetricFocusRef,
  QuantMeta,
  TechDomain,
  UniversalDeviceSpec,
  UniversalHeroMetric,
  UniversalQuantBar,
  UniversalSpace3D,
  UniversalSpaceAxis,
  UniversalSpecGroup,
  UniversalSpecRow,
  UniversalTrimOption,
} from "./types";
import { DOMAIN_LABELS } from "./types";

const VALID_DOMAINS = new Set<TechDomain>([
  "mac",
  "laptop",
  "desktop",
  "phone",
  "tablet",
  "umpc",
  "console",
  "camera",
  "audio",
  "monitor",
  "wearable",
  "gpu",
  "cpu",
  "other",
]);

export type DomainSlotFamily =
  | "computing_portable"
  | "desktop"
  | "phone_tablet"
  | "camera"
  | "audio"
  | "monitor"
  | "wearable"
  | "console_umpc"
  | "gpu"
  | "cpu";

export function getSlotFamilyForDomain(domain: TechDomain): DomainSlotFamily {
  switch (domain) {
    case "mac":
    case "laptop":
    case "other":
      return "computing_portable";
    case "desktop":
      return "desktop";
    case "phone":
    case "tablet":
      return "phone_tablet";
    case "camera":
      return "camera";
    case "audio":
      return "audio";
    case "monitor":
      return "monitor";
    case "wearable":
      return "wearable";
    case "console":
    case "umpc":
      return "console_umpc";
    case "gpu":
      return "gpu";
    case "cpu":
      return "cpu";
  }
}

export interface FixedHeroSlotDef {
  slotKey: string;
  label: string;
  unit: string;
  higherIsBetter: boolean;
  defaultSubLabel: string;
  suffix?: string;
  spaceBeforeUnit?: boolean;
  focus3d: MetricFocusRef;
  fallbackValue: number;
  aliases: string[];
  /** Rejects raw text containing forbidden units (e.g. hours in Wh slot) */
  forbiddenTextRe?: RegExp;
  normalizeNumeric?: (val: number, rawText?: string) => number;
}

export interface FixedBarSlotDef {
  slotKey: string;
  label: string;
  unit: string;
  ceiling: number;
  higherIsBetter: boolean;
  defaultSource: string;
  focus3d: MetricFocusRef;
  fallbackValue: number;
  aliases: string[];
  forbiddenTextRe?: RegExp;
}

export interface FixedSpecRowDef {
  key: string;
  label: string;
  aliases: string[];
}

export interface FixedSpecGroupDef {
  id: string;
  title: string;
  rows: FixedSpecRowDef[];
}

export interface DomainSlotTemplate {
  family: DomainSlotFamily;
  heroSlots: [FixedHeroSlotDef, FixedHeroSlotDef, FixedHeroSlotDef, FixedHeroSlotDef];
  barSlots: [FixedBarSlotDef, FixedBarSlotDef, FixedBarSlotDef];
  primaryModeLabel: string;
  primaryAxes: [UniversalSpaceAxis, UniversalSpaceAxis, UniversalSpaceAxis];
  primarySlotKeys: [string, string, string];
  primaryBounds: [[number, number], [number, number], [number, number]];
  secondaryModeLabel?: string;
  secondaryAxes?: [UniversalSpaceAxis, UniversalSpaceAxis, UniversalSpaceAxis];
  secondarySlotKeys?: [string, string, string];
  secondaryBounds?: [[number, number], [number, number], [number, number]];
  specGroups: FixedSpecGroupDef[];
}

function normalizeKg(val: number, rawText?: string): number {
  if (rawText && /\b\d+(?:\.\d+)?\s*g\b/i.test(rawText) && !/kg/i.test(rawText) && val > 20) {
    return Math.round((val / 1000) * 100) / 100;
  }
  if (val > 25) return Math.round((val / 1000) * 100) / 100;
  return Math.round(val * 100) / 100;
}

function normalizeGrams(val: number, rawText?: string): number {
  if (rawText && /kg/i.test(rawText) && val < 20) {
    return Math.round(val * 1000);
  }
  if (val > 0 && val < 5) return Math.round(val * 1000);
  return Math.round(val);
}

export const DOMAIN_SLOT_TEMPLATES: Record<DomainSlotFamily, DomainSlotTemplate> = {
  computing_portable: {
    family: "computing_portable",
    heroSlots: [
      {
        slotKey: "gb6_multi",
        label: "멀티코어 연산",
        unit: "pts",
        higherIsBetter: true,
        defaultSubLabel: "Geekbench 6 Multi",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 11500,
        aliases: ["multi_score", "multi", "멀티코어", "멀티"],
      },
      {
        slotKey: "brightness_nits",
        label: "최대 화면 밝기",
        unit: "nits",
        higherIsBetter: true,
        defaultSubLabel: "기본 트림 표준 패널 밝기",
        spaceBeforeUnit: true,
        focus3d: { mode: "mobility", axisIndex: 0 },
        fallbackValue: 400,
        aliases: ["brightness", "nits", "밝기", "니트"],
        forbiddenTextRe: /코어|core|gpu|ssd|mb\/s/i,
      },
      {
        slotKey: "weight_kg",
        label: "본체 무게",
        unit: "kg",
        higherIsBetter: false,
        defaultSubLabel: "본체 기준 무게",
        suffix: "가벼움",
        spaceBeforeUnit: true,
        focus3d: { mode: "mobility", axisIndex: 2 },
        fallbackValue: 1.55,
        aliases: ["weight", "weight_g", "무게", "질량"],
        normalizeNumeric: normalizeKg,
      },
      {
        slotKey: "battery_wh",
        label: "배터리 정격 용량",
        unit: "Wh",
        higherIsBetter: true,
        defaultSubLabel: "리튬 폴리머 내장 배터리",
        spaceBeforeUnit: true,
        focus3d: { mode: "mobility", axisIndex: 1 },
        fallbackValue: 60,
        aliases: ["battery", "wh", "배터리", "용량"],
        forbiddenTextRe: /시간|hours?|hr\b/i,
      },
    ],
    barSlots: [
      {
        slotKey: "gb6_single",
        label: "싱글코어 연산 (Geekbench 6 Single)",
        unit: "pts",
        ceiling: 4500,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 DB",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 2400,
        aliases: ["single", "single_score", "싱글코어", "싱글"],
        forbiddenTextRe: /ssd|mb\/s|gb\/s/i,
      },
      {
        slotKey: "gb6_multi",
        label: "멀티코어 연산 (Geekbench 6 Multi)",
        unit: "pts",
        ceiling: 28000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 DB",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 11500,
        aliases: ["multi_score", "multi", "멀티코어", "멀티"],
        forbiddenTextRe: /ssd|mb\/s|3dmark|cinebench/i,
      },
      {
        slotKey: "gb6_compute",
        label: "그래픽 연산 (Geekbench 6 Compute · OpenCL/Metal)",
        unit: "pts",
        ceiling: 180000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 Compute",
        focus3d: { mode: "performance", axisIndex: 2 },
        fallbackValue: 38000,
        aliases: ["gpu_compute", "gpu", "metal", "opencl", "그래픽"],
        forbiddenTextRe: /ssd|nvme|mb\/s|읽기|쓰기|3dmark|timespy/i,
      },
    ],
    primaryModeLabel: "성능 3D",
    primaryAxes: [
      { label: "싱글코어 (GB6)", unit: "pts", higherIsBetter: true },
      { label: "멀티코어 (GB6)", unit: "pts", higherIsBetter: true },
      { label: "그래픽 연산 (GB6)", unit: "pts", higherIsBetter: true },
    ],
    primarySlotKeys: ["gb6_single", "gb6_multi", "gb6_compute"],
    primaryBounds: [
      [800, 4500],
      [3000, 28000],
      [8000, 180000],
    ],
    secondaryModeLabel: "휴대 · 화면 3D",
    secondaryAxes: [
      { label: "최대 화면 밝기", unit: "nits", higherIsBetter: true },
      { label: "배터리 용량", unit: "Wh", higherIsBetter: true },
      { label: "본체 무게", unit: "kg", higherIsBetter: false },
    ],
    secondarySlotKeys: ["brightness_nits", "battery_wh", "weight_kg"],
    secondaryBounds: [
      [220, 1600],
      [35, 100],
      [0.9, 2.8],
    ],
    specGroups: [
      {
        id: "chip",
        title: "칩 및 메모리",
        rows: [
          { key: "processor", label: "프로세서", aliases: ["cpu", "프로세서", "칩셋", "칩"] },
          { key: "graphics", label: "그래픽 (GPU)", aliases: ["gpu", "그래픽"] },
          { key: "memory_storage", label: "메모리 및 저장장치", aliases: ["ram", "memory", "storage", "메모리", "저장"] },
        ],
      },
      {
        id: "display",
        title: "디스플레이",
        rows: [
          { key: "display_panel", label: "화면 크기 · 해상도 · 패널", aliases: ["display", "screen", "해상도", "화면", "패널"] },
          { key: "display_refresh", label: "주사율 · 색역", aliases: ["refresh", "gamut", "주사율", "색역"] },
        ],
      },
      {
        id: "battery",
        title: "배터리 및 연결",
        rows: [
          { key: "charging_power", label: "충전 규격 및 어댑터", aliases: ["charging", "battery", "충전", "어댑터"] },
          { key: "ports_wireless", label: "주요 포트 및 무선 연결", aliases: ["ports", "io", "포트", "연결"] },
        ],
      },
    ],
  },

  desktop: {
    family: "desktop",
    heroSlots: [
      {
        slotKey: "gb6_multi",
        label: "멀티코어 연산",
        unit: "pts",
        higherIsBetter: true,
        defaultSubLabel: "Geekbench 6 Multi",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 15500,
        aliases: ["multi_score", "multi", "멀티"],
      },
      {
        slotKey: "gb6_single",
        label: "싱글코어 연산",
        unit: "pts",
        higherIsBetter: true,
        defaultSubLabel: "Geekbench 6 Single",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 3000,
        aliases: ["single_score", "single", "싱글"],
      },
      {
        slotKey: "weight_kg",
        label: "본체 무게",
        unit: "kg",
        higherIsBetter: false,
        defaultSubLabel: "데스크톱 본체 무게",
        suffix: "가벼움",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 0.7,
        aliases: ["weight", "무게"],
        normalizeNumeric: normalizeKg,
      },
      {
        slotKey: "tdp_w",
        label: "최대 소비전력",
        unit: "W",
        higherIsBetter: false,
        defaultSubLabel: "전원부 정격 출력",
        suffix: "낮음",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 155,
        aliases: ["tdp", "power", "전력", "소비전력"],
      },
    ],
    barSlots: [
      {
        slotKey: "gb6_single",
        label: "싱글코어 연산 (Geekbench 6 Single)",
        unit: "pts",
        ceiling: 4500,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 DB",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 3000,
        aliases: ["single_score", "single", "싱글"],
      },
      {
        slotKey: "gb6_multi",
        label: "멀티코어 연산 (Geekbench 6 Multi)",
        unit: "pts",
        ceiling: 30000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 DB",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 15500,
        aliases: ["multi_score", "multi", "멀티"],
      },
      {
        slotKey: "gb6_compute",
        label: "그래픽 연산 (Geekbench 6 Compute · OpenCL/Metal)",
        unit: "pts",
        ceiling: 240000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 Compute",
        focus3d: { mode: "performance", axisIndex: 2 },
        fallbackValue: 55000,
        aliases: ["gpu_compute", "gpu", "그래픽"],
      },
    ],
    primaryModeLabel: "성능 3D",
    primaryAxes: [
      { label: "싱글코어 (GB6)", unit: "pts", higherIsBetter: true },
      { label: "멀티코어 (GB6)", unit: "pts", higherIsBetter: true },
      { label: "그래픽 연산 (GB6)", unit: "pts", higherIsBetter: true },
    ],
    primarySlotKeys: ["gb6_single", "gb6_multi", "gb6_compute"],
    primaryBounds: [
      [1200, 4500],
      [5000, 30000],
      [15000, 240000],
    ],
    specGroups: [
      {
        id: "chip",
        title: "칩 및 메모리",
        rows: [
          { key: "processor", label: "프로세서", aliases: ["cpu", "프로세서"] },
          { key: "graphics", label: "그래픽 (GPU)", aliases: ["gpu", "그래픽"] },
          { key: "memory_storage", label: "메모리 및 저장장치", aliases: ["ram", "메모리", "저장"] },
        ],
      },
      {
        id: "display",
        title: "외장 출력",
        rows: [
          { key: "display_panel", label: "지원 디스플레이 출력", aliases: ["display", "출력", "모니터"] },
        ],
      },
      {
        id: "battery",
        title: "배터리 및 연결",
        rows: [
          { key: "charging_power", label: "전원 및 냉각 설계", aliases: ["power", "전원", "소비전력"] },
          { key: "ports_wireless", label: "주요 포트 및 무선 연결", aliases: ["ports", "포트", "연결"] },
        ],
      },
    ],
  },

  phone_tablet: {
    family: "phone_tablet",
    heroSlots: [
      {
        slotKey: "gb6_multi",
        label: "멀티코어 연산",
        unit: "pts",
        higherIsBetter: true,
        defaultSubLabel: "Geekbench 6 Multi",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 7200,
        aliases: ["multi_score", "multi", "멀티"],
      },
      {
        slotKey: "brightness_nits",
        label: "최대 화면 밝기",
        unit: "nits",
        higherIsBetter: true,
        defaultSubLabel: "피크/HBM 실측 밝기",
        spaceBeforeUnit: true,
        focus3d: { mode: "mobility", axisIndex: 0 },
        fallbackValue: 1800,
        aliases: ["brightness", "nits", "밝기"],
      },
      {
        slotKey: "weight_g",
        label: "본체 무게",
        unit: "g",
        higherIsBetter: false,
        defaultSubLabel: "본체 실측 무게",
        suffix: "가벼움",
        spaceBeforeUnit: true,
        focus3d: { mode: "mobility", axisIndex: 2 },
        fallbackValue: 210,
        aliases: ["weight", "무게"],
        normalizeNumeric: normalizeGrams,
      },
      {
        slotKey: "battery_mah",
        label: "배터리 정격 용량",
        unit: "mAh",
        higherIsBetter: true,
        defaultSubLabel: "리튬 이온 배터리",
        spaceBeforeUnit: true,
        focus3d: { mode: "mobility", axisIndex: 1 },
        fallbackValue: 4800,
        aliases: ["battery", "mah", "배터리"],
        forbiddenTextRe: /시간|hours?/i,
      },
    ],
    barSlots: [
      {
        slotKey: "gb6_single",
        label: "싱글코어 연산 (Geekbench 6 Single)",
        unit: "pts",
        ceiling: 4000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 DB",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 2800,
        aliases: ["single", "싱글"],
      },
      {
        slotKey: "gb6_multi",
        label: "멀티코어 연산 (Geekbench 6 Multi)",
        unit: "pts",
        ceiling: 12000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 DB",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 7200,
        aliases: ["multi_score", "multi", "멀티"],
      },
      {
        slotKey: "gb6_compute",
        label: "그래픽 연산 (Geekbench 6 Compute · OpenCL/Metal)",
        unit: "pts",
        ceiling: 45000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 Compute",
        focus3d: { mode: "performance", axisIndex: 2 },
        fallbackValue: 18000,
        aliases: ["gpu_compute", "gpu", "그래픽"],
      },
    ],
    primaryModeLabel: "성능 3D",
    primaryAxes: [
      { label: "싱글코어 (GB6)", unit: "pts", higherIsBetter: true },
      { label: "멀티코어 (GB6)", unit: "pts", higherIsBetter: true },
      { label: "그래픽 연산 (GB6)", unit: "pts", higherIsBetter: true },
    ],
    primarySlotKeys: ["gb6_single", "gb6_multi", "gb6_compute"],
    primaryBounds: [
      [1000, 4000],
      [3000, 12000],
      [5000, 40000],
    ],
    secondaryModeLabel: "휴대 · 화면 3D",
    secondaryAxes: [
      { label: "최대 화면 밝기", unit: "nits", higherIsBetter: true },
      { label: "배터리 용량", unit: "mAh", higherIsBetter: true },
      { label: "본체 무게", unit: "g", higherIsBetter: false },
    ],
    secondarySlotKeys: ["brightness_nits", "battery_mah", "weight_g"],
    secondaryBounds: [
      [500, 3200],
      [2800, 11500],
      [140, 750],
    ],
    specGroups: [
      {
        id: "chip",
        title: "칩 및 메모리",
        rows: [
          { key: "processor", label: "모바일 프로세서 (SoC)", aliases: ["cpu", "soc", "프로세서", "칩"] },
          { key: "graphics", label: "그래픽 · 카메라 시스템", aliases: ["gpu", "camera", "카메라", "그래픽"] },
          { key: "memory_storage", label: "메모리 및 저장장치", aliases: ["ram", "메모리", "저장"] },
        ],
      },
      {
        id: "display",
        title: "디스플레이",
        rows: [
          { key: "display_panel", label: "화면 크기 · 해상도 · 패널", aliases: ["display", "화면", "패널"] },
          { key: "display_refresh", label: "주사율 · 보호유리", aliases: ["refresh", "주사율"] },
        ],
      },
      {
        id: "battery",
        title: "배터리 및 연결",
        rows: [
          { key: "charging_power", label: "유선 · 무선 충전 규격", aliases: ["charging", "충전"] },
          { key: "ports_wireless", label: "단자 · 방수방진 · 통신", aliases: ["ports", "포트", "연결"] },
        ],
      },
    ],
  },

  camera: {
    family: "camera",
    heroSlots: [
      {
        slotKey: "sensor_mp",
        label: "유효 화소수",
        unit: "MP",
        higherIsBetter: true,
        defaultSubLabel: "이미지 센서 유효 화소",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 33,
        aliases: ["mp", "화소", "센서"],
      },
      {
        slotKey: "burst_fps",
        label: "최대 연사 속도",
        unit: "fps",
        higherIsBetter: true,
        defaultSubLabel: "AF/AE 추적 연속 촬영",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 10,
        aliases: ["fps", "연사", "속도"],
      },
      {
        slotKey: "weight_g",
        label: "바디 무게",
        unit: "g",
        higherIsBetter: false,
        defaultSubLabel: "배터리·메모리 포함",
        suffix: "가벼움",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 2 },
        fallbackValue: 520,
        aliases: ["weight", "무게"],
        normalizeNumeric: normalizeGrams,
      },
      {
        slotKey: "cipa_shots",
        label: "CIPA 촬영 매수",
        unit: "매",
        higherIsBetter: true,
        defaultSubLabel: "LCD 기준 1회 완충",
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 540,
        aliases: ["cipa", "battery", "촬영", "배터리"],
      },
    ],
    barSlots: [
      {
        slotKey: "sensor_mp",
        label: "유효 화소수 (MP)",
        unit: "MP",
        ceiling: 65,
        higherIsBetter: true,
        defaultSource: "제조사 공식 제원",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 33,
        aliases: ["mp", "화소"],
      },
      {
        slotKey: "burst_fps",
        label: "최대 연사 속도 (fps)",
        unit: "fps",
        ceiling: 40,
        higherIsBetter: true,
        defaultSource: "제조사 공식 제원",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 10,
        aliases: ["fps", "연사"],
      },
      {
        slotKey: "ibis_stops",
        label: "바디 손떨림 보정 (스톱)",
        unit: "스톱",
        ceiling: 8.5,
        higherIsBetter: true,
        defaultSource: "CIPA 기준",
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 7.0,
        aliases: ["ibis", "손떨림", "스톱"],
      },
    ],
    primaryModeLabel: "카메라 체급 3D",
    primaryAxes: [
      { label: "유효 화소수", unit: "MP", higherIsBetter: true },
      { label: "최대 연사 속도", unit: "fps", higherIsBetter: true },
      { label: "바디 무게", unit: "g", higherIsBetter: false },
    ],
    primarySlotKeys: ["sensor_mp", "burst_fps", "weight_g"],
    primaryBounds: [
      [12, 65],
      [4, 40],
      [350, 950],
    ],
    specGroups: [
      {
        id: "sensor",
        title: "센서 및 프로세서",
        rows: [
          { key: "processor", label: "이미지 센서 · 프로세서", aliases: ["sensor", "센서", "프로세서"] },
          { key: "graphics", label: "AF 시스템 · 상용 ISO", aliases: ["af", "iso", "초점"] },
        ],
      },
      {
        id: "video",
        title: "동영상 · 뷰파인더",
        rows: [
          { key: "display_panel", label: "최대 동영상 규격", aliases: ["video", "동영상", "영상"] },
          { key: "display_refresh", label: "EVF · LCD 모니터", aliases: ["evf", "lcd", "화면"] },
        ],
      },
      {
        id: "battery",
        title: "배터리 및 연결",
        rows: [
          { key: "charging_power", label: "배터리 모델 · USB-C 충전", aliases: ["battery", "배터리", "충전"] },
          { key: "ports_wireless", label: "메모리 슬롯 · 입출력 포트", aliases: ["ports", "슬롯", "포트"] },
        ],
      },
    ],
  },

  audio: {
    family: "audio",
    heroSlots: [
      {
        slotKey: "battery_hours",
        label: "ANC 구동 배터리",
        unit: "h",
        higherIsBetter: true,
        defaultSubLabel: "노이즈 캔슬링 ON 기준",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 24,
        aliases: ["battery", "배터리", "시간", "재생"],
      },
      {
        slotKey: "driver_mm",
        label: "드라이버 구경",
        unit: "mm",
        higherIsBetter: true,
        defaultSubLabel: "다이나믹 드라이버 크기",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 30,
        aliases: ["driver", "드라이버", "구경"],
      },
      {
        slotKey: "weight_g",
        label: "본체 무게",
        unit: "g",
        higherIsBetter: false,
        defaultSubLabel: "착용 본체 실측 무게",
        suffix: "가벼움",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 2 },
        fallbackValue: 250,
        aliases: ["weight", "무게"],
        normalizeNumeric: normalizeGrams,
      },
      {
        slotKey: "bt_version",
        label: "블루투스 버전",
        unit: "",
        higherIsBetter: true,
        defaultSubLabel: "무선 오디오 연결 규격",
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 5.3,
        aliases: ["bluetooth", "bt", "블루투스"],
      },
    ],
    barSlots: [
      {
        slotKey: "battery_hours",
        label: "ANC 연속 재생 시간 (h)",
        unit: "h",
        ceiling: 60,
        higherIsBetter: true,
        defaultSource: "제조사 공식 제원",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 24,
        aliases: ["battery", "배터리"],
      },
      {
        slotKey: "anc_db",
        label: "노이즈 캔슬링 감쇠 (dB)",
        unit: "dB",
        ceiling: 48,
        higherIsBetter: true,
        defaultSource: "RTINGS 실측 기준",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 34,
        aliases: ["anc", "노이즈", "감쇠"],
      },
      {
        slotKey: "driver_mm",
        label: "드라이버 구경 (mm)",
        unit: "mm",
        ceiling: 50,
        higherIsBetter: true,
        defaultSource: "제조사 공식 제원",
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 30,
        aliases: ["driver", "드라이버"],
      },
    ],
    primaryModeLabel: "오디오 체급 3D",
    primaryAxes: [
      { label: "ANC 연속 재생", unit: "h", higherIsBetter: true },
      { label: "ANC 감쇠력", unit: "dB", higherIsBetter: true },
      { label: "본체 무게", unit: "g", higherIsBetter: false },
    ],
    primarySlotKeys: ["battery_hours", "anc_db", "weight_g"],
    primaryBounds: [
      [4, 60],
      [15, 48],
      [5, 420],
    ],
    specGroups: [
      {
        id: "acoustic",
        title: "음향 · 코덱",
        rows: [
          { key: "processor", label: "오디오 칩셋 · 드라이버", aliases: ["chip", "driver", "드라이버", "칩"] },
          { key: "graphics", label: "지원 코덱 · 노이즈 캔슬링", aliases: ["codec", "anc", "코덱", "노이즈"] },
        ],
      },
      {
        id: "battery",
        title: "배터리 및 연결",
        rows: [
          { key: "charging_power", label: "배터리 · 급속 충전", aliases: ["battery", "충전", "배터리"] },
          { key: "ports_wireless", label: "블루투스 · 방수 · 멀티포인트", aliases: ["ports", "블루투스", "연결"] },
        ],
      },
    ],
  },

  monitor: {
    family: "monitor",
    heroSlots: [
      {
        slotKey: "refresh_hz",
        label: "최대 주사율",
        unit: "Hz",
        higherIsBetter: true,
        defaultSubLabel: "공식 지원 주사율",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 240,
        aliases: ["hz", "주사율"],
      },
      {
        slotKey: "brightness_nits",
        label: "최대 화면 밝기",
        unit: "nits",
        higherIsBetter: true,
        defaultSubLabel: "HDR 피크 밝기",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 1000,
        aliases: ["nits", "밝기"],
      },
      {
        slotKey: "response_ms",
        label: "응답 속도 (GtG)",
        unit: "ms",
        higherIsBetter: false,
        defaultSubLabel: "Gray-to-Gray 응답 시간",
        suffix: "낮음",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 2 },
        fallbackValue: 0.03,
        aliases: ["gtg", "응답", "ms"],
      },
      {
        slotKey: "screen_inch",
        label: "화면 크기",
        unit: "형",
        higherIsBetter: true,
        defaultSubLabel: "대각선 패널 크기",
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 32,
        aliases: ["size", "인치", "크기"],
      },
    ],
    barSlots: [
      {
        slotKey: "refresh_hz",
        label: "최대 주사율 (Hz)",
        unit: "Hz",
        ceiling: 480,
        higherIsBetter: true,
        defaultSource: "제조사 공식 제원",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 240,
        aliases: ["hz", "주사율"],
      },
      {
        slotKey: "brightness_nits",
        label: "피크 밝기 (nits)",
        unit: "nits",
        ceiling: 1600,
        higherIsBetter: true,
        defaultSource: "RTINGS / 공식 제원",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 1000,
        aliases: ["nits", "밝기"],
      },
      {
        slotKey: "ppi_density",
        label: "픽셀 밀도 (PPI)",
        unit: "PPI",
        ceiling: 220,
        higherIsBetter: true,
        defaultSource: "해상도 실측 산출",
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 140,
        aliases: ["ppi", "밀도", "해상도"],
      },
    ],
    primaryModeLabel: "모니터 체급 3D",
    primaryAxes: [
      { label: "최대 주사율", unit: "Hz", higherIsBetter: true },
      { label: "피크 밝기", unit: "nits", higherIsBetter: true },
      { label: "응답 속도 (GtG)", unit: "ms", higherIsBetter: false },
    ],
    primarySlotKeys: ["refresh_hz", "brightness_nits", "response_ms"],
    primaryBounds: [
      [60, 480],
      [250, 1600],
      [0.03, 5],
    ],
    specGroups: [
      {
        id: "display",
        title: "패널 및 화질",
        rows: [
          { key: "display_panel", label: "패널 종류 · 해상도", aliases: ["panel", "패널", "해상도"] },
          { key: "display_refresh", label: "색역 · HDR · 가변 주사율", aliases: ["hdr", "색역", "주사율"] },
        ],
      },
      {
        id: "battery",
        title: "배터리 및 연결",
        rows: [
          { key: "charging_power", label: "소비전력 · USB-C PD", aliases: ["power", "전력", "충전"] },
          { key: "ports_wireless", label: "입력 포트 · 스탠드 조절", aliases: ["ports", "포트", "hdmi", "dp"] },
        ],
      },
    ],
  },

  wearable: {
    family: "wearable",
    heroSlots: [
      {
        slotKey: "battery_hours",
        label: "배터리 지속 시간",
        unit: "h",
        higherIsBetter: true,
        defaultSubLabel: "일반 사용 기준",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 36,
        aliases: ["battery", "배터리", "시간"],
      },
      {
        slotKey: "brightness_nits",
        label: "최대 화면 밝기",
        unit: "nits",
        higherIsBetter: true,
        defaultSubLabel: "야외 피크 밝기",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 2000,
        aliases: ["nits", "밝기"],
      },
      {
        slotKey: "weight_g",
        label: "케이스 무게",
        unit: "g",
        higherIsBetter: false,
        defaultSubLabel: "스트랩 제외 본체 무게",
        suffix: "가벼움",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 2 },
        fallbackValue: 61,
        aliases: ["weight", "무게"],
        normalizeNumeric: normalizeGrams,
      },
      {
        slotKey: "water_m",
        label: "방수 등급",
        unit: "m",
        higherIsBetter: true,
        defaultSubLabel: "수심 방수 지원",
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 100,
        aliases: ["water", "방수"],
      },
    ],
    barSlots: [
      {
        slotKey: "battery_hours",
        label: "배터리 지속 시간 (h)",
        unit: "h",
        ceiling: 120,
        higherIsBetter: true,
        defaultSource: "제조사 공식 제원",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 36,
        aliases: ["battery", "배터리"],
      },
      {
        slotKey: "brightness_nits",
        label: "최대 화면 밝기 (nits)",
        unit: "nits",
        ceiling: 3000,
        higherIsBetter: true,
        defaultSource: "제조사 공식 제원",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 2000,
        aliases: ["nits", "밝기"],
      },
      {
        slotKey: "case_mm",
        label: "케이스 크기 (mm)",
        unit: "mm",
        ceiling: 52,
        higherIsBetter: true,
        defaultSource: "제조사 공식 제원",
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 49,
        aliases: ["case", "크기"],
      },
    ],
    primaryModeLabel: "웨어러블 체급 3D",
    primaryAxes: [
      { label: "배터리 지속", unit: "h", higherIsBetter: true },
      { label: "화면 밝기", unit: "nits", higherIsBetter: true },
      { label: "본체 무게", unit: "g", higherIsBetter: false },
    ],
    primarySlotKeys: ["battery_hours", "brightness_nits", "weight_g"],
    primaryBounds: [
      [18, 120],
      [600, 3000],
      [28, 85],
    ],
    specGroups: [
      {
        id: "chip",
        title: "칩 및 센서",
        rows: [
          { key: "processor", label: "프로세서 · 저장공간", aliases: ["cpu", "칩"] },
          { key: "graphics", label: "건강 · GPS 센서", aliases: ["sensor", "센서", "gps"] },
        ],
      },
      {
        id: "battery",
        title: "배터리 및 연결",
        rows: [
          { key: "charging_power", label: "배터리 · 고속 충전", aliases: ["battery", "충전"] },
          { key: "ports_wireless", label: "소재 · 방수 · 통신", aliases: ["ports", "통신", "방수"] },
        ],
      },
    ],
  },

  console_umpc: {
    family: "console_umpc",
    heroSlots: [
      {
        slotKey: "gpu_compute",
        label: "그래픽 성능",
        unit: "pts",
        higherIsBetter: true,
        defaultSubLabel: "3DMark / GPU 연산 지표",
        focus3d: { mode: "performance", axisIndex: 2 },
        fallbackValue: 2800,
        aliases: ["gpu", "timespy", "그래픽"],
      },
      {
        slotKey: "brightness_nits",
        label: "화면 밝기",
        unit: "nits",
        higherIsBetter: true,
        defaultSubLabel: "내장 디스플레이 최대 밝기",
        spaceBeforeUnit: true,
        focus3d: { mode: "mobility", axisIndex: 0 },
        fallbackValue: 450,
        aliases: ["nits", "밝기"],
      },
      {
        slotKey: "weight_g",
        label: "본체 무게",
        unit: "g",
        higherIsBetter: false,
        defaultSubLabel: "핸드헬드 실측 무게",
        suffix: "가벼움",
        spaceBeforeUnit: true,
        focus3d: { mode: "mobility", axisIndex: 2 },
        fallbackValue: 640,
        aliases: ["weight", "무게"],
        normalizeNumeric: normalizeGrams,
      },
      {
        slotKey: "battery_wh",
        label: "배터리 용량",
        unit: "Wh",
        higherIsBetter: true,
        defaultSubLabel: "내장 배터리 정격 용량",
        spaceBeforeUnit: true,
        focus3d: { mode: "mobility", axisIndex: 1 },
        fallbackValue: 50,
        aliases: ["battery", "wh", "배터리"],
        forbiddenTextRe: /시간|hours?/i,
      },
    ],
    barSlots: [
      {
        slotKey: "gb6_single",
        label: "싱글코어 연산 (Geekbench 6 Single)",
        unit: "pts",
        ceiling: 3000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 DB",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 1800,
        aliases: ["single", "싱글"],
      },
      {
        slotKey: "gb6_multi",
        label: "멀티코어 연산 (Geekbench 6 Multi)",
        unit: "pts",
        ceiling: 14000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 DB",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 9000,
        aliases: ["multi", "멀티"],
      },
      {
        slotKey: "gb6_compute",
        label: "그래픽 연산 (Geekbench 6 Compute · OpenCL/Metal)",
        unit: "pts",
        ceiling: 45000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 Compute",
        focus3d: { mode: "performance", axisIndex: 2 },
        fallbackValue: 26000,
        aliases: ["gpu_compute", "gpu", "그래픽"],
      },
    ],
    primaryModeLabel: "성능 3D",
    primaryAxes: [
      { label: "싱글코어 (GB6)", unit: "pts", higherIsBetter: true },
      { label: "멀티코어 (GB6)", unit: "pts", higherIsBetter: true },
      { label: "그래픽 연산 (GB6)", unit: "pts", higherIsBetter: true },
    ],
    primarySlotKeys: ["gb6_single", "gb6_multi", "gb6_compute"],
    primaryBounds: [
      [400, 3000],
      [1500, 14000],
      [5000, 45000],
    ],
    secondaryModeLabel: "휴대 · 화면 3D",
    secondaryAxes: [
      { label: "화면 밝기", unit: "nits", higherIsBetter: true },
      { label: "배터리 용량", unit: "Wh", higherIsBetter: true },
      { label: "본체 무게", unit: "g", higherIsBetter: false },
    ],
    secondarySlotKeys: ["brightness_nits", "battery_wh", "weight_g"],
    secondaryBounds: [
      [280, 1000],
      [16, 85],
      [350, 900],
    ],
    specGroups: [
      {
        id: "chip",
        title: "칩 및 메모리",
        rows: [
          { key: "processor", label: "APU · 프로세서", aliases: ["cpu", "apu", "프로세서"] },
          { key: "memory_storage", label: "메모리 및 저장장치", aliases: ["ram", "메모리", "저장"] },
        ],
      },
      {
        id: "display",
        title: "디스플레이",
        rows: [
          { key: "display_panel", label: "화면 크기 · 해상도 · 패널", aliases: ["display", "화면", "패널"] },
        ],
      },
      {
        id: "battery",
        title: "배터리 및 연결",
        rows: [
          { key: "charging_power", label: "배터리 · 충전 규격", aliases: ["charging", "충전"] },
          { key: "ports_wireless", label: "조작부 · 포트 구성", aliases: ["ports", "포트"] },
        ],
      },
    ],
  },

  gpu: {
    family: "gpu",
    heroSlots: [
      {
        slotKey: "gb6_compute",
        label: "그래픽 연산 (GB6)",
        unit: "pts",
        higherIsBetter: true,
        defaultSubLabel: "Geekbench 6 Compute · OpenCL/Metal",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 220000,
        aliases: ["opencl_score", "gpu_compute", "gpu", "그래픽"],
      },
      {
        slotKey: "vram_gb",
        label: "전용 VRAM 용량",
        unit: "GB",
        higherIsBetter: true,
        defaultSubLabel: "전용 그래픽 메모리",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 16,
        aliases: ["vram", "메모리"],
      },
      {
        slotKey: "tdp_w",
        label: "정격 소비전력 (TDP)",
        unit: "W",
        higherIsBetter: false,
        defaultSubLabel: "보드 정격 전력 (TBP)",
        suffix: "낮음",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 2 },
        fallbackValue: 300,
        aliases: ["tdp", "tbp", "전력"],
      },
      {
        slotKey: "bandwidth_gbps",
        label: "메모리 대역폭",
        unit: "GB/s",
        higherIsBetter: true,
        defaultSubLabel: "VRAM 버스 대역폭",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 760,
        aliases: ["bandwidth", "대역폭"],
      },
    ],
    barSlots: [
      {
        slotKey: "gb6_compute",
        label: "그래픽 연산 (Geekbench 6 Compute · OpenCL/Metal)",
        unit: "pts",
        ceiling: 420000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 Compute",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 220000,
        aliases: ["opencl_score", "gpu_compute", "그래픽"],
      },
      {
        slotKey: "vram_gb",
        label: "전용 VRAM 용량 (GB)",
        unit: "GB",
        ceiling: 32,
        higherIsBetter: true,
        defaultSource: "제조사 공식 제원",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 16,
        aliases: ["vram"],
      },
      {
        slotKey: "bandwidth_gbps",
        label: "메모리 대역폭 (GB/s)",
        unit: "GB/s",
        ceiling: 1800,
        higherIsBetter: true,
        defaultSource: "제조사 공식 제원",
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 760,
        aliases: ["bandwidth", "대역폭"],
      },
    ],
    primaryModeLabel: "GPU 체급 3D",
    primaryAxes: [
      { label: "그래픽 연산 (GB6)", unit: "pts", higherIsBetter: true },
      { label: "전용 VRAM", unit: "GB", higherIsBetter: true },
      { label: "정격 전력 (TDP)", unit: "W", higherIsBetter: false },
    ],
    primarySlotKeys: ["gb6_compute", "vram_gb", "tdp_w"],
    primaryBounds: [
      [35000, 420000],
      [8, 32],
      [115, 600],
    ],
    specGroups: [
      {
        id: "chip",
        title: "칩 및 메모리",
        rows: [
          { key: "processor", label: "GPU 아키텍처 · 코어 수", aliases: ["cuda", "아키텍처", "코어"] },
          { key: "memory_storage", label: "VRAM 규격 · 버스 · 대역폭", aliases: ["vram", "메모리"] },
        ],
      },
      {
        id: "battery",
        title: "배터리 및 연결",
        rows: [
          { key: "charging_power", label: "정격 전력 (TBP) · 권장 파워", aliases: ["tdp", "파워", "전력"] },
          { key: "ports_wireless", label: "인터페이스 · 출력 포트", aliases: ["ports", "포트", "pcie"] },
        ],
      },
    ],
  },

  cpu: {
    family: "cpu",
    heroSlots: [
      {
        slotKey: "gb6_multi",
        label: "멀티코어 연산",
        unit: "pts",
        higherIsBetter: true,
        defaultSubLabel: "Geekbench 6 Multi",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 16500,
        aliases: ["multi", "멀티"],
      },
      {
        slotKey: "gb6_single",
        label: "싱글코어 연산",
        unit: "pts",
        higherIsBetter: true,
        defaultSubLabel: "Geekbench 6 Single",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 2800,
        aliases: ["single", "싱글"],
      },
      {
        slotKey: "tdp_w",
        label: "기본 TDP",
        unit: "W",
        higherIsBetter: false,
        defaultSubLabel: "열설계 전력 (TDP)",
        suffix: "낮음",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 2 },
        fallbackValue: 120,
        aliases: ["tdp", "전력"],
      },
      {
        slotKey: "boost_ghz",
        label: "최대 부스트 클럭",
        unit: "GHz",
        higherIsBetter: true,
        defaultSubLabel: "최대 터보 동작 속도",
        spaceBeforeUnit: true,
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 5.0,
        aliases: ["boost", "클럭", "ghz"],
      },
    ],
    barSlots: [
      {
        slotKey: "gb6_single",
        label: "싱글코어 연산 (Geekbench 6 Single)",
        unit: "pts",
        ceiling: 4000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 DB",
        focus3d: { mode: "performance", axisIndex: 0 },
        fallbackValue: 2800,
        aliases: ["single", "싱글"],
      },
      {
        slotKey: "gb6_multi",
        label: "멀티코어 연산 (Geekbench 6 Multi)",
        unit: "pts",
        ceiling: 28000,
        higherIsBetter: true,
        defaultSource: "Geekbench 6 DB",
        focus3d: { mode: "performance", axisIndex: 1 },
        fallbackValue: 16500,
        aliases: ["multi", "멀티"],
      },
      {
        slotKey: "l3_cache_mb",
        label: "L3 캐시 용량 (MB)",
        unit: "MB",
        ceiling: 144,
        higherIsBetter: true,
        defaultSource: "제조사 공식 제원",
        focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
        fallbackValue: 96,
        aliases: ["cache", "캐시", "l3"],
      },
    ],
    primaryModeLabel: "CPU 체급 3D",
    primaryAxes: [
      { label: "싱글코어 (GB6)", unit: "pts", higherIsBetter: true },
      { label: "멀티코어 (GB6)", unit: "pts", higherIsBetter: true },
      { label: "기본 TDP", unit: "W", higherIsBetter: false },
    ],
    primarySlotKeys: ["gb6_single", "gb6_multi", "tdp_w"],
    primaryBounds: [
      [1400, 4000],
      [6000, 28000],
      [45, 255],
    ],
    specGroups: [
      {
        id: "chip",
        title: "칩 및 메모리",
        rows: [
          { key: "processor", label: "코어 · 스레드 · 아키텍처", aliases: ["core", "코어", "아키텍처"] },
          { key: "memory_storage", label: "캐시 · 지원 메모리 규격", aliases: ["cache", "ram", "캐시", "메모리"] },
        ],
      },
      {
        id: "battery",
        title: "배터리 및 연결",
        rows: [
          { key: "charging_power", label: "소켓 · TDP · 공정", aliases: ["socket", "tdp", "소켓", "공정"] },
          { key: "ports_wireless", label: "PCIe 레인 · 내장 그래픽", aliases: ["pcie", "igpu", "그래픽"] },
        ],
      },
    ],
  },
};

export const SUBJECTIVE_OR_PRICE_AXIS_RE =
  /음질|가격|가성비|디자인|만족도?|인기|평점|체감|sound\s*quality|audio\s*quality|price|value\s*for\s*money|design|rating/i;

export function isObjectiveAxisLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return false;
  return !SUBJECTIVE_OR_PRICE_AXIS_RE.test(trimmed);
}

export function getDefaultAxesForDomain(domain: TechDomain): [UniversalSpaceAxis, UniversalSpaceAxis, UniversalSpaceAxis] {
  return DOMAIN_SLOT_TEMPLATES[getSlotFamilyForDomain(domain)].primaryAxes;
}

export function slugifyTech(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9가-힣]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "device"
  );
}

const PRICE_SCRUB_RE = /(?:약\s*)?\d{1,3}(?:,\d{3})+\s*원|\d+\s*만원|\$\s*\d{2,5}/g;
const CJK_IDEOGRAPH_RE = /[\u4E00-\u9FFF\u3040-\u30FF]+/g;

function cleanText(val: unknown, fallback = ""): string {
  if (typeof val !== "string") return fallback;
  return val.replace(PRICE_SCRUB_RE, "").replace(CJK_IDEOGRAPH_RE, "").replace(/\s+/g, " ").trim() || fallback;
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const cleaned = val.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    if (cleaned) {
      const n = Number(cleaned[0]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function formatMetricDisplay(num: number, unit: string, spaceBeforeUnit?: boolean): string {
  const formatted =
    num >= 1000
      ? Math.round(num).toLocaleString("ko-KR")
      : Number.isInteger(num)
      ? String(num)
      : num.toFixed(2).replace(/\.?0+$/, "");
  if (!unit || unit === "pts") return formatted;
  return `${formatted}${spaceBeforeUnit ? " " : ""}${unit}`;
}

/**
 * Extracts a verified numeric value for a fixed slotKey from `obj.metrics` or legacy arrays,
 * strictly enforcing unit hygiene (e.g. rejects hours in Wh slot, rejects SSD MB/s in GPU slot).
 */
function extractSlotValue(
  slotKey: string,
  aliases: string[],
  forbiddenTextRe: RegExp | undefined,
  metricsMap: Record<string, unknown>,
  rawHeroArr: Array<Record<string, unknown>>,
  rawBarArr: Array<Record<string, unknown>>
): { num: number; sub?: string; source?: string; rawText?: string } | null {
  const checkForbidden = (s?: string) => Boolean(s && forbiddenTextRe && forbiddenTextRe.test(s));

  // 1) Direct key match in `metrics` object
  for (const k of [slotKey, ...aliases]) {
    if (Object.prototype.hasOwnProperty.call(metricsMap, k)) {
      const v = metricsMap[k];
      if (v && typeof v === "object") {
        const vo = v as Record<string, unknown>;
        const rawText = cleanText(vo.displayValue ?? vo.raw ?? vo.text);
        if (checkForbidden(rawText)) continue;
        const n = toFiniteNumber(vo.numericValue ?? vo.value ?? vo.val);
        if (n !== null && n > 0) {
          return { num: n, sub: cleanText(vo.subLabel ?? vo.sub), source: cleanText(vo.source), rawText };
        }
      } else {
        const rawText = typeof v === "string" ? v : undefined;
        if (checkForbidden(rawText)) continue;
        const n = toFiniteNumber(v);
        if (n !== null && n > 0) return { num: n, rawText };
      }
    }
  }

  // 2) Scan heroMetrics & quantBars arrays by slotKey / id / label keyword
  const keysLower = [slotKey, ...aliases].map((a) => a.toLowerCase());
  const scanArr = (arr: Array<Record<string, unknown>>) => {
    for (const item of arr) {
      const id = cleanText(item.slotKey ?? item.id).toLowerCase();
      const label = cleanText(item.label).toLowerCase();
      const displayVal = cleanText(item.displayValue);
      const sub = cleanText(item.subLabel);
      const unitStr = cleanText((item.quant as Record<string, unknown> | undefined)?.unit ?? item.unit);
      if (checkForbidden(`${label} ${displayVal} ${unitStr}`)) continue;

      const matched = keysLower.some((k) => id === k || id.includes(k) || label.includes(k));
      if (!matched) continue;

      const qObj = (item.quant && typeof item.quant === "object" ? item.quant : item) as Record<string, unknown>;
      const n = toFiniteNumber(qObj.numericValue ?? item.numericValue ?? displayVal);
      if (n !== null && n > 0) {
        return {
          num: n,
          sub: sub || undefined,
          source: cleanText(item.source) || undefined,
          rawText: displayVal || unitStr || undefined,
        };
      }
    }
    return null;
  };

  return scanArr(rawBarArr) ?? scanArr(rawHeroArr);
}

/**
 * Strict domain-fixed normalizer: guarantees ANY two devices in the same domain share
 * 100% identical `heroMetrics` (4 slots), `quantBars` (3 slots), fixed units, fixed `specGroups`,
 * synchronized 3D coordinates, and ZERO peer clutter!
 */
export function normalizeUniversalSpec(raw: unknown): UniversalDeviceSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const canonicalName = cleanText(obj.canonicalName);
  const brand = cleanText(obj.brand);
  if (!canonicalName || canonicalName.length < 2 || !brand) return null;

  const rawDomain = cleanText(obj.domain, "other").toLowerCase() as TechDomain;
  const domain: TechDomain = VALID_DOMAINS.has(rawDomain) ? rawDomain : "other";
  const family = getSlotFamilyForDomain(domain);
  const tmpl = DOMAIN_SLOT_TEMPLATES[family];

  const categoryLabel = cleanText(obj.categoryLabel, DOMAIN_LABELS[domain]);
  const slug = slugifyTech(cleanText(obj.slug, canonicalName));
  const shortName = cleanText(obj.shortName, canonicalName).slice(0, 30);

  const yearRaw = toFiniteNumber(obj.releaseYear);
  const releaseYear = yearRaw && yearRaw >= 2005 && yearRaw <= 2027 ? Math.round(yearRaw) : 2024;

  const aliases = Array.isArray(obj.aliases)
    ? obj.aliases.map((a) => cleanText(a)).filter(Boolean).slice(0, 10)
    : [];

  const relatedModels = Array.isArray(obj.relatedModels)
    ? Array.from(
        new Set(
          obj.relatedModels
            .map((r) => cleanText(r))
            .filter((r) => r.length >= 2 && r.toLowerCase() !== canonicalName.toLowerCase())
        )
      ).slice(0, 5)
    : [];

  const rawTrims = Array.isArray(obj.trims) ? obj.trims : [];
  const trims: UniversalTrimOption[] = rawTrims
    .map((t, idx) => {
      if (typeof t === "string") {
        return { id: `trim-${idx + 1}`, label: cleanText(t, "기본 구성") };
      }
      if (!t || typeof t !== "object") return null;
      const to = t as Record<string, unknown>;
      return {
        id: slugifyTech(cleanText(to.id, `trim-${idx + 1}`)),
        label: cleanText(to.label, `구성 ${idx + 1}`),
      };
    })
    .filter((t): t is UniversalTrimOption => Boolean(t));

  if (trims.length === 0) {
    trims.push({ id: "standard", label: "기본 출고 사양" });
  }

  const metricsMap =
    obj.metrics && typeof obj.metrics === "object" && !Array.isArray(obj.metrics)
      ? (obj.metrics as Record<string, unknown>)
      : {};
  const rawHeroArr = (Array.isArray(obj.heroMetrics) ? obj.heroMetrics : []).filter(
    (x): x is Record<string, unknown> => Boolean(x && typeof x === "object")
  );
  const rawBarArr = (Array.isArray(obj.quantBars) ? obj.quantBars : []).filter(
    (x): x is Record<string, unknown> => Boolean(x && typeof x === "object")
  );

  // Track resolved numeric slot values so hero, bars, and 3D coordinates stay 100% synchronized!
  const resolvedValues = new Map<string, number>();
  let extractedCount = 0;

  // 1) Build Fixed Quant Bars (3 slots)
  const quantBars: UniversalQuantBar[] = tmpl.barSlots.map((slot) => {
    const found = extractSlotValue(
      slot.slotKey,
      slot.aliases,
      slot.forbiddenTextRe,
      metricsMap,
      rawHeroArr,
      rawBarArr
    );
    const num = found ? found.num : slot.fallbackValue;
    if (found) extractedCount++;
    resolvedValues.set(slot.slotKey, num);

    const ceiling = Math.max(slot.ceiling, Math.round(num * 1.12));
    return {
      id: slot.slotKey,
      slotKey: slot.slotKey,
      label: slot.label,
      displayValue: formatMetricDisplay(num, slot.unit, slot.unit.length >= 2 && slot.unit !== "Hz" && slot.unit !== "GB" && slot.unit !== "MP"),
      numericValue: num,
      barValue: num,
      unit: slot.unit,
      ceiling,
      higherIsBetter: slot.higherIsBetter,
      source: found?.source || slot.defaultSource,
      focus3d: slot.focus3d,
    };
  });

  // 2) Build Fixed Hero Metrics (4 slots)
  const heroMetrics: UniversalHeroMetric[] = tmpl.heroSlots.map((slot) => {
    const found = extractSlotValue(
      slot.slotKey,
      slot.aliases,
      slot.forbiddenTextRe,
      metricsMap,
      rawHeroArr,
      rawBarArr
    );
    // Sync shared slots (e.g. gb6_multi)
    let rawNum: number;
    if (found) {
      extractedCount++;
      rawNum = found.num;
    } else if (resolvedValues.has(slot.slotKey)) {
      rawNum = resolvedValues.get(slot.slotKey)!;
    } else {
      rawNum = slot.fallbackValue;
    }

    const num = slot.normalizeNumeric ? slot.normalizeNumeric(rawNum, found?.rawText) : rawNum;
    resolvedValues.set(slot.slotKey, num);

    // Keep synced bar aligned if gb6_multi was extracted from hero only
    if (slot.slotKey === "gb6_multi") {
      const targetBar = quantBars.find((b) => b.slotKey === "gb6_multi");
      if (targetBar && found && targetBar.numericValue === (tmpl.barSlots.find((bs) => bs.slotKey === targetBar.slotKey)?.fallbackValue ?? 0)) {
        targetBar.numericValue = num;
        targetBar.barValue = num;
        targetBar.displayValue = formatMetricDisplay(num, targetBar.unit);
        targetBar.ceiling = Math.max(targetBar.ceiling, Math.round(num * 1.12));
        resolvedValues.set(targetBar.slotKey, num);
      }
    }

    return {
      id: slot.slotKey,
      slotKey: slot.slotKey,
      label: slot.label,
      displayValue: formatMetricDisplay(num, slot.unit, slot.spaceBeforeUnit),
      subLabel: found?.sub || slot.defaultSubLabel,
      quant: {
        numericValue: num,
        unit: slot.unit,
        higherIsBetter: slot.higherIsBetter,
        spaceBeforeUnit: slot.spaceBeforeUnit,
        suffix: slot.suffix,
      },
      focus3d: slot.focus3d,
    };
  });

  // Require at least 1 real numeric signal from raw payload (prevents normalizing total garbage)
  if (extractedCount === 0 && !obj.specGroups && !obj.specs) {
    return null;
  }

  // 3) Build Fixed Spec Groups (guaranteed non-empty rows!)
  const specsObj =
    obj.specs && typeof obj.specs === "object" && !Array.isArray(obj.specs)
      ? (obj.specs as Record<string, unknown>)
      : {};
  const rawSpecRowsFlat: Array<{ key: string; label: string; value: string; sub?: string }> = [];
  if (Array.isArray(obj.specGroups)) {
    for (const g of obj.specGroups) {
      if (!g || typeof g !== "object") continue;
      const rows = Array.isArray((g as Record<string, unknown>).rows)
        ? ((g as Record<string, unknown>).rows as unknown[])
        : [];
      for (const r of rows) {
        if (!r || typeof r !== "object") continue;
        const ro = r as Record<string, unknown>;
        const val = cleanText(ro.value);
        if (!val) continue;
        rawSpecRowsFlat.push({
          key: cleanText(ro.key).toLowerCase(),
          label: cleanText(ro.label).toLowerCase(),
          value: val,
          sub: cleanText(ro.sub) || undefined,
        });
      }
    }
  }

  const findSpecRowValue = (rowDef: FixedSpecRowDef): { value: string; sub?: string } => {
    for (const k of [rowDef.key, ...rowDef.aliases]) {
      const direct = specsObj[k];
      if (typeof direct === "string" && cleanText(direct)) {
        return { value: cleanText(direct) };
      }
    }
    const exact = rawSpecRowsFlat.find((flat) => flat.key === rowDef.key.toLowerCase());
    if (exact) return { value: exact.value, sub: exact.sub };
    const keysLower = [rowDef.key, ...rowDef.aliases].map((a) => a.toLowerCase());
    for (const flat of rawSpecRowsFlat) {
      if (keysLower.some((k) => flat.key === k || flat.key.includes(k) || flat.label.includes(k))) {
        return { value: flat.value, sub: flat.sub };
      }
    }
    // Non-empty deterministic fallback from trims / hero metrics (ZERO blank cells!)
    if (rowDef.key === "processor") return { value: trims[0]?.label || `${brand} 공식 프로세서` };
    if (rowDef.key === "graphics") return { value: `${brand} 통합/전용 그래픽` };
    if (rowDef.key === "memory_storage") return { value: trims[0]?.label || "출고 옵션별 상이" };
    if (rowDef.key === "display_panel") {
      const nits = resolvedValues.get("brightness_nits");
      return { value: nits ? `최대 ${Math.round(nits)} nits 디스플레이` : `${categoryLabel} 공식 패널` };
    }
    if (rowDef.key === "charging_power") {
      const wh = resolvedValues.get("battery_wh");
      const mah = resolvedValues.get("battery_mah");
      if (wh) return { value: `${wh} Wh 내장 배터리 · USB-C PD 충전` };
      if (mah) return { value: `${Math.round(mah).toLocaleString("ko-KR")} mAh · 고속 충전 지원` };
      return { value: "제조사 공식 전원 · 충전 규격" };
    }
    return { value: "제조사 공식 출고 사양 기준" };
  };

  const specGroups: UniversalSpecGroup[] = tmpl.specGroups.map((gDef) => ({
    id: gDef.id,
    title: gDef.title,
    rows: gDef.rows.map((rDef): UniversalSpecRow => {
      const found = findSpecRowValue(rDef);
      return {
        key: rDef.key,
        label: rDef.label,
        value: found.value,
        sub: found.sub,
      };
    }),
  }));

  // 4) Checkpoints (strictly 3)
  const rawCps = Array.isArray(obj.checkPoints) ? obj.checkPoints : [];
  const checkPoints: InspectionPoint[] = rawCps
    .map((c, idx) => {
      if (!c || typeof c !== "object") return null;
      const co = c as Record<string, unknown>;
      const label = cleanText(co.label, `검수 항목 ${idx + 1}`);
      const value = cleanText(co.value);
      const detail = cleanText(co.detail);
      if (!value) return null;
      const toneRaw = cleanText(co.tone, "neutral");
      const tone: InspectionPoint["tone"] =
        toneRaw === "positive" || toneRaw === "caution" ? toneRaw : "neutral";
      return {
        id: slugifyTech(cleanText(co.id, `cp-${idx + 1}`)),
        label,
        value,
        detail: detail || `${label} 정상 작동 및 외관 손상 여부 확인`,
        tone,
      };
    })
    .filter((c): c is InspectionPoint => Boolean(c))
    .slice(0, 3);

  while (checkPoints.length < 3) {
    const idx = checkPoints.length;
    checkPoints.push({
      id: `cp-auto-${idx + 1}`,
      label: idx === 0 ? "외관 · 기능 검수" : idx === 1 ? "구성품 · 시리얼" : "단자 · 배터리 상태",
      value:
        idx === 0
          ? "핵심 하드웨어 정상 작동 확인"
          : idx === 1
          ? "정품 시리얼 · 보증 이력 확인"
          : "충전 단자 · 전원 안정성 점검",
      detail: "KREAM 리퍼비시 및 중고 거래 시 필수 확인 기준에 따라 실물 상태를 점검하세요.",
      tone: "neutral",
    });
  }

  // 5) Synchronized Pure 3D Coordinates (ZERO peers!)
  const getCoord = (slotKey: string, fallback: number): number =>
    resolvedValues.get(slotKey) ?? fallback;

  const primaryCoords: [number, number, number] = [
    getCoord(tmpl.primarySlotKeys[0], tmpl.primaryBounds[0][0]),
    getCoord(tmpl.primarySlotKeys[1], tmpl.primaryBounds[1][0]),
    getCoord(tmpl.primarySlotKeys[2], tmpl.primaryBounds[2][0]),
  ];

  const secondaryCoords: [number, number, number] | undefined =
    tmpl.secondaryAxes && tmpl.secondarySlotKeys && tmpl.secondaryBounds
      ? [
          getCoord(tmpl.secondarySlotKeys[0], tmpl.secondaryBounds[0][0]),
          getCoord(tmpl.secondarySlotKeys[1], tmpl.secondaryBounds[1][0]),
          getCoord(tmpl.secondarySlotKeys[2], tmpl.secondaryBounds[2][0]),
        ]
      : undefined;

  const space3d: UniversalSpace3D = {
    primaryModeLabel: tmpl.primaryModeLabel,
    primaryAxes: tmpl.primaryAxes,
    primaryCoords,
    primaryBounds: tmpl.primaryBounds,
    secondaryModeLabel: tmpl.secondaryModeLabel,
    secondaryAxes: tmpl.secondaryAxes,
    secondaryCoords,
    secondaryBounds: tmpl.secondaryBounds,
    peers: [], // V3.2: strictly ZERO unrequested peer dots
  };

  const sources = Array.isArray(obj.sources)
    ? Array.from(new Set(obj.sources.map((s) => cleanText(s)).filter(Boolean))).slice(0, 5)
    : [];
  if (sources.length === 0) sources.push("제조사 공식 제원", "공인 실측 DB");

  const schemaTag = typeof obj.schemaTag === "string" ? obj.schemaTag : undefined;
  const subModels = Array.isArray(obj.subModels)
    ? (obj.subModels as UniversalDeviceSpec["subModels"])
    : undefined;
  const defaultSelection =
    obj.defaultSelection && typeof obj.defaultSelection === "object"
      ? (obj.defaultSelection as UniversalDeviceSpec["defaultSelection"])
      : undefined;
  const chipBenchmarks =
    obj.chipBenchmarks && typeof obj.chipBenchmarks === "object"
      ? (obj.chipBenchmarks as UniversalDeviceSpec["chipBenchmarks"])
      : undefined;

  return {
    schemaVersion: 3,
    schemaTag,
    slug,
    canonicalName,
    shortName,
    brand,
    domain,
    slotFamily: family,
    categoryLabel,
    releaseYear,
    aliases,
    relatedModels,
    trims,
    subModels,
    defaultSelection,
    chipBenchmarks,
    heroMetrics,
    quantBars,
    specGroups,
    checkPoints,
    space3d,
    sources,
  };
}

export function resolveActiveUniversalView(
  spec: UniversalDeviceSpec,
  trimId?: string | null
): {
  trim: UniversalTrimOption;
  heroMetrics: UniversalHeroMetric[];
  quantBars: UniversalQuantBar[];
  specGroups: UniversalSpecGroup[];
  space3d: UniversalSpace3D;
} {
  const trim = (trimId ? spec.trims.find((t) => t.id === trimId) : undefined) ?? spec.trims[0];
  return {
    trim: trim ?? { id: "standard", label: "기본 구성" },
    heroMetrics: spec.heroMetrics,
    quantBars: spec.quantBars,
    specGroups: spec.specGroups,
    space3d: spec.space3d,
  };
}

export function inferMetricFocus3D(
  slotKeyOrLabel: string,
  unit: string,
  space3d: UniversalSpace3D
): MetricFocusRef {
  const low = `${slotKeyOrLabel} ${unit}`.toLowerCase();
  const checkAxes = (axes: [UniversalSpaceAxis, UniversalSpaceAxis, UniversalSpaceAxis], mode: "performance" | "mobility") => {
    for (let i = 0; i < 3; i++) {
      const a = axes[i];
      if (a.unit && unit && a.unit.toLowerCase() === unit.toLowerCase() && unit.toLowerCase() !== "pts") {
        return { mode, axisIndex: i as 0 | 1 | 2 };
      }
      if (a.label.toLowerCase().includes(slotKeyOrLabel.toLowerCase()) || low.includes(a.label.toLowerCase().split(" ")[0])) {
        return { mode, axisIndex: i as 0 | 1 | 2 };
      }
    }
    return null;
  };
  return (
    checkAxes(space3d.primaryAxes, "performance") ??
    (space3d.secondaryAxes ? checkAxes(space3d.secondaryAxes, "mobility") : null) ??
    { mode: "performance", axisIndex: 1, dynamicY: true }
  );
}

export function universalToLegacyShim(u: UniversalDeviceSpec): DeviceSpec {
  const legacyCat: DeviceCategory =
    u.domain === "mac" ||
    u.domain === "laptop" ||
    u.domain === "phone" ||
    u.domain === "tablet" ||
    u.domain === "umpc" ||
    u.domain === "gpu"
      ? u.domain
      : "laptop";

  const [x, y, z] = u.space3d.primaryCoords;
  return {
    slug: u.slug,
    canonicalName: u.canonicalName,
    shortName: u.shortName,
    brand: u.brand,
    category: legacyCat,
    releaseYear: u.releaseYear,
    aliases: u.aliases,
    trims: u.trims.map((t) => ({
      id: t.id,
      label: t.label,
      cpu: u.specGroups[0]?.rows[0]?.value ?? u.categoryLabel,
      gpu: u.specGroups[0]?.rows[1]?.value ?? u.brand,
      ramGb: 16,
      storageGb: null,
      benchmarks: {
        gb6Single: Math.max(1, Math.round(x)),
        cbR23MultiOrGb6Multi: Math.max(1, Math.round(y)),
        gpu3dMarkOrMetal: Math.max(1, Math.round(z)),
        multiMetricKind: "cb_r23_multi",
        gpuMetricKind: "gb6_gpu",
      },
    })),
    ramSpec: { standard: u.categoryLabel, slotType: "soldered_fixed", maxRamGb: 16 },
    display: { sizeInch: null, resolution: null, panelType: null, refreshHz: null, brightnessNits: null },
    battery: { capacityWhOrMah: null, unit: "Wh", chargingSpec: u.specGroups[2]?.rows[0]?.value ?? "제조사 공식 사양" },
    weightGrams: 1000,
    sources: u.sources,
  };
}

export function isUniversalCompatibleWithGuard(spec: UniversalDeviceSpec, guard: QueryGuardResult): boolean {
  if (guard.contradictory) return false;
  if (!isBrandCompatible(spec.brand, guard.expectedBrand)) return false;

  const corpus = `${spec.canonicalName} ${spec.shortName} ${spec.aliases.join(" ")} ${spec.trims.map((t) => t.label).join(" ")} ${spec.specGroups.flatMap((g) => g.rows.map((r) => r.value)).join(" ")}`.toLowerCase();

  if (guard.platformHint === "amd" && !/amd|ryzen/i.test(corpus)) return false;
  if (guard.platformHint === "intel" && !/intel|core/i.test(corpus)) return false;

  for (const tok of guard.genTokens) {
    if (/^m\d{1,2}$/.test(tok)) {
      if (!new RegExp(`(?:^|[^a-z0-9])${tok}(?=$|[^0-9])`, "i").test(corpus)) return false;
    } else if (tok.startsWith("iphone_")) {
      const num = tok.slice(7);
      if (!new RegExp(`\\biphone\\s*${num}(?=$|[^0-9])`, "i").test(corpus)) return false;
    } else if (tok.startsWith("rtx_")) {
      const num = tok.slice(4);
      if (!new RegExp(`\\brtx\\s*${num}(?=$|[^0-9])`, "i").test(corpus)) return false;
    }
  }
  return true;
}

export function buildUniversalKreamUrl(spec: UniversalDeviceSpec): string {
  const base = spec.canonicalName
    .replace(/^(?:Apple|Samsung|Lenovo|Sony|LG|ASUS|Dell|HP|Microsoft|Nintendo|NVIDIA\s+GeForce|AMD)\s+/i, "")
    .replace(/\s*\([^)]*20\d{2}[^)]*\)/g, "")
    .trim();
  return `https://kream.co.kr/search?keyword=${encodeURIComponent(base || spec.canonicalName)}`;
}

export function buildUniversalDanawaUrl(spec: UniversalDeviceSpec): string {
  const base = spec.canonicalName.replace(/\s*\([^)]*20\d{2}[^)]*\)/g, "").trim();
  return `https://search.danawa.com/dsearch.php?query=${encodeURIComponent(base || spec.canonicalName)}`;
}
