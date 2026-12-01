import type { CategoryKey, DataKind, DeviceProfile, SpecItem, Winner } from "../types";

export type MetricDirection = "higher" | "lower" | "context";

export interface ScaleMarker {
  label: string;
  value: number;
}

export interface BenchmarkBarItem {
  key: string;
  section: "compute" | "graphics" | "display" | "battery_thermal" | "physical" | "domain";
  sectionLabel: string;
  label: string;
  value: number;
  displayValue: string;
  unit: string;
  direction: MetricDirection;
  dataKind: DataKind;
  scaleMax: number;
  markers: ScaleMarker[];
  lifeTip: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
}

export interface CompareBarItem {
  key: string;
  section: BenchmarkBarItem["section"];
  sectionLabel: string;
  label: string;
  valueA: number | null;
  valueB: number | null;
  displayA: string;
  displayB: string;
  unit: string;
  direction: MetricDirection;
  winner: Winner;
  deltaBadge: string | null;
  ratioBadge: string | null;
  scaleMax: number;
  dataKind: DataKind;
  lifeTip: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
}

export interface SummaryTile {
  label: string;
  value: string;
  sub?: string;
}

interface MetricConfig {
  section: BenchmarkBarItem["section"];
  sectionLabel: string;
  label: string;
  unit: string;
  direction: MetricDirection;
  priority: number;
  getScale: (cat: CategoryKey, observedMax: number) => { scaleMax: number; markers: ScaleMarker[] };
}

function makeScale(scaleMax: number, markers: ScaleMarker[], observedMax: number): { scaleMax: number; markers: ScaleMarker[] } {
  const effectiveMax = Math.max(scaleMax, Math.ceil((observedMax * 1.12) / 10) * 10);
  return { scaleMax: effectiveMax, markers };
}

