import { CATEGORY_LABEL, detectCategory } from "./category";
import type {
  CategoryKey,
  Checkpoint,
  DataKind,
  DeviceProfile,
  PriceBand,
  RegionSku,
  RivalRelation,
  SpecGroup,
  SpecItem,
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
  const m = clean.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

export function sanitizeSpecGroups(raw: unknown): SpecGroup[] {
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
      const label = cleanStr(rec.label ?? rec.name, 80);
      if (!label || FORBIDDEN_SCORE_KEY_RE.test(label) || FORBIDDEN_PROSE_RE.test(label)) continue;

      const key = normalizeKey(rec.key, label);
      if (FORBIDDEN_SCORE_KEY_RE.test(key) || FORBIDDEN_PROSE_RE.test(key) || seenKeys.has(key)) continue;

      const rawVal = rec.value;
      let value: string | null = null;
      if (typeof rawVal === "string") {
        const t = rawVal.replace(/\s+/g, " ").trim();
        value = t && !UNKNOWN_VALUE_RE.test(t) ? t.slice(0, 220) : null;
      } else if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
        value = String(rawVal);
      }

      const rawNumber = inferRawNumber(key, value, rec.rawNumber);

      const dataKindRaw = typeof rec.dataKind === "string" ? rec.dataKind.toLowerCase().trim() : "fact";
      const dataKind: DataKind = VALID_DATA_KINDS.has(dataKindRaw as DataKind) ? (dataKindRaw as DataKind) : "fact";

      seenKeys.add(key);
      items.push({
        key,
        label,
        category: cleanStr(rec.category, 60) ?? groupName,
        value,
        rawNumber,
        unit: value !== null ? cleanStr(rec.unit, 24) : null,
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
    },
    specGroups: sanitizeSpecGroups(root.specGroups),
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
