import { enrichProfileWithSilicon } from "./benchmarks/siliconDb";
import { CATEGORY_LABEL, detectCategory } from "./category";
import { fetchGeekbenchLive, geekbenchResultToSpecItems } from "./geekbench";
import { sanitizeDeviceProfile } from "./sanitize";
import type { CategoryKey, DeviceProfile, SpecGroup, SpecItem } from "./types";

const UA = "DELTA-Hardware-Workbench/2.0 (+https://localhost:3005)";

export interface OpenWebSource {
  title: string;
  url: string;
}

export interface OpenWebResult {
  found: boolean;
  title: string | null;
  rawText: string;
  sources: OpenWebSource[];
  deterministicProfile: DeviceProfile | null;
}

export interface OpenWebOptions {
  canonicalName?: string;
  wikiQuery?: string;
  geekbenchQuery?: string;
  siliconHint?: string;
}

const COMPUTE_CATEGORIES = new Set<CategoryKey>(["phone", "tablet", "laptop", "desktop_pc", "mini_pc", "umpc", "nas"]);

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "application/json" },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function stripWikiMarkup(raw: string): string {
  return raw
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, "")
    .replace(/<ref[^>]*\/>/gi, "")
    .replace(/<br\s*\/?>/gi, ", ")
    .replace(/<[^>]+>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\{\{(?:convert|cvt)\|([^|}]+)\|([^|}]+)[^}]*\}\}/gi, "$1 $2")
    .replace(/\{\{(?:Start date|release date|date)[^|}]*\|(\d{4})(?:\|(\d{1,2}))?(?:\|(\d{1,2}))?[^}]*\}\}/gi, (_, y, m, d) =>
      [y, m?.padStart(2, "0"), d?.padStart(2, "0")].filter(Boolean).join("-")
    )
    .replace(/\{\{(?:ubl|unbulleted list|plainlist|flatlist|hlist)\|([^}]+)\}\}/gi, (_, inner) =>
      inner
        .split("|")
        .map((s: string) => s.trim())
        .filter(Boolean)
        .join(", ")
    )
    .replace(/\{\{[^}]+\}\}/g, "")
    .replace(/\[\[(?:[^|\]]+\|)?([^\]]+)\]\]/g, "$1")
    .replace(/''+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extracts structured key-value fields from English Wikipedia `{{Infobox ...}}` blocks ONLY.
 * Never reads article prose paragraphs.
 */
function parseAllInfoboxes(wikitext: string, preferredToken?: string): Record<string, string> {
  const blocks: Array<{ fields: Record<string, string>; raw: string }> = [];
  const re = /\{\{\s*Infobox/gi;
  let match: RegExpExecArray | null;

  while ((match = re.exec(wikitext)) !== null) {
    const startIdx = match.index;
    let depth = 0;
    let endIdx = Math.min(wikitext.length, startIdx + 12000);
    for (let i = startIdx; i < Math.min(wikitext.length - 1, startIdx + 15000); i++) {
      if (wikitext[i] === "{" && wikitext[i + 1] === "{") {
        depth++;
        i++;
      } else if (wikitext[i] === "}" && wikitext[i + 1] === "}") {
        depth--;
        i++;
        if (depth <= 0) {
          endIdx = i + 1;
          break;
        }
      }
    }
    const block = wikitext.slice(startIdx, endIdx);
    const fields: Record<string, string> = {};
    const lines = block.split(/\r?\n/);
    let currentKey: string | null = null;
    for (const line of lines) {
      const m = line.match(/^\s*\|\s*([a-zA-Z0-9_\s-]+?)\s*=\s*(.*)$/);
      if (m) {
        currentKey = m[1].trim().toLowerCase().replace(/\s+/g, "_");
        const val = stripWikiMarkup(m[2]);
        if (val) fields[currentKey] = val;
      } else if (currentKey && line.trim() && !line.trim().startsWith("}}")) {
        const extra = stripWikiMarkup(line);
        if (extra) fields[currentKey] = `${fields[currentKey] ? `${fields[currentKey]}, ` : ""}${extra}`.slice(0, 260);
      }
    }
    if (Object.keys(fields).length > 0) {
      blocks.push({ fields, raw: block.toLowerCase() });
    }
    re.lastIndex = endIdx;
  }

  if (blocks.length === 0) return {};
  if (blocks.length === 1 || !preferredToken) return blocks[0].fields;

  const token = preferredToken.toLowerCase();
  const matched = blocks.find((b) => b.raw.includes(token));
  return matched ? matched.fields : blocks[0].fields;
}

function extractWeightGrams(v: string): number | null {
  const kg = v.match(/(\d+(?:\.\d+)?)\s*kg\b/i);
  if (kg) return Math.round(Number(kg[1]) * 1000);
  const g = v.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*g\b/i);
  if (g) return Math.round(Number(g[1]));
  const lb = v.match(/(\d+(?:\.\d+)?)\s*(?:lb|lbs|pounds)\b/i);
  if (lb) return Math.round(Number(lb[1]) * 453.592);
  const oz = v.match(/(\d+(?:\.\d+)?)\s*(?:oz|ounces)\b/i);
  if (oz) return Math.round(Number(oz[1]) * 28.3495);
  return null;
}

const INFOBOX_MAP: Array<{
  keys: string[];
  specKey: string;
  label: string;
  group: string;
  unit?: string;
  extractNum?: (v: string) => number | null;
}> = [
  { keys: ["soc", "cpu", "processor", "chip"], specKey: "chipset", label: "프로세서 / 칩셋", group: "연산 · 아키텍처" },
  { keys: ["gpu", "graphics"], specKey: "gpu", label: "그래픽 (GPU)", group: "연산 · 아키텍처" },
  {
    keys: ["memory", "ram"],
    specKey: "ram_gb",
    label: "메모리 (RAM)",
    group: "메모리 · 스토리지",
    unit: "GB",
    extractNum: (v) => {
      const m = v.match(/(\d+(?:\.\d+)?)\s*GB/i);
      return m ? Number(m[1]) : null;
    },
  },
  {
    keys: ["storage", "flash"],
    specKey: "storage_gb",
    label: "저장공간",
    group: "메모리 · 스토리지",
    unit: "GB",
    extractNum: (v) => {
      const tb = v.match(/(\d+(?:\.\d+)?)\s*TB/i);
      if (tb) return Number(tb[1]) * 1000;
      const gb = v.match(/(\d+(?:\.\d+)?)\s*GB/i);
      return gb ? Number(gb[1]) : null;
    },
  },
  {
    keys: ["display", "screen"],
    specKey: "display_size",
    label: "디스플레이",
    group: "디스플레이 · 광학 계측",
    unit: "inch",
    extractNum: (v) => {
      const m = v.match(/(\d+(?:\.\d+)?)\s*(?:in\b|inch|")/i);
      return m ? Number(m[1]) : null;
    },
  },
  {
    keys: ["sensor", "image_sensor", "sensor_size"],
    specKey: "sensor_area_mm2",
    label: "이미지 센서",
    group: "디스플레이 · 광학 계측",
    unit: "mm²",
    extractNum: (v) => {
      if (/full[\s-]?frame|35\s*mm/i.test(v)) return 864;
      if (/aps-?c/i.test(v)) return 370;
      if (/micro\s*four\s*thirds|4\/3/i.test(v)) return 225;
      if (/1[\s-]?inch|1″|1"/i.test(v)) return 116;
      const dim = v.match(/(\d+(?:\.\d+)?)\s*[×x]\s*(\d+(?:\.\d+)?)\s*mm/i);
      if (dim) return Math.round(Number(dim[1]) * Number(dim[2]));
      return null;
    },
  },
  {
    keys: ["res", "resolution", "megapixels", "pixels"],
    specKey: "sensor_mp",
    label: "유효 화소수",
    group: "디스플레이 · 광학 계측",
    unit: "MP",
    extractNum: (v) => {
      const m = v.match(/(\d+(?:\.\d+)?)\s*(?:MP|megapixels?)/i);
      return m ? Number(m[1]) : null;
    },
  },
  {
    keys: ["lens", "camera", "rear_camera"],
    specKey: "lens",
    label: "광학 / 렌즈",
    group: "디스플레이 · 광학 계측",
  },
  {
    keys: ["shutter", "shutter_speed", "shutter_range"],
    specKey: "shutter_speed",
    label: "셔터 속도",
    group: "디스플레이 · 광학 계측",
    unit: "1/s",
    extractNum: (v) => {
      const m = v.match(/1\s*\/\s*(\d{3,5})/);
      return m ? Number(m[1]) : null;
    },
  },
  {
    keys: ["cont", "continuous", "burst"],
    specKey: "burst_fps",
    label: "최대 연사",
    group: "디스플레이 · 광학 계측",
    unit: "fps",
    extractNum: (v) => {
      const m = v.match(/(\d+(?:\.\d+)?)\s*(?:fps|frame)/i);
      return m ? Number(m[1]) : null;
    },
  },
  {
    keys: ["impedance"],
    specKey: "impedance_ohm",
    label: "임피던스",
    group: "음향 · 계측 규격",
    unit: "Ω",
    extractNum: (v) => {
      const m = v.match(/(\d+(?:\.\d+)?)\s*(?:Ω|ohm)/i);
      return m ? Number(m[1]) : null;
    },
  },
  {
    keys: ["driver", "transducer", "drivers"],
    specKey: "driver_mm",
    label: "드라이버",
    group: "음향 · 계측 규격",
    unit: "mm",
    extractNum: (v) => {
      const m = v.match(/(\d+(?:\.\d+)?)\s*mm/i);
      return m ? Number(m[1]) : null;
    },
  },
  {
    keys: ["frequency", "frequency_response"],
    specKey: "freq_response",
    label: "주파수 응답",
    group: "음향 · 계측 규격",
  },
  {
    keys: ["sensitivity", "spl"],
    specKey: "sensitivity_db",
    label: "감도 (SPL)",
    group: "음향 · 계측 규격",
  },
  {
    keys: ["battery"],
    specKey: "battery_mah",
    label: "배터리",
    group: "배터리 · 발열 · 전력",
    unit: "mAh",
    extractNum: (v) => {
      const m = v.replace(/,/g, "").match(/(\d{3,5})\s*mAh/i);
      if (m) return Number(m[1]);
      const wh = v.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*Wh\b/i);
      return wh ? Number(wh[1]) : null;
    },
  },
  {
    keys: ["power", "tdp"],
    specKey: "power_load_w",
    label: "전력 / TDP",
    group: "배터리 · 발열 · 전력",
    unit: "W",
    extractNum: (v) => {
      const m = v.match(/(\d+(?:\.\d+)?)\s*W\b/i);
      return m ? Number(m[1]) : null;
    },
  },
  {
    keys: ["weight", "mass"],
    specKey: "weight_g",
    label: "무게",
    group: "포트 · 무선 · 물리 규격",
    unit: "g",
    extractNum: extractWeightGrams,
  },
  { keys: ["dimensions", "size"], specKey: "dimensions", label: "외형 크기", group: "포트 · 무선 · 물리 규격" },
  { keys: ["connectivity", "ports", "io", "connector"], specKey: "ports", label: "연결 · 포트", group: "포트 · 무선 · 물리 규격" },
  { keys: ["os", "operating_system"], specKey: "os", label: "운영체제 / 펌웨어", group: "포트 · 무선 · 물리 규격" },
];

/**
 * Queries English Wikipedia ONLY for wikitext {{Infobox}} structured fields.
 * Never fetches Korean Wikipedia or `/api/rest_v1/page/summary/` prose paragraphs.
 */
async function searchEnglishWikipediaInfobox(query: string): Promise<{
  title: string;
  url: string;
  wikitext: string;
} | null> {
  const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=3&format=json&utf8=1`;
  const searchRes = await fetchJsonWithTimeout<{
    query?: { search?: Array<{ title: string }> };
  }>(searchUrl);

  const hits = searchRes?.query?.search ?? [];
  if (hits.length === 0) return null;

  // Pick the first hit whose title shares at least one meaningful token with the query
  const qTokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  const relevantHit = hits.find((h) => {
    const tLow = h.title.toLowerCase();
    return qTokens.some((tok) => tLow.includes(tok));
  });
  if (!relevantHit) return null;

  const title = relevantHit.title;
  const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

  const contentData = await fetchJsonWithTimeout<{
    query?: {
      pages?: Record<string, { revisions?: Array<{ slots?: { main?: { "*": string } }; "*": string }> }>;
    };
  }>(
    `https://en.wikipedia.org/w/api.php?action=query&prop=revisions&rvprop=content&rvslots=main&titles=${encodeURIComponent(
      title
    )}&format=json&utf8=1`
  );

  let wikitext = "";
  const pages = contentData?.query?.pages;
  if (pages) {
    const firstPage = Object.values(pages)[0];
    const rev = firstPage?.revisions?.[0];
    wikitext = rev?.slots?.main?.["*"] ?? rev?.["*"] ?? "";
  }

  return { title, url: pageUrl, wikitext };
}

interface WikidataStructured {
  id: string;
  label: string;
  url: string;
  releaseDate: string | null;
  massGrams: number | null;
  powerWatts: number | null;
  facts: string[];
}

async function searchWikidata(query: string): Promise<WikidataStructured | null> {
  const searchUrl = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
    query
  )}&language=en&limit=2&format=json`;
  const searchRes = await fetchJsonWithTimeout<{
    search?: Array<{ id: string; label?: string }>;
  }>(searchUrl);

  const top = searchRes?.search?.[0];
  if (!top) return null;

  const entityUrl = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
    top.id
  )}&props=labels|claims&languages=en&format=json`;
  const entityRes = await fetchJsonWithTimeout<{
    entities?: Record<
      string,
      {
        labels?: Record<string, { value: string }>;
        claims?: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>>;
      }
    >;
  }>(entityUrl);

  const ent = entityRes?.entities?.[top.id];
  const claims = ent?.claims ?? {};
  const facts: string[] = [];

  let releaseDate: string | null = null;
  const p577 = claims.P577?.[0]?.mainsnak?.datavalue?.value as { time?: string } | undefined;
  if (p577?.time) {
    const m = p577.time.match(/([+-]\d{4}-\d{2}-\d{2})/);
    if (m) {
      releaseDate = m[1].replace(/^\+/, "").replace(/-00/g, "");
      facts.push(`Release date (P577): ${releaseDate}`);
    }
  }

  let massGrams: number | null = null;
  const p2067 = claims.P2067?.[0]?.mainsnak?.datavalue?.value as { amount?: string; unit?: string } | undefined;
  if (p2067?.amount) {
    const num = Number(p2067.amount.replace(/^\+/, ""));
    if (Number.isFinite(num) && num > 0) {
      // Q11570 = kilogram, Q41803 = gram
      massGrams = p2067.unit?.includes("Q11570") ? Math.round(num * 1000) : Math.round(num);
      facts.push(`Mass (P2067): ${massGrams}g`);
    }
  }

  let powerWatts: number | null = null;
  const p2149 = claims.P2149?.[0]?.mainsnak?.datavalue?.value as { amount?: string } | undefined;
  if (p2149?.amount) {
    const num = Number(p2149.amount.replace(/^\+/, ""));
    if (Number.isFinite(num) && num > 0) {
      powerWatts = num;
      facts.push(`Power (P2149): ${powerWatts}W`);
    }
  }

  return {
    id: top.id,
    label: ent?.labels?.en?.value ?? top.label ?? query,
    url: `https://www.wikidata.org/wiki/${top.id}`,
    releaseDate,
    massGrams,
    powerWatts,
    facts,
  };
}

