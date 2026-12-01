import { CATEGORY_LABEL, detectCategory } from "./category";
import type {
  CategoryKey,
  Checkpoint,
  DataKind,
  DeviceOptionCatalog,
  DeviceProfile,
  PriceBand,
  RamSlotType,
  RegionSku,
  RivalRelation,
  SpecGroup,
  SpecItem,
  SpecPin,
  SuggestedRival,
} from "./types";

const FORBIDDEN_SCORE_KEY_RE =
  /^(?:score|total_?score|overall_?score|rating|stars?|grade|rank_?score|점수|종합\s*점수|별점|평점)$/i;

const FORBIDDEN_PROSE_RE =
  /^(?:summary_?fact|wiki_?summary|page_?summary|overview_?text|공개\s*문서\s*개요|확인된\s*공개\s*문서\s*요약|위키백과\s*요약|문서\s*요약)$/i;

const UNKNOWN_VALUE_RE =
  /^(?:null|undefined|n\/a|na|unknown|tbd|none|-|—|미정|미확인|확인\s*불가|알\s*수\s*없음|미계측|정보\s*없음)$/i;

const VALID_DATA_KINDS = new Set<DataKind>(["measured", "claimed", "fact"]);
const VALID_CATEGORIES = new Set<CategoryKey>(Object.keys(CATEGORY_LABEL) as CategoryKey[]);
const VALID_REGIONS = new Set<RegionSku>(["kr_official", "cn_import", "global"]);
const VALID_RELATIONS = new Set<RivalRelation>(["전작", "상위기", "경쟁기", "대안폼팩터"]);

/**
 * Balanced JSON extractor resilient to markdown code fences, broken fences,
 * prose wrappers, smart quotes, and trailing commas.
 */