export const METRIC_REGISTRY: Record<string, MetricConfig> = {
  cinebench_r23_single: {
    section: "compute",
    sectionLabel: "CPU · 연산 벤치마크",
    label: "Cinebench R23 싱글코어",
    unit: "pts",
    direction: "higher",
    priority: 10,
    getScale: (_cat, max) =>
      makeScale(2500, [
        { label: "입문", value: 1100 },
        { label: "현역", value: 1600 },
        { label: "플래그십", value: 2150 },
      ], max),
  },
  cinebench_r23_multi: {
    section: "compute",
    sectionLabel: "CPU · 연산 벤치마크",
    label: "Cinebench R23 멀티코어",
    unit: "pts",
    direction: "higher",
    priority: 11,
    getScale: (cat, max) =>
      cat === "desktop_pc"
        ? makeScale(44000, [
            { label: "보급", value: 12000 },
            { label: "중급", value: 20000 },
            { label: "최상위", value: 38000 },
          ], max)
        : makeScale(26000, [
            { label: "입문", value: 7500 },
            { label: "현역", value: 13500 },
            { label: "플래그십", value: 22000 },
          ], max),
  },
  cinebench_2024_single: {
    section: "compute",
    sectionLabel: "CPU · 연산 벤치마크",
    label: "Cinebench 2024 싱글코어",
    unit: "pts",
    direction: "higher",
    priority: 12,
    getScale: (_cat, max) =>
      makeScale(190, [
        { label: "입문", value: 85 },
        { label: "현역", value: 120 },
        { label: "플래그십", value: 170 },
      ], max),
  },
  cinebench_2024_multi: {
    section: "compute",
    sectionLabel: "CPU · 연산 벤치마크",
    label: "Cinebench 2024 멀티코어",
    unit: "pts",
    direction: "higher",
    priority: 13,
    getScale: (cat, max) =>
      cat === "desktop_pc"
        ? makeScale(2500, [
            { label: "보급", value: 700 },
            { label: "중급", value: 1300 },
            { label: "최상위", value: 2200 },
          ], max)
        : makeScale(2100, [
            { label: "입문", value: 450 },
            { label: "현역", value: 950 },
            { label: "플래그십", value: 1700 },
          ], max),
  },
  geekbench6_single: {
    section: "compute",
    sectionLabel: "CPU · 연산 벤치마크",
    label: "Geekbench 6 싱글코어",
    unit: "pts",
    direction: "higher",
    priority: 14,
    getScale: (cat, max) =>
      cat === "phone" || cat === "tablet"
        ? makeScale(3800, [
            { label: "보급", value: 1200 },
            { label: "중급", value: 2100 },
            { label: "플래그십", value: 3300 },
          ], max)
        : makeScale(4100, [
            { label: "입문", value: 1800 },
            { label: "현역", value: 2650 },
            { label: "플래그십", value: 3750 },
          ], max),
  },
  geekbench6_multi: {
    section: "compute",
    sectionLabel: "CPU · 연산 벤치마크",
    label: "Geekbench 6 멀티코어",
    unit: "pts",
    direction: "higher",
    priority: 15,
    getScale: (cat, max) =>
      cat === "phone" || cat === "tablet"
        ? makeScale(15000, [
            { label: "보급", value: 3500 },
            { label: "중급", value: 6500 },
            { label: "플래그십", value: 10000 },
          ], max)
        : makeScale(26000, [
            { label: "입문", value: 8000 },
            { label: "현역", value: 14000 },
            { label: "플래그십", value: 22000 },
          ], max),
  },
  geekbench6_gpu: {
    section: "graphics",
    sectionLabel: "GPU · 그래픽 & 유지율",
    label: "Geekbench 6 GPU Compute",
    unit: "pts",
    direction: "higher",
    priority: 20,
    getScale: (cat, max) =>
      cat === "desktop_pc"
        ? makeScale(380000, [
            { label: "보급(4060)", value: 102000 },
            { label: "상급(4070Ti)", value: 204000 },
            { label: "최상위", value: 320000 },
          ], max)
        : cat === "phone" || cat === "tablet"
        ? makeScale(58000, [
            { label: "보급", value: 5000 },
            { label: "상급", value: 16000 },
            { label: "M4급", value: 54000 },
          ], max)
        : makeScale(190000, [
            { label: "내장(M1)", value: 32500 },
            { label: "M4급", value: 55000 },
            { label: "프로/맥스", value: 140000 },
          ], max),
  },
  threemark_timespy: {
    section: "graphics",
    sectionLabel: "GPU · 그래픽 & 유지율",
    label: "3DMark Time Spy Graphics",
    unit: "pts",
    direction: "higher",
    priority: 21,
    getScale: (cat, max) =>
      cat === "desktop_pc"
        ? makeScale(49000, [
            { label: "FHD(4060)", value: 10600 },
            { label: "QHD(4070Ti)", value: 22700 },
            { label: "4K(4090)", value: 36300 },
          ], max)
        : makeScale(12000, [
            { label: "내장", value: 2000 },
            { label: "UMPC/울트라북", value: 4000 },
            { label: "외장급", value: 10000 },
          ], max),
  },
  threemark_wle: {
    section: "graphics",
    sectionLabel: "GPU · 그래픽 & 유지율",
    label: "3DMark Wild Life Extreme",
    unit: "pts",
    direction: "higher",
    priority: 22,
    getScale: (cat, max) =>
      cat === "phone" || cat === "tablet"
        ? makeScale(12000, [
            { label: "보급", value: 1500 },
            { label: "중상급", value: 3800 },
            { label: "플래그십", value: 6400 },
          ], max)
        : makeScale(38000, [
            { label: "입문(M1)", value: 5300 },
            { label: "M4급", value: 10900 },
            { label: "Max급", value: 30000 },
          ], max),
  },
  stability_pct: {
    section: "graphics",
    sectionLabel: "GPU · 그래픽 & 유지율",
    label: "20분 연속 부하 유지율",
    unit: "%",
    direction: "higher",
    priority: 23,
    getScale: () => ({
      scaleMax: 100,
      markers: [
        { label: "쓰로틀링 주의", value: 65 },
        { label: "양호", value: 80 },
        { label: "우수", value: 92 },
      ],
    }),
  },
  mem_bandwidth_gbs: {
    section: "compute",
    sectionLabel: "CPU · 연산 벤치마크",
    label: "메모리 대역폭",
    unit: "GB/s",
    direction: "higher",
    priority: 18,
    getScale: (_cat, max) =>
      makeScale(600, [
        { label: "보급", value: 68 },
        { label: "중급", value: 150 },
        { label: "워크스테이션", value: 400 },
      ], max),
  },
  vram_gb: {
    section: "graphics",
    sectionLabel: "GPU · 그래픽 & 유지율",
    label: "그래픽 메모리 (VRAM)",
    unit: "GB",
    direction: "higher",
    priority: 24,
    getScale: (_cat, max) =>
      makeScale(32, [
        { label: "FHD(8GB)", value: 8 },
        { label: "QHD(12~16GB)", value: 16 },
        { label: "4K/AI(24GB+)", value: 24 },
      ], max),
  },
  brightness_nits: {
    section: "display",
    sectionLabel: "디스플레이 · 광학 실측",
    label: "화면 실측 밝기 (APL 100%)",
    unit: "nits",
    direction: "higher",
    priority: 30,
    getScale: (cat, max) =>
      cat === "phone"
        ? makeScale(2000, [
            { label: "실내", value: 500 },
            { label: "야외 양호", value: 1000 },
            { label: "최상위 HBM", value: 1600 },
          ], max)
        : makeScale(1000, [
            { label: "실내 기준", value: 350 },
            { label: "야외 마지노", value: 500 },
            { label: "HDR/탠덤", value: 850 },
          ], max),
  },
  refresh_hz: {
    section: "display",
    sectionLabel: "디스플레이 · 광학 실측",
    label: "화면 주사율",
    unit: "Hz",
    direction: "higher",
    priority: 31,
    getScale: (_cat, max) =>
      makeScale(165, [
        { label: "표준", value: 60 },
        { label: "부드러움", value: 120 },
        { label: "게이밍", value: 144 },
      ], max),
  },
  display_delta_e: {
    section: "display",
    sectionLabel: "디스플레이 · 광학 실측",
    label: "색정확도 ΔE (낮을수록 정확)",
    unit: "ΔE",
    direction: "lower",
    priority: 32,
    getScale: (_cat, max) =>
      makeScale(5, [
        { label: "전문가", value: 1.5 },
        { label: "우수", value: 2.5 },
        { label: "보통", value: 4.0 },
      ], max),
  },
  display_pwm_hz: {
    section: "display",
    sectionLabel: "디스플레이 · 광학 실측",
    label: "PWM 깜빡임 주파수",
    unit: "Hz",
    direction: "higher",
    priority: 33,
    getScale: (_cat, max) =>
      makeScale(2400, [
        { label: "주의", value: 240 },
        { label: "안전권", value: 600 },
        { label: "고주파/프리", value: 1920 },
      ], max),
  },
  battery_hours: {
    section: "battery_thermal",
    sectionLabel: "배터리 · 전력 · 휴대성",
    label: "표준 실사용 배터리",
    unit: "시간",
    direction: "higher",
    priority: 40,
    getScale: (cat, max) =>
      cat === "headphone"
        ? makeScale(60, [
            { label: "보통", value: 20 },
            { label: "우수", value: 30 },
            { label: "초장시간", value: 50 },
          ], max)
        : makeScale(22, [
            { label: "반나절", value: 8 },
            { label: "하루 종일", value: 14 },
            { label: "최상위", value: 18 },
          ], max),
  },
  battery_wh: {
    section: "battery_thermal",
    sectionLabel: "배터리 · 전력 · 휴대성",
    label: "배터리 용량 (Wh)",
    unit: "Wh",
    direction: "higher",
    priority: 41,
    getScale: (_cat, max) =>
      makeScale(100, [
        { label: "경량", value: 50 },
        { label: "표준", value: 75 },
        { label: "대용량(기내 상한)", value: 99 },
      ], max),
  },
  battery_mah: {
    section: "battery_thermal",
    sectionLabel: "배터리 · 전력 · 휴대성",
    label: "배터리 용량",
    unit: "mAh",
    direction: "higher",
    priority: 41,
    getScale: (cat, max) =>
      cat === "tablet"
        ? makeScale(12000, [
            { label: "소형", value: 5500 },
            { label: "중형", value: 8400 },
            { label: "대화면", value: 10500 },
          ], max)
        : makeScale(6000, [
            { label: "소형", value: 3500 },
            { label: "표준", value: 4600 },
            { label: "대용량", value: 5500 },
          ], max),
  },
  charging_w: {
    section: "battery_thermal",
    sectionLabel: "배터리 · 전력 · 휴대성",
    label: "최대 충전 출력",
    unit: "W",
    direction: "higher",
    priority: 42,
    getScale: (_cat, max) =>
      makeScale(120, [
        { label: "기본", value: 25 },
        { label: "고속", value: 45 },
        { label: "초고속", value: 100 },
      ], max),
  },
  power_idle_w: {
    section: "battery_thermal",
    sectionLabel: "배터리 · 전력 · 휴대성",
    label: "벽전력 (유휴 / 낮을수록 절전)",
    unit: "W",
    direction: "lower",
    priority: 43,
    getScale: (_cat, max) =>
      makeScale(80, [
        { label: "초절전", value: 12 },
        { label: "보통", value: 35 },
        { label: "고전력", value: 60 },
      ], max),
  },
  power_load_w: {
    section: "battery_thermal",
    sectionLabel: "배터리 · 전력 · 휴대성",
    label: "벽전력 (풀로드 / 낮을수록 절전)",
    unit: "W",
    direction: "lower",
    priority: 44,
    getScale: (_cat, max) =>
      makeScale(450, [
        { label: "저전력", value: 65 },
        { label: "워크스테이션", value: 150 },
        { label: "게이밍 본체", value: 350 },
      ], max),
  },
  noise_dba: {
    section: "battery_thermal",
    sectionLabel: "배터리 · 전력 · 휴대성",
    label: "최대 부하 팬 소음 (낮을수록 정숙)",
    unit: "dBA",
    direction: "lower",
    priority: 45,
    getScale: () => ({
      scaleMax: 55,
      markers: [
        { label: "무소음", value: 0 },
        { label: "정숙", value: 32 },
        { label: "체감 소음", value: 44 },
      ],
    }),
  },
  weight_g: {
    section: "physical",
    sectionLabel: "물리 규격 · 휴대성",
    label: "무게 (낮을수록 경량)",
    unit: "g",
    direction: "lower",
    priority: 50,
    getScale: (cat, max) => {
      if (cat === "phone") {
        return makeScale(260, [
          { label: "초경량", value: 165 },
          { label: "표준", value: 195 },
          { label: "울트라급", value: 230 },
        ], max);
      }
      if (cat === "headphone") {
        return makeScale(420, [
          { label: "경량", value: 240 },
          { label: "표준", value: 290 },
          { label: "묵직함", value: 380 },
        ], max);
      }
      if (cat === "tablet") {
        return makeScale(800, [
          { label: "한손(미니)", value: 310 },
          { label: "11인치급", value: 470 },
          { label: "대화면", value: 650 },
        ], max);
      }
      if (cat === "laptop") {
        return makeScale(2400, [
          { label: "초경량", value: 1050 },
          { label: "에어급", value: 1290 },
          { label: "프로/고성능", value: 1800 },
        ], max);
      }
      if (cat === "camera_digital" || cat === "camera_film" || cat === "action_cam") {
        return makeScale(800, [
          { label: "포켓", value: 260 },
          { label: "컴팩트", value: 450 },
          { label: "풀프레임", value: 650 },
        ], max);
      }
      if (cat === "music_instrument") {
        return makeScale(4500, [
          { label: "초경량", value: 1100 },
          { label: "휴대형", value: 2500 },
          { label: "워크스테이션", value: 3800 },
        ], max);
      }
      return makeScale(Math.max(1200, max * 1.15), [
        { label: "경량", value: Math.round(max * 0.4) },
        { label: "표준", value: Math.round(max * 0.75) },
      ], max);
    },
  },
  // Domain-specific physical/hardware metrics
  ram_gb: {
    section: "domain",
    sectionLabel: "메모리 · 도메인 핵심 계측",
    label: "기본 메모리 (RAM)",
    unit: "GB",
    direction: "higher",
    priority: 60,
    getScale: (cat, max) =>
      cat === "music_instrument"
        ? makeScale(16, [
            { label: "구형", value: 2 },
            { label: "스탠드얼론 상급", value: 8 },
          ], max)
        : makeScale(64, [
            { label: "기본", value: 8 },
            { label: "현역 권장", value: 16 },
            { label: "전문 작업", value: 36 },
          ], max),
  },
  storage_gb: {
    section: "domain",
    sectionLabel: "메모리 · 도메인 핵심 계측",
    label: "내장 저장공간",
    unit: "GB",
    direction: "higher",
    priority: 61,
    getScale: (cat, max) =>
      cat === "music_instrument"
        ? makeScale(256, [
            { label: "기본", value: 16 },
            { label: "넉넉함", value: 128 },
          ], max)
        : makeScale(1024, [
            { label: "최소", value: 128 },
            { label: "표준", value: 256 },
            { label: "여유", value: 512 },
          ], max),
  },
  mic_count: {
    section: "domain",
    sectionLabel: "음향 · 계측 지표",
    label: "마이크 어레이 개수",
    unit: "개",
    direction: "higher",
    priority: 62,
    getScale: (_cat, max) =>
      makeScale(14, [
        { label: "기본", value: 4 },
        { label: "상급", value: 8 },
        { label: "플래그십", value: 12 },
      ], max),
  },
  driver_mm: {
    section: "domain",
    sectionLabel: "음향 · 계측 지표",
    label: "드라이버 구경",
    unit: "mm",
    direction: "context",
    priority: 63,
    getScale: (_cat, max) =>
      makeScale(55, [
        { label: "30mm", value: 30 },
        { label: "40mm", value: 40 },
        { label: "50mm", value: 50 },
      ], max),
  },
  impedance_ohm: {
    section: "domain",
    sectionLabel: "음향 · 계측 지표",
    label: "임피던스 (저항)",
    unit: "Ω",
    direction: "context",
    priority: 64,
    getScale: (_cat, max) =>
      makeScale(350, [
        { label: "직결용", value: 32 },
        { label: "모니터", value: 80 },
        { label: "거치형 앰프", value: 300 },
      ], max),
  },
  sensor_area_mm2: {
    section: "domain",
    sectionLabel: "광학 · 카메라 계측",
    label: "이미지 센서 면적",
    unit: "mm²",
    direction: "higher",
    priority: 65,
    getScale: (_cat, max) =>
      makeScale(900, [
        { label: "1인치", value: 116 },
        { label: "APS-C", value: 370 },
        { label: "풀프레임", value: 864 },
      ], max),
  },
  sensor_mp: {
    section: "domain",
    sectionLabel: "광학 · 카메라 계측",
    label: "유효 화소수",
    unit: "MP",
    direction: "higher",
    priority: 66,
    getScale: (_cat, max) =>
      makeScale(65, [
        { label: "표준", value: 24 },
        { label: "고화소", value: 40 },
        { label: "초고화소", value: 60 },
      ], max),
  },
  aperture_f: {
    section: "domain",
    sectionLabel: "광학 · 카메라 계측",
    label: "최대 개방 조리개 (낮을수록 밝음)",
    unit: "f/",
    direction: "lower",
    priority: 67,
    getScale: (_cat, max) =>
      makeScale(4.5, [
        { label: "초광량", value: 1.4 },
        { label: "밝음", value: 2.0 },
        { label: "표준", value: 2.8 },
      ], max),
  },
  burst_fps: {
    section: "domain",
    sectionLabel: "광학 · 카메라 계측",
    label: "최대 연사 속도",
    unit: "fps",
    direction: "higher",
    priority: 68,
    getScale: (_cat, max) =>
      makeScale(30, [
        { label: "스냅", value: 5 },
        { label: "표준", value: 10 },
        { label: "고속", value: 20 },
      ], max),
  },
  battery_shots: {
    section: "domain",
    sectionLabel: "광학 · 카메라 계측",
    label: "배터리 촬영 매수 (CIPA)",
    unit: "매",
    direction: "higher",
    priority: 69,
    getScale: (_cat, max) =>
      makeScale(650, [
        { label: "컴팩트", value: 220 },
        { label: "표준", value: 400 },
        { label: "장시간", value: 550 },
      ], max),
  },
  audio_io: {
    section: "domain",
    sectionLabel: "악기 · 오디오 I/O 계측",
    label: "오디오 입출력 채널",
    unit: "ch",
    direction: "higher",
    priority: 70,
    getScale: (_cat, max) =>
      makeScale(28, [
        { label: "2~4ch", value: 4 },
        { label: "8ch", value: 8 },
        { label: "멀티트랙", value: 24 },
      ], max),
  },
  step_sequencer: {
    section: "domain",
    sectionLabel: "악기 · 오디오 I/O 계측",
    label: "전용 물리 스텝 버튼",
    unit: "steps",
    direction: "higher",
    priority: 71,
    getScale: (_cat, max) =>
      makeScale(16, [
        { label: "없음", value: 0 },
        { label: "16스텝", value: 16 },
      ], max),
  },
};