/** Extracts extra numeric physical cues (like brightness nits, refresh Hz, f-aperture, battery hours) from infobox text. */
function extractSecondaryMeasurements(
  infobox: Record<string, string>,
  existingKeys: Set<string>,
  primaryUrl: string | null
): SpecItem[] {
  const extra: SpecItem[] = [];

  const displayVal = infobox.display ?? infobox.screen ?? "";
  if (displayVal) {
    if (!existingKeys.has("refresh_hz")) {
      const hz = displayVal.match(/(\d{2,3})\s*Hz/i);
      if (hz) {
        const v = Number(hz[1]);
        if (v >= 60 && v <= 480) {
          extra.push({
            key: "refresh_hz",
            label: "주사율",
            category: "디스플레이 · 광학 계측",
            value: `${v}Hz`,
            rawNumber: v,
            unit: "Hz",
            dataKind: "fact",
            lifeTip: v >= 120 ? "고주사율 패널로 스크롤·필기 반응이 부드러움" : "표준 60Hz 주사율",
            sourceName: "Wikipedia Infobox",
            sourceUrl: primaryUrl,
          });
          existingKeys.add("refresh_hz");
        }
      }
    }
    if (!existingKeys.has("brightness_nits")) {
      const nits = displayVal.match(/(\d{3,4})\s*(?:nits?|cd\/m)/i);
      if (nits) {
        const v = Number(nits[1]);
        if (v >= 200 && v <= 4000) {
          extra.push({
            key: "brightness_nits",
            label: "화면 밝기",
            category: "디스플레이 · 광학 계측",
            value: `${v} nits`,
            rawNumber: v,
            unit: "nits",
            dataKind: "claimed",
            lifeTip: v >= 500 ? "야외 시인성 기준(500 nits) 충족" : "실내 위주 밝기",
            sourceName: "Wikipedia Infobox",
            sourceUrl: primaryUrl,
          });
          existingKeys.add("brightness_nits");
        }
      }
    }
  }

  const lensVal = infobox.lens ?? infobox.camera ?? "";
  if (lensVal && !existingKeys.has("aperture_f")) {
    const ap = lensVal.match(/f\/(\d+(?:\.\d+)?)/i);
    if (ap) {
      const v = Number(ap[1]);
      if (v >= 0.95 && v <= 8) {
        extra.push({
          key: "aperture_f",
          label: "최대 개방 조리개",
          category: "디스플레이 · 광학 계측",
          value: `f/${v}`,
          rawNumber: v,
          unit: "f/",
          dataKind: "fact",
          lifeTip: v <= 2.0 ? "저조도 실내·야간 촬영과 배경 흐림에 유리" : "스냅·일상 촬영 표준 조리개",
          sourceName: "Wikipedia Infobox",
          sourceUrl: primaryUrl,
        });
        existingKeys.add("aperture_f");
      }
    }
  }

  const batVal = infobox.battery ?? "";
  if (batVal && !existingKeys.has("battery_hours")) {
    const hrs = batVal.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/i);
    if (hrs) {
      const v = Number(hrs[1]);
      if (v >= 1 && v <= 100) {
        extra.push({
          key: "battery_hours",
          label: "배터리 지속시간",
          category: "배터리 · 발열 · 전력",
          value: `${v}시간`,
          rawNumber: v,
          unit: "시간",
          dataKind: "claimed",
          lifeTip: null,
          sourceName: "Wikipedia Infobox",
          sourceUrl: primaryUrl,
        });
        existingKeys.add("battery_hours");
      }
    }
  }

  return extra;
}

