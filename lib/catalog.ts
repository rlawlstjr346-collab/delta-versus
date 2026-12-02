import type { DeviceCategory, DeviceSpec, SuggestionChip } from "./types";

// ============================================================================
// DELTA. V3.2 — ZERO STATIC DEVICE SEEDS (100% OPEN-WORLD SEARCH ARCHITECTURE)
// Only 5 home search example strings + query guard / shorthand utilities live here.
// ============================================================================

/** Strictly empty: zero hardcoded device specifications exist in static code. */
export const MASTER_CATALOG: DeviceSpec[] = [];

export const HOME_EXAMPLE_QUERIES: ReadonlyArray<{ label: string; q: string }> = [
  { label: "MacBook Pro 14 M4", q: "Apple MacBook Pro 14 (M4, 2024)" },
  { label: "ThinkPad P16s", q: "ThinkPad P16s" },
  { label: "Sony A7C II", q: "Sony A7C II" },
  { label: "AirPods Pro 2", q: "AirPods Pro 2" },
  { label: "GeForce RTX 5080", q: "NVIDIA GeForce RTX 5080" },
];

const FALLBACK_SUGGESTION_POOL: ReadonlyArray<SuggestionChip> = [
  { slug: "mac-mini-m4", canonicalName: "Apple Mac mini (M4, 2024)", shortName: "Mac mini M4", category: "mac" },
  { slug: "macbook-pro-14-m4", canonicalName: "Apple MacBook Pro 14 (M4, 2024)", shortName: "MacBook Pro 14 M4", category: "mac" },
  { slug: "macbook-air-15-m4", canonicalName: "Apple MacBook Air 15 (M4, 2025)", shortName: "MacBook Air 15 M4", category: "mac" },
  { slug: "iphone-16-pro", canonicalName: "Apple iPhone 16 Pro", shortName: "iPhone 16 Pro", category: "phone" },
  { slug: "galaxy-s25-ultra", canonicalName: "Samsung Galaxy S25 Ultra", shortName: "Galaxy S25 Ultra", category: "phone" },
  { slug: "thinkpad-p16v-gen-2", canonicalName: "Lenovo ThinkPad P16v Gen 2", shortName: "ThinkPad P16v Gen 2", category: "laptop" },
  { slug: "sony-a7c-ii", canonicalName: "Sony Alpha 7C II", shortName: "Sony A7C II", category: "camera" },
  { slug: "rtx-5080", canonicalName: "NVIDIA GeForce RTX 5080", shortName: "RTX 5080", category: "gpu" },
];

export function expandKoreanShorthand(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/씽패|싱크패드|씽크패드/g, "thinkpad ")
    .replace(/엑스원\s*카본|엑스원카본|x1\s*카본|x1카본/g, "thinkpad x1 carbon ")
    .replace(/갤럭시\s*북|갤북/g, "galaxy book")
    .replace(/갤럭시\s*탭|갤탭/g, "galaxy tab ")
    .replace(/아이패드|아패/g, "ipad ")
    .replace(/맥북\s*에어|맥에어/g, "macbook air ")
    .replace(/맥북\s*프로|맥프레/g, "macbook pro ")
    .replace(/맥\s*미니|맥미니/g, "mac mini ")
    .replace(/맥\s*스튜디오|맥스튜디오/g, "mac studio ")
    .replace(/에어팟/g, "airpods ")
    .replace(/애플\s*워치|애플워치/g, "apple watch ")
    .replace(/소니/g, "sony ")
    .replace(/캐논/g, "canon ")
    .replace(/니콘/g, "nikon ")
    .replace(/후지필름/g, "fujifilm ")
    .replace(/보스/g, "bose ")
    .replace(/닌텐도\s*스위치/g, "nintendo switch ")
    .replace(/플레이스테이션|플스/g, "playstation ")
    .replace(/지포스/g, "geforce ")
    .replace(/아이폰/g, "iphone ")
    .replace(/갤럭시/g, "galaxy ")
    .replace(/엘지\s*그램|lg\s*그램|그램/g, "lg gram ")
    .replace(/샤오신\s*패드|샤오신패드|샤오신/g, "xiaoxin pad ")
    .replace(/스팀덱/g, "steam deck ")
    .replace(/로갈리|로그\s*앨라이|로그앨라이/g, "rog ally ")
    .replace(/리전\s*고|리전고/g, "legion go ")
    .replace(/리전/g, "legion ")
    .replace(/제피러스/g, "zephyrus ")
    .replace(/젠북/g, "zenbook ")
    .replace(/울트라/g, " ultra ")
    .replace(/플러스/g, " plus ")
    .replace(/프로/g, " pro ")
    .replace(/에어/g, " air ")
    .replace(/미니/g, " mini ")
    .replace(/맥스/g, " max ")
    .replace(/폴드/g, " fold")
    .replace(/플립/g, " flip")
    .replace(/\ba7c2\b/g, "a7c ii")
    .replace(/(\d{1,2})\s*세대/g, " gen $1 ")
    .replace(/[(),]/g, " ")
    .replace(/[\s\-_+·]+/g, " ")
    .trim();
}