export function formatMetricValue(val: number, unit: string): string {
  if (unit === "f/") return `f/${val}`;
  if (unit === "g" && val >= 1000) {
    return `${(val / 1000).toFixed(2).replace(/\.?0+$/, "")}kg (${Math.round(val).toLocaleString("ko-KR")}g)`;
  }
  const numStr =
    Math.abs(val) >= 1000
      ? Math.round(val).toLocaleString("ko-KR")
      : Number.isInteger(val)
      ? String(val)
      : val.toFixed(1).replace(/\.0$/, "");
  if (unit === "%" || unit === "W" || unit === "Wh" || unit === "g" || unit === "Hz" || unit === "GB" || unit === "mAh" || unit === "Ω" || unit === "mm") {
    return unit === "Wh" ? `${numStr} Wh` : `${numStr}${unit}`;
  }
  return `${numStr} ${unit}`.trim();
}

function flattenNumericItems(profile: DeviceProfile): Map<string, SpecItem> {
  const map = new Map<string, SpecItem>();
  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (item.rawNumber !== null && Number.isFinite(item.rawNumber) && !map.has(item.key)) {
        map.set(item.key, item);
      }
    }
  }
  return map;
}

export function extractBenchmarkMetrics(profile: DeviceProfile): BenchmarkBarItem[] {
  const map = flattenNumericItems(profile);
  const cat = profile.device.category;
  const items: Array<BenchmarkBarItem & { priority: number }> = [];

  for (const [key, item] of map.entries()) {
    const cfg = METRIC_REGISTRY[key];
    if (!cfg || item.rawNumber === null) continue;
    const unit = item.unit || cfg.unit;
    const { scaleMax, markers } = cfg.getScale(cat, item.rawNumber);
    items.push({
      key,
      section: cfg.section,
      sectionLabel: cfg.sectionLabel,
      label: item.label || cfg.label,
      value: item.rawNumber,
      displayValue: formatMetricValue(item.rawNumber, unit),
      unit,
      direction: cfg.direction,
      dataKind: item.dataKind,
      scaleMax,
      markers,
      lifeTip: item.lifeTip,
      sourceName: item.sourceName,
      sourceUrl: item.sourceUrl,
      priority: cfg.priority,
    });
  }

  return items.sort((a, b) => a.priority - b.priority);
}

