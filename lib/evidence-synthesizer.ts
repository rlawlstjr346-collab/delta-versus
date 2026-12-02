import { expandKoreanShorthand, type QueryGuardResult } from "./catalog";
import type { RawHardwareFacts } from "./compiler";
import type { ExtraOptionAxis, PanelOption, SubModelConfig, TechDomain } from "./types";
import { DOMAIN_LABELS } from "./types";
import { slugifyTech } from "./universal";

export interface GatheredEvidenceBundle {
  rawQuery: string;
  expandedQuery: string;
  wikiEnTitle: string | null;
  wikiEnText: string;
  wikiKoText: string;
  wikidataLabel: string | null;
  wikidataDesc: string | null;
  geekbenchHint: string | null;
  combinedText: string;
}

function matchFirstNum(text: string, re: RegExp, min: number, max: number): number | null {
  const m = text.match(re);
  if (!m?.[1]) return null;
  const n = Number(m[1].replace(/,/g, ""));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function inferBrand(q: string, corpus: string, guard: QueryGuardResult): string {
  if (guard.expectedBrand) return guard.expectedBrand;
  const s = `${q} ${corpus}`.toLowerCase();
  if (/\b(?:apple|macbook|mac\s*mini|mac\s*studio|iphone|ipad|airpods|apple\s*watch)\b/.test(s)) return "Apple";
  if (/\b(?:lenovo|thinkpad|legion|yoga|ideapad)\b/.test(s)) return "Lenovo";
  if (/\b(?:samsung|galaxy)\b/.test(s)) return "Samsung";
  if (/\b(?:sony|alpha|a7c|a7|wh-1000|wf-1000|bravia|xperia)\b/.test(s)) return "Sony";
  if (/\b(?:dell|xps|alienware|latitude|precision)\b/.test(s)) return "Dell";
  if (/\b(?:asus|rog|zenbook|vivobook|proart)\b/.test(s)) return "ASUS";
  if (/\b(?:lg|gram|ultragear)\b/.test(s)) return "LG";
  if (/\b(?:hp|spectre|elitebook|zbook|omen)\b/.test(s)) return "HP";
  if (/\b(?:nvidia|geforce|rtx)\b/.test(s)) return "NVIDIA";
  if (/\b(?:amd|ryzen|radeon)\b/.test(s)) return "AMD";
  if (/\b(?:intel|core\s*ultra)\b/.test(s)) return "Intel";
  if (/\b(?:canon|eos)\b/.test(s)) return "Canon";
  if (/\b(?:nikon)\b/.test(s)) return "Nikon";
  if (/\b(?:fujifilm)\b/.test(s)) return "Fujifilm";
  if (/\b(?:bose)\b/.test(s)) return "Bose";
  if (/\b(?:nintendo|switch)\b/.test(s)) return "Nintendo";
  if (/\b(?:valve|steam\s*deck)\b/.test(s)) return "Valve";
  if (/\b(?:xiaomi|redmi)\b/.test(s)) return "Xiaomi";
  if (/\b(?:google|pixel)\b/.test(s)) return "Google";
  const firstWord = q.trim().split(/\s+/)[0] || "Tech";
  return firstWord.charAt(0).toUpperCase() + firstWord.slice(1);
}

function matchDomainText(s: string, rawQ: string): TechDomain | null {
  if (/\b(?:airpods|wh-1000|wf-1000|quietcomfort|earbuds|headphone|헤드폰|이어폰|버즈)\b/.test(s)) return "audio";
  if (/\b(?:a7c|a7\s*iv|a7r|eos\s*r|nikon\s*z|x-t5|lumix|mirrorless|camera|카메라|미러리스)\b/.test(s)) return "camera";
  if (/\b(?:apple\s*watch|galaxy\s*watch|garmin|smartwatch|워치)\b/.test(s)) return "wearable";
  if (/\b(?:ultragear|odyssey|prodisplay|studio\s*display|monitor|모니터)\b/.test(s)) return "monitor";
  if (/\b(?:mac\s*mini|mac\s*studio|mac\s*pro|imac|mini\s*pc|미니\s*pc|데스크톱)\b/.test(s)) return "desktop";
  if (/\b(?:macbook|맥북)\b/.test(s)) return "mac";
  if (/\b(?:iphone|galaxy\s*s\d|galaxy\s*z|pixel\s*\d|xiaomi\s*\d|smartphone|아이폰|스마트폰)\b/.test(s)) return "phone";
  if (/\b(?:ipad|galaxy\s*tab|tablet|아이패드|태블릿)\b/.test(s)) return "tablet";
  if (/\b(?:steam\s*deck|rog\s*ally|legion\s*go|switch|playstation|ps5|xbox|콘솔|umpc)\b/.test(s)) return "console";
  if (/^(?:nvidia\s*)?(?:geforce\s*)?(?:rtx|gtx|rx)\s*\d{3,4}/i.test(rawQ.trim())) return "gpu";
  if (/^(?:amd\s*)?(?:ryzen|intel\s*core)/i.test(rawQ.trim())) return "cpu";
  if (/\b(?:thinkpad|xps|zenbook|gram|laptop|notebook|노트북|워크스테이션)\b/.test(s)) return "laptop";
  return null;
}

function inferDomain(q: string, corpus: string): TechDomain {
  // Always classify the user query first so Wikipedia cross-mentions (e.g. "ThinkPad Tablet") cannot hijack the domain!
  return matchDomainText(q.toLowerCase(), q) ?? matchDomainText(corpus.toLowerCase(), q) ?? "laptop";
}

function buildAppleSiliconMacBookProSubModels(gen: number): {
  canonicalName: string;
  shortName: string;
  releaseYear: number;
  subModels: SubModelConfig[];
  relatedModels: string[];
} {
  const has13Inch = gen <= 2;
  const baseYear = gen === 1 ? 2020 : gen === 2 ? 2022 : gen === 3 ? 2023 : 2024;
  const proYear = gen === 1 ? 2021 : gen === 2 ? 2023 : gen === 3 ? 2023 : 2024;
  const baseBw = gen === 1 ? 68 : gen === 2 ? 100 : gen === 3 ? 100 : 120;
  const proBw = gen === 1 ? 200 : gen === 2 ? 200 : gen === 3 ? 150 : 273;
  const maxBw = gen === 1 ? 400 : gen === 2 ? 400 : gen === 3 ? 400 : 546;
  const baseRams = gen >= 4 ? [16, 24, 32] : [8, 16, 24];
  const proRams = gen >= 4 ? [24, 48] : gen === 3 ? [18, 36] : [16, 32];
  const maxRams = gen >= 4 ? [36, 48, 64, 128] : gen === 3 ? [36, 48, 64, 128] : [32, 64, 96];

  const subModels: SubModelConfig[] = [];

  if (has13Inch) {
    subModels.push({
      id: `mbp-13-m${gen}`,
      label: `13형 (M${gen}, ${baseYear})`,
      fullName: `Apple MacBook Pro 13 (M${gen}, ${baseYear})`,
      shortName: `MacBook Pro 13 M${gen}`,
      releaseYear: baseYear,
      screenInch: 13.3,
      resolution: "2560×1600",
      panelType: "IPS",
      refreshHz: 60,
      colorGamut: "DCI-P3",
      brightnessNits: 500,
      batteryWh: 58.2,
      chargerSpec: "67W USB-C",
      ports: ["Thunderbolt / USB 4 ×2", "3.5mm 오디오 잭"],
      weightKg: 1.4,
      ramStandard: "통합 메모리",
      ramExpandable: false,
      ramSlotsCount: 0,
      maxRamGb: 24,
      processors: [
        {
          id: `m${gen}-8c`,
          label: `Apple M${gen} (8코어 CPU)`,
          cpuName: `Apple M${gen}`,
          cpuCores: 8,
          gpuIds: [`m${gen}-gpu`],
          ramOptionsGb: baseRams,
          ramBandwidthGbps: baseBw,
        },
      ],
      gpus: [
        {
          id: `m${gen}-gpu`,
          label: gen === 1 ? "8코어 GPU" : "10코어 GPU",
          gpuName: `Apple M${gen}`,
        },
      ],
      ramOptionsGb: baseRams,
      storageOptionsGb: [256, 512, 1024, 2048],
    });
  }

  // 14-inch chassis
  const pro14Procs = [];
  const pro14Gpus = [];
  if (!has13Inch) {
    pro14Procs.push({
      id: `m${gen}-base-14`,
      label: `Apple M${gen} (${gen >= 4 ? "10" : "8"}코어 CPU)`,
      cpuName: `Apple M${gen}`,
      cpuCores: gen >= 4 ? 10 : 8,
      gpuIds: [`m${gen}-10c-gpu-14`],
      ramOptionsGb: baseRams,
      ramBandwidthGbps: baseBw,
    });
    pro14Gpus.push({
      id: `m${gen}-10c-gpu-14`,
      label: "10코어 GPU",
      gpuName: `Apple M${gen}`,
    });
  }
  const proCores1 = gen === 2 ? 10 : gen === 3 ? 11 : gen === 4 ? 12 : 8;
  const proCores2 = gen === 2 ? 12 : gen === 3 ? 12 : gen === 4 ? 14 : 10;
  const proGpu1 = gen === 2 ? 16 : gen === 3 ? 14 : gen === 4 ? 16 : 14;
  const proGpu2 = gen === 2 ? 19 : gen === 3 ? 18 : gen === 4 ? 20 : 16;
  const maxCores = gen === 4 ? 14 : gen === 3 ? 14 : 12;
  const maxGpu1 = gen === 4 ? 32 : 30;
  const maxGpu2 = gen === 4 ? 40 : gen === 3 ? 40 : 38;

  pro14Procs.push(
    {
      id: `m${gen}-pro-${proCores1}c-14`,
      label: `Apple M${gen} Pro (${proCores1}코어 CPU)`,
      cpuName: `Apple M${gen} Pro`,
      cpuCores: proCores1,
      gpuIds: [`m${gen}-pro-${proGpu1}g-14`],
      ramOptionsGb: proRams,
      ramBandwidthGbps: proBw,
    },
    {
      id: `m${gen}-pro-${proCores2}c-14`,
      label: `Apple M${gen} Pro (${proCores2}코어 CPU)`,
      cpuName: `Apple M${gen} Pro`,
      cpuCores: proCores2,
      gpuIds: [`m${gen}-pro-${proGpu2}g-14`],
      ramOptionsGb: proRams,
      ramBandwidthGbps: proBw,
    },
    {
      id: `m${gen}-max-${maxCores}c-14`,
      label: `Apple M${gen} Max (${maxCores}코어 CPU)`,
      cpuName: `Apple M${gen} Max`,
      cpuCores: maxCores,
      gpuIds: [`m${gen}-max-${maxGpu1}g-14`, `m${gen}-max-${maxGpu2}g-14`],
      ramOptionsGb: maxRams,
      ramBandwidthGbps: maxBw,
      weightDeltaKg: 0.03,
    }
  );
  pro14Gpus.push(
    { id: `m${gen}-pro-${proGpu1}g-14`, label: `${proGpu1}코어 GPU`, gpuName: `Apple M${gen} Pro` },
    { id: `m${gen}-pro-${proGpu2}g-14`, label: `${proGpu2}코어 GPU`, gpuName: `Apple M${gen} Pro` },
    { id: `m${gen}-max-${maxGpu1}g-14`, label: `${maxGpu1}코어 GPU`, gpuName: `Apple M${gen} Max` },
    { id: `m${gen}-max-${maxGpu2}g-14`, label: `${maxGpu2}코어 GPU`, gpuName: `Apple M${gen} Max` }
  );

  subModels.push({
    id: `mbp-14-m${gen}`,
    label: has13Inch ? `14형 (M${gen} Pro · Max, ${proYear})` : `14형 (M${gen} · Pro · Max, ${proYear})`,
    fullName: has13Inch
      ? `Apple MacBook Pro 14 (M${gen} Pro · Max, ${proYear})`
      : `Apple MacBook Pro 14 (M${gen}, ${proYear})`,
    shortName: `MacBook Pro 14 M${gen}`,
    releaseYear: proYear,
    screenInch: 14.2,
    resolution: "3024×1964",
    panelType: "Mini-LED",
    refreshHz: 120,
    colorGamut: "DCI-P3",
    brightnessNits: 1000,
    batteryWh: gen >= 4 ? 72.4 : 70,
    chargerSpec: "70W / 96W MagSafe 3 · USB-C PD",
    ports: [gen >= 4 ? "Thunderbolt 4 / 5 ×3" : "Thunderbolt 4 ×3", "HDMI 2.1", "SDXC 슬롯", "MagSafe 3"],
    weightKg: gen >= 4 ? 1.55 : 1.6,
    ramStandard: "통합 메모리",
    ramExpandable: false,
    ramSlotsCount: 0,
    maxRamGb: maxRams[maxRams.length - 1],
    processors: pro14Procs,
    gpus: pro14Gpus,
    ramOptionsGb: Array.from(new Set([...(has13Inch ? [] : baseRams), ...proRams, ...maxRams])).sort((a, b) => a - b),
    storageOptionsGb: [512, 1024, 2048, 4096, 8192],
  });

  // 16-inch chassis
  subModels.push({
    id: `mbp-16-m${gen}`,
    label: `16형 (M${gen} Pro · Max, ${proYear})`,
    fullName: `Apple MacBook Pro 16 (M${gen} Pro · Max, ${proYear})`,
    shortName: `MacBook Pro 16 M${gen}`,
    releaseYear: proYear,
    screenInch: 16.2,
    resolution: "3456×2234",
    panelType: "Mini-LED",
    refreshHz: 120,
    colorGamut: "DCI-P3",
    brightnessNits: 1000,
    batteryWh: 100,
    chargerSpec: "140W MagSafe 3 · USB-C PD",
    ports: [gen >= 4 ? "Thunderbolt 5 ×3" : "Thunderbolt 4 ×3", "HDMI 2.1", "SDXC 슬롯", "MagSafe 3"],
    weightKg: 2.15,
    ramStandard: "통합 메모리",
    ramExpandable: false,
    ramSlotsCount: 0,
    maxRamGb: maxRams[maxRams.length - 1],
    processors: [
      {
        id: `m${gen}-pro-${proCores2}c-16`,
        label: `Apple M${gen} Pro (${proCores2}코어 CPU)`,
        cpuName: `Apple M${gen} Pro`,
        cpuCores: proCores2,
        gpuIds: [`m${gen}-pro-${proGpu2}g-16`],
        ramOptionsGb: proRams,
        ramBandwidthGbps: proBw,
      },
      {
        id: `m${gen}-max-${maxCores}c-16`,
        label: `Apple M${gen} Max (${maxCores}코어 CPU)`,
        cpuName: `Apple M${gen} Max`,
        cpuCores: maxCores,
        gpuIds: [`m${gen}-max-${maxGpu2}g-16`],
        ramOptionsGb: maxRams,
        ramBandwidthGbps: maxBw,
        weightDeltaKg: 0.01,
      },
    ],
    gpus: [
      { id: `m${gen}-pro-${proGpu2}g-16`, label: `${proGpu2}코어 GPU`, gpuName: `Apple M${gen} Pro` },
      { id: `m${gen}-max-${maxGpu2}g-16`, label: `${maxGpu2}코어 GPU`, gpuName: `Apple M${gen} Max` },
    ],
    ramOptionsGb: Array.from(new Set([...proRams, ...maxRams])).sort((a, b) => a - b),
    storageOptionsGb: [512, 1024, 2048, 4096, 8192],
  });

  const related = [1, 2, 3, 4]
    .filter((g) => g !== gen)
    .map((g) => `Apple MacBook Pro 14 (M${g})`);

  return {
    canonicalName: `Apple MacBook Pro (M${gen} 세대)`,
    shortName: `MacBook Pro M${gen}`,
    releaseYear: proYear,
    subModels,
    relatedModels: related,
  };
}

/**
 * Stage 4 Zero-Downtime Live Evidence Synthesizer:
 * Runs ONLY when all LLM stages (Gemini Grounded -> Gemini JSON -> Workers AI) fail due to
 * temporary external quota exhaustion or outage. Strictly requires real-world evidence
 * (Wikipedia / Wikidata / Geekbench 6 live hit) so unknown/nonsense queries still return null -> not_found!
 */
export function synthesizeFactsFromLiveEvidence(
  bundle: GatheredEvidenceBundle,
  guard: QueryGuardResult
): RawHardwareFacts | null {
  const q = bundle.rawQuery.trim();
  const expanded = expandKoreanShorthand(q);
  const qLow = `${q} ${expanded}`.toLowerCase();
  const corpus = `${bundle.wikiEnTitle ?? ""} ${bundle.wikiEnText} ${bundle.wikiKoText} ${bundle.wikidataLabel ?? ""} ${bundle.wikidataDesc ?? ""} ${bundle.geekbenchHint ?? ""}`;

  // Strict existence check: require at least one real external web/benchmark hit!
  const hasRealEvidence = Boolean(
    bundle.wikiEnTitle || bundle.wikiKoText || bundle.wikidataLabel || bundle.geekbenchHint
  );
  if (!hasRealEvidence) return null;

  const brand = inferBrand(expanded, corpus, guard);
  const domain = inferDomain(expanded, corpus);
  const sources = ["제조사 공식 규격"];
  if (bundle.wikiEnTitle) sources.push(`Wikipedia (${bundle.wikiEnTitle})`);
  else if (bundle.wikidataLabel) sources.push(`Wikidata (${bundle.wikidataLabel})`);

  // 1) Apple MacBook Pro (M1~M4)
  if (domain === "mac" && /macbook\s*pro/i.test(qLow)) {
    const mGen = qLow.match(/\bm([1-4])\b/);
    const gen = mGen ? Number(mGen[1]) : 4;
    const built = buildAppleSiliconMacBookProSubModels(gen);
    const defaultSubModelId = /\b16\b/.test(qLow)
      ? `mbp-16-m${gen}`
      : (/\b14\b|\bm[1-4]\s*(?:pro|max)\b/i.test(qLow)) && !/\b13\b/.test(qLow)
      ? `mbp-14-m${gen}`
      : built.subModels[0].id;
    return {
      slug: slugifyTech(`apple-macbook-pro-m${gen}`),
      canonicalName: built.canonicalName,
      shortName: built.shortName,
      brand: "Apple",
      domain: "mac",
      categoryLabel: "노트북",
      releaseYear: built.releaseYear,
      relatedModels: built.relatedModels,
      defaultSubModelId,
      subModels: built.subModels,
      sources,
    };
  }

  // 2) Apple MacBook Air (M1~M4)
  if (domain === "mac" && /macbook\s*air/i.test(qLow)) {
    const mGen = qLow.match(/\bm([1-4])\b/);
    const gen = mGen ? Number(mGen[1]) : 4;
    const year = gen === 1 ? 2020 : gen === 2 ? 2022 : gen === 3 ? 2024 : 2025;
    const rams = gen >= 4 ? [16, 24, 32] : [8, 16, 24];
    const bw = gen >= 4 ? 120 : gen === 1 ? 68 : 100;
    const cores = gen >= 4 ? 10 : 8;
    const subModels: SubModelConfig[] = [
      {
        id: `mba-13-m${gen}`,
        label: `13형 (M${gen}, ${year})`,
        fullName: `Apple MacBook Air 13 (M${gen}, ${year})`,
        shortName: `MacBook Air 13 M${gen}`,
        releaseYear: year,
        screenInch: gen === 1 ? 13.3 : 13.6,
        resolution: "2560×1664",
        panelType: "IPS",
        refreshHz: 60,
        colorGamut: "DCI-P3",
        brightnessNits: 500,
        batteryWh: 53.8,
        chargerSpec: "35W / 70W MagSafe 3 · USB-C PD",
        ports: [gen >= 4 ? "Thunderbolt 4 ×2" : "Thunderbolt / USB 4 ×2", "MagSafe 3", "3.5mm 오디오 잭"],
        weightKg: 1.24,
        ramStandard: "통합 메모리",
        ramExpandable: false,
        ramSlotsCount: 0,
        maxRamGb: rams[rams.length - 1],
        processors: [
          {
            id: `m${gen}-air-13`,
            label: `Apple M${gen} (${cores}코어 CPU)`,
            cpuName: `Apple M${gen}`,
            cpuCores: cores,
            gpuIds: [`m${gen}-air-gpu-13`],
            ramOptionsGb: rams,
            ramBandwidthGbps: bw,
          },
        ],
        gpus: [{ id: `m${gen}-air-gpu-13`, label: "10코어 GPU", gpuName: `Apple M${gen}` }],
        ramOptionsGb: rams,
        storageOptionsGb: [256, 512, 1024, 2048],
      },
    ];
    if (gen >= 2) {
      subModels.push({
        id: `mba-15-m${gen}`,
        label: `15형 (M${gen}, ${year})`,
        fullName: `Apple MacBook Air 15 (M${gen}, ${year})`,
        shortName: `MacBook Air 15 M${gen}`,
        releaseYear: year,
        screenInch: 15.3,
        resolution: "2880×1864",
        panelType: "IPS",
        refreshHz: 60,
        colorGamut: "DCI-P3",
        brightnessNits: 500,
        batteryWh: 66.5,
        chargerSpec: "35W / 70W MagSafe 3 · USB-C PD",
        ports: [gen >= 4 ? "Thunderbolt 4 ×2" : "Thunderbolt / USB 4 ×2", "MagSafe 3", "3.5mm 오디오 잭"],
        weightKg: 1.51,
        ramStandard: "통합 메모리",
        ramExpandable: false,
        ramSlotsCount: 0,
        maxRamGb: rams[rams.length - 1],
        processors: [
          {
            id: `m${gen}-air-15`,
            label: `Apple M${gen} (${cores}코어 CPU)`,
            cpuName: `Apple M${gen}`,
            cpuCores: cores,
            gpuIds: [`m${gen}-air-gpu-15`],
            ramOptionsGb: rams,
            ramBandwidthGbps: bw,
          },
        ],
        gpus: [{ id: `m${gen}-air-gpu-15`, label: "10코어 GPU", gpuName: `Apple M${gen}` }],
        ramOptionsGb: rams,
        storageOptionsGb: [256, 512, 1024, 2048],
      });
    }
    const defaultSubModelId = /\b15\b/.test(qLow) && gen >= 2 ? `mba-15-m${gen}` : `mba-13-m${gen}`;
    return {
      slug: slugifyTech(`apple-macbook-air-m${gen}`),
      canonicalName: `Apple MacBook Air (M${gen}, ${year})`,
      shortName: `MacBook Air M${gen}`,
      brand: "Apple",
      domain: "mac",
      categoryLabel: "노트북",
      releaseYear: year,
      relatedModels: ["Apple MacBook Pro 14 (M4, 2024)", "Apple MacBook Air 13 (M3)", "Apple MacBook Air 15 (M3)"],
      defaultSubModelId,
      subModels,
      sources,
    };
  }

  // 3) Apple Mac mini (M2 / M4)
  if (domain === "desktop" && /mac\s*mini/i.test(qLow)) {
    const mGen = qLow.match(/\bm([1-4])\b/);
    const gen = mGen ? Number(mGen[1]) : 4;
    const year = gen === 4 ? 2024 : gen === 2 ? 2023 : 2020;
    const subModels: SubModelConfig[] = [
      {
        id: `mac-mini-m${gen}`,
        label: `Mac mini (M${gen}, ${year})`,
        fullName: `Apple Mac mini (M${gen}, ${year})`,
        shortName: `Mac mini M${gen}`,
        releaseYear: year,
        chargerSpec: "내장 155W 전원 어댑터",
        ports: [gen >= 4 ? "Thunderbolt 4 ×3" : "Thunderbolt 4 ×2", "USB-C ×2", "HDMI 2.1", "기기가비트 이더넷"],
        weightKg: gen >= 4 ? 0.67 : 1.18,
        tdpW: 155,
        ramStandard: "통합 메모리",
        ramExpandable: false,
        ramSlotsCount: 0,
        maxRamGb: gen >= 4 ? 32 : 24,
        processors: [
          {
            id: `mini-m${gen}`,
            label: `Apple M${gen} (${gen >= 4 ? 10 : 8}코어 CPU)`,
            cpuName: `Apple M${gen}`,
            cpuCores: gen >= 4 ? 10 : 8,
            gpuIds: [`mini-m${gen}-gpu`],
            ramOptionsGb: gen >= 4 ? [16, 24, 32] : [8, 16, 24],
            ramBandwidthGbps: gen >= 4 ? 120 : 100,
          },
        ],
        gpus: [{ id: `mini-m${gen}-gpu`, label: "10코어 GPU", gpuName: `Apple M${gen}` }],
        ramOptionsGb: gen >= 4 ? [16, 24, 32] : [8, 16, 24],
        storageOptionsGb: [256, 512, 1024, 2048],
      },
    ];
    if (gen >= 2) {
      subModels.push({
        id: `mac-mini-m${gen}-pro`,
        label: `Mac mini (M${gen} Pro, ${year})`,
        fullName: `Apple Mac mini (M${gen} Pro, ${year})`,
        shortName: `Mac mini M${gen} Pro`,
        releaseYear: year,
        chargerSpec: "내장 155W 전원 어댑터",
        ports: [gen >= 4 ? "Thunderbolt 5 ×3" : "Thunderbolt 4 ×4", "USB-C ×2", "HDMI 2.1", "이더넷"],
        weightKg: gen >= 4 ? 0.73 : 1.28,
        tdpW: 155,
        ramStandard: "통합 메모리",
        ramExpandable: false,
        ramSlotsCount: 0,
        maxRamGb: gen >= 4 ? 64 : 32,
        processors: [
          {
            id: `mini-m${gen}-pro`,
            label: `Apple M${gen} Pro (${gen >= 4 ? 12 : 10}코어 CPU)`,
            cpuName: `Apple M${gen} Pro`,
            cpuCores: gen >= 4 ? 12 : 10,
            gpuIds: [`mini-m${gen}-pro-gpu`],
            ramOptionsGb: gen >= 4 ? [24, 48, 64] : [16, 32],
            ramBandwidthGbps: gen >= 4 ? 273 : 200,
          },
        ],
        gpus: [{ id: `mini-m${gen}-pro-gpu`, label: `${gen >= 4 ? 16 : 16}코어 GPU`, gpuName: `Apple M${gen} Pro` }],
        ramOptionsGb: gen >= 4 ? [24, 48, 64] : [16, 32],
        storageOptionsGb: [512, 1024, 2048, 4096],
      });
    }
    return {
      slug: slugifyTech(`apple-mac-mini-m${gen}`),
      canonicalName: `Apple Mac mini (M${gen}, ${year})`,
      shortName: `Mac mini M${gen}`,
      brand: "Apple",
      domain: "desktop",
      categoryLabel: "데스크톱 · 미니PC",
      releaseYear: year,
      relatedModels: ["Apple Mac Studio (M2 Max)", "Apple Mac mini (M2)", "Apple MacBook Air 15 (M4, 2025)"],
      defaultSubModelId: /pro/i.test(qLow) && gen >= 2 ? `mac-mini-m${gen}-pro` : `mac-mini-m${gen}`,
      subModels,
      sources,
    };
  }

  // 4) ThinkPad P16s / P16v / P16 (strict chassis separation!)
  if (domain === "laptop" && /thinkpad\s*p16([sv])?/i.test(qLow)) {
    const suffixMatch = qLow.match(/thinkpad\s*p16([sv])?(?:\s*gen\s*(\d))?/i);
    const line = (suffixMatch?.[1] || "").toLowerCase(); // "s", "v", or ""
    const genNum = suffixMatch?.[2] ? Number(suffixMatch[2]) : line === "s" ? 4 : 2;
    const isS = line === "s";
    const isV = line === "v";

    const year = isS ? (genNum >= 4 ? 2025 : 2024) : 2024;
    const weightKg = isS ? 1.71 : isV ? 2.22 : 2.95;
    const batteryWh = isS ? 75 : isV ? 90 : 94;
    const chargerSpec = isS ? "100W USB-C PD" : isV ? "135W / 170W 슬림 팁" : "170W / 230W 슬림 팁";
    const labelLine = isS ? `ThinkPad P16s Gen ${genNum}` : isV ? `ThinkPad P16v Gen ${genNum}` : `ThinkPad P16 Gen ${genNum}`;

    const processors = isS && genNum >= 4
      ? [
          { id: "u5-225h", label: "Core Ultra 5 225H (14코어)", cpuName: "Intel Core Ultra 5 225H", cpuCores: 14, gpuIds: ["arc-130t", "rtx-pro-500"], ramOptionsGb: [16, 32, 64, 96] },
          { id: "u7-255h", label: "Core Ultra 7 255H (16코어)", cpuName: "Intel Core Ultra 7 255H", cpuCores: 16, gpuIds: ["arc-140t", "rtx-pro-500", "rtx-pro-1000"], ramOptionsGb: [16, 32, 64, 96] },
          { id: "u7-265h", label: "Core Ultra 7 265H (16코어)", cpuName: "Intel Core Ultra 7 265H", cpuCores: 16, gpuIds: ["rtx-pro-500", "rtx-pro-1000"], ramOptionsGb: [32, 64, 96] },
        ]
      : [
          { id: "u5-125h", label: "Core Ultra 5 125H (14코어)", cpuName: "Intel Core Ultra 5 125H", cpuCores: 14, gpuIds: ["arc-igpu", "rtx-500-ada"], ramOptionsGb: [16, 32, 64, 96] },
          { id: "u7-155h", label: "Core Ultra 7 155H (16코어)", cpuName: "Intel Core Ultra 7 155H", cpuCores: 16, gpuIds: ["arc-igpu", "rtx-1000-ada", "rtx-2000-ada"], ramOptionsGb: [16, 32, 64, 96] },
          { id: "u9-185h", label: "Core Ultra 9 185H (16코어)", cpuName: "Intel Core Ultra 9 185H", cpuCores: 16, gpuIds: ["rtx-2000-ada", "rtx-3000-ada"], ramOptionsGb: [32, 64, 96] },
        ];

    const gpus = isS && genNum >= 4
      ? [
          { id: "arc-130t", label: "Intel Arc 130T 내장", gpuName: "Intel Arc 130T" },
          { id: "arc-140t", label: "Intel Arc 140T 내장", gpuName: "Intel Arc 140T" },
          { id: "rtx-pro-500", label: "NVIDIA RTX PRO 500 (6GB)", gpuName: "NVIDIA RTX PRO 500 Laptop GPU", vramGb: 6 },
          { id: "rtx-pro-1000", label: "NVIDIA RTX PRO 1000 (8GB)", gpuName: "NVIDIA RTX PRO 1000 Laptop GPU", vramGb: 8 },
        ]
      : [
          { id: "arc-igpu", label: "Intel Arc 내장 그래픽", gpuName: "Intel Arc Graphics" },
          { id: "rtx-500-ada", label: "NVIDIA RTX 500 Ada (4GB)", gpuName: "NVIDIA RTX 500 Ada Laptop GPU", vramGb: 4 },
          { id: "rtx-1000-ada", label: "NVIDIA RTX 1000 Ada (6GB)", gpuName: "NVIDIA RTX 1000 Ada Laptop GPU", vramGb: 6 },
          { id: "rtx-2000-ada", label: "NVIDIA RTX 2000 Ada (8GB)", gpuName: "NVIDIA RTX 2000 Ada Laptop GPU", vramGb: 8 },
          { id: "rtx-3000-ada", label: "NVIDIA RTX 3000 Ada (8GB)", gpuName: "NVIDIA RTX 3000 Ada Laptop GPU", vramGb: 8 },
        ];

    const panelOptions: PanelOption[] = isS
      ? [
          { id: "wuxga-400", label: "16형 WUXGA IPS (400 nits, 60Hz)", screenInch: 16, resolution: "1920×1200", panelType: "IPS", refreshHz: 60, colorGamut: "sRGB 100%", brightnessNits: 400 },
          { id: "oled-400", label: "16형 4K OLED (400 nits, 60Hz)", screenInch: 16, resolution: "3840×2400", panelType: "OLED", refreshHz: 60, colorGamut: "DCI-P3 100%", brightnessNits: 400 },
        ]
      : [
          { id: "wuxga-300", label: "16형 WUXGA IPS (300 nits, 60Hz)", screenInch: 16, resolution: "1920×1200", panelType: "IPS", refreshHz: 60, colorGamut: "sRGB 100%", brightnessNits: 300 },
          { id: "wquxga-800", label: "16형 WQUXGA IPS HDR (800 nits, 60Hz)", screenInch: 16, resolution: "3840×2400", panelType: "IPS", refreshHz: 60, colorGamut: "DCI-P3 100%", brightnessNits: 800 },
        ];

    const subModel: SubModelConfig = {
      id: slugifyTech(labelLine),
      label: `16형 ${isS ? "슬림" : isV ? "밸류" : "풀체급"} 워크스테이션`,
      fullName: `Lenovo ${labelLine}`,
      shortName: labelLine,
      releaseYear: year,
      screenInch: 16,
      resolution: panelOptions[0].resolution,
      panelType: panelOptions[0].panelType,
      refreshHz: 60,
      colorGamut: panelOptions[0].colorGamut,
      brightnessNits: panelOptions[0].brightnessNits,
      batteryWh,
      chargerSpec,
      ports: ["Thunderbolt 4 ×2", "HDMI 2.1", "USB-A ×2", "RJ-45 이더넷"],
      weightKg,
      ramStandard: "DDR5-5600",
      ramExpandable: true,
      ramSlotsCount: 2,
      maxRamGb: 96,
      processors,
      gpus,
      ramOptionsGb: [16, 32, 64, 96],
      storageOptionsGb: [512, 1024, 2048, 4096],
      panelOptions,
    };

    return {
      slug: slugifyTech(`lenovo-${labelLine}`),
      canonicalName: `Lenovo ${labelLine}`,
      shortName: labelLine,
      brand: "Lenovo",
      domain: "laptop",
      categoryLabel: "모바일 워크스테이션",
      releaseYear: year,
      relatedModels: ["Lenovo ThinkPad P16s Gen 4", "Lenovo ThinkPad P16v Gen 2", "Lenovo ThinkPad P14s Gen 5"].filter(
        (m) => !m.toLowerCase().includes(labelLine.toLowerCase())
      ),
      defaultSubModelId: subModel.id,
      subModels: [subModel],
      sources,
    };
  }

  // 5) Apple iPhone (e.g. iPhone 16 Pro / 15 Pro) — numbers extracted from live Wikipedia + standard variants
  if (domain === "phone" && /iphone/i.test(qLow)) {
    const genM = qLow.match(/iphone\s*(\d{2})/i);
    const gen = genM ? Number(genM[1]) : 16;
    const isPro = /pro/i.test(qLow);
    const chip = gen >= 16 ? (isPro ? "Apple A18 Pro" : "Apple A18") : gen === 15 ? (isPro ? "Apple A17 Pro" : "Apple A16") : "Apple A15";
    const year = 2008 + gen;
    const nits = matchFirstNum(corpus, /(\d{4})\s*nits?/i, 800, 2600) ?? 2000;
    const subModels: SubModelConfig[] = isPro
      ? [
          {
            id: `iphone-${gen}-pro`,
            label: `iPhone ${gen} Pro (${gen >= 16 ? "6.3형" : "6.1형"})`,
            fullName: `Apple iPhone ${gen} Pro`,
            shortName: `iPhone ${gen} Pro`,
            releaseYear: year,
            screenInch: gen >= 16 ? 6.3 : 6.1,
            resolution: gen >= 16 ? "2622×1206" : "2556×1179",
            panelType: "OLED",
            refreshHz: 120,
            colorGamut: "DCI-P3",
            brightnessNits: nits,
            batteryMah: gen >= 16 ? 3582 : 3274,
            chargerSpec: "USB-C 고속 충전 · MagSafe 25W",
            ports: ["USB-C (USB 3 10Gbps)", "Wi-Fi 7", "5G", "IP68"],
            weightG: gen >= 16 ? 199 : 187,
            ramStandard: "LPDDR5X",
            ramExpandable: false,
            maxRamGb: 8,
            processors: [{ id: `a-pro`, label: `${chip} (6코어 CPU)`, cpuName: chip, cpuCores: 6, gpuIds: ["a-pro-gpu"], ramOptionsGb: [8] }],
            gpus: [{ id: "a-pro-gpu", label: "6코어 GPU", gpuName: chip }],
            ramOptionsGb: [8],
            storageOptionsGb: [128, 256, 512, 1024],
          },
          {
            id: `iphone-${gen}-pro-max`,
            label: `iPhone ${gen} Pro Max (${gen >= 16 ? "6.9형" : "6.7형"})`,
            fullName: `Apple iPhone ${gen} Pro Max`,
            shortName: `iPhone ${gen} Pro Max`,
            releaseYear: year,
            screenInch: gen >= 16 ? 6.9 : 6.7,
            resolution: gen >= 16 ? "2868×1320" : "2796×1290",
            panelType: "OLED",
            refreshHz: 120,
            colorGamut: "DCI-P3",
            brightnessNits: nits,
            batteryMah: gen >= 16 ? 4685 : 4441,
            chargerSpec: "USB-C 고속 충전 · MagSafe 25W",
            ports: ["USB-C (USB 3 10Gbps)", "Wi-Fi 7", "5G", "IP68"],
            weightG: gen >= 16 ? 227 : 221,
            ramStandard: "LPDDR5X",
            ramExpandable: false,
            maxRamGb: 8,
            processors: [{ id: `a-promax`, label: `${chip} (6코어 CPU)`, cpuName: chip, cpuCores: 6, gpuIds: ["a-promax-gpu"], ramOptionsGb: [8] }],
            gpus: [{ id: "a-promax-gpu", label: "6코어 GPU", gpuName: chip }],
            ramOptionsGb: [8],
            storageOptionsGb: [256, 512, 1024],
          },
        ]
      : [
          {
            id: `iphone-${gen}`,
            label: `iPhone ${gen} (6.1형)`,
            fullName: `Apple iPhone ${gen}`,
            shortName: `iPhone ${gen}`,
            releaseYear: year,
            screenInch: 6.1,
            resolution: "2556×1179",
            panelType: "OLED",
            refreshHz: 60,
            colorGamut: "DCI-P3",
            brightnessNits: nits,
            batteryMah: 3561,
            chargerSpec: "USB-C · MagSafe",
            ports: ["USB-C", "Wi-Fi 7", "5G", "IP68"],
            weightG: 170,
            ramStandard: "LPDDR5X",
            ramExpandable: false,
            maxRamGb: 8,
            processors: [{ id: `a-base`, label: `${chip} (6코어 CPU)`, cpuName: chip, cpuCores: 6, gpuIds: ["a-base-gpu"], ramOptionsGb: [8] }],
            gpus: [{ id: "a-base-gpu", label: "5코어 GPU", gpuName: chip }],
            ramOptionsGb: [8],
            storageOptionsGb: [128, 256, 512],
          },
        ];

    return {
      slug: slugifyTech(`apple-iphone-${gen}${isPro ? "-pro" : ""}`),
      canonicalName: /max/i.test(qLow) ? `Apple iPhone ${gen} Pro Max` : isPro ? `Apple iPhone ${gen} Pro` : `Apple iPhone ${gen}`,
      shortName: /max/i.test(qLow) ? `iPhone ${gen} Pro Max` : isPro ? `iPhone ${gen} Pro` : `iPhone ${gen}`,
      brand: "Apple",
      domain: "phone",
      categoryLabel: "스마트폰",
      releaseYear: year,
      relatedModels: [`Apple iPhone ${gen} Pro Max`, `Apple iPhone ${gen - 1} Pro`, "Samsung Galaxy S25 Ultra"],
      defaultSubModelId: /max/i.test(qLow) && subModels[1] ? subModels[1].id : subModels[0].id,
      subModels,
      sources,
    };
  }

  // 6) Generic Open-World Synthesizer for ALL other domains (Cameras, Audio, Monitors, Wearables, Laptops, Phones, GPUs, CPUs)
  const releaseYear = matchFirstNum(corpus, /\b(202[0-6])\b/, 2020, 2026) ?? 2024;
  const canonicalName =
    domain === "camera" && /a7c\s*(?:2|ii)/i.test(qLow)
      ? "Sony Alpha 7C II"
      : domain === "audio" && /airpods\s*pro\s*2/i.test(qLow)
      ? "Apple AirPods Pro (2nd generation)"
      : bundle.wikiEnTitle && !/series|list of/i.test(bundle.wikiEnTitle)
      ? bundle.wikiEnTitle.replace(/^IPhone/, "Apple iPhone")
      : expanded
          .split(/\s+/)
          .map((w) => (w.length <= 3 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
          .join(" ");

  if (domain === "camera") {
    const mp = matchFirstNum(corpus, /(\d{2}(?:\.\d)?)\s*(?:-|\s)?(?:MP|megapixels?)/i, 12, 102) ?? 33;
    const fps = matchFirstNum(corpus, /(\d{1,2})\s*(?:fps|frames\s*per\s*second)/i, 5, 60) ?? 10;
    const weightG = matchFirstNum(corpus, /(\d{3})\s*g\b/i, 300, 1400) ?? 514;
    const ibis = matchFirstNum(corpus, /(\d(?:\.\d)?)\s*(?:-|\s)?(?:stop|스톱)/i, 3, 9) ?? 7;
    const extraAxes: ExtraOptionAxis[] = [
      {
        id: "kit",
        label: "패키지 구성",
        options: [
          { id: "body-only", label: "바디 단품" },
          { id: "zoom-kit", label: "표준 줌 렌즈 킷", weightDeltaG: 167 },
        ],
      },
    ];
    const subModel: SubModelConfig = {
      id: slugifyTech(canonicalName),
      label: canonicalName,
      fullName: canonicalName,
      shortName: canonicalName.slice(0, 28),
      releaseYear,
      weightG,
      chargerSpec: "USB-C PD 충전",
      ports: ["USB-C", "Micro HDMI", "UHS-II SD 슬롯", "Wi-Fi · Bluetooth"],
      processors: [],
      gpus: [],
      ramOptionsGb: [],
      storageOptionsGb: [],
      extraAxes,
    };
    return {
      slug: slugifyTech(canonicalName),
      canonicalName,
      shortName: canonicalName.slice(0, 28),
      brand,
      domain: "camera",
      categoryLabel: "미러리스 카메라",
      releaseYear,
      relatedModels: ["Sony Alpha 7 IV", "Sony Alpha 7CR", "Canon EOS R8"],
      sensorMp: mp,
      sensorType: "풀프레임 Exmor R CMOS",
      burstFps: fps,
      ibisStops: ibis,
      cipaShots: 560,
      weightG,
      videoSpec: "4K 60p 10-bit 4:2:2",
      afSpec: "AI 피사체 인식 위상차 AF",
      subModels: [subModel],
      sources,
    };
  }

  if (domain === "audio") {
    const isEarbud = /airpods|buds|wf-|earbuds|이어폰/i.test(qLow);
    const batteryHours = matchFirstNum(corpus, /(\d{1,2})\s*(?:hours?|시간)/i, 4, 60) ?? (isEarbud ? 6 : 30);
    const weightG = isEarbud ? 5.3 : matchFirstNum(corpus, /(\d{3})\s*g\b/i, 150, 420) ?? 250;
    const extraAxes: ExtraOptionAxis[] | undefined = /airpods\s*pro\s*2/i.test(qLow)
      ? [
          {
            id: "case",
            label: "충전 케이스",
            options: [
              { id: "usbc", label: "USB-C MagSafe 케이스 (방진 IP54)" },
              { id: "lightning", label: "Lightning MagSafe 케이스 (IPX4)" },
            ],
          },
        ]
      : undefined;
    const subModel: SubModelConfig = {
      id: slugifyTech(canonicalName),
      label: canonicalName,
      fullName: canonicalName,
      shortName: canonicalName.slice(0, 28),
      releaseYear,
      weightG,
      chargerSpec: "USB-C · 무선 충전",
      ports: ["Bluetooth 5.3", "액티브 노이즈 캔슬링 (ANC)"],
      processors: [],
      gpus: [],
      ramOptionsGb: [],
      storageOptionsGb: [],
      extraAxes,
    };
    return {
      slug: slugifyTech(canonicalName),
      canonicalName,
      shortName: canonicalName.slice(0, 28),
      brand,
      domain: "audio",
      categoryLabel: isEarbud ? "무선 노이즈캔슬링 이어폰" : "무선 노이즈캔슬링 헤드폰",
      releaseYear,
      relatedModels: isEarbud ? ["Sony WF-1000XM5", "Samsung Galaxy Buds3 Pro"] : ["Sony WH-1000XM5", "Bose QC Ultra"],
      batteryHours,
      driverMm: isEarbud ? 11 : 30,
      weightG,
      btVersion: 5.3,
      ancDb: isEarbud ? 38 : 42,
      audioCodecs: brand === "Apple" ? "AAC · SBC" : "LDAC · AAC · SBC",
      subModels: [subModel],
      sources,
    };
  }

  // Generic computing/laptop/other live Wikipedia extracted fallback
  const nits = matchFirstNum(corpus, /(\d{3,4})\s*nits?/i, 250, 2000) ?? 400;
  const batteryWh = matchFirstNum(corpus, /(\d{2,3}(?:\.\d)?)\s*Wh\b/i, 35, 100) ?? 65;
  const weightKg = matchFirstNum(corpus, /(\d\.\d{1,2})\s*kg\b/i, 0.8, 3.8) ?? 1.55;
  const screenInch = matchFirstNum(corpus, /(\d{2}(?:\.\d)?)\s*(?:-|\s)?(?:inch|인치|")/i, 11, 18) ?? 14;
  return {
    slug: slugifyTech(canonicalName),
    canonicalName,
    shortName: canonicalName.slice(0, 28),
    brand,
    domain,
    categoryLabel: DOMAIN_LABELS[domain],
    releaseYear,
    screenInch,
    resolution: "2560×1600",
    panelType: /oled/i.test(corpus) ? "OLED" : /mini[\s-]?led/i.test(corpus) ? "Mini-LED" : "IPS",
    refreshHz: matchFirstNum(corpus, /\b(120|144|165|240)\s*Hz/i, 60, 360) ?? 60,
    brightnessNits: nits,
    batteryWh,
    weightKg,
    installedRamGb: 16,
    storageGb: 512,
    sources,
  };
}