export interface QueryGuardResult {
  contradictory: boolean;
  reason: string | null;
  expectedBrand: string | null;
  expectedCategory: DeviceCategory | null;
  platformHint: "intel" | "amd" | null;
  genTokens: string[];
}

const APPLE_QUERY_RE =
  /\b(apple|macbook|mac\s*(?:mini|studio|pro)|iphone|ipad|airpods)\b|애플|맥북|맥에어|맥프레|맥\s*미니|맥미니|맥\s*스튜디오|맥스튜디오|아이폰|아이패드|아패|에어팟/i;
const APPLE_FORBIDDEN_CHIP_RE =
  /\b(ryzen|radeon|snapdragon|exynos|dimensity|core\s*ultra|rtx\s*\d{3,4}|gtx\s*\d{3,4})\b|라이젠|스냅드래곤|엑시노스|디멘시티|코어\s*울트라/i;
const NON_APPLE_OEM_RE =
  /\b(samsung|galaxy|lenovo|thinkpad|legion|xiaoxin|lg|gram|asus|zenbook|zephyrus|rog\s*ally|msi|claw|valve|steam\s*deck|hp|dell)\b|삼성|갤럭시|갤북|갤탭|레노버|씽크패드|싱크패드|씽패|그램|젠북|제피러스|로갈리|스팀덱|샤오신/i;
const APPLE_CHIP_RE = /\bapple\s*(?:m[1-9]\d?|a1\d)\b|애플\s*m[1-9]|애플\s*실리콘/i;

