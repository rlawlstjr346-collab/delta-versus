// DELTA. 스펙 스키마 — 세대(variants) × 출고 CTO 부품(cpus · gpus · displays · rams · storages · batteries) 독립 선택 구조.

export type Category = "laptop" | "desktop" | "phone" | "tablet" | "camera" | "audio" | "wearable" | "console" | "other";

/** 표준 벤치마크 키 — 서로 다른 기기를 같은 잣대로 비교할 때 쓴다. 그 밖의 벤치는 name 그대로 비교한다. */
export type BenchKey = "gb6Single" | "gb6Multi" | "gb6Gpu" | "other";

export interface Benchmark {
  key: BenchKey;
  /** 기준명 (예: "Geekbench 6 Single-Core", "PassMark CPU Mark", "Cinebench R23 Multi") */
  name: string;
  value: number;
  /** 이 수치를 확인한 웹 문서 */
  url: string;
}

export interface CpuOption {
  id: string;
  name: string;
  /** 코어/스레드 등 한 줄 요약 (예: "4코어 8스레드 · 최대 3.4GHz") */
  detail?: string;
  benchmarks: Benchmark[];
}

export interface GpuOption {
  id: string;
  name: string;
  kind: "integrated" | "discrete";
  detail?: string;
  benchmarks: Benchmark[];
}

export interface DisplayOption {
  id: string;
  label: string;
  sizeInch?: number;
  resolution?: string;
  refreshHz?: number;
  brightnessNits?: number;
}

export interface CapacityOption {
  id: string;
  label: string;
  gb?: number;
}

export interface BatteryOption {
  id: string;
  label: string;
  wh?: number;
  mah?: number;
}

export interface SpecRow {
  label: string;
  value: string;
}

export interface SpecGroup {
  title: string;
  rows: SpecRow[];
}

/** 물리 지표 — 선택 부품에 따라 덮어쓰여진다 */
export type PhysKey =
  | "weightG"
  | "thicknessMm"
  | "batteryWh"
  | "batteryMah"
  | "displayInch"
  | "brightnessNits"
  | "refreshHz"
  | "sensorMp"
  | "burstFps"
  | "videoK"
  | "driverMm"
  | "batteryHours"
  | "ramGb"
  | "storageGb";

export type PhysMap = Partial<Record<PhysKey, number>>;

export interface Variant {
  id: string;
  /** 세대·서브모델·출시연식 탭 라벨 (예: "Gen 2 · 2024") */
  label: string;
  year?: number;
  cpus: CpuOption[];
  gpus: GpuOption[];
  displays: DisplayOption[];
  rams: CapacityOption[];
  storages: CapacityOption[];
  batteries: BatteryOption[];
  physical: PhysMap;
  specGroups: SpecGroup[];
}

export type SourceKind = "official" | "encyclopedia" | "wiki" | "benchmark" | "web";

export interface Source {
  title: string;
  url: string;
  kind?: SourceKind;
}

export interface DeviceSpec {
  query: string;
  name: string;
  brand: string;
  category: Category;
  /** 상위 시리즈 검색 시 계보명 (예: "ThinkPad X1", "Samsung Galaxy S25") */
  seriesName?: string;
  /** 상위 시리즈에 속한 원클릭 전환용 하위 상세 모델 목록 */
  siblingModels?: string[];
  variants: Variant[];
  sources: Source[];
  fetchedAt: number;
}

export type SpecResponse =
  | { found: true; spec: DeviceSpec; cached: boolean }
  | { found: false; message: string };

export const NOT_FOUND_MESSAGE = "검색 결과가 없습니다.";

/** 진행 단계 스트림 이벤트 */
export type StageEvent =
  | { type: "stage"; stage: number; label: string }
  | { type: "result"; data: SpecResponse }
  | { type: "error"; message: string };

export const STAGES = ["저장된 결과·계보 확인", "공식 사양서·하드웨어 백과 검색", "사양·옵션 구조화", "벤치마크 DB 결합·보강", "결과 저장"] as const;
