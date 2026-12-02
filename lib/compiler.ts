import {
  sanitizeInstalledRamGb,
  validateHardwareSanity,
  type LiveGeekbenchCompute,
  type LiveGeekbenchCpu,
} from "./geekbench";
import type {
  InspectionPoint,
  TechDomain,
  UniversalDeviceSpec,
  UniversalHeroMetric,
  UniversalQuantBar,
  UniversalSpace3D,
  UniversalSpecGroup,
  UniversalTrimOption,
} from "./types";
import { DOMAIN_LABELS } from "./types";
import { DOMAIN_SLOT_TEMPLATES, getSlotFamilyForDomain, slugifyTech, type DomainSlotFamily } from "./universal";

export interface RawTrimFact {
  id: string;
  label: string;
  cpuName: string;
  cpuCores?: number | null;
  gpuName: string;
  vramGb?: number | null;
  installedRamGb?: number | null;
  storageGb?: number | null;
}

/**
 * Atomic hardware facts extracted from Grounded LLM / official sources.
 * Strictly primitive numbers, booleans, and short hardware identifiers —
 * ZERO free-form prose for specGroups titles or marketing checkPoints!
 */
export interface RawHardwareFacts {
  slug?: string;
  canonicalName: string;
  shortName?: string;
  brand: string;
  domain: TechDomain;
  categoryLabel?: string;
  releaseYear?: number;
  aliases?: string[];
  relatedModels?: string[];
  trims?: RawTrimFact[];

  // Computing / Mobile / Console silicon & memory facts
  cpuName?: string;
  cpuCores?: number | null;
  gpuName?: string;
  vramGb?: number | null;
  installedRamGb?: number | null;
  storageGb?: number | null;
  ramStandard?: string;
  ramExpandable?: boolean;
  ramSlotsCount?: number;
  maxRamGb?: number | null;

  // Benchmarks (Geekbench 6 unified scale ONLY!)
  gb6Single?: number | null;
  gb6Multi?: number | null;
  gb6Compute?: number | null;

  // Display / Physical / Battery facts
  screenInch?: number | null;
  resolution?: string;
  panelType?: "IPS" | "OLED" | "Mini-LED" | "TN" | "VA" | "LCD" | string;
  refreshHz?: number | null;
  colorGamut?: string;
  brightnessNits?: number | null;
  batteryWh?: number | null;
  batteryMah?: number | null;
  chargerSpec?: string;
  ports?: string[];
  weightKg?: number | null;
  weightG?: number | null;
  tdpW?: number | null;

  // Non-PC domain atomic facts (camera, audio, monitor, wearable, gpu, cpu)
  sensorMp?: number | null;
  sensorType?: string;
  burstFps?: number | null;
  ibisStops?: number | null;
  cipaShots?: number | null;
  videoSpec?: string;
  afSpec?: string;
  batteryHours?: number | null;
  driverMm?: number | null;
  btVersion?: number | null;
  ancDb?: number | null;
  audioCodecs?: string;
  responseMs?: number | null;
  ppiDensity?: number | null;
  waterM?: number | null;
  caseMm?: number | null;
  bandwidthGbps?: number | null;
  boostGhz?: number | null;
  l3CacheMb?: number | null;
  socketSpec?: string;

  sources?: string[];
}

export interface CompileOptions {
  liveCpu?: LiveGeekbenchCpu | null;
  liveCompute?: LiveGeekbenchCompute | null;
}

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

const PRICE_RE =
  /(?:신품|중고|출고가|정가|시세|예상)?\s*(?:약\s*)?(?:\d{1,3}(?:,\d{3})+\s*원|\d+(?:\.\d+)?\s*만\s*원|\$\s*\d{2,5}(?:,\d{3})*)/gi;
const CJK_IDEOGRAPH_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+/g;
const UP_TO_RE = /\bup\s*to\s*/gi;