export function extractCompareBarMetrics(a: DeviceProfile, b: DeviceProfile): CompareBarItem[] {
  const mapA = flattenNumericItems(a);
  const mapB = flattenNumericItems(b);
  const allKeys = new Set<string>([...mapA.keys(), ...mapB.keys()]);
  const cat = b.device.category;
  const out: Array<CompareBarItem & { priority: number; hasBoth: number }> = [];

  for (const key of allKeys) {
    const cfg = METRIC_REGISTRY[key];
    if (!cfg) continue;
    const itemA = mapA.get(key) ?? null;
    const itemB = mapB.get(key) ?? null;
    const valA = itemA?.rawNumber ?? null;
    const valB = itemB?.rawNumber ?? null;
    if (valA === null && valB === null) continue;

    const unit = itemB?.unit || itemA?.unit || cfg.unit;
    const observedMax = Math.max(valA ?? 0, valB ?? 0);
    const { scaleMax } = cfg.getScale(cat, observedMax);

    let winner: Winner = "context";
    let deltaBadge: string | null = null;
    let ratioBadge: string | null = null;

    if (valA !== null && valB !== null) {
      const diff = valB - valA;
      if (Math.abs(diff) < 1e-6) {
        winner = "tie";
        deltaBadge = "동일 (0%)";
      } else {
        const sign = diff > 0 ? "+" : "";
        const pct = valA !== 0 ? Math.round((diff / Math.abs(valA)) * 100) : null;
        if (pct !== null) {
          deltaBadge =
            Math.abs(pct) >= 1
              ? `${pct > 0 ? "+" : ""}${pct}%`
              : `${sign}${Number.isInteger(diff) ? diff : diff.toFixed(1)}${unit}`;
        }
        // For physical units like g, nits, W, hours, show absolute diff clearly and avoid impossible < -100%
        if (key === "weight_g" && valA > 0 && valB > 0) {
          const absDiff = Math.abs(diff);
          const diffStr =
            absDiff >= 1000
              ? `${sign}${(diff / 1000).toFixed(2).replace(/\.?0+$/, "")}kg`
              : `${sign}${Math.round(diff).toLocaleString("ko-KR")}g`;
          if (diff < 0) {
            const lighterPct = Math.min(99, Math.round((absDiff / valA) * 100));
            const factor = valA / valB;
            deltaBadge =
              factor >= 1.35
                ? `${diffStr} (${factor.toFixed(1).replace(/\.0$/, "")}× 경량)`
                : `${diffStr} (-${lighterPct}%)`;
          } else {
            const factor = valB / valA;
            const heavierPct = Math.round((absDiff / valA) * 100);
            deltaBadge =
              factor >= 1.5
                ? `${diffStr} (${factor.toFixed(2).replace(/\.?0+$/, "")}× 무거움)`
                : `${diffStr} (+${heavierPct}%)`;
          }
        } else if (["brightness_nits", "battery_hours", "charging_w", "power_idle_w", "power_load_w", "noise_dba", "ram_gb", "mic_count"].includes(key)) {
          const absUnit = unit.length <= 2 ? unit : ` ${unit}`;
          const diffStr =
            Math.abs(diff) >= 1000
              ? `${sign}${Math.round(diff).toLocaleString("ko-KR")}${absUnit}`
              : `${sign}${Number.isInteger(diff) ? diff : diff.toFixed(1)}${absUnit}`;
          const safePct = pct !== null && valA > 0 && valB >= 0 && pct < -99 ? -99 : pct;
          deltaBadge = safePct !== null && Math.abs(safePct) >= 5 ? `${diffStr} (${safePct > 0 ? "+" : ""}${safePct}%)` : diffStr;
        }
        if (valA > 0 && valB > 0 && cfg.direction === "higher") {
          const ratio = valB / valA;
          if (ratio >= 1.15 || ratio <= 0.87) {
            ratioBadge = `${ratio.toFixed(2)}×`;
          }
        }
        if (cfg.direction === "higher") {
          winner = diff > 0 ? "B" : "A";
        } else if (cfg.direction === "lower") {
          winner = diff < 0 ? "B" : "A";
        }
      }
    }

    const dataKind: DataKind =
      itemA?.dataKind === "measured" || itemB?.dataKind === "measured"
        ? "measured"
        : itemA?.dataKind === "claimed" || itemB?.dataKind === "claimed"
        ? "claimed"
        : "fact";

    out.push({
      key,
      section: cfg.section,
      sectionLabel: cfg.sectionLabel,
      label: itemB?.label || itemA?.label || cfg.label,
      valueA: valA,
      valueB: valB,
      displayA: valA !== null ? formatMetricValue(valA, unit) : "미계측",
      displayB: valB !== null ? formatMetricValue(valB, unit) : "미계측",
      unit,
      direction: cfg.direction,
      winner,
      deltaBadge,
      ratioBadge,
      scaleMax,
      dataKind,
      lifeTip: itemB?.lifeTip ?? itemA?.lifeTip ?? null,
      sourceName: itemB?.sourceName ?? itemA?.sourceName ?? null,
      sourceUrl: itemB?.sourceUrl ?? itemA?.sourceUrl ?? null,
      priority: cfg.priority,
      hasBoth: valA !== null && valB !== null ? 0 : 1,
    });
  }

  return out.sort((x, y) => x.hasBoth - y.hasBoth || x.priority - y.priority);
}