export function inspectQueryIdentity(rawQuery: string): QueryGuardResult {
  const cleaned = rawQuery.trim();
  const expanded = expandKoreanShorthand(cleaned);

  const hasNonAppleOem = NON_APPLE_OEM_RE.test(cleaned);
  const hasAppleOem = !hasNonAppleOem && APPLE_QUERY_RE.test(cleaned);

  if (hasAppleOem && APPLE_FORBIDDEN_CHIP_RE.test(cleaned)) {
    return {
      contradictory: true,
      reason:
        "Apple 기기에는 AMD Ryzen, Snapdragon, Intel Core Ultra, NVIDIA RTX 칩셋이 탑재된 정식 출시 모델이 존재하지 않습니다.",
      expectedBrand: "Apple",
      expectedCategory: /iphone|아이폰/i.test(cleaned)
        ? "phone"
        : /ipad|아이패드|아패/i.test(cleaned)
        ? "tablet"
        : "mac",
      platformHint: null,
      genTokens: [],
    };
  }

  if (hasNonAppleOem && APPLE_CHIP_RE.test(cleaned)) {
    return {
      contradictory: true,
      reason: "타사 하드웨어에는 Apple Silicon(M/A 시리즈) 칩셋이 탑재된 정식 출시 모델이 존재하지 않습니다.",
      expectedBrand: null,
      expectedCategory: "laptop",
      platformHint: null,
      genTokens: [],
    };
  }

  // Non-standard custom PC combo queries
  if (
    !hasAppleOem &&
    !hasNonAppleOem &&
    (/조립\s*pc|조립컴|조립\s*본체|\bcustom\s*pc\b/i.test(cleaned) || /\s+\+\s+/.test(cleaned))
  ) {
    return {
      contradictory: true,
      reason:
        "단일 제조사 표준 모델명이 없는 조립 PC 구성입니다. 정식 출시 완제품 또는 단품 CPU·그래픽카드로 조회해 보세요.",
      expectedBrand: /rtx|geforce/i.test(cleaned) ? "NVIDIA" : null,
      expectedCategory: /rtx|geforce/i.test(cleaned) ? "gpu" : "laptop",
      platformHint: null,
      genTokens: [],
    };
  }

  let expectedBrand: string | null = null;
  if (hasAppleOem) expectedBrand = "Apple";
  else if (/samsung|galaxy|삼성|갤럭시|갤북|갤탭|\bs(?:2\d|[3-9]\d)\b/i.test(cleaned)) expectedBrand = "Samsung";
  else if (
    /lenovo|thinkpad|legion|xiaoxin|레노버|씽크패드|싱크패드|씽패|샤오신|리전|\b(?:t480s?|t14|p14s|p16s|p16v|y700)\b/i.test(
      cleaned
    )
  ) {
    expectedBrand = "Lenovo";
  } else if (/\blg\b|\bgram\b|그램|엘지/i.test(cleaned)) expectedBrand = "LG";
  else if (/asus|zenbook|zephyrus|rog\s*ally|에이수스|젠북|제피러스|로갈리/i.test(cleaned)) expectedBrand = "ASUS";
  else if (/valve|steam\s*deck|스팀덱/i.test(cleaned)) expectedBrand = "Valve";
  else if (/msi|claw|클로/i.test(cleaned)) expectedBrand = "MSI";
  else if (/nvidia|geforce|\brtx\s*\d{3,4}\b|지포스/i.test(cleaned)) expectedBrand = "NVIDIA";

  let expectedCategory: DeviceCategory | null = null;
  if (/macbook|mac\s*mini|mac\s*studio|맥북|맥에어|맥프레|맥미니|맥스튜디오/i.test(cleaned)) expectedCategory = "mac";
  else if (/iphone|아이폰|galaxy\s*s\d|갤럭시\s*s\d|fold|flip|폴드|플립/i.test(cleaned)) expectedCategory = "phone";
  else if (/ipad|아이패드|아패|tab\s*s\d|갤탭|xiaoxin|샤오신|y700/i.test(cleaned)) expectedCategory = "tablet";
  else if (/steam\s*deck|스팀덱|rog\s*ally|로갈리|legion\s*go|리전고|claw|클로/i.test(cleaned)) expectedCategory = "umpc";
  else if (!hasNonAppleOem && /\brtx\s*\d{3,4}\b|geforce|지포스/i.test(cleaned)) expectedCategory = "gpu";
  else if (hasNonAppleOem && !/ultragear|울트라기어|모니터|monitor|oled\s*tv|watch|워치|buds|버즈/i.test(cleaned)) {
    expectedCategory = "laptop";
  }

  const platformHint: "intel" | "amd" | null = /\bamd\b|\bryzen\b|라이젠/i.test(cleaned)
    ? "amd"
    : /\bintel\b|인텔/i.test(cleaned)
    ? "intel"
    : null;

  const genTokens: string[] = [];
  for (const m of expanded.replace(/\bm\.2\b/g, " ").matchAll(/(?:^|\s)m([1-9]\d?)(?=$|\s)/g)) {
    genTokens.push(`m${m[1]}`);
  }
  const ipM = expanded.match(/\biphone\s*(\d{1,2}e?)\b/);
  if (ipM) genTokens.push(`iphone_${ipM[1]}`);
  if (!/\btab\s*s/.test(expanded)) {
    const gsM = expanded.match(/(?:galaxy\s*|^|\s)s(2\d|[3-9]\d)(?=$|\s|\+)/);
    if (gsM) genTokens.push(`s${gsM[1]}`);
  }
  const tsM = expanded.match(/\btab\s*s(\d{1,2})\b/);
  if (tsM) genTokens.push(`tabs${tsM[1]}`);
  const gbM = expanded.match(/\bbook\s*(\d{1,2})\b/);
  if (gbM) genTokens.push(`book${gbM[1]}`);
  if (expectedCategory === "gpu") {
    const rtxM = expanded.match(/\brtx\s*(\d{4})\b/);
    if (rtxM) genTokens.push(`rtx_${rtxM[1]}`);
  }

  return {
    contradictory: false,
    reason: null,
    expectedBrand,
    expectedCategory,
    platformHint,
    genTokens: Array.from(new Set(genTokens)),
  };
}

export interface TrimHint {
  ramGb?: number;
  storageGb?: number;
  gpuHint?: string;
  cpuHint?: string;
  baseQuery: string;
}