export function cleanAtomicString(raw: unknown, fallback = ""): string {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw
    .replace(PRICE_RE, "")
    .replace(CJK_IDEOGRAPH_RE, "")
    .replace(UP_TO_RE, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || fallback;
}

function toPosNum(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return raw;
  if (typeof raw === "string") {
    const cleaned = raw.replace(UP_TO_RE, "").replace(/,/g, "");
    const m = cleaned.match(/(\d+(?:\.\d+)?)/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

function normalizePanelType(raw: unknown): "IPS" | "OLED" | "Mini-LED" | "TN" | "VA" | "LCD" {
  const s = cleanAtomicString(raw).toLowerCase();
  if (/oled|amoled|poled|qd-oled|woled|tandem/.test(s)) return "OLED";
  if (/mini[\s-]?led|liquid\s*retina\s*xdr/.test(s)) return "Mini-LED";
  if (/\bva\b/.test(s)) return "VA";
  if (/\btn\b/.test(s)) return "TN";
  if (/\bips\b|liquid\s*retina|retina/.test(s)) return "IPS";
  return "IPS";
}

function formatMetricDisplay(num: number, unit: string, spaceBeforeUnit?: boolean): string {
  const isInt = Math.abs(num - Math.round(num)) < 0.001;
  const formatted = isInt
    ? Math.round(num).toLocaleString("ko-KR")
    : unit === "kg"
    ? num.toFixed(2)
    : Number(num.toFixed(2)).toLocaleString("ko-KR");
  if (!unit || unit === "pts") return formatted;
  return `${formatted}${spaceBeforeUnit ? " " : ""}${unit}`;
}

function formatStorage(gb: number | null | undefined): string {
  if (!gb || gb <= 0) return "512GB NVMe SSD";
  if (gb >= 1000 && gb % 1000 === 0) return `${gb / 1000}TB NVMe SSD`;
  if (gb === 1024) return "1TB NVMe SSD";
  if (gb === 2048) return "2TB NVMe SSD";
  if (gb === 4096) return "4TB NVMe SSD";
  return `${Math.round(gb)}GB NVMe SSD`;
}

/**
 * Extracts normalized `RawHardwareFacts` from raw JSON returned by Gemini or Workers AI.
 */
export function extractRawHardwareFacts(raw: unknown): RawHardwareFacts | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const canonicalName = cleanAtomicString(o.canonicalName);
  const brand = cleanAtomicString(o.brand);
  if (!canonicalName || canonicalName.length < 2 || !brand) return null;

  const rawDom = cleanAtomicString(o.domain, "other").toLowerCase() as TechDomain;
  const domain: TechDomain = VALID_DOMAINS.has(rawDom) ? rawDom : "other";
  const metrics =
    o.metrics && typeof o.metrics === "object" && !Array.isArray(o.metrics)
      ? (o.metrics as Record<string, unknown>)
      : {};
  const specs =
    o.specs && typeof o.specs === "object" && !Array.isArray(o.specs)
      ? (o.specs as Record<string, unknown>)
      : {};

  const rawTrims = Array.isArray(o.trims) ? o.trims : [];
  const trims: RawTrimFact[] = rawTrims
    .map((item, idx): RawTrimFact | null => {
      if (!item || typeof item !== "object") {
        if (typeof item === "string" && cleanAtomicString(item)) {
          return {
            id: `trim-${idx + 1}`,
            label: cleanAtomicString(item),
            cpuName: cleanAtomicString(o.cpuName ?? specs.processor),
            gpuName: cleanAtomicString(o.gpuName ?? specs.graphics),
            installedRamGb: sanitizeInstalledRamGb(o.installedRamGb, 16),
            storageGb: toPosNum(o.storageGb) ?? 512,
          };
        }
        return null;
      }
      const to = item as Record<string, unknown>;
      const cpuName = cleanAtomicString(to.cpuName ?? o.cpuName ?? specs.processor);
      const gpuName = cleanAtomicString(to.gpuName ?? o.gpuName ?? specs.graphics);
      const installedRamGb = sanitizeInstalledRamGb(to.installedRamGb ?? to.ramGb ?? o.installedRamGb, 16);
      const storageGb = toPosNum(to.storageGb ?? o.storageGb) ?? 512;
      const vramGb = toPosNum(to.vramGb ?? o.vramGb);
      const cpuCores = toPosNum(to.cpuCores ?? o.cpuCores);
      const rawLabel = cleanAtomicString(to.label);
      const label =
        rawLabel ||
        [cpuName || canonicalName, `${installedRamGb}GB`, storageGb >= 1000 ? `${Math.round(storageGb / 1000)}TB` : `${storageGb}GB`]
          .filter(Boolean)
          .join(" · ");

      return {
        id: slugifyTech(cleanAtomicString(to.id, `trim-${idx + 1}`)),
        label,
        cpuName,
        cpuCores,
        gpuName,
        vramGb,
        installedRamGb,
        storageGb,
      };
    })
    .filter((t): t is RawTrimFact => Boolean(t));

  const primaryTrim = trims[0];
  const cpuName = cleanAtomicString(o.cpuName ?? primaryTrim?.cpuName ?? specs.processor);
  const gpuName = cleanAtomicString(o.gpuName ?? primaryTrim?.gpuName ?? specs.graphics);
  const installedRamGb = sanitizeInstalledRamGb(
    primaryTrim?.installedRamGb ?? o.installedRamGb ?? metrics.ram_gb,
    domain === "phone" ? 8 : 16
  );

  const isAppleMac = domain === "mac" || (/apple/i.test(brand) && /mac/i.test(canonicalName));
  const ramExpandable =
    typeof o.ramExpandable === "boolean"
      ? o.ramExpandable
      : isAppleMac
      ? false
      : /\bsodimm\b|슬롯|확장\s*가능|replaceable/i.test(
          `${cleanAtomicString(o.ramStandard)} ${cleanAtomicString(specs.memory_storage)}`
        );

  const ramSlotsCount =
    typeof o.ramSlotsCount === "number" && Number.isFinite(o.ramSlotsCount)
      ? Math.max(0, Math.min(4, Math.round(o.ramSlotsCount)))
      : ramExpandable
      ? 2
      : 0;

  const maxRamGb = toPosNum(o.maxRamGb) ?? (ramExpandable ? Math.max(installedRamGb * 2, 64) : installedRamGb);

  const portsRaw = Array.isArray(o.ports)
    ? o.ports.map((p) => cleanAtomicString(p)).filter(Boolean)
    : typeof o.ports === "string"
    ? cleanAtomicString(o.ports)
        .split(/[·,]/)
        .map((p) => p.trim())
        .filter(Boolean)
    : typeof specs.ports_wireless === "string"
    ? cleanAtomicString(specs.ports_wireless)
        .split(/[·,]/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  return {
    slug: cleanAtomicString(o.slug) || slugifyTech(canonicalName),
    canonicalName,
    shortName: cleanAtomicString(o.shortName, canonicalName).slice(0, 32),
    brand,
    domain,
    categoryLabel: cleanAtomicString(o.categoryLabel, DOMAIN_LABELS[domain]),
    releaseYear: toPosNum(o.releaseYear) ?? 2024,
    aliases: Array.isArray(o.aliases) ? o.aliases.map((a) => cleanAtomicString(a)).filter(Boolean).slice(0, 10) : [],
    relatedModels: Array.isArray(o.relatedModels)
      ? Array.from(
          new Set(
            o.relatedModels
              .map((r) => cleanAtomicString(r))
              .filter((r) => r.length >= 2 && r.toLowerCase() !== canonicalName.toLowerCase())
          )
        ).slice(0, 5)
      : [],
    trims,
    cpuName,
    cpuCores: toPosNum(o.cpuCores ?? primaryTrim?.cpuCores),
    gpuName,
    vramGb: toPosNum(o.vramGb ?? primaryTrim?.vramGb ?? metrics.vram_gb),
    installedRamGb,
    storageGb: toPosNum(o.storageGb ?? primaryTrim?.storageGb) ?? 512,
    ramStandard: cleanAtomicString(o.ramStandard, isAppleMac ? "통합 메모리" : "DDR5"),
    ramExpandable,
    ramSlotsCount,
    maxRamGb,
    gb6Single: toPosNum(o.gb6Single ?? metrics.gb6_single),
    gb6Multi: toPosNum(o.gb6Multi ?? metrics.gb6_multi ?? metrics.cb_r23_multi),
    gb6Compute: toPosNum(o.gb6Compute ?? metrics.gb6_compute ?? metrics.gpu_compute ?? metrics.opencl_score),
    screenInch: toPosNum(o.screenInch ?? metrics.screen_inch),
    resolution: cleanAtomicString(o.resolution),
    panelType: normalizePanelType(o.panelType ?? specs.display_panel),
    refreshHz: toPosNum(o.refreshHz ?? metrics.refresh_hz),
    colorGamut: cleanAtomicString(o.colorGamut),
    brightnessNits: toPosNum(o.brightnessNits ?? metrics.brightness_nits),
    batteryWh: toPosNum(o.batteryWh ?? metrics.battery_wh),
    batteryMah: toPosNum(o.batteryMah ?? metrics.battery_mah),
    chargerSpec: cleanAtomicString(o.chargerSpec),
    ports: portsRaw,
    weightKg: toPosNum(o.weightKg ?? metrics.weight_kg),
    weightG: toPosNum(o.weightG ?? metrics.weight_g),
    tdpW: toPosNum(o.tdpW ?? metrics.tdp_w),
    sensorMp: toPosNum(o.sensorMp ?? metrics.sensor_mp),
    sensorType: cleanAtomicString(o.sensorType),
    burstFps: toPosNum(o.burstFps ?? metrics.burst_fps),
    ibisStops: toPosNum(o.ibisStops ?? metrics.ibis_stops),
    cipaShots: toPosNum(o.cipaShots ?? metrics.cipa_shots),
    videoSpec: cleanAtomicString(o.videoSpec),
    afSpec: cleanAtomicString(o.afSpec),
    batteryHours: toPosNum(o.batteryHours ?? metrics.battery_hours),
    driverMm: toPosNum(o.driverMm ?? metrics.driver_mm),
    btVersion: toPosNum(o.btVersion ?? metrics.bt_version),
    ancDb: toPosNum(o.ancDb ?? metrics.anc_db),
    audioCodecs: cleanAtomicString(o.audioCodecs),
    responseMs: toPosNum(o.responseMs ?? metrics.response_ms),
    ppiDensity: toPosNum(o.ppiDensity ?? metrics.ppi_density),
    waterM: toPosNum(o.waterM ?? metrics.water_m),
    caseMm: toPosNum(o.caseMm ?? metrics.case_mm),
    bandwidthGbps: toPosNum(o.bandwidthGbps ?? metrics.bandwidth_gbps),
    boostGhz: toPosNum(o.boostGhz ?? metrics.boost_ghz),
    l3CacheMb: toPosNum(o.l3CacheMb ?? metrics.l3_cache_mb),
    socketSpec: cleanAtomicString(o.socketSpec),
    sources: Array.isArray(o.sources) ? o.sources.map((s) => cleanAtomicString(s)).filter(Boolean).slice(0, 5) : [],
  };
}

/**
 * 100% Deterministic Hardware Inspection Checkpoints — ZERO LLM marketing slogans!
 */
function compileDeterministicCheckpoints(
  family: DomainSlotFamily,
  facts: RawHardwareFacts,
  sane: ReturnType<typeof validateHardwareSanity>
): InspectionPoint[] {
  const panel = normalizePanelType(facts.panelType);
  const panelCheck: InspectionPoint =
    panel === "OLED"
      ? {
          id: "cp-panel",
          label: "패널 검수",
          value: "OLED 번인(잔상) · 한지 현상 · 녹조 점검",
          detail: "흰색·저휘도 회색 단색 화면으로 상단 바 잔상과 화면 균일도를 반드시 확인하세요.",
          tone: "caution",
        }
      : {
          id: "cp-panel",
          label: "패널 검수",
          value: "모서리 빛샘 · 화이트스팟 · 불량화소 점검",
          detail: `${panel} 패널 특성상 검정 화면 빛샘과 흰 화면 압박 백점·데드픽셀 유무를 확인하세요.`,
          tone: "neutral",
        };

  if (family === "computing_portable") {
    const ramMax = Math.max(sane.installedRamGb, facts.maxRamGb ?? sane.installedRamGb);
    const ramCheck: InspectionPoint = facts.ramExpandable
      ? {
          id: "cp-ram",
          label: "메모리 확장성",
          value: `SODIMM 슬롯 자가 증설 가능 (최대 ${ramMax}GB)`,
          detail: `기본 장착 ${sane.installedRamGb}GB (${facts.ramStandard || "DDR5"}) · ${facts.ramSlotsCount || 2}슬롯 교체·증설 지원`,
          tone: "positive",
        }
      : {
          id: "cp-ram",
          label: "메모리 확장성",
          value: "온보드 고정 메모리 — 출고 후 용량 증설 불가",
          detail: `기본 장착 ${sane.installedRamGb}GB (${facts.ramStandard || "통합 메모리"}) 고정 구조이므로 구매 전 용량 확인이 필수입니다.`,
          tone: "caution",
        };

    const chargerLabel = facts.chargerSpec || "USB-C PD";
    const batCheck: InspectionPoint = {
      id: "cp-battery-port",
      label: "배터리 · 포트 점검",
      value: `${sane.batteryWh}Wh 배터리 효율(85% 이상 권장) 및 ${chargerLabel} 충전 단자 유격 확인`,
      detail: "설계 용량 대비 잔여 배터리 효율, 사이클 수 및 USB-C/Thunderbolt 포트 인식 상태를 확인하세요.",
      tone: "neutral",
    };

    return [panelCheck, ramCheck, batCheck];
  }

  if (family === "desktop") {
    const ramMax = Math.max(sane.installedRamGb, facts.maxRamGb ?? sane.installedRamGb);
    return [
      {
        id: "cp-ram",
        label: "메모리 확장성",
        value: facts.ramExpandable
          ? `DIMM 슬롯 자가 증설 가능 (최대 ${ramMax}GB)`
          : "온보드 고정 메모리 — 출고 후 용량 증설 불가",
        detail: `기본 장착 ${sane.installedRamGb}GB (${facts.ramStandard || "DDR5"}) 기준 메모리 정상 인식 여부를 확인하세요.`,
        tone: facts.ramExpandable ? "positive" : "caution",
      },
      {
        id: "cp-thermal",
        label: "냉각 · 팬 소음",
        value: `최대 ${Math.round(facts.tdpW ?? 120)}W 부하 시 쿨링팬 베어링 소음 및 쓰로틀링 점검`,
        detail: "고부하 테스트 중 이상 고주파나 급격한 클럭 저하가 없는지 확인하세요.",
        tone: "neutral",
      },
      {
        id: "cp-ports",
        label: "입출력 포트",
        value: `${facts.ports?.slice(0, 3).join(" · ") || "USB-C · HDMI · LAN"} 포트 인식 및 전원 안정성 확인`,
        detail: "전·후면 모든 디스플레이 출력과 네트워크 단자 정상 작동 여부를 점검하세요.",
        tone: "neutral",
      },
    ];
  }

  if (family === "phone_tablet") {
    const mah = Math.round(facts.batteryMah ?? 4600);
    return [
      panelCheck,
      {
        id: "cp-battery",
        label: "배터리 효율",
        value: `${mah.toLocaleString("ko-KR")}mAh 배터리 성능 상태 85% 이상 권장`,
        detail: "설정 내 배터리 성능 최대치·사이클 수 및 충전 단자 접촉 불량 여부를 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-camera-bio",
        label: "카메라 · 생체인증",
        value: "전·후면 카메라 초점·OIS 및 지문·안면 인식 정상 작동 점검",
        detail: "렌즈 내부 먼지·습기, 스피커 출력 및 수리 이력(정품 부품 교체 여부)을 확인하세요.",
        tone: "neutral",
      },
    ];
  }

  if (family === "camera") {
    return [
      {
        id: "cp-shutter",
        label: "셔터 카운트",
        value: "기계식 셔터 컷수 및 마운트 접점 마모도 점검",
        detail: "EXIF 셔터 컷수 확인 및 렌즈 마운트 유격·전자 접점 손상 여부를 점검하세요.",
        tone: "caution",
      },
      {
        id: "cp-sensor",
        label: "이미지 센서",
        value: `${facts.sensorMp ?? 33}MP 센서 먼지 · 스크래치 · 핫픽셀 점검`,
        detail: "F16 조리개로 흰 벽을 촬영해 센서 이물질과 데드픽셀 유무를 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-ibis",
        label: "손떨림 보정 · 다이얼",
        value: `${facts.ibisStops ?? 7}스톱 IBIS 작동음 및 뷰파인더·버튼 유격 확인`,
        detail: "EVF/LCD 화면 결함, SD 슬롯 잠금 스프링 및 배터리 도어 결속력을 점검하세요.",
        tone: "neutral",
      },
    ];
  }

  if (family === "audio") {
    return [
      {
        id: "cp-anc",
        label: "ANC · 마이크",
        value: `${Math.round(facts.ancDb ?? 35)}dB 노이즈 캔슬링 좌·우 밸런스 및 화이트노이즈 점검`,
        detail: "ANC ON/OFF 및 주변음 허용 모드 전환 시 지직거림이나 한쪽 출력 저하를 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-battery",
        label: "배터리 편차",
        value: `ANC 기준 ${facts.batteryHours ?? 24}시간 대비 실사용 지속 시간 및 좌·우 방전 편차 확인`,
        detail: "충전 케이스/USB-C 단자 인식 및 1시간 재생 후 배터리 급감 여부를 점검하세요.",
        tone: "caution",
      },
      {
        id: "cp-hygiene",
        label: "이어패드 · 힌지",
        value: "이어패드/팁 마모도, 헤드밴드 힌지 크랙 및 블루투스 멀티포인트 연결 점검",
        detail: `Bluetooth ${facts.btVersion ?? 5.3} 연결 안정성과 공식 앱 정품 시리얼 인식을 확인하세요.`,
        tone: "neutral",
      },
    ];
  }

  if (family === "monitor") {
    return [
      panelCheck,
      {
        id: "cp-refresh",
        label: "주사율 · 가변동기화",
        value: `${Math.round(facts.refreshHz ?? 240)}Hz 출력 시 깜빡임(VRR 플리커) 및 잔상 점검`,
        detail: "DP/HDMI 케이블 연결 후 네이티브 해상도·최대 주사율 정상 적용 여부를 확인하세요.",
        tone: "neutral",
      },
      {
        id: "cp-ports",
        label: "입력 단자 · 스탠드",
        value: "HDMI/DP 포트 인식, 어댑터 고주파 및 스탠드 엘리베이션 유격 확인",
        detail: "내장 USB 허브 및 전원부 발열·고주파 소음을 점검하세요.",
        tone: "neutral",
      },
    ];
  }

  if (family === "gpu") {
    return [
      {
        id: "cp-temp",
        label: "온도 · 핫스팟",
        value: `${Math.round(facts.tdpW ?? 300)}W 풀로드 시 코어·핫스팟 온도 차(15°C 이내 권장) 점검`,
        detail: "써멀 페이스트 경화 여부와 고부하 시 팬 소음·고주파(코일 와인)를 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-vram",
        label: "VRAM · 출력 포트",
        value: `${Math.round(facts.vramGb ?? 16)}GB VRAM 아티팩트 및 모든 DP/HDMI 포트 출력 점검`,
        detail: "벤치마크 구동 중 화면 깨짐(아티팩트)과 PCIe 골드핑거 손상 유무를 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-connector",
        label: "전원 커넥터 · 기판",
        value: "보조전원 커넥터 핀 변색(멜팅) 및 PCB 휨 여부 확인",
        detail: "시리얼 스티커 훼손 여부와 공식 유통사 무상 보증 잔여 기간을 점검하세요.",
        tone: "neutral",
      },
    ];
  }

  if (family === "cpu") {
    return [
      {
        id: "cp-pins",
        label: "접점 · 핀 상태",
        value: `${facts.socketSpec || "소켓"} 하단 접점 오염·핀 휨 및 IHS 찍힘 점검`,
        detail: "기판 모서리 파손이나 SMD 커패시터 탈락 여부를 확대 확인하세요.",
        tone: "caution",
      },
      {
        id: "cp-imc",
        label: "메모리 컨트롤러",
        value: "듀얼 채널 메모리 XMP/EXPO 부팅 안정성 및 모든 코어 인식 확인",
        detail: "CPU-Z 및 스트레스 테스트로 부스트 클럭 유지와 코어 오류(WHEA) 유무를 점검하세요.",
        tone: "neutral",
      },
      {
        id: "cp-warranty",
        label: "정품 시리얼 · 온도",
        value: `${Math.round(facts.tdpW ?? 120)}W TDP 기준 아이들/부하 온도 및 정품 박스 시리얼 조회`,
        detail: "공식 유통사 정품 여부와 무상 보증 기간을 시리얼 번호로 확인하세요.",
        tone: "neutral",
      },
    ];
  }

  // wearable / console_umpc
  return [
    panelCheck,
    {
      id: "cp-battery",
      label: "배터리 · 충전",
      value: "배터리 최대 효율(85% 이상 권장) 및 정품 충전 단자 인식 점검",
      detail: "완충 후 대기 방전 속도 및 충전 발열 이상 유무를 확인하세요.",
      tone: "caution",
    },
    {
      id: "cp-controls",
      label: "외관 · 조작부",
      value: family === "console_umpc" ? "아날로그 스틱 쏠림(드리프트) 및 트리거·버튼 입력 점검" : "용두·버튼 유격, 센서부 스크래치 및 방수 패킹 상태 확인",
      detail: "모든 물리 버튼과 센서, 무선 연결 정상 작동 여부를 점검하세요.",
      tone: "neutral",
    },
  ];
}

/**
 * 100% Deterministic Compiler: takes atomic `RawHardwareFacts` + optional live Geekbench 6 medians
 * and compiles a fully aligned, sanity-gated, zero-peer, zero-marketing `UniversalDeviceSpec`.
 */
export function compileUniversalSpec(
  facts: RawHardwareFacts,
  options: CompileOptions = {}
): UniversalDeviceSpec {
  const domain: TechDomain = VALID_DOMAINS.has(facts.domain) ? facts.domain : "other";
  const family = getSlotFamilyForDomain(domain);
  const tmpl = DOMAIN_SLOT_TEMPLATES[family];

  const primaryTrim = facts.trims?.[0];
  const cpuName = cleanAtomicString(primaryTrim?.cpuName ?? facts.cpuName, `${facts.brand} 프로세서`);
  const gpuName = cleanAtomicString(primaryTrim?.gpuName ?? facts.gpuName, `${facts.brand} 그래픽`);
  const cpuCores = primaryTrim?.cpuCores ?? facts.cpuCores ?? null;
  const vramGb = primaryTrim?.vramGb ?? facts.vramGb ?? null;

  const sane = validateHardwareSanity({
    domain,
    cpuName,
    cpuCores,
    gpuName,
    vramGb,
    gb6Single: facts.gb6Single,
    gb6Multi: facts.gb6Multi,
    gb6Compute: facts.gb6Compute,
    batteryWh: facts.batteryWh,
    weightKg: facts.weightKg ?? (facts.weightG ? facts.weightG / 1000 : null),
    brightnessNits: facts.brightnessNits,
    installedRamGb: primaryTrim?.installedRamGb ?? facts.installedRamGb,
    liveCpu: options.liveCpu,
    liveCompute: options.liveCompute,
  });

  // Resolve numeric values per fixed slotKey
  const slotValues = new Map<string, number>();
  slotValues.set("gb6_single", sane.gb6Single);
  slotValues.set("gb6_multi", sane.gb6Multi);
  slotValues.set("gb6_compute", sane.gb6Compute);
  slotValues.set("brightness_nits", sane.brightnessNits);
  slotValues.set("weight_kg", sane.weightKg);
  slotValues.set("battery_wh", sane.batteryWh);
  slotValues.set("ram_gb", sane.installedRamGb);
  if (facts.weightG && facts.weightG > 0) slotValues.set("weight_g", Math.round(facts.weightG));
  else if (sane.weightKg > 0) slotValues.set("weight_g", Math.round(sane.weightKg * 1000));
  if (facts.batteryMah && facts.batteryMah > 0) slotValues.set("battery_mah", Math.round(facts.batteryMah));
  if (facts.tdpW && facts.tdpW > 0) slotValues.set("tdp_w", Math.round(facts.tdpW));
  if (facts.sensorMp && facts.sensorMp > 0) slotValues.set("sensor_mp", Number(facts.sensorMp.toFixed(1)));
  if (facts.burstFps && facts.burstFps > 0) slotValues.set("burst_fps", Math.round(facts.burstFps));
  if (facts.ibisStops && facts.ibisStops > 0) slotValues.set("ibis_stops", Number(facts.ibisStops.toFixed(1)));
  if (facts.cipaShots && facts.cipaShots > 0) slotValues.set("cipa_shots", Math.round(facts.cipaShots));
  if (facts.batteryHours && facts.batteryHours > 0) slotValues.set("battery_hours", Number(facts.batteryHours.toFixed(1)));
  if (facts.driverMm && facts.driverMm > 0) slotValues.set("driver_mm", Number(facts.driverMm.toFixed(1)));
  if (facts.btVersion && facts.btVersion > 0) slotValues.set("bt_version", Number(facts.btVersion.toFixed(1)));
  if (facts.ancDb && facts.ancDb > 0) slotValues.set("anc_db", Math.round(facts.ancDb));
  if (facts.refreshHz && facts.refreshHz > 0) slotValues.set("refresh_hz", Math.round(facts.refreshHz));
  if (facts.responseMs && facts.responseMs > 0) slotValues.set("response_ms", Number(facts.responseMs.toFixed(2)));
  if (facts.screenInch && facts.screenInch > 0) slotValues.set("screen_inch", Number(facts.screenInch.toFixed(1)));
  if (facts.ppiDensity && facts.ppiDensity > 0) slotValues.set("ppi_density", Math.round(facts.ppiDensity));
  if (facts.waterM && facts.waterM > 0) slotValues.set("water_m", Math.round(facts.waterM));
  if (facts.caseMm && facts.caseMm > 0) slotValues.set("case_mm", Math.round(facts.caseMm));
  if (vramGb && vramGb > 0) slotValues.set("vram_gb", Math.round(vramGb));
  if (facts.bandwidthGbps && facts.bandwidthGbps > 0) slotValues.set("bandwidth_gbps", Math.round(facts.bandwidthGbps));
  if (facts.boostGhz && facts.boostGhz > 0) slotValues.set("boost_ghz", Number(facts.boostGhz.toFixed(2)));
  if (facts.l3CacheMb && facts.l3CacheMb > 0) slotValues.set("l3_cache_mb", Math.round(facts.l3CacheMb));

  // 1) Compile Fixed Quant Bars (3 slots — 100% Geekbench 6 unified for computing!)
  const quantBars: UniversalQuantBar[] = tmpl.barSlots.map((slot) => {
    const num = slotValues.get(slot.slotKey) ?? slot.fallbackValue;
    slotValues.set(slot.slotKey, num);
    const source =
      slot.slotKey === "gb6_single" || slot.slotKey === "gb6_multi"
        ? sane.cpuSource
        : slot.slotKey === "gb6_compute"
        ? sane.computeSource
        : slot.defaultSource;

    const ceiling = Math.max(slot.ceiling, Math.round(num * 1.12));
    return {
      id: slot.slotKey,
      slotKey: slot.slotKey,
      label: slot.label,
      displayValue: formatMetricDisplay(
        num,
        slot.unit,
        slot.unit.length >= 2 && slot.unit !== "Hz" && slot.unit !== "GB" && slot.unit !== "MP"
      ),
      numericValue: num,
      barValue: num,
      unit: slot.unit,
      ceiling,
      higherIsBetter: slot.higherIsBetter,
      source,
      focus3d: slot.focus3d,
    };
  });

  // 2) Compile Fixed Hero Metrics (4 slots)
  const heroMetrics: UniversalHeroMetric[] = tmpl.heroSlots.map((slot) => {
    const num = slotValues.get(slot.slotKey) ?? slot.fallbackValue;
    slotValues.set(slot.slotKey, num);
    return {
      id: slot.slotKey,
      slotKey: slot.slotKey,
      label: slot.label,
      displayValue: formatMetricDisplay(num, slot.unit, slot.spaceBeforeUnit),
      subLabel: slot.defaultSubLabel,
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

  // 3) Compile Fixed Spec Groups (100% deterministic row labels & clean formatting — ZERO "Up to", ZERO blanks!)
  const panelType = normalizePanelType(facts.panelType);
  const ramMax = Math.max(sane.installedRamGb, facts.maxRamGb ?? sane.installedRamGb);
  const ramExpandText = facts.ramExpandable
    ? `SODIMM ${facts.ramSlotsCount || 2}슬롯 (최대 ${ramMax}GB 확장)`
    : "온보드 고정 (증설 불가)";
  const memoryStorageStr = `${sane.installedRamGb}GB ${facts.ramStandard || "DDR5"} (${ramExpandText}) · ${formatStorage(
    primaryTrim?.storageGb ?? facts.storageGb
  )}`;

  const displayPanelStr = [
    facts.screenInch ? `${facts.screenInch}인치` : "",
    facts.resolution || "",
    `${panelType} 패널`,
    `${sane.brightnessNits} nits`,
  ]
    .filter(Boolean)
    .join(" · ");

  const displayRefreshStr = [
    facts.refreshHz ? `${Math.round(facts.refreshHz)}Hz` : "60Hz",
    facts.colorGamut || "sRGB 100%",
  ]
    .filter(Boolean)
    .join(" · ");

  const gpuDisplayStr = vramGb ? `${gpuName} (${Math.round(vramGb)}GB VRAM)` : gpuName;
  const cpuDisplayStr = cpuCores ? `${cpuName} (${Math.round(cpuCores)}코어)` : cpuName;
  const chargerDisplayStr =
    family === "computing_portable"
      ? `${sane.batteryWh}Wh 배터리 · ${facts.chargerSpec || "USB-C PD 충전"}`
      : family === "phone_tablet"
      ? `${Math.round(facts.batteryMah ?? 4600).toLocaleString("ko-KR")}mAh · ${facts.chargerSpec || "고속 충전"}`
      : facts.chargerSpec || `${Math.round(facts.tdpW ?? 120)}W 정격 전력`;

  const portsDisplayStr =
    facts.ports && facts.ports.length > 0
      ? facts.ports.slice(0, 6).join(" · ")
      : family === "computing_portable"
      ? "USB-C / Thunderbolt · Wi-Fi · Bluetooth"
      : "제조사 공식 포트 · 무선 규격";

  const rowValueByKey = (key: string): string => {
    if (family === "camera") {
      if (key === "processor") return `${facts.sensorMp ?? 33}MP ${facts.sensorType || "CMOS 이미지 센서"}`;
      if (key === "graphics") return facts.afSpec || `최대 ${facts.burstFps ?? 10}fps 연사 · 위상차 AF`;
      if (key === "display_panel") return facts.videoSpec || "4K 60p 10-bit 동영상";
      if (key === "display_refresh") return `${facts.ibisStops ?? 7}스톱 바디 손떨림 보정 · EVF/LCD`;
      if (key === "charging_power") return `CIPA ${Math.round(facts.cipaShots ?? 540)}매 · ${facts.chargerSpec || "USB-C 충전"}`;
      return portsDisplayStr;
    }
    if (family === "audio") {
      if (key === "processor") return `${facts.driverMm ?? 30}mm 다이나믹 드라이버 · 전용 오디오 칩`;
      if (key === "graphics") return `${facts.audioCodecs || "AAC · SBC"} · ${Math.round(facts.ancDb ?? 35)}dB ANC`;
      if (key === "charging_power") return `ANC ON ${facts.batteryHours ?? 24}시간 · ${facts.chargerSpec || "USB-C 급속 충전"}`;
      return `Bluetooth ${facts.btVersion ?? 5.3}${portsDisplayStr ? ` · ${portsDisplayStr}` : ""}`;
    }
    if (family === "monitor") {
      if (key === "display_panel") return displayPanelStr;
      if (key === "display_refresh") return `${Math.round(facts.refreshHz ?? 240)}Hz · ${facts.responseMs ?? 0.03}ms GtG · ${facts.colorGamut || "DCI-P3"}`;
      if (key === "charging_power") return facts.chargerSpec || "외장 전원 어댑터 · USB-C PD";
      return portsDisplayStr;
    }
    if (family === "gpu") {
      if (key === "processor") return `${gpuName} · ${Math.round(vramGb ?? 16)}GB VRAM`;
      if (key === "graphics") return `대역폭 ${Math.round(facts.bandwidthGbps ?? 760)} GB/s · Geekbench 6 Compute ${sane.gb6Compute.toLocaleString("ko-KR")}`;
      if (key === "charging_power") return `정격 소비전력 (TBP) ${Math.round(facts.tdpW ?? 300)}W`;
      return portsDisplayStr;
    }
    if (family === "cpu") {
      if (key === "processor") return `${cpuDisplayStr} · 최대 ${facts.boostGhz ?? 5.2} GHz`;
      if (key === "graphics") return `L3 캐시 ${Math.round(facts.l3CacheMb ?? 32)}MB · ${facts.socketSpec || "데스크톱 소켓"}`;
      if (key === "charging_power") return `정격 TDP ${Math.round(facts.tdpW ?? 120)}W`;
      return gpuName || "내장 그래픽 / PCIe 5.0";
    }

    // computing_portable, desktop, phone_tablet, console_umpc, wearable
    if (key === "processor") return cpuDisplayStr;
    if (key === "graphics") return gpuDisplayStr;
    if (key === "memory_storage") return memoryStorageStr;
    if (key === "display_panel") return displayPanelStr;
    if (key === "display_refresh") return displayRefreshStr;
    if (key === "charging_power") return chargerDisplayStr;
    if (key === "ports_wireless") return portsDisplayStr;
    return "제조사 공식 출고 사양 기준";
  };

  const specGroups: UniversalSpecGroup[] = tmpl.specGroups.map((gDef) => ({
    id: gDef.id,
    title: gDef.title,
    rows: gDef.rows.map((rDef) => ({
      key: rDef.key,
      label: rDef.label,
      value: rowValueByKey(rDef.key),
    })),
  }));

  // 4) Trims (concrete installed RAM & storage, ZERO "Up to"!)
  const trims: UniversalTrimOption[] =
    facts.trims && facts.trims.length > 0
      ? facts.trims.map((t, idx) => ({
          id: slugifyTech(t.id || `trim-${idx + 1}`),
          label: cleanAtomicString(
            t.label,
            `${t.cpuName || cpuName} · ${sanitizeInstalledRamGb(t.installedRamGb, sane.installedRamGb)}GB`
          ),
        }))
      : [
          {
            id: "standard",
            label:
              family === "computing_portable" || family === "desktop" || family === "phone_tablet"
                ? `${cpuName} · ${sane.installedRamGb}GB · ${formatStorage(facts.storageGb)}`
                : "표준 출고 구성",
          },
        ];

  // 5) 100% Deterministic Checkpoints
  const checkPoints = compileDeterministicCheckpoints(family, facts, sane);

  // 6) Synchronized Pure 3D Coordinates (ZERO peers!)
  const primaryCoords: [number, number, number] = [
    slotValues.get(tmpl.primarySlotKeys[0]) ?? tmpl.primaryBounds[0][0],
    slotValues.get(tmpl.primarySlotKeys[1]) ?? tmpl.primaryBounds[1][0],
    slotValues.get(tmpl.primarySlotKeys[2]) ?? tmpl.primaryBounds[2][0],
  ];
  const secondaryCoords: [number, number, number] | undefined =
    tmpl.secondaryAxes && tmpl.secondarySlotKeys && tmpl.secondaryBounds
      ? [
          slotValues.get(tmpl.secondarySlotKeys[0]) ?? tmpl.secondaryBounds[0][0],
          slotValues.get(tmpl.secondarySlotKeys[1]) ?? tmpl.secondaryBounds[1][0],
          slotValues.get(tmpl.secondarySlotKeys[2]) ?? tmpl.secondaryBounds[2][0],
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
    peers: [],
  };

  const sources = Array.from(
    new Set([
      ...(facts.sources ?? []),
      sane.cpuSource,
      sane.computeSource,
      "제조사 공식 제원",
    ])
  ).slice(0, 5);

  const releaseYear =
    facts.releaseYear && facts.releaseYear >= 2005 && facts.releaseYear <= 2027
      ? Math.round(facts.releaseYear)
      : 2024;

  return {
    schemaVersion: 3,
    slug: facts.slug || slugifyTech(facts.canonicalName),
    canonicalName: facts.canonicalName,
    shortName: facts.shortName || facts.canonicalName.slice(0, 32),
    brand: facts.brand,
    domain,
    slotFamily: family,
    categoryLabel: facts.categoryLabel || DOMAIN_LABELS[domain],
    releaseYear,
    aliases: facts.aliases ?? [],
    relatedModels: facts.relatedModels ?? [],
    trims,
    heroMetrics,
    quantBars,
    specGroups,
    checkPoints,
    space3d,
    sources,
  };
}
