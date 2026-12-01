export type DataKind = "measured" | "claimed" | "fact";
export type RegionSku = "kr_official" | "cn_import" | "global";

export type CategoryKey =
  | "phone"
  | "tablet"
  | "laptop"
  | "desktop_pc"
  | "mini_pc"
  | "nas"
  | "headphone"
  | "earbuds"
  | "audio_interface"
  | "music_instrument"
  | "camera_digital"
  | "camera_film"
  | "action_cam"
  | "lens"
  | "monitor"
  | "keyboard"
  | "drone"
  | "umpc"
  | "wearable"
  | "generic";

export interface SpecItem {
  key: string;
  label: string;
  category: string;
  value: string | null; // null = 미계측/확인 불가
  rawNumber: number | null;
  unit: string | null;
  dataKind: DataKind;
  lifeTip: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
}

export interface SpecGroup {
  group: string;
  items: SpecItem[];
}

export interface PriceBand {
  label: "신품" | "직구" | "중고";
  text: string; // 예: "약 61.9만원 (소니스토어 출시가)"
  sourceName: string | null;
  sourceUrl: string | null;
}

export interface GenerationOption {
  label: string;
  query: string;
}

export interface SpecPin {
  rawQuery: string;
  baseQuery: string;
  ramGb?: number;
  storageGb?: number;
  cpuHint?: string;
  gpuHint?: string;
}

export type RamSlotType = "sodimm_upgradeable" | "soldered_fixed" | "dimm_upgradeable" | "unknown";

export interface DeviceOptionCatalog {
  cpuOptions?: string[];
  gpuOptions?: string[];
  ramOptionsGb?: number[];
  storageOptionsGb?: number[];
  ramSlotType?: RamSlotType;
  ramStandard?: string;
  maxRamGb?: number;
}

export interface DeviceSummary {
  name: string; // 정규화 모델명
  brand: string | null;
  category: CategoryKey;
  categoryLabel: string;
  releaseDate: string | null;
  priceBands: PriceBand[];
  oneLiner: string | null;
  aliases?: string[];
  generations?: GenerationOption[];
  specPin?: SpecPin;
  optionCatalog?: DeviceOptionCatalog;
}

export interface Checkpoint {
  title: string;
  detail: string;
  severity: "info" | "warn" | "critical";
  regions?: RegionSku[]; // 지정 시 해당 유통 기준에서만 노출
}

export type RivalRelation = "전작" | "상위기" | "경쟁기" | "대안폼팩터";

export interface SuggestedRival {
  name: string;
  relation: RivalRelation;
  reason: string;
}

export interface MarketLink {
  platform: string;
  kind: "new" | "resale" | "used" | "community" | "global";
  url: string;
}

export type ExistenceStatus =
  | "verified_released"
  | "unreleased_or_rumor"
  | "nonexistent_or_contradictory"
  | "ambiguous";

export interface UnresolvedSuggestion {
  name: string;
  label?: string;
  kind: "same_family" | "homonym_other_brand" | "closest";
  reason?: string;
}

export interface ResolutionInfo {
  status: ExistenceStatus;
  rawQuery: string;
  reason: string;
  violationCodes?: string[];
  officialEvidenceSummary?: string | null;
  suggestions: UnresolvedSuggestion[];
}

export interface DeviceProfile {
  device: DeviceSummary;
  specGroups: SpecGroup[];
  checkpoints: Checkpoint[];
  suggestedRivals: SuggestedRival[];
  resolution?: ResolutionInfo;
}

export type PipelineKind = "seed" | "gemini-grounded" | "gemini-openweb" | "openweb-parser" | "unresolved";

export interface AnalyzeMeta {
  cached: boolean;
  pipeline: PipelineKind[];
  model: string | null;
  generatedAt: string;
  notes: string[];
}

export interface ConstellationPeer {
  id: string;
  name: string;
  shortLabel: string;
  brand: string | null;
  category: CategoryKey;
  categoryLabel: string;
  releaseDate: string | null;
  chipset: string | null;
  priceText: string | null;
  priceKrw: number | null;
  metrics: Record<string, number>;
  metricDisplay: Record<string, string>;
}

export interface SingleResult extends DeviceProfile {
  mode: "single";
  regionSku: RegionSku;
  marketLinks: MarketLink[];
  peers?: ConstellationPeer[];
  meta: AnalyzeMeta;
}

export type Winner = "A" | "B" | "tie" | "context";

export interface ComparisonRow {
  key: string;
  group: string;
  label: string;
  valueA: string | null;
  valueB: string | null;
  rawNumberA?: number | null;
  rawNumberB?: number | null;
  unit?: string | null;
  deltaText: string | null;
  ratioText?: string | null;
  winner: Winner;
  dataKind: DataKind;
  lifeTip: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
}

export interface Verdict {
  summary: string;
  upgrades: string[];
  holdReasons: string[];
  localWarnings: string[];
}

export interface PowerTcoNote {
  assumptions: string[];
  monthlyKwhA: number;
  monthlyKwhB: number;
  monthlyCostDeltaKrw: number; // B - A (양수 = B가 더 비쌈)
  text: string;
  sourceName: string;
  sourceUrl: string;
}

export interface CompareResult {
  mode: "compare";
  regionSku: RegionSku;
  a: DeviceProfile;
  b: DeviceProfile;
  verdict: Verdict;
  comparisonRows: ComparisonRow[];
  powerTcoNote: PowerTcoNote | null;
  marketLinks: { a: MarketLink[]; b: MarketLink[] };
  peers?: ConstellationPeer[];
  meta: AnalyzeMeta;
}

export type AnalyzeResult = SingleResult | CompareResult;

export interface AnalyzeRequest {
  inputA: string;
  inputB?: string;
  regionSku?: RegionSku;
  purpose?: string;
  forceRefresh?: boolean;
}

export type VideoBucket = "review" | "issues" | "test" | "versus" | "testA" | "testB";

export interface VideoItem {
  videoId: string;
  title: string;
  channelName: string | null;
  publishedText: string | null;
  durationText: string | null;
  durationSec: number | null;
  viewCountText: string | null;
  thumbnailUrl: string;
  verified: boolean; // oEmbed 200 확인 여부
  resolver: "youtube-api" | "innertube" | "html" | "piped" | "invidious";
}

export interface VideoBucketResult {
  bucket: VideoBucket;
  label: string;
  query: string;
  videos: VideoItem[];
}

export interface VideosResponse {
  q: string;
  mode: "single" | "compare";
  lang: "ko" | "global";
  category: CategoryKey;
  buckets: VideoBucketResult[];
  cached: boolean;
}