/** Extracts 4~6 compact top summary tiles tailored to the device's specs. */
export function extractSummaryTiles(profile: DeviceProfile): SummaryTile[] {
  const byKey = new Map<string, SpecItem>();
  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (item.value !== null && !byKey.has(item.key)) {
        byKey.set(item.key, item);
      }
    }
  }

  const pick = (keys: string[], label: string): SummaryTile | null => {
    for (const k of keys) {
      const it = byKey.get(k);
      if (it && it.value) {
        return { label, value: it.value.length > 36 ? `${it.value.slice(0, 35)}…` : it.value };
      }
    }
    return null;
  };

  const tiles: SummaryTile[] = [];
  const cat = profile.device.category;

  if (cat === "headphone" || cat === "earbuds") {
    const candidates = [
      pick(["chipset", "driver_mm"], "칩셋 · 드라이버"),
      pick(["anc_isolation", "mic_count"], "ANC · 마이크"),
      pick(["battery_hours"], "배터리 (ANC)"),
      pick(["weight_g"], "무게"),
      pick(["codecs", "impedance_ohm"], "코덱 · 임피던스"),
    ];
    for (const t of candidates) if (t) tiles.push(t);
  } else if (cat === "camera_digital" || cat === "camera_film" || cat === "action_cam") {
    const candidates = [
      pick(["sensor", "sensor_area_mm2", "sensor_mp"], "센서 · 화소"),
      pick(["lens", "aperture_f"], "렌즈 · 조리개"),
      pick(["shutter_speed", "burst_fps"], "셔터 · 연사"),
      pick(["battery_shots", "battery_hours", "battery_type"], "배터리"),
      pick(["weight_g"], "바디 무게"),
    ];
    for (const t of candidates) if (t) tiles.push(t);
  } else if (cat === "music_instrument") {
    const candidates = [
      pick(["chipset"], "프로세서"),
      pick(["ram_gb"], "RAM"),
      pick(["storage_gb"], "저장공간"),
      pick(["pad_tech", "step_sequencer"], "패드 · 시퀀서"),
      pick(["battery_hours"], "배터리"),
      pick(["weight_g"], "무게"),
    ];
    for (const t of candidates) if (t) tiles.push(t);
  } else {
    const candidates = [
      pick(["chipset"], "칩셋 / CPU"),
      pick(["ram_gb", "mem_bandwidth_gbs"], "메모리"),
      pick(["geekbench6_multi", "cinebench_r23_multi"], "멀티 벤치마크"),
      pick(["display_size", "brightness_nits"], "디스플레이"),
      pick(["battery_hours", "battery_wh", "battery_mah", "power_load_w"], "배터리 · 전력"),
      pick(["weight_g"], "무게"),
    ];
    for (const t of candidates) if (t) tiles.push(t);
  }

  return tiles.slice(0, 6);
}