export function extractTrimHints(rawQuery: string): TrimHint {
  let base = rawQuery.trim();
  let ramGb: number | undefined;
  let storageGb: number | undefined;
  let gpuHint: string | undefined;
  let cpuHint: string | undefined;

  const ramM = base.match(/(?:^|\s)(\d{1,3})\s*(?:gb|기가|g)(?:\s*ram|램)?(?=$|\s)/i);
  if (ramM) {
    const val = Number(ramM[1]);
    if ([4, 6, 8, 12, 16, 18, 24, 32, 36, 48, 64, 96, 128].includes(val)) {
      ramGb = val;
      base = base.replace(ramM[0], " ").trim();
    } else if ([256, 512].includes(val)) {
      storageGb = val;
      base = base.replace(ramM[0], " ").trim();
    }
  }

  const stM = base.match(/(?:^|\s)(\d)\s*tb(?=$|\s)/i);
  if (stM) {
    storageGb = Number(stM[1]) * 1024;
    base = base.replace(stM[0], " ").trim();
  }

  if (NON_APPLE_OEM_RE.test(base)) {
    const gpuM = base.match(/\b(rtx\s*\d{3,4}(?:\s*ada)?|mx150|arc|780m)\b/i);
    if (gpuM) {
      gpuHint = gpuM[1].toLowerCase();
      base = base.replace(gpuM[0], " ").trim();
    }
    const cpuM = base.match(/\b(i[579]-\d{4}[uhp]|1[2568]5[hu]|2[258][568][hv]|8840[hu]s?|8945hs|hx\s*370)\b/i);
    if (cpuM) {
      cpuHint = cpuM[1].toLowerCase();
      base = base.replace(cpuM[0], " ").trim();
    }
  }

  return {
    ramGb,
    storageGb,
    gpuHint,
    cpuHint,
    baseQuery: base.replace(/\s+/g, " ").trim() || rawQuery.trim(),
  };
}

export function isBrandCompatible(actualBrand: string, expectedBrand: string | null): boolean {
  if (!expectedBrand) return true;
  const a = actualBrand.toLowerCase().trim();
  const e = expectedBrand.toLowerCase().trim();
  return a === e || a.startsWith(`${e} `) || a.includes(e) || e.includes(a);
}

/** Always returns null in V3.2: 100% of queries resolve dynamically via open-world search. */
export function matchCatalogDevice(_rawQuery: string): null {
  return null;
}

/** Always returns empty in V3.2: autocomplete is 100% driven by D1 index + Wikipedia/Wikidata OpenSearch. */
export function searchCatalogAutocomplete(_query: string, _limit = 8): DeviceSpec[] {
  return [];
}

export function buildCatalogSuggestions(rawQuery: string, limit = 4): SuggestionChip[] {
  const expanded = expandKoreanShorthand(rawQuery);
  const picks: SuggestionChip[] = [];

  const pushIf = (pred: (s: SuggestionChip) => boolean) => {
    for (const s of FALLBACK_SUGGESTION_POOL) {
      if (picks.length >= limit) break;
      if (picks.includes(s)) continue;
      if (pred(s)) picks.push(s);
    }
  };

  if (/mac\s*mini/.test(expanded)) pushIf((s) => /mac\s*mini/i.test(s.canonicalName));
  else if (/macbook/.test(expanded)) pushIf((s) => /macbook/i.test(s.canonicalName));
  else if (/iphone/.test(expanded)) pushIf((s) => /iphone/i.test(s.canonicalName));
  else if (/galaxy\s*s|\bs\d{2}\b/.test(expanded)) pushIf((s) => /galaxy\s*s/i.test(s.canonicalName));
  else if (/thinkpad/.test(expanded)) pushIf((s) => /thinkpad/i.test(s.canonicalName));
  else if (/rtx/.test(expanded)) pushIf((s) => /rtx/i.test(s.canonicalName));

  pushIf(() => true);
  return picks.slice(0, limit);
}

export function buildKreamSearchUrl(device: Pick<DeviceSpec, "canonicalName">): string {
  const base = device.canonicalName
    .replace(/^(?:Apple|Samsung|Lenovo|Sony|LG|NVIDIA\s+GeForce)\s+/i, "")
    .replace(/\s*\([^)]*20\d{2}[^)]*\)/g, "")
    .trim();
  return `https://kream.co.kr/search?keyword=${encodeURIComponent(base || device.canonicalName)}`;
}

export function buildDanawaSearchUrl(device: Pick<DeviceSpec, "canonicalName">): string {
  const base = device.canonicalName.replace(/\s*\([^)]*20\d{2}[^)]*\)/g, "").trim();
  return `https://search.danawa.com/dsearch.php?query=${encodeURIComponent(base || device.canonicalName)}`;
}