export async function fetchOpenWebDevice(query: string, options: OpenWebOptions = {}): Promise<OpenWebResult> {
  const canonicalName = options.canonicalName || query.trim();
  const wikiSearchTerm = options.wikiQuery || canonicalName;
  const category = detectCategory(`${query} ${canonicalName}`);
  const shouldFetchGeekbench = COMPUTE_CATEGORIES.has(category);

  const [enWiki, wikidata, geekbench] = await Promise.all([
    searchEnglishWikipediaInfobox(wikiSearchTerm),
    searchWikidata(wikiSearchTerm),
    shouldFetchGeekbench ? fetchGeekbenchLive(options.geekbenchQuery || canonicalName) : Promise.resolve(null),
  ]);

  const sources: OpenWebSource[] = [];
  if (enWiki) sources.push({ title: `Wikipedia (EN Infobox): ${enWiki.title}`, url: enWiki.url });
  if (wikidata) sources.push({ title: `Wikidata: ${wikidata.label}`, url: wikidata.url });
  if (geekbench) sources.push({ title: "Geekbench 6 Browser", url: geekbench.cpuSearchUrl });

  const infobox = enWiki ? parseAllInfoboxes(enWiki.wikitext, canonicalName) : {};
  const hasInfobox = Object.keys(infobox).length > 0;
  const hasWikidataFacts = Boolean(wikidata && wikidata.facts.length > 0);
  const hasGeekbench = Boolean(geekbench);

  // Even if wiki/wikidata fail, if siliconHint exists, we can still enrich from Layer 1 Silicon DB
  if (!hasInfobox && !hasWikidataFacts && !hasGeekbench && !options.siliconHint) {
    return {
      found: false,
      title: null,
      rawText: "",
      sources: [],
      deterministicProfile: null,
    };
  }

  const parts: string[] = [];
  parts.push(`Canonical Device: ${canonicalName}`);
  if (enWiki?.title) parts.push(`Wikipedia Title: ${enWiki.title}`);
  if (wikidata?.facts.length) parts.push(`Wikidata Structured Claims:\n${wikidata.facts.join("\n")}`);
  if (geekbench) {
    parts.push(
      `Geekbench 6 Live Median:\n- Single-Core: ${geekbench.singleCore ?? "N/A"}\n- Multi-Core: ${
        geekbench.multiCore ?? "N/A"
      }\n- GPU Compute: ${geekbench.gpuCompute ?? "N/A"} (${geekbench.gpuApi ?? "N/A"})\n- Processor: ${
        geekbench.processor ?? "N/A"
      }`
    );
  }
  const infoboxEntries = Object.entries(infobox).slice(0, 35);
  if (infoboxEntries.length > 0) {
    parts.push(`English Wikipedia Infobox:\n${infoboxEntries.map(([k, v]) => `- ${k}: ${v}`).join("\n")}`);
  }

  const rawText = parts.join("\n\n").slice(0, 7500);
  const primaryUrl = enWiki?.url ?? wikidata?.url ?? geekbench?.cpuSearchUrl ?? null;

  const grouped = new Map<string, SpecItem[]>();
  const seenKeys = new Set<string>();

  const pushItem = (groupName: string, item: SpecItem) => {
    if (seenKeys.has(item.key)) return;
    seenKeys.add(item.key);
    const list = grouped.get(groupName) ?? [];
    list.push(item);
    grouped.set(groupName, list);
  };

  // 1. Live Geekbench 6 measurements first
  if (geekbench) {
    for (const gbItem of geekbenchResultToSpecItems(geekbench)) {
      pushItem("벤치마크 실측 (CPU · GPU · 유지율)", gbItem);
    }
    if (geekbench.processor && !infobox.cpu && !infobox.soc && !infobox.processor) {
      pushItem("연산 · 아키텍처", {
        key: "chipset",
        label: "탑재 칩셋 (SoC / CPU)",
        category: "연산 · 아키텍처",
        value: geekbench.processor,
        rawNumber: null,
        unit: null,
        dataKind: "fact",
        lifeTip: "Geekbench 6 실측 제출 기기에서 감지된 프로세서",
        sourceName: "Geekbench 6 Browser",
        sourceUrl: geekbench.cpuSearchUrl,
      });
    }
  }

  // 2. English Wikipedia Infobox structured rows
  for (const mapping of INFOBOX_MAP) {
    const matchedKey = mapping.keys.find((k) => Boolean(infobox[k]));
    if (!matchedKey) continue;
    const val = infobox[matchedKey];
    const num = mapping.extractNum ? mapping.extractNum(val) : null;
    pushItem(mapping.group, {
      key: mapping.specKey,
      label: mapping.label,
      category: mapping.group,
      value: val,
      rawNumber: num,
      unit: num !== null ? mapping.unit ?? null : null,
      dataKind: "fact",
      lifeTip: null,
      sourceName: "Wikipedia Infobox",
      sourceUrl: enWiki?.url ?? primaryUrl,
    });
  }

  // 3. Secondary measurements extracted from Infobox values (Hz, nits, f-aperture, hours)
  for (const item of extractSecondaryMeasurements(infobox, seenKeys, enWiki?.url ?? primaryUrl)) {
    const list = grouped.get(item.category) ?? [];
    list.push(item);
    grouped.set(item.category, list);
  }

  // 4. Wikidata structured numeric properties (mass, power)
  if (wikidata?.massGrams && !seenKeys.has("weight_g")) {
    pushItem("포트 · 무선 · 물리 규격", {
      key: "weight_g",
      label: "무게",
      category: "포트 · 무선 · 물리 규격",
      value: `${wikidata.massGrams.toLocaleString("ko-KR")}g`,
      rawNumber: wikidata.massGrams,
      unit: "g",
      dataKind: "fact",
      lifeTip: null,
      sourceName: "Wikidata (P2067)",
      sourceUrl: wikidata.url,
    });
  }
  if (wikidata?.powerWatts && !seenKeys.has("power_load_w")) {
    pushItem("배터리 · 발열 · 전력", {
      key: "power_load_w",
      label: "정격 소비전력",
      category: "배터리 · 발열 · 전력",
      value: `${wikidata.powerWatts}W`,
      rawNumber: wikidata.powerWatts,
      unit: "W",
      dataKind: "fact",
      lifeTip: null,
      sourceName: "Wikidata (P2149)",
      sourceUrl: wikidata.url,
    });
  }

  const brand = infobox.manufacturer ?? infobox.developer ?? infobox.brand ?? null;
  const releaseDate =
    infobox.released ?? infobox.release_date ?? infobox.introdate ?? wikidata?.releaseDate ?? null;

  const specGroups: SpecGroup[] = [...grouped.entries()].map(([group, items]) => ({ group, items }));

  let deterministicProfile = sanitizeDeviceProfile(
    {
      device: {
        name: canonicalName,
        brand,
        category,
        categoryLabel: CATEGORY_LABEL[category],
        releaseDate,
        priceBands: [],
        oneLiner: null,
      },
      specGroups,
      checkpoints: [],
      suggestedRivals: [],
    },
    canonicalName
  );

  // 5. Auto-attach Layer 1 Silicon DB benchmarks if any chip is detected
  const siliconHint = [options.siliconHint, geekbench?.processor, infobox.soc, infobox.cpu, infobox.processor, infobox.gpu]
    .filter(Boolean)
    .join(" ");
  deterministicProfile = enrichProfileWithSilicon(deterministicProfile, siliconHint);

  if (deterministicProfile.specGroups.length === 0) {
    return {
      found: false,
      title: enWiki?.title ?? wikidata?.label ?? canonicalName,
      rawText,
      sources,
      deterministicProfile: null,
    };
  }

  return {
    found: true,
    title: enWiki?.title ?? wikidata?.label ?? canonicalName,
    rawText,
    sources,
    deterministicProfile,
  };
}