export function extractJson(raw: string): unknown | null {
  if (!raw || typeof raw !== "string") return null;

  let text = raw
    .replace(/\uFEFF/g, "")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .trim();

  // Strip ```json ... ``` or unclosed ```json fences
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)(?:```|$)/i);
  if (fenceMatch && fenceMatch[1].trim().startsWith("{")) {
    text = fenceMatch[1].trim();
  }

  const tryParse = (candidate: string): unknown | null => {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try removing trailing commas before } or ]
      const cleaned = candidate.replace(/,\s*([}\]])/g, "$1");
      try {
        return JSON.parse(cleaned);
      } catch {
        return null;
      }
    }
  };

  const direct = tryParse(text);
  if (direct !== null) return direct;

  // Balanced scanner for first valid JSON object or array
  for (let start = 0; start < text.length; start++) {
    const open = text[start];
    if (open !== "{" && open !== "[") continue;
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === "\\") {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === open) {
        depth++;
      } else if (ch === close) {
        depth--;
        if (depth === 0) {
          const slice = text.slice(start, i + 1);
          const parsed = tryParse(slice);
          if (parsed !== null) return parsed;
          break;
        }
      }
    }
  }

  return null;
}

export function sanitizeUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (/^(?:example\.com|localhost|127\.0\.0\.1)$/i.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function cleanStr(v: unknown, maxLen = 400): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  if (!s) return null;
  return s.length > maxLen ? `${s.slice(0, maxLen - 1)}…` : s;
}

function normalizeKey(raw: unknown, fallbackLabel: string): string {
  const base = typeof raw === "string" && raw.trim() ? raw.trim() : fallbackLabel;
  return base
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60) || "spec_item";
}

const NUMERIC_SPEC_KEYS = new Set([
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
  "ram_gb",
  "storage_gb",
  "display_size",
  "brightness_nits",
  "refresh_hz",
  "display_delta_e",
  "display_pwm_hz",
  "battery_hours",
  "battery_wh",
  "battery_mah",
  "charging_w",
  "power_idle_w",
  "power_load_w",
  "noise_dba",
  "weight_g",
  "mic_count",
  "driver_mm",
  "impedance_ohm",
  "sensor_area_mm2",
  "sensor_mp",
  "aperture_f",
  "burst_fps",
  "battery_shots",
  "audio_io",
  "step_sequencer",
  "price_krw",
]);

function inferRawNumber(key: string, value: string | null, rawField: unknown): number | null {
  if (value === null) return null;
  if (typeof rawField === "number" && Number.isFinite(rawField)) return rawField;
  if (typeof rawField === "string") {
    const cleanedNum = Number(rawField.replace(/,/g, "").trim());
    if (rawField.trim() !== "" && Number.isFinite(cleanedNum)) return cleanedNum;
  }
  if (!NUMERIC_SPEC_KEYS.has(key)) return null;

  const clean = value.replace(/,/g, "");
  if (key === "weight_g") {
    const kg = clean.match(/(\d+(?:\.\d+)?)\s*kg\b/i);
    if (kg) return Math.round(Number(kg[1]) * 1000);
    const g = clean.match(/(\d+(?:\.\d+)?)\s*g\b/i);
    if (g) return Math.round(Number(g[1]));
  }
  if (key === "storage_gb") {
    const tb = clean.match(/(\d+(?:\.\d+)?)\s*TB\b/i);
    if (tb) return Math.round(Number(tb[1]) * 1000);
  }
  if (key === "aperture_f") {
    const f = clean.match(/f\/(\d+(?:\.\d+)?)/i);
    if (f) return Number(f[1]);
  }
  if (key === "battery_wh") {
    const wh = clean.match(/(\d+(?:\.\d+)?)\s*Wh\b/i);
    if (wh) return Number(wh[1]);
  }
  if (key === "battery_mah") {
    const mah = clean.match(/(\d+(?:\.\d+)?)\s*mAh\b/i);
    if (mah) return Number(mah[1]);
  }
  const m = clean.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

const WH_CAPABLE_CATEGORIES = new Set<CategoryKey>(["laptop", "umpc", "tablet", "desktop_pc", "mini_pc"]);

export function sanitizeSpecGroups(raw: unknown, categoryHint?: CategoryKey): SpecGroup[] {
  if (!Array.isArray(raw)) return [];
  const groups: SpecGroup[] = [];

  for (const g of raw) {
    if (!g || typeof g !== "object") continue;
    const obj = g as Record<string, unknown>;
    const groupName = cleanStr(obj.group ?? obj.name ?? obj.title, 80);
    if (!groupName || FORBIDDEN_SCORE_KEY_RE.test(groupName) || FORBIDDEN_PROSE_RE.test(groupName)) continue;

    const rawItems = Array.isArray(obj.items) ? obj.items : [];
    const seenKeys = new Set<string>();
    const items: SpecItem[] = [];

    for (const it of rawItems) {
      if (!it || typeof it !== "object") continue;
      const rec = it as Record<string, unknown>;
      let label = cleanStr(rec.label ?? rec.name, 80);
      if (!label || FORBIDDEN_SCORE_KEY_RE.test(label) || FORBIDDEN_PROSE_RE.test(label)) continue;

      let key = normalizeKey(rec.key, label);
      if (FORBIDDEN_SCORE_KEY_RE.test(key) || FORBIDDEN_PROSE_RE.test(key)) continue;

      const rawVal = rec.value;
      let value: string | null = null;
      if (typeof rawVal === "string") {
        const t = rawVal.replace(/\s+/g, " ").trim();
        value = t && !UNKNOWN_VALUE_RE.test(t) ? t.slice(0, 220) : null;
      } else if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
        value = String(rawVal);
      }

      let unit = value !== null ? cleanStr(rec.unit, 24) : null;
      let rawNumber = inferRawNumber(key, value, rec.rawNumber);

      // Strict battery unit guard: NEVER tag Wh values or < 500 laptop/UMPC/tablet numbers as mAh
      if (key === "battery_mah" || key === "battery" || key === "battery_capacity") {
        const valueHasWh = Boolean(value && /\b\d+(?:\.\d+)?\s*Wh\b/i.test(value));
        const unitIsWh = Boolean(unit && /^wh$/i.test(unit));
        const valueHasMah = Boolean(value && /\b\d+(?:,\d+)*\s*mAh\b/i.test(value));
        const sub500NonPhone =
          rawNumber !== null &&
          rawNumber > 0 &&
          rawNumber < 500 &&
          !valueHasMah &&
          (!categoryHint || WH_CAPABLE_CATEGORIES.has(categoryHint));

        if (valueHasWh || unitIsWh || sub500NonPhone) {
          key = "battery_wh";
          unit = "Wh";
          if (valueHasWh && value) {
            const mWh = value.match(/(\d+(?:\.\d+)?)\s*Wh\b/i);
            if (mWh) rawNumber = Number(mWh[1]);
          }
          if (rawNumber !== null && value && !/Wh/i.test(value)) {
            value = `${rawNumber}Wh`;
          }
          if (value && /mAh/i.test(value) && sub500NonPhone) {
            value = value.replace(/mAh/gi, "Wh");
          }
          if (!label || /mAh/i.test(label)) {
            label = "배터리 용량";
          }
        }
      } else if (key === "battery_wh") {
        unit = value !== null ? "Wh" : null;
        if (value && /mAh/i.test(value) && rawNumber !== null && rawNumber < 500) {
          value = `${rawNumber}Wh`;
        }
      }

      if (seenKeys.has(key)) continue;

      const dataKindRaw = typeof rec.dataKind === "string" ? rec.dataKind.toLowerCase().trim() : "fact";
      const dataKind: DataKind = VALID_DATA_KINDS.has(dataKindRaw as DataKind) ? (dataKindRaw as DataKind) : "fact";

      seenKeys.add(key);
      items.push({
        key,
        label,
        category: cleanStr(rec.category, 60) ?? groupName,
        value,
        rawNumber,
        unit,
        dataKind,
        lifeTip: cleanStr(rec.lifeTip, 260),
        sourceName: cleanStr(rec.sourceName, 80),
        sourceUrl: sanitizeUrl(rec.sourceUrl),
      });
    }

    if (items.length > 0) {
      groups.push({ group: groupName, items });
    }
  }

  return groups;
}

function sanitizePriceBands(raw: unknown): PriceBand[] {
  if (!Array.isArray(raw)) return [];
  const validLabels = new Set(["신품", "직구", "중고"]);
  const out: PriceBand[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const label = typeof rec.label === "string" && validLabels.has(rec.label) ? (rec.label as PriceBand["label"]) : "신품";
    const text = cleanStr(rec.text, 120);
    if (!text) continue;
    out.push({
      label,
      text,
      sourceName: cleanStr(rec.sourceName, 60),
      sourceUrl: sanitizeUrl(rec.sourceUrl),
    });
  }
  return out.slice(0, 4);
}

function sanitizeCheckpoints(raw: unknown): Checkpoint[] {
  if (!Array.isArray(raw)) return [];
  const validSev = new Set(["info", "warn", "critical"]);
  const out: Checkpoint[] = [];
  for (const c of raw) {
    if (!c || typeof c !== "object") continue;
    const rec = c as Record<string, unknown>;
    const title = cleanStr(rec.title, 100);
    const detail = cleanStr(rec.detail, 320);
    if (!title || !detail) continue;
    const severity =
      typeof rec.severity === "string" && validSev.has(rec.severity) ? (rec.severity as Checkpoint["severity"]) : "info";
    const regions = Array.isArray(rec.regions)
      ? (rec.regions.filter((r): r is RegionSku => typeof r === "string" && VALID_REGIONS.has(r as RegionSku)) as RegionSku[])
      : undefined;
    out.push({
      title,
      detail,
      severity,
      ...(regions && regions.length > 0 ? { regions } : {}),
    });
  }
  return out.slice(0, 8);
}

function sanitizeRivals(raw: unknown, selfName: string): SuggestedRival[] {
  if (!Array.isArray(raw)) return [];
  const selfNorm = selfName.toLowerCase().trim();
  const seen = new Set<string>();
  const out: SuggestedRival[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const rec = r as Record<string, unknown>;
    const name = cleanStr(rec.name, 90);
    const reason = cleanStr(rec.reason, 180) ?? "동일 목적 비교 후보";
    if (!name || name.toLowerCase() === selfNorm || seen.has(name.toLowerCase())) continue;
    const relRaw = typeof rec.relation === "string" ? rec.relation.trim() : "경쟁기";
    const relation: RivalRelation = VALID_RELATIONS.has(relRaw as RivalRelation)
      ? (relRaw as RivalRelation)
      : "경쟁기";
    seen.add(name.toLowerCase());
    out.push({ name, relation, reason });
  }
  return out.slice(0, 4);
}

const VALID_SLOT_TYPES = new Set<RamSlotType>([
  "sodimm_upgradeable",
  "soldered_fixed",
  "dimm_upgradeable",
  "unknown",
]);

function sanitizeOptionCatalog(raw: unknown): DeviceOptionCatalog | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;

  const cleanList = (arr: unknown, maxItems = 8): string[] | undefined => {
    if (!Array.isArray(arr)) return undefined;
    const seen = new Set<string>();
    const out: string[] = [];
    for (const v of arr) {
      const s = cleanStr(v, 90);
      if (!s) continue;
      const key = s.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(s);
      if (out.length >= maxItems) break;
    }
    return out.length > 0 ? out : undefined;
  };

  const cleanNumList = (arr: unknown, min: number, max: number): number[] | undefined => {
    if (!Array.isArray(arr)) return undefined;
    const set = new Set<number>();
    for (const v of arr) {
      const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^0-9.]/g, "")) : NaN;
      if (Number.isFinite(n) && n >= min && n <= max) set.add(Math.round(n));
    }
    return set.size > 0 ? Array.from(set).sort((a, b) => a - b) : undefined;
  };

  const cpuOptions = cleanList(obj.cpuOptions, 8);
  const gpuOptions = cleanList(obj.gpuOptions, 8);
  const ramOptionsGb = cleanNumList(obj.ramOptionsGb, 4, 512);
  const storageOptionsGb = cleanNumList(obj.storageOptionsGb, 64, 16384);
  const ramSlotType =
    typeof obj.ramSlotType === "string" && VALID_SLOT_TYPES.has(obj.ramSlotType as RamSlotType)
      ? (obj.ramSlotType as RamSlotType)
      : undefined;
  const ramStandard = cleanStr(obj.ramStandard, 40) ?? undefined;
  const maxRamRaw = typeof obj.maxRamGb === "number" ? obj.maxRamGb : Number(obj.maxRamGb);
  const maxRamGb = Number.isFinite(maxRamRaw) && maxRamRaw >= 4 && maxRamRaw <= 1024 ? Math.round(maxRamRaw) : undefined;

  if (!cpuOptions && !gpuOptions && !ramOptionsGb && !storageOptionsGb && !ramSlotType && !ramStandard && !maxRamGb) {
    return undefined;
  }

  return {
    ...(cpuOptions ? { cpuOptions } : {}),
    ...(gpuOptions ? { gpuOptions } : {}),
    ...(ramOptionsGb ? { ramOptionsGb } : {}),
    ...(storageOptionsGb ? { storageOptionsGb } : {}),
    ...(ramSlotType ? { ramSlotType } : {}),
    ...(ramStandard ? { ramStandard } : {}),
    ...(maxRamGb ? { maxRamGb } : {}),
  };
}

function sanitizeSpecPin(raw: unknown): SpecPin | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const rawQuery = cleanStr(obj.rawQuery, 160);
  const baseQuery = cleanStr(obj.baseQuery, 160);
  if (!rawQuery || !baseQuery) return undefined;
  const ramGb = typeof obj.ramGb === "number" && Number.isFinite(obj.ramGb) ? obj.ramGb : undefined;
  const storageGb = typeof obj.storageGb === "number" && Number.isFinite(obj.storageGb) ? obj.storageGb : undefined;
  const cpuHint = cleanStr(obj.cpuHint, 80) ?? undefined;
  const gpuHint = cleanStr(obj.gpuHint, 80) ?? undefined;
  return {
    rawQuery,
    baseQuery,
    ...(ramGb !== undefined ? { ramGb } : {}),
    ...(storageGb !== undefined ? { storageGb } : {}),
    ...(cpuHint ? { cpuHint } : {}),
    ...(gpuHint ? { gpuHint } : {}),
  };
}

/**
 * Splits ambiguous catalog strings like "Intel Core Ultra 7 155H / 165H 또는 Intel Core Ultra 9 185H"
 * into clean individual option candidates while preserving single-chip descriptions like "8코어 CPU / 10코어 GPU".
 */
export function splitAmbiguousChipString(raw: string): string[] {
  const cleaned = raw
    .replace(/^(?:최대|최고|up\s*to)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return [];

  // Don't split core-count descriptions like "Apple M4 (10코어 CPU / 10코어 GPU)"
  const hasOr = /(?:또는|혹은|\bor\b)/i.test(cleaned);
  const hasModelSlash =
    /\b(?:125H|135H|155H|165H|185H|225H|255H|258V|265H|285H|7840HS|8845HS|HX\s*370|i[579]-\d+|Ultra\s*[579]|RTX\s*\d{3,4})\b\s*\/\s*(?:\d{3}[A-Z]{1,2}|Intel|AMD|NVIDIA|RTX|Ultra|Core|Ryzen|Radeon|Arc)/i.test(
      cleaned
    );

  if (!hasOr && !hasModelSlash) {
    return [cleaned];
  }

  const primaryParts = cleaned
    .split(/\s*(?:또는|혹은|\bor\b)\s*/i)
    .map((s) => s.replace(/^(?:최대|최고|up\s*to)\s+/i, "").trim())
    .filter(Boolean);

  const expanded: string[] = [];
  for (const part of primaryParts) {
    // Handle shorthand slash like "Intel Core Ultra 7 155H / 165H" -> ["Intel Core Ultra 7 155H", "Intel Core Ultra 7 165H"]
    const slashMatch = part.match(/^(.+?\s)(\d{3,5}[A-Z]{1,2})\s*\/\s*(\d{3,5}[A-Z]{1,2})(.*)$/i);
    if (slashMatch) {
      const prefix = slashMatch[1].trim();
      const tail = slashMatch[4].trim();
      expanded.push(`${prefix} ${slashMatch[2]}${tail ? ` ${tail}` : ""}`.trim());
      expanded.push(`${prefix} ${slashMatch[3]}${tail ? ` ${tail}` : ""}`.trim());
      continue;
    }

    // Handle "RTX 1000 Ada / RTX 2000 Ada"
    if (/\s*\/\s*(?:NVIDIA|AMD|Intel|RTX|Radeon|Arc|Core|Ryzen)/i.test(part)) {
      const sub = part
        .split(/\s*\/\s*(?=(?:NVIDIA|AMD|Intel|RTX|Radeon|Arc|Core|Ryzen))/i)
        .map((s) => s.trim())
        .filter(Boolean);
      expanded.push(...sub);
      continue;
    }

    expanded.push(part);
  }

  const seen = new Set<string>();
  return expanded.filter((item) => {
    const k = item.toLowerCase();
    if (!item || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

function gpuTierRank(name: string): number {
  const s = name.toLowerCase();
  if (/내장|igpu|arc\s*(?:내장|graphics|140v|8-?core)|radeon\s*(?:780m|880m|890m|680m)/i.test(s)) return 0;
  const ada = s.match(/rtx\s*(\d{3,4})\s*ada/i);
  if (ada) return 100 + Number(ada[1]);
  const rtx = s.match(/rtx\s*(\d{4})/i);
  if (rtx) return 1000 + Number(rtx[1]);
  return 500;
}

/**
 * Eliminates ambiguous "A 또는 B" multi-option strings and "최대 XGB" catalog ranges from
 * rendered spec rows, promoting all discovered options into `device.optionCatalog`.
 */
function normalizeAmbiguousSpecs(
  category: CategoryKey,
  deviceName: string,
  specGroups: SpecGroup[],
  existingCatalog?: DeviceOptionCatalog
): DeviceOptionCatalog | undefined {
  const catalog: DeviceOptionCatalog = { ...(existingCatalog ?? {}) };
  let detectedCpuText = "";

  for (const g of specGroups) {
    for (const item of g.items) {
      if (item.key === "chipset" && item.value) {
        const candidates = splitAmbiguousChipString(item.value);
        if (candidates.length > 1) {
          const merged = Array.from(new Set([...(catalog.cpuOptions ?? []), ...candidates]));
          catalog.cpuOptions = merged.slice(0, 6);
          item.value = candidates[0];
        } else if (candidates.length === 1 && item.value !== candidates[0]) {
          item.value = candidates[0];
        }
        detectedCpuText = item.value;
      }

      if (item.key === "gpu" && item.value) {
        const candidates = splitAmbiguousChipString(item.value);
        if (candidates.length > 1) {
          const merged = Array.from(new Set([...(catalog.gpuOptions ?? []), ...candidates])).sort(
            (a, b) => gpuTierRank(a) - gpuTierRank(b)
          );
          catalog.gpuOptions = merged.slice(0, 6);
          item.value = merged[0];
        } else if (candidates.length === 1 && item.value !== candidates[0]) {
          item.value = candidates[0];
        }
      }

      if (item.key === "ram_gb" && item.value) {
        const val = item.value;
        const stdMatch = val.match(/\b(LPDDR5X(?:-\d{4})?|LPDDR5(?:-\d{4})?|DDR5(?:-\d{4})?|DDR4(?:-\d{4})?)\b/i);
        if (stdMatch && !catalog.ramStandard) {
          catalog.ramStandard = stdMatch[1].toUpperCase();
        }

        // Extract multiple RAM trims if listed e.g. "16GB / 32GB / 64GB"
        const multiNums = Array.from(val.matchAll(/\b(8|12|16|18|24|32|36|48|64|96|128)\s*GB\b/gi)).map((m) =>
          Number(m[1])
        );
        const isMaxRange = /(?:최대|up\s*to)\s*(32|48|64|96|128)\s*GB/i.test(val);

        if (isMaxRange) {
          const maxM = val.match(/(?:최대|up\s*to)\s*(32|48|64|96|128)\s*GB/i);
          const maxGb = maxM ? Number(maxM[1]) : 64;
          catalog.maxRamGb = Math.max(catalog.maxRamGb ?? 0, maxGb);
          const tiers = [16, 32, 64, 96, 128].filter((n) => n <= maxGb);
          catalog.ramOptionsGb = Array.from(new Set([...(catalog.ramOptionsGb ?? []), ...tiers])).sort((a, b) => a - b);
          // Replace misleading "최대 64GB" base value with realistic confirmed base trim (16GB)
          const baseRam = tiers[0] ?? 16;
          item.rawNumber = baseRam;
          item.unit = "GB";
          item.value = `${baseRam}GB${catalog.ramStandard ? ` ${catalog.ramStandard}` : ""} (기본 트림 · 최대 ${maxGb}GB)`;
        } else if (multiNums.length > 1) {
          const sorted = Array.from(new Set([...(catalog.ramOptionsGb ?? []), ...multiNums])).sort((a, b) => a - b);
          catalog.ramOptionsGb = sorted;
          const baseRam = sorted[0];
          item.rawNumber = baseRam;
          item.unit = "GB";
          item.value = `${baseRam}GB${catalog.ramStandard ? ` ${catalog.ramStandard}` : ""}`;
        }
      }
    }
  }

  // If a laptop with Intel Core Ultra / Ryzen H/HS has discrete RTX options, also allow toggling to integrated GPU
  if (category === "laptop" && catalog.gpuOptions && catalog.gpuOptions.length > 0) {
    const hasIgpu = catalog.gpuOptions.some((g) => gpuTierRank(g) === 0);
    if (!hasIgpu && /ultra\s*[579]\s*1\d{2}h|155h|165h|185h|125h|135h/i.test(`${detectedCpuText} ${deviceName}`)) {
      catalog.gpuOptions = ["Intel Arc 내장 그래픽", ...catalog.gpuOptions];
    } else if (!hasIgpu && /ryzen\s*(?:ai|7|9).*(?:7840|8845|hx\s*370)/i.test(`${detectedCpuText} ${deviceName}`)) {
      catalog.gpuOptions = ["AMD Radeon 780M 내장 그래픽", ...catalog.gpuOptions];
    }
  }

  const hasAny =
    (catalog.cpuOptions && catalog.cpuOptions.length > 0) ||
    (catalog.gpuOptions && catalog.gpuOptions.length > 0) ||
    (catalog.ramOptionsGb && catalog.ramOptionsGb.length > 0) ||
    (catalog.storageOptionsGb && catalog.storageOptionsGb.length > 0) ||
    catalog.ramSlotType ||
    catalog.ramStandard ||
    catalog.maxRamGb;

  return hasAny ? catalog : undefined;
}

export function sanitizeDeviceProfile(raw: unknown, fallbackName: string): DeviceProfile {
  const root = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const dev = root.device && typeof root.device === "object" ? (root.device as Record<string, unknown>) : {};

  const name = cleanStr(dev.name, 120) ?? fallbackName.trim();
  const rawCat = typeof dev.category === "string" ? dev.category.trim() : "";
  const category: CategoryKey = VALID_CATEGORIES.has(rawCat as CategoryKey)
    ? (rawCat as CategoryKey)
    : detectCategory(name);

  const generations = Array.isArray(dev.generations)
    ? dev.generations
        .filter(
          (g): g is { label: string; query: string } =>
            Boolean(g && typeof g === "object" && typeof (g as { label?: unknown }).label === "string" && typeof (g as { query?: unknown }).query === "string")
        )
        .map((g) => ({ label: g.label.trim(), query: g.query.trim() }))
    : undefined;

  const specGroups = sanitizeSpecGroups(root.specGroups, category);
  const sanitizedCatalog = sanitizeOptionCatalog(dev.optionCatalog);
  const optionCatalog = normalizeAmbiguousSpecs(category, name, specGroups, sanitizedCatalog);
  const specPin = sanitizeSpecPin(dev.specPin);

  return {
    device: {
      name,
      brand: cleanStr(dev.brand, 60),
      category,
      categoryLabel: CATEGORY_LABEL[category],
      releaseDate: cleanStr(dev.releaseDate, 40),
      priceBands: sanitizePriceBands(dev.priceBands),
      oneLiner: cleanStr(dev.oneLiner, 220),
      ...(generations && generations.length > 0 ? { generations } : {}),
      ...(specPin ? { specPin } : {}),
      ...(optionCatalog ? { optionCatalog } : {}),
    },
    specGroups,
    checkpoints: sanitizeCheckpoints(root.checkpoints),
    suggestedRivals: sanitizeRivals(root.suggestedRivals, name),
  };
}

/**
 * Quality gate before persisting a profile into `.cache/`:
 * Rejects incomplete profiles with insufficient numeric or structured hardware measurements.
 */
export function isCacheableProfile(profile: DeviceProfile): boolean {
  let validCount = 0;
  let numericCount = 0;

  for (const g of profile.specGroups) {
    if (FORBIDDEN_PROSE_RE.test(g.group)) return false;
    for (const item of g.items) {
      if (FORBIDDEN_PROSE_RE.test(item.key) || FORBIDDEN_PROSE_RE.test(item.label)) return false;
      if (item.value !== null && item.value.trim().length > 0) {
        validCount++;
        if (item.rawNumber !== null && Number.isFinite(item.rawNumber)) {
          numericCount++;
        }
      }
    }
  }

  return numericCount >= 2 || (numericCount >= 1 && validCount >= 3);
}

/** Recursively asserts there is no `score` key anywhere in an object (used by tests & sanitizer verification) */
export function hasForbiddenScoreField(obj: unknown): boolean {
  if (!obj || typeof obj !== "object") return false;
  if (Array.isArray(obj)) return obj.some(hasForbiddenScoreField);
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (FORBIDDEN_SCORE_KEY_RE.test(k)) return true;
    if (hasForbiddenScoreField(v)) return true;
  }
  return false;
}
