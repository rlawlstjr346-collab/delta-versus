import { detectSiliconEntries } from "./benchmarks/siliconDb";
import { detectCategory } from "./category";
import type {
  CategoryKey,
  DeviceProfile,
  ExistenceStatus,
  UnresolvedSuggestion,
} from "./types";

export interface IdentityConstraints {
  rawQuery: string;
  normalizedQuery: string;
  expectedBrand: string | null;
  expectedFamily: string | null;
  expectedGenTokens: string[];
  explicitChipTokens: string[];
  hasBrandContradiction: boolean;
  contradictionReason: string | null;
  contradictionCodes: string[];
  isStandaloneComponentQuery: boolean;
  isCustomComboQuery: boolean;
  isNonStandardCustomPc: boolean;
}

export interface OntologyValidationResult {
  valid: boolean;
  violationCodes: string[];
  reason: string | null;
}

// ============================================================================
// CANONICAL BRAND NORMALIZATION
// ============================================================================

const BRAND_CANONICAL_PATTERNS: Array<[string, RegExp]> = [
  ["Apple", /\bapple\b|애플/i],
  ["Samsung", /\bsamsung\b|삼성/i],
  ["LG", /\blg(?:\s*electronics)?\b|엘지/i],
  ["Lenovo", /\blenovo\b|레노버/i],
  ["ASUS", /\basus\b|에이수스|아수스/i],
  ["MSI", /\bmsi\b/i],
  ["Valve", /\bvalve\b|밸브/i],
  ["Xiaomi", /\bxiaomi\b|\bredmi\b|\bpoco\b|샤오미|레드미|홍미|포코/i],
  ["HP", /\bhp\b|\bhewlett[\s-]?packard\b/i],
  ["Dell", /\bdell\b|델\b/i],
  ["Microsoft", /\bmicrosoft\b|마이크로소프트/i],
  ["Google", /\bgoogle\b|구글/i],
  ["Sony", /\bsony\b|소니/i],
  ["Nintendo", /\bnintendo\b|닌텐도/i],
  ["GMKtec", /\bgmktec\b|\bnucbox\b/i],
  ["Minisforum", /\bminisforum\b|미니스포럼/i],
  ["Beelink", /\bbeelink\b|비링크/i],
  ["GPD", /\bgpd\b/i],
  ["Framework", /\bframework\b/i],
  ["Acer", /\bacer\b|에이서/i],
  ["Razer", /\brazer\b|레이저/i],
  ["Huawei", /\bhuawei\b|화웨이/i],
  ["OnePlus", /\boneplus\b|원플러스/i],
  ["Nothing", /\bnothing\b/i],
  ["Bose", /\bbose\b|보스/i],
  ["Sennheiser", /\bsennheiser\b|젠하이저/i],
  ["DJI", /\bdji\b/i],
  ["Ricoh", /\bricoh\b|리코/i],
  ["Fujifilm", /\bfujifilm\b|\bfuji\b|후지필름|후지/i],
  ["Akai", /\bakai\b|아카이/i],
  ["Roland", /\broland\b|롤랜드/i],
  ["Teenage Engineering", /\bteenage\s*engineering\b|틴에이지\s*엔지니어링/i],
  ["NVIDIA", /\bnvidia\b|\bgeforce\b|엔비디아|지포스/i],
  ["AMD", /\bamd\b|\bryzen\b|\bradeon\b|라이젠|라데온/i],
  ["Intel", /\bintel\b|인텔/i],
  ["Qualcomm", /\bqualcomm\b|\bsnapdragon\b|퀄컴|스냅드래곤/i],
  ["MediaTek", /\bmediatek\b|\bdimensity\b|미디어텍|디멘시티/i],
];

/** OEM/Device brands take priority over silicon component brands for complete systems. */
const OEM_BRAND_RULES: Array<[string, RegExp]> = [
  [
    "Apple",
    /\b(apple|iphone|ipad|macbook|mac\s*(?:mini|studio|pro)|imac|airpods|apple\s*watch)\b|애플|아이폰|아이패드|아패|맥북|맥에어|맥프레|맥\s*미니|맥미니|맥\s*스튜디오|맥스튜디오|맥\s*프로|아이맥|에어팟/i,
  ],
  [
    "Samsung",
    /\b(samsung|galaxy|tab\s*s\d+|z\s*fold|z\s*flip)\b|삼성|갤럭시|갤북|갤탭|(?:^|\s)s(?:2\d|[3-9]\d)\s*(?:ultra|plus|\+|edge|울트라|플러스|엣지)/i,
  ],
  ["LG", /\b(lg|gram|ultragear)\b|엘지|그램|울트라기어/i],
  ["Lenovo", /\b(lenovo|thinkpad|legion|xiaoxin|yoga\s*(?:slim|pro|book|\d)|t480s?|t490|t14|p14s|p16v|x1\s*carbon)\b|레노버|씽크패드|싱크패드|씽패|엑스원\s*카본|x1\s*카본|리전|샤오신/i],
  ["ASUS", /\b(asus|rog\s*(?:ally|strix|scar|flow|zephyrus)|zenbook|vivobook|zephyrus|tuf\s*gaming)\b|에이수스|아수스|로갈리|로그\s*앨라이|젠북|비보북|제피러스/i],
  ["MSI", /\b(msi|claw\s*\d)\b|클로\s*\d/i],
  ["Valve", /\b(valve|steam\s*deck)\b|밸브|스팀덱/i],
  ["Xiaomi", /\b(xiaomi|redmi|poco)\b|샤오미|레드미|홍미|포코/i],
  ["HP", /\b(hp|zbook|elitebook|omen|spectre|victus|pavilion)\b|엘리트북|지북/i],
  ["Dell", /\b(dell|xps|alienware|precision|latitude|inspiron)\b|에일리언웨어/i],
  ["Microsoft", /\b(microsoft|surface)\b|마이크로소프트|서피스/i],
  ["Google", /\b(google|pixel\s*\d)\b|구글|픽셀\s*\d/i],
  ["Nintendo", /\b(nintendo|switch\s*\d)\b|닌텐도|스위치\s*\d/i],
  ["Sony", /\b(sony|wh-?1000xm|wf-?1000xm|a7c|xperia)\b|소니/i],
  ["GMKtec", /\b(gmktec|nucbox)\b/i],
  ["Minisforum", /\bminisforum\b|미니스포럼/i],
  ["Beelink", /\bbeelink\b|비링크/i],
  ["GPD", /\b(gpd|win\s*mini)\b|윈미니|윈\s*미니/i],
  ["Framework", /\bframework\b/i],
  ["Acer", /\b(acer|predator|swift|nitro)\b|에이서/i],
  ["Razer", /\b(razer|blade\s*\d)\b|레이저/i],
  ["Huawei", /\b(huawei|matepad|matebook)\b|화웨이/i],
  ["OnePlus", /\boneplus\b|원플러스/i],
  ["Nothing", /\bnothing\s*phone\b/i],
  ["Bose", /\b(bose|quietcomfort|qc\s*ultra)\b|보스/i],
  ["Sennheiser", /\b(sennheiser|hd\s*6\d0)\b|젠하이저/i],
  ["DJI", /\b(dji|osmo|mavic)\b|오스모|오즈모|매빅/i],
  ["Ricoh", /\b(ricoh|gr\s*i{1,3}x?)\b|리코/i],
  ["Fujifilm", /\b(fujifilm|x100v?i?)\b|후지필름/i],
  ["Akai", /\b(akai|mpc\s*live)\b|아카이/i],
  ["Roland", /\b(roland|sp-?404)\b|롤랜드/i],
  ["Teenage Engineering", /\b(teenage\s*engineering|op-?xy)\b|틴에이지\s*엔지니어링/i],
];

const SILICON_BRAND_RULES: Array<[string, RegExp]> = [
  ["NVIDIA", /\b(nvidia|geforce|rtx\s*\d{3,4}|gtx\s*\d{3,4})\b|엔비디아|지포스/i],
  ["AMD", /\b(amd|ryzen|radeon|rx\s*\d{3,4}|threadripper|\d{4}x3d|7500f|9600x|9700x|9950x)\b|라이젠|라데온/i],
  ["Intel", /\b(intel|core\s*ultra|core\s*i[3579]|arc\s*[ab]\d{3})\b|인텔|코어\s*울트라/i],
];

const FAMILY_RULES: Array<[string, RegExp]> = [
  ["Mac mini", /\bmac\s*mini\b|맥\s*미니|맥미니/i],
  ["MacBook Air", /\bmacbook\s*air\b|맥북\s*에어|맥에어/i],
  ["MacBook Pro", /\bmacbook\s*pro\b|맥북\s*프로|맥프레/i],
  ["Mac Studio", /\bmac\s*studio\b|맥\s*스튜디오|맥스튜디오/i],
  ["Mac Pro", /\bmac\s*pro\b|맥\s*프로/i],
  ["iMac", /\bimac\b|아이맥/i],
  ["MacBook", /\bmacbook\b|맥북/i],
  ["iPhone", /\biphone\b|아이폰/i],
  ["iPad Pro", /\bipad\s*pro\b|(?:아이패드|아패)\s*프로/i],
  ["iPad Air", /\bipad\s*air\b|(?:아이패드|아패)\s*에어/i],
  ["iPad mini", /\bipad\s*mini\b|(?:아이패드|아패)\s*미니/i],
  ["iPad", /\bipad\b|아이패드|아패/i],
  ["Galaxy Book", /\bgalaxy\s*book\d*\b|갤럭시\s*북\d*|갤북\d*/i],
  ["Galaxy Tab", /\bgalaxy\s*tab\b|\btab\s*s\d+\b|갤럭시\s*탭|갤탭/i],
  ["Galaxy Z", /\bgalaxy\s*z\b|\bz\s*(?:fold|flip)\b|갤럭시\s*z|폴드\s*\d|플립\s*\d/i],
  ["Galaxy S", /\bgalaxy\s*s\d*\b|갤럭시\s*s\d*|(?:^|\s)s(?:2\d|[3-9]\d)\b/i],
  ["LG gram", /\bgram\b|그램/i],
  ["ThinkPad", /\bthinkpad\b|씽크패드|싱크패드|씽패|엑스원\s*카본|x1\s*카본|\b(?:t480s?|t490|t14|p14s|p16v)\b/i],
  ["Legion Go", /\blegion\s*go\b|리전\s*고|리전고/i],
  ["Legion", /\blegion\b|리전/i],
  ["Xiaoxin Pad", /\bxiaoxin\b|샤오신/i],
  ["ROG Ally", /\brog\s*ally\b|로갈리|로그\s*앨라이|로그앨라이/i],
  ["Steam Deck", /\bsteam\s*deck\b|스팀덱/i],
  ["MSI Claw", /\bclaw\b|클로/i],
  ["Nintendo Switch", /\bswitch\s*\d\b|스위치\s*\d/i],
  ["GeForce RTX", /\brtx\s*\d{3,4}\b|\bgeforce\s*rtx\b/i],
  ["Radeon RX", /\brx\s*\d{3,4}\b|\bradeon\s*rx\b/i],
  ["WH-1000XM", /\bwh-?1000xm\d\b|\bxm\d\b/i],
  ["Pixel", /\bpixel\s*\d+\b|픽셀\s*\d+/i],
];

export function normalizeBrandName(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  for (const [canonical, re] of BRAND_CANONICAL_PATTERNS) {
    if (re.test(trimmed)) return canonical;
  }
  return trimmed;
}

// ============================================================================
// SILICON PHYSICS SIGNATURES
// ============================================================================

/** Silicon that has NEVER existed inside any genuine Apple Mac, iPad, or iPhone. */
const APPLE_FORBIDDEN_SILICON_RE =
  /\b(amd\s*ryzen|ryzen\s*[3579ai]|ryzen\s*z\d|radeon\s*(?:680m|760m|780m|880m|890m|rx\s*[6789]\d{3})|qualcomm|snapdragon|adreno\s*\d|mediatek|dimensity|helio|exynos|intel\s*core\s*ultra|core\s*ultra\s*[579]|core\s*i[3579]-1[1-4]\d{3}|geforce\s*rtx|rtx\s*[23456789]\d{3}|gtx\s*1[06]\d{2})\b|라이젠|스냅드래곤|디멘시티|미디어텍|엑시노스|코어\s*울트라/i;

/** Apple Silicon / Apple OS signatures that NEVER exist inside non-Apple OEM hardware. */
const APPLE_EXCLUSIVE_SILICON_RE =
  /\b(apple\s*m[1-9]\d?(?:\s*(?:pro|max|ultra))?|apple\s*a1\d(?:\s*(?:bionic|pro))?|apple\s*silicon|apple\s*s\d+|apple\s*h\d+)\b|애플\s*m[1-9]|애플\s*실리콘/i;

const APPLE_EXCLUSIVE_OS_RE = /\b(macos|ipados|ios|watchos|visionos)\b|맥os/i;

/** Non-Apple x86/ARM silicon markers in a device profile's chipset/GPU. */
const NON_APPLE_SILICON_IN_PROFILE_RE =
  /\b(amd\s*ryzen|ryzen|radeon\s*(?:680m|760m|780m|880m|890m)|snapdragon|qualcomm|adreno|mediatek|dimensity|exynos|intel\s*core\s*ultra|core\s*ultra|intel\s*arc|nvidia\s*geforce|geforce\s*rtx|rtx\s*\d{3,4}\s*ada)\b/i;

// ============================================================================
// 1. IDENTITY CONSTRAINT EXTRACTOR
// ============================================================================

function dedupeStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const k = item.toLowerCase();
    if (!item || seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

export function extractIdentityConstraints(rawQuery: string): IdentityConstraints {
  const cleaned = (rawQuery ?? "").trim();
  const normalizedQuery = cleaned
    .toLowerCase()
    .replace(/[(),]/g, " ")
    .replace(/[\s\-_·]+/g, " ")
    .trim();

  // Detect custom PC combo queries like "Ryzen 5 7500F + RTX 4070 Ti 조립 PC"
  const hasPlus = /\+/.test(cleaned);
  const hasCpuBrand = /\b(ryzen|core\s*i[3579]|core\s*ultra|intel|amd|\d{4}x3d|7500f|9600x|9700x|9950x)\b|라이젠/i.test(cleaned);
  const hasGpuBrand = /\b(rtx\s*\d{3,4}|rx\s*\d{3,4}|gtx\s*\d{3,4}|geforce|radeon)\b/i.test(cleaned);

  // Strip explicit Apple Silicon chip mentions when detecting OEM device brand
  // so "갤럭시북 Apple M4" resolves OEM brand = Samsung and flags Apple Silicon contradiction!
  const oemSearchText = cleaned.replace(/\bapple\s*(?:m[1-9]\d?|a1\d|silicon)\b|애플\s*(?:m[1-9]\d?|실리콘)/gi, " ");

  let oemBrand: string | null = null;
  let bestOemIdx = Number.POSITIVE_INFINITY;
  for (const [brand, re] of OEM_BRAND_RULES) {
    const m = oemSearchText.match(re);
    if (m && m.index !== undefined && m.index < bestOemIdx) {
      bestOemIdx = m.index;
      oemBrand = brand;
    }
  }
  if (!oemBrand) {
    for (const [brand, re] of OEM_BRAND_RULES) {
      if (re.test(cleaned)) {
        oemBrand = brand;
        break;
      }
    }
  }

  let siliconBrand: string | null = null;
  for (const [brand, re] of SILICON_BRAND_RULES) {
    if (re.test(cleaned)) {
      siliconBrand = brand;
      break;
    }
  }

  const isCustomComboQuery = !oemBrand && ((hasPlus && (hasCpuBrand || hasGpuBrand)) || (hasCpuBrand && hasGpuBrand));
  const hasCustomPcWrapper =
    /\b(?:pc|desktop|custom\s*pc|custom\s*rig)\b|조립\s*pc|조립컴|조립\s*본체|본체|데스크톱|컴퓨터/i.test(cleaned);
  const isNonStandardCustomPc =
    !oemBrand &&
    (isCustomComboQuery || (hasCustomPcWrapper && (hasCpuBrand || hasGpuBrand || Boolean(siliconBrand))));
  const expectedBrand = oemBrand ?? (isCustomComboQuery ? null : siliconBrand);
  const isStandaloneComponentQuery = !oemBrand && !isNonStandardCustomPc && Boolean(siliconBrand);

  let expectedFamily: string | null = null;
  for (const [family, re] of FAMILY_RULES) {
    if (re.test(cleaned)) {
      expectedFamily = family;
      break;
    }
  }

  const expectedGenTokens: string[] = [];
  const explicitChipTokens: string[] = [];

  // 1) M-series token (e.g. M1..M99; exclude "m.2" SSD slot notation)
  const sanitizedNoM2 = normalizedQuery.replace(/\bm\.2\b/g, " ");
  for (const m of sanitizedNoM2.matchAll(/(?:^|[\s(가-힣])m([1-9]\d?)(?=$|[\s)가-힣])/gi)) {
    const tok = `m${m[1]}`;
    expectedGenTokens.push(tok);
    if (expectedBrand === "Apple" || /\bapple\s*m\d|애플\s*m\d/i.test(cleaned)) {
      explicitChipTokens.push(tok);
    }
  }

  // 2) Apple A-series token (A14..A99)
  for (const m of normalizedQuery.matchAll(/\ba(1[0-9]|[2-9]\d)\b/gi)) {
    // Avoid Galaxy A55 / Sony A7C false match
    if (expectedBrand === "Apple" || /\bapple\s*a\d|bionic/i.test(cleaned)) {
      const tok = `a${m[1]}`;
      expectedGenTokens.push(tok);
      explicitChipTokens.push(tok);
    }
  }

  // 3) iPhone generation number (e.g., 아이폰 16 프로, 아이폰 99 프로, iPhone 20)
  const iphoneMatch = cleaned.match(/(?:iphone|아이폰)\s*(\d{1,2}e?)(?=$|[\s가-힣a-z])/i);
  if (iphoneMatch) {
    expectedGenTokens.push(`iphone_${iphoneMatch[1].toLowerCase()}`);
  }

  // 4) Galaxy S generation (e.g., 갤럭시 S35 울트라, Galaxy S25 Ultra, S24 Ultra)
  if (expectedFamily === "Galaxy S" || expectedBrand === "Samsung") {
    const gsMatch = cleaned.match(/(?:galaxy\s*|갤럭시\s*)?(?:^|[\s가-힣])s(2\d|[3-9]\d)(?=$|[\s+가-힣a-z])/i);
    if (gsMatch && !/\btab\s*s/i.test(cleaned) && !/탭\s*s/i.test(cleaned)) {
      expectedGenTokens.push(`s${gsMatch[1]}`);
    }
  }

  // 5) Galaxy Tab S generation (e.g., Galaxy Tab S8, 갤럭시탭 S10, Tab S20)
  const tabSMatch = cleaned.match(/(?:tab|탭)\s*s(\d{1,2})(?=$|[\s+가-힣a-z])/i);
  if (tabSMatch) {
    expectedGenTokens.push(`tabs${tabSMatch[1]}`);
  }

  // 6) Galaxy Book generation (e.g., 갤럭시북4 프로, Galaxy Book5 Pro, 갤북9)
  const gbookMatch = cleaned.match(/(?:galaxy\s*book|갤럭시\s*북|갤북)\s*(\d{1,2})(?=$|[\s가-힣a-z])/i);
  if (gbookMatch) {
    expectedGenTokens.push(`book${gbookMatch[1]}`);
  }

  // 7) Galaxy Z Fold / Flip generation
  const foldMatch = cleaned.match(/(?:fold|폴드)\s*(\d{1,2})(?=$|[\s가-힣a-z])/i);
  if (foldMatch) expectedGenTokens.push(`fold${foldMatch[1]}`);
  const flipMatch = cleaned.match(/(?:flip|플립)\s*(\d{1,2})(?=$|[\s가-힣a-z])/i);
  if (flipMatch) expectedGenTokens.push(`flip${flipMatch[1]}`);

  // 8) NVIDIA RTX / GTX model number (e.g., RTX 9090, RTX 4070, RTX 2000)
  for (const m of cleaned.matchAll(/\b(rtx|gtx)\s*(\d{3,4})\b/gi)) {
    const tok = `${m[1].toLowerCase()}_${m[2]}`;
    expectedGenTokens.push(tok);
    explicitChipTokens.push(tok);
  }

  // 9) AMD Radeon RX model number (e.g., RX 9070, RX 7900)
  for (const m of cleaned.matchAll(/\brx\s*(\d{4})\b/gi)) {
    const tok = `rx_${m[1]}`;
    expectedGenTokens.push(tok);
    explicitChipTokens.push(tok);
  }

  // 10) AMD Ryzen / Intel CPU explicit SKU numbers (e.g., 7500F, 9800X3D, 7840HS, 155H, 258V, 14900K)
  for (const m of cleaned.matchAll(/\b(\d{4}(?:x3d|hs|hx|x|f|k|kf|ks)|[12]\d{2}[hvu])\b/gi)) {
    const tok = m[1].toLowerCase();
    // Skip year-like 4-digit numbers (2020..2030)
    if (/^20\d{2}$/.test(tok)) continue;
    expectedGenTokens.push(tok);
    explicitChipTokens.push(tok);
  }

  // 11) Gen N (e.g., ThinkPad P16v Gen 2 -> gen_2)
  const genMatch = cleaned.match(/\bgen\s*(\d{1,2})\b|(\d{1,2})\s*세대/i);
  if (genMatch) {
    const n = genMatch[1] ?? genMatch[2];
    // For iPad Air 7세대 / iPad mini 7세대, skip generic gen_N if alias maps to chip (M3 / A17 Pro)
    if (!/\bipad|아이패드/i.test(cleaned)) {
      expectedGenTokens.push(`gen_${n}`);
    }
  }

  // 12) ThinkPad / Lenovo model codes (T480, T480s, T490, P16v, P14s, X1, T14, Y700)
  if (expectedBrand === "Lenovo" || /\bthinkpad|legion|씽크패드|싱크패드|씽패|리전/i.test(cleaned)) {
    const tpModel = cleaned.match(/\b([ptlxze]\d{1,3}[sv]?|y\d{3})\b/i);
    if (tpModel) {
      expectedGenTokens.push(tpModel[1].toLowerCase());
    }
  }

  // 13) Sony XM / Pixel / Switch / iPad mini generation numbers
  const xmMatch = cleaned.match(/\bxm(\d{1,2})\b/i);
  if (xmMatch) expectedGenTokens.push(`xm${xmMatch[1]}`);

  const pixelMatch = cleaned.match(/(?:pixel|픽셀)\s*(\d{1,2})(?=$|[\s가-힣a-z])/i);
  if (pixelMatch) expectedGenTokens.push(`pixel_${pixelMatch[1]}`);

  const switchMatch = cleaned.match(/(?:switch|스위치)\s*(\d{1,2})(?=$|[\s가-힣a-z])/i);
  if (switchMatch) expectedGenTokens.push(`switch_${switchMatch[1]}`);

  // Explicit chip mentions (even without model number, e.g. "맥북프로 라이젠")
  if (/\bryzen\b|라이젠/i.test(cleaned)) explicitChipTokens.push("ryzen");
  if (/\bsnapdragon\b|스냅드래곤/i.test(cleaned)) explicitChipTokens.push("snapdragon");
  if (/\bdimensity\b|디멘시티|\bmediatek\b|미디어텍/i.test(cleaned)) explicitChipTokens.push("mediatek");
  if (/\bcore\s*ultra\b|코어\s*울트라/i.test(cleaned)) explicitChipTokens.push("core_ultra");
  if (/\bapple\s*m\d|애플\s*m\d/i.test(cleaned)) explicitChipTokens.push("apple_silicon");

  // 14) Intrinsic Brand × Silicon contradiction check
  const contradictionCodes: string[] = [];
  let contradictionReason: string | null = null;

  if (expectedBrand === "Apple" && APPLE_FORBIDDEN_SILICON_RE.test(cleaned)) {
    contradictionCodes.push("APPLE_SILICON_PHYSICS_VIOLATION");
    contradictionReason =
      "Apple 기기(Mac · iPad · iPhone)는 AMD Ryzen, Snapdragon, MediaTek, Intel Core Ultra, NVIDIA RTX 칩셋과 조합된 정식 모델이 존재하지 않습니다.";
  }

  if (
    expectedBrand &&
    expectedBrand !== "Apple" &&
    (APPLE_EXCLUSIVE_SILICON_RE.test(cleaned) || APPLE_EXCLUSIVE_OS_RE.test(cleaned))
  ) {
    contradictionCodes.push("NON_APPLE_SILICON_PHYSICS_VIOLATION");
    contradictionReason = `${expectedBrand} 기기에는 Apple Silicon(M/A 시리즈) 또는 macOS가 탑재된 정식 출시 모델이 존재하지 않습니다.`;
  }

  return {
    rawQuery: cleaned,
    normalizedQuery,
    expectedBrand,
    expectedFamily,
    expectedGenTokens: dedupeStrings(expectedGenTokens),
    explicitChipTokens: dedupeStrings(explicitChipTokens),
    hasBrandContradiction: contradictionCodes.length > 0,
    contradictionReason,
    contradictionCodes,
    isStandaloneComponentQuery,
    isCustomComboQuery,
    isNonStandardCustomPc,
  };
}

// ============================================================================
// TOKEN COMPATIBILITY HELPER (USED BY ALIAS/SEED MATCHING & ONTOLOGY GATE)
// ============================================================================

export function matchesExpectedGenToken(corpus: string, token: string): boolean {
  const low = corpus.toLowerCase();

  // M-series: m7 -> must match word-bounded m7 (not m4 or m17)
  if (/^m\d{1,2}$/.test(token)) {
    const num = token.slice(1);
    return new RegExp(`(?:^|[^a-z0-9])${token}(?=$|[^0-9])`, "i").test(low) &&
      !new RegExp(`m\\.${num}`, "i").test(low);
  }

  // A-series: a18 -> word-bounded a18
  if (/^a\d{2}$/.test(token)) {
    return new RegExp(`(?:^|[^a-z0-9])${token}(?=$|[^0-9])`, "i").test(low);
  }

  // iPhone N: iphone_99 -> iphone 99
  if (token.startsWith("iphone_")) {
    const num = token.slice("iphone_".length);
    return new RegExp(`(?:iphone|아이폰)\\s*${num}(?=$|[^0-9])`, "i").test(low);
  }

  // Galaxy S N: s35 -> s35 (not tab s35)
  if (/^s\d{2}$/.test(token)) {
    return new RegExp(`(?:^|[^a-z0-9])${token}(?=$|[^0-9])`, "i").test(low);
  }

  // Galaxy Tab S N: tabs8 -> tab s8
  if (token.startsWith("tabs")) {
    const num = token.slice("tabs".length);
    return new RegExp(`(?:tab|탭)\\s*s${num}(?=$|[^0-9])`, "i").test(low);
  }

  // Galaxy Book N: book4 -> book 4 / book4
  if (token.startsWith("book")) {
    const num = token.slice("book".length);
    return new RegExp(`(?:book|북)\\s*${num}(?=$|[^0-9])`, "i").test(low);
  }

  // Fold / Flip
  if (token.startsWith("fold")) {
    const num = token.slice("fold".length);
    return new RegExp(`(?:fold|폴드)\\s*${num}(?=$|[^0-9])`, "i").test(low);
  }
  if (token.startsWith("flip")) {
    const num = token.slice("flip".length);
    return new RegExp(`(?:flip|플립)\\s*${num}(?=$|[^0-9])`, "i").test(low);
  }

  // RTX / GTX / RX
  if (/^(rtx|gtx|rx)_\d{3,4}$/.test(token)) {
    const [prefix, num] = token.split("_");
    return new RegExp(`\\b${prefix}\\s*${num}(?=$|[^0-9])`, "i").test(low);
  }

  // Gen N
  if (token.startsWith("gen_")) {
    const num = token.slice("gen_".length);
    const ordinal = num === "1" ? "1st" : num === "2" ? "2nd" : num === "3" ? "3rd" : `${num}th`;
    return new RegExp(`(?:gen\\s*${num}|${ordinal}\\s*gen|${num}\\s*세대)(?=$|[^0-9])`, "i").test(low);
  }

  // Pixel N / Switch N / XM N
  if (token.startsWith("pixel_")) {
    const num = token.slice("pixel_".length);
    return new RegExp(`(?:pixel|픽셀)\\s*${num}(?=$|[^0-9])`, "i").test(low);
  }
  if (token.startsWith("switch_")) {
    const num = token.slice("switch_".length);
    return new RegExp(`(?:switch|스위치)\\s*${num}(?=$|[^0-9])`, "i").test(low);
  }
  if (token.startsWith("xm")) {
    return new RegExp(`\\b(?:wh-?1000|wf-?1000)?${token}(?=$|[^0-9])`, "i").test(low);
  }

  // Generic exact alphanumeric token (e.g. p16v, 7500f, 155h, y700)
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, "i").test(low);
}

/**
 * Checks whether a candidate canonical name / alias target is compatible with
 * the user query's extracted brand and generation/model constraints.
 */
export function isCandidateCompatibleWithQuery(
  queryConstraints: IdentityConstraints,
  candidateName: string,
  extraCorpus = ""
): boolean {
  if (queryConstraints.hasBrandContradiction) return false;

  const corpus = `${candidateName} ${extraCorpus}`.trim();
  const candConstraints = extractIdentityConstraints(candidateName);

  // Brand mismatch check
  if (
    queryConstraints.expectedBrand &&
    candConstraints.expectedBrand &&
    queryConstraints.expectedBrand.toLowerCase() !== candConstraints.expectedBrand.toLowerCase()
  ) {
    return false;
  }

  // Generation/model token check: every explicit gen token in the query must exist in candidate
  for (const tok of queryConstraints.expectedGenTokens) {
    if (!matchesExpectedGenToken(corpus, tok)) {
      return false;
    }
  }

  return true;
}

// ============================================================================
// 2. VERIFIED PROFILE APPLE ARCHITECTURE PREDICATES (ZERO RAW-QUERY LEAK)
// ============================================================================

function extractProfileSiliconStrings(profile: DeviceProfile): {
  chipset: string;
  gpu: string;
  os: string;
  ram: string;
} {
  let chipset = "";
  let gpu = "";
  let os = "";
  let ram = "";
  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (!item.value) continue;
      if (item.key === "chipset") chipset += ` ${item.value}`;
      else if (item.key === "gpu") gpu += ` ${item.value}`;
      else if (item.key === "os") os += ` ${item.value}`;
      else if (item.key === "ram_gb") ram += ` ${item.value}`;
    }
  }
  return {
    chipset: chipset.trim(),
    gpu: gpu.trim(),
    os: os.trim(),
    ram: ram.trim(),
  };
}

/**
 * Resolves the canonical brand of a DeviceProfile from its verified `device.brand`
 * (and only falls back to `device.name` when `brand` is missing AND silicon does not contradict).
 * NEVER inspects `device.specPin.rawQuery`.
 */
export function resolveVerifiedProfileBrand(profile: DeviceProfile): string | null {
  const fromField = normalizeBrandName(profile.device.brand);
  if (fromField) return fromField;

  const silicon = extractProfileSiliconStrings(profile);
  const chipGpu = `${silicon.chipset} ${silicon.gpu}`.trim();

  // If silicon is unmistakably non-Apple (e.g., AMD Ryzen / Radeon 780M / Snapdragon), never infer Apple!
  if (NON_APPLE_SILICON_IN_PROFILE_RE.test(chipGpu)) {
    for (const [brand, re] of OEM_BRAND_RULES) {
      if (brand === "Apple") continue;
      if (re.test(profile.device.name)) return brand;
    }
    return null;
  }

  // Infer from verified device.name
  for (const [brand, re] of OEM_BRAND_RULES) {
    if (re.test(profile.device.name)) return brand;
  }
  for (const [brand, re] of SILICON_BRAND_RULES) {
    if (re.test(profile.device.name)) return brand;
  }
  return null;
}

/**
 * Returns true ONLY if the profile is a verified Apple hardware product
 * based strictly on canonical brand + verified silicon architecture (NEVER raw user query).
 */
export function isVerifiedAppleProfile(profile: DeviceProfile): boolean {
  // Unresolved / rejected profiles are NEVER treated as verified Apple devices
  if (profile.resolution && profile.resolution.status !== "verified_released") {
    return false;
  }

  const silicon = extractProfileSiliconStrings(profile);
  const chipGpu = `${silicon.chipset} ${silicon.gpu}`.trim();

  // Physical law hard lock: AMD Ryzen / Radeon 780M / Snapdragon / MediaTek / Intel Core Ultra / RTX can NEVER be Apple
  if (chipGpu && APPLE_FORBIDDEN_SILICON_RE.test(chipGpu)) {
    return false;
  }

  const brand = normalizeBrandName(profile.device.brand);
  if (brand !== null) {
    return brand === "Apple";
  }

  // Fallback when brand field is null: require verified Apple Silicon or unambiguous Apple hardware name without conflicting silicon
  if (chipGpu && APPLE_EXCLUSIVE_SILICON_RE.test(chipGpu)) {
    return true;
  }
  const detected = chipGpu ? detectSiliconEntries(chipGpu).cpuOrSoc : null;
  if (detected?.kind === "apple_soc") {
    return true;
  }

  return /\b(apple|iphone|ipad|macbook|mac\s*(?:mini|studio|pro)|imac|airpods|apple\s*watch)\b/i.test(
    profile.device.name
  );
}

/**
 * Returns true ONLY if the profile is a verified Apple Silicon (M-series / A-series) device
 * using unified memory architecture. Legacy Intel Macs or non-Apple x86/ARM PCs return false.
 */
export function isVerifiedAppleSiliconProfile(profile: DeviceProfile): boolean {
  if (!isVerifiedAppleProfile(profile)) return false;

  const silicon = extractProfileSiliconStrings(profile);
  const chipText = `${silicon.chipset} ${silicon.gpu}`.trim();

  // Explicit Intel x86 Mac -> NOT Apple Silicon unified memory
  if (/\bintel\b|\bcore\s*i[3579]\b|\bxeon\b/i.test(chipText)) {
    return false;
  }

  if (APPLE_EXCLUSIVE_SILICON_RE.test(chipText)) return true;
  const detected = chipText ? detectSiliconEntries(chipText).cpuOrSoc : null;
  if (detected?.kind === "apple_soc") return true;

  // Apple phones/tablets/M-series Macs with verified Apple brand
  return /\b(iphone|ipad|m[1-9]\d?\b)/i.test(profile.device.name);
}

// ============================================================================
// 3. HARDWARE ONTOLOGY INVARIANT HARD GATE
// ============================================================================

export function validateHardwareOntology(
  profile: DeviceProfile,
  constraints: IdentityConstraints
): OntologyValidationResult {
  const violationCodes: string[] = [];
  const reasons: string[] = [];

  // 0. Intrinsic query contradiction
  if (constraints.hasBrandContradiction) {
    violationCodes.push(...constraints.contradictionCodes);
    if (constraints.contradictionReason) reasons.push(constraints.contradictionReason);
  }

  // Reject already-marked non-verified profiles
  if (profile.resolution && profile.resolution.status !== "verified_released") {
    violationCodes.push("UNVERIFIED_STATUS");
    reasons.push(profile.resolution.reason);
  }

  const silicon = extractProfileSiliconStrings(profile);
  const chipGpu = `${silicon.chipset} ${silicon.gpu}`.trim();
  const resolvedBrand = resolveVerifiedProfileBrand(profile);

  // 1. Brand Match Invariant
  if (constraints.expectedBrand) {
    if (!resolvedBrand || resolvedBrand.toLowerCase() !== constraints.expectedBrand.toLowerCase()) {
      violationCodes.push("BRAND_MISMATCH");
      reasons.push(
        `요청 브랜드(${constraints.expectedBrand})와 조회된 기기 제조사(${resolvedBrand ?? "미확인"})가 일치하지 않습니다.`
      );
    }
  }

  // 2. Generation / Chip / Model Token Match Invariant
  const verifiedCorpus = [
    profile.device.name,
    profile.device.brand ?? "",
    silicon.chipset,
    silicon.gpu,
    ...(profile.device.aliases ?? []),
  ].join(" ");

  for (const tok of constraints.expectedGenTokens) {
    if (!matchesExpectedGenToken(verifiedCorpus, tok)) {
      violationCodes.push(`GENERATION_TOKEN_MISMATCH:${tok}`);
      reasons.push(`요청한 세대·모델 식별자(${tok.replace(/_/g, " ").toUpperCase()})가 정식 출시 기기 정보에서 확인되지 않았습니다.`);
    }
  }

  // 3. Apple Hardware Physical Law
  const isAppleTarget =
    constraints.expectedBrand === "Apple" ||
    resolvedBrand === "Apple" ||
    /\b(apple|iphone|ipad|macbook|mac\s*(?:mini|studio|pro)|imac)\b/i.test(profile.device.name);

  if (isAppleTarget && chipGpu && APPLE_FORBIDDEN_SILICON_RE.test(chipGpu)) {
    violationCodes.push("APPLE_SILICON_PHYSICS_VIOLATION");
    reasons.push(`Apple 기기에 호환되지 않는 비-Apple 실리콘(${chipGpu})이 결합된 오염 데이터입니다.`);
  }

  // 4. Non-Apple Hardware Physical Law
  const isNonAppleTarget =
    (resolvedBrand !== null && resolvedBrand !== "Apple") ||
    (constraints.expectedBrand !== null && constraints.expectedBrand !== "Apple");

  if (isNonAppleTarget) {
    const hasAppleSilicon = Boolean(chipGpu && APPLE_EXCLUSIVE_SILICON_RE.test(chipGpu));
    const hasAppleOs = Boolean(
      (silicon.os && APPLE_EXCLUSIVE_OS_RE.test(silicon.os)) ||
      (silicon.ram && APPLE_EXCLUSIVE_OS_RE.test(silicon.ram))
    );
    if (hasAppleSilicon || hasAppleOs) {
      violationCodes.push("NON_APPLE_SILICON_PHYSICS_VIOLATION");
      reasons.push(
        `${resolvedBrand ?? constraints.expectedBrand} 기기에 Apple Silicon 또는 macOS가 결합된 오염 데이터입니다.`
      );
    }
  }

  // 5. Future release date guard (beyond current year + 1 month)
  if (profile.device.releaseDate) {
    const ym = profile.device.releaseDate.match(/\b(20\d{2})(?:-(\d{2}))?/);
    if (ym) {
      const year = Number(ym[1]);
      const month = ym[2] ? Number(ym[2]) : 1;
      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      if (year > currentYear || (year === currentYear && month > currentMonth + 1)) {
        violationCodes.push("FUTURE_RELEASE_DATE");
        reasons.push(`출시일(${profile.device.releaseDate})이 아직 도래하지 않은 미출시 기기입니다.`);
      }
    }
  }

  const dedupedCodes = dedupeStrings(violationCodes);
  return {
    valid: dedupedCodes.length === 0,
    violationCodes: dedupedCodes,
    reason: reasons[0] ?? null,
  };
}

// ============================================================================
// 4. SAME-FAMILY & HOMONYM REAL MODEL RECOMMENDATION ENGINE
// ============================================================================

const FAMILY_VERIFIED_MODELS: Record<string, string[]> = {
  "Mac mini": [
    "Apple Mac mini (M4, 2024)",
    "Apple Mac mini (M4 Pro, 2024)",
    "Apple Mac mini (M2, 2023)",
  ],
  "MacBook Pro": [
    "Apple MacBook Pro 14 (M4, 2024)",
    "Apple MacBook Pro 14 (M4 Pro, 2024)",
    "Apple MacBook Pro 16 (M4 Pro, 2024)",
    "Apple MacBook Pro 16 (M4 Max, 2024)",
  ],
  "MacBook Air": [
    "Apple MacBook Air 13 (M4, 2025)",
    "Apple MacBook Air 13 (M3, 2024)",
    "Apple MacBook Air 13 (M2, 2022)",
    "Apple MacBook Air 13 (M1, 2020)",
  ],
  MacBook: [
    "Apple MacBook Air 13 (M4, 2025)",
    "Apple MacBook Pro 14 (M4, 2024)",
    "Apple MacBook Pro 14 (M4 Pro, 2024)",
  ],
  "Mac Studio": [
    "Apple Mac Studio (M4 Max)",
    "Apple Mac mini (M4, 2024)",
  ],
  "Mac Pro": [
    "Apple Mac Studio (M4 Max)",
    "Apple MacBook Pro 16 (M4 Max, 2024)",
  ],
  iPhone: [
    "Apple iPhone 16 Pro",
    "Apple iPhone 16 Pro Max",
    "Apple iPhone 16",
    "Apple iPhone 15 Pro",
  ],
  "iPad Pro": [
    "Apple iPad Pro 11 (M4, 2024)",
    "Apple iPad Pro 13 (M4, 2024)",
    "Apple iPad Air 11 (M3, 2025)",
  ],
  "iPad Air": [
    "Apple iPad Air 11 (M3, 2025)",
    "Apple iPad Air 11 (M2, 2024)",
    "Apple iPad Pro 11 (M4, 2024)",
  ],
  "iPad mini": [
    "Apple iPad mini (A17 Pro)",
    "Apple iPad Air 11 (M3, 2025)",
  ],
  iPad: [
    "Apple iPad Pro 11 (M4, 2024)",
    "Apple iPad Air 11 (M3, 2025)",
    "Apple iPad mini (A17 Pro)",
  ],
  "Galaxy S": [
    "Samsung Galaxy S25 Ultra",
    "Samsung Galaxy S25+",
    "Samsung Galaxy S25",
    "Samsung Galaxy S24 Ultra",
  ],
  "Galaxy Tab": [
    "Samsung Galaxy Tab S10 Ultra",
    "Samsung Galaxy Tab S9",
  ],
  "Galaxy Book": [
    "Samsung Galaxy Book5 Pro 14",
    "Samsung Galaxy Book5 Pro 16",
    "Samsung Galaxy Book4 Pro 14",
    "Samsung Galaxy Book4 Ultra 16",
  ],
  "LG gram": [
    "LG gram Pro 16 (2025)",
    "LG gram 16 (2025)",
    "LG gram 14 (2025)",
    "LG gram Pro 17 (2025)",
  ],
  ThinkPad: [
    "Lenovo ThinkPad T480",
    "Lenovo ThinkPad X1 Carbon Gen 12",
    "Lenovo ThinkPad T14 Gen 5",
    "Lenovo ThinkPad P16v Gen 2",
  ],
  "ROG Ally": [
    "ASUS ROG Ally X",
    "ASUS ROG Ally",
    "Valve Steam Deck OLED",
  ],
  "Steam Deck": [
    "Valve Steam Deck OLED",
    "ASUS ROG Ally X",
    "Lenovo Legion Go",
  ],
  "Legion Go": [
    "Lenovo Legion Go",
    "Lenovo Legion Go S",
    "ASUS ROG Ally X",
  ],
  "MSI Claw": [
    "MSI Claw 8 AI+",
    "ASUS ROG Ally X",
  ],
  "GeForce RTX": [
    "NVIDIA GeForce RTX 5090",
    "NVIDIA GeForce RTX 5080",
    "NVIDIA GeForce RTX 5070 Ti",
    "NVIDIA GeForce RTX 4090",
  ],
  "Radeon RX": [
    "AMD Radeon RX 9070 XT",
    "AMD Radeon RX 7900 XTX",
    "AMD Radeon RX 7800 XT",
  ],
  "Nintendo Switch": [
    "Nintendo Switch 2",
    "Valve Steam Deck OLED",
  ],
};

const CATEGORY_FALLBACK_MODELS: Partial<Record<CategoryKey, string[]>> = {
  mini_pc: ["Apple Mac mini (M4, 2024)", "Apple Mac Studio (M4 Max)"],
  laptop: ["Apple MacBook Air 13 (M4, 2025)", "Apple MacBook Pro 14 (M4, 2024)", "Samsung Galaxy Book5 Pro 14"],
  phone: ["Apple iPhone 16 Pro", "Samsung Galaxy S25 Ultra"],
  tablet: ["Apple iPad Pro 11 (M4, 2024)", "Samsung Galaxy Tab S10 Ultra"],
  umpc: ["ASUS ROG Ally X", "Valve Steam Deck OLED", "Lenovo Legion Go S"],
  desktop_pc: ["NVIDIA GeForce RTX 5090", "NVIDIA GeForce RTX 5080", "Apple Mac Studio (M4 Max)"],
};

/** Known homonym real products from different brands (e.g., GMKtec NucBox M7 mini PC when user typed "맥미니 m7"). */
const KNOWN_HOMONYM_MODELS: Array<{
  pattern: RegExp;
  excludeBrand: string;
  suggestion: UnresolvedSuggestion;
}> = [
  {
    pattern: /\bm7\b/i,
    excludeBrand: "GMKtec",
    suggestion: {
      name: "GMKtec NucBox M7",
      label: "GMKtec NucBox M7 미니PC",
      kind: "homonym_other_brand",
      reason: "동명 'M7' 모델명을 사용하는 타사 Windows/AMD 미니PC",
    },
  },
];

export function buildUnresolvedSuggestions(
  constraints: IdentityConstraints,
  geminiClosestModels: string[] = [],
  extraHomonyms: UnresolvedSuggestion[] = []
): UnresolvedSuggestion[] {
  const sameFamily: UnresolvedSuggestion[] = [];
  const homonyms: UnresolvedSuggestion[] = [];
  const seen = new Set<string>();
  const rawLow = constraints.rawQuery.toLowerCase();

  const pushUnique = (target: UnresolvedSuggestion[], item: UnresolvedSuggestion) => {
    const cleanName = item.name.trim();
    if (!cleanName) return;
    const key = cleanName.toLowerCase();
    if (key === rawLow || seen.has(key)) return;
    // Never suggest a model that itself violates brand×silicon physics
    if (extractIdentityConstraints(cleanName).hasBrandContradiction) return;
    seen.add(key);
    target.push({ ...item, name: cleanName });
  };

  // 0. For non-standard custom PC queries (e.g., "RTX 4070 Ti PC", "7800X3D 조립컴"),
  // surface verified real retail standalone components found inside the query + equivalent official prebuilts!
  if (constraints.isNonStandardCustomPc) {
    const { cpuOrSoc, gpu } = detectSiliconEntries(constraints.rawQuery);
    if (gpu) {
      const gpuCorpus = `${gpu.name} ${gpu.aliases.join(" ")}`;
      const gpuMatches =
        constraints.expectedGenTokens.length === 0 ||
        constraints.expectedGenTokens.some((tok) => matchesExpectedGenToken(gpuCorpus, tok));
      if (gpuMatches) {
        pushUnique(sameFamily, {
          name: gpu.name,
          label: gpu.name,
          kind: "same_family",
          reason: "정식 출시 리테일 단품 그래픽카드",
        });
      }
    }
    if (cpuOrSoc) {
      const cpuCorpus = `${cpuOrSoc.name} ${cpuOrSoc.aliases.join(" ")}`;
      const cpuMatches =
        constraints.expectedGenTokens.length === 0 ||
        constraints.expectedGenTokens.some((tok) => matchesExpectedGenToken(cpuCorpus, tok));
      if (cpuMatches) {
        pushUnique(sameFamily, {
          name: cpuOrSoc.name,
          label: cpuOrSoc.name,
          kind: "same_family",
          reason: "정식 출시 리테일 단품 프로세서",
        });
      }
    }
    // Equivalent official prebuilt desktops/workstations alongside the retail component(s)
    for (const prebuilt of [
      "Apple Mac Studio (M4 Max)",
      "Apple Mac mini (M4, 2024)",
      "Apple MacBook Pro 16 (M4 Pro, 2024)",
      "Lenovo ThinkPad P16v Gen 2",
    ]) {
      pushUnique(sameFamily, { name: prebuilt, label: prebuilt, kind: "closest" });
    }
  }

  // 1. Curated same-family verified released models first (guaranteed real & clickable)
  if (constraints.expectedFamily && FAMILY_VERIFIED_MODELS[constraints.expectedFamily]) {
    for (const modelName of FAMILY_VERIFIED_MODELS[constraints.expectedFamily]) {
      pushUnique(sameFamily, { name: modelName, label: modelName, kind: "same_family" });
    }
  }

  // 2. Gemini's suggested closest existing models (partitioned cleanly by brand match vs other-brand homonym)
  for (const modelName of geminiClosestModels) {
    const clean = modelName.trim();
    if (!clean || clean.length < 3 || clean.length > 90) continue;
    const cInfo = extractIdentityConstraints(clean);
    if (
      constraints.expectedBrand &&
      cInfo.expectedBrand &&
      cInfo.expectedBrand.toLowerCase() !== constraints.expectedBrand.toLowerCase()
    ) {
      pushUnique(homonyms, {
        name: clean,
        label: clean,
        kind: "homonym_other_brand",
        reason: `다른 브랜드(${cInfo.expectedBrand})의 정식 출시 모델`,
      });
    } else {
      pushUnique(sameFamily, { name: clean, label: clean, kind: "closest" });
    }
  }

  // 3. Category fallback if nothing matched yet
  if (sameFamily.length === 0) {
    const cat = detectCategory(constraints.rawQuery);
    const fallbacks = CATEGORY_FALLBACK_MODELS[cat] ?? [];
    for (const modelName of fallbacks) {
      pushUnique(sameFamily, { name: modelName, label: modelName, kind: "closest" });
    }
  }

  // 4. Separate homonym models (e.g., GMKtec NucBox M7 for mini_pc + M7 query)
  for (const h of extraHomonyms) {
    pushUnique(homonyms, h);
  }
  const cat = detectCategory(constraints.rawQuery);
  if (cat === "mini_pc" || constraints.expectedFamily === "Mac mini") {
    for (const rule of KNOWN_HOMONYM_MODELS) {
      if (
        rule.pattern.test(constraints.rawQuery) &&
        constraints.expectedBrand?.toLowerCase() !== rule.excludeBrand.toLowerCase()
      ) {
        pushUnique(homonyms, rule.suggestion);
      }
    }
  }

  return [...sameFamily.slice(0, 5), ...homonyms.slice(0, 2)];
}

export function buildUnresolvedReason(
  status: ExistenceStatus,
  constraints: IdentityConstraints,
  officialSummary?: string | null,
  ontologyReason?: string | null
): string {
  if (constraints.hasBrandContradiction && constraints.contradictionReason) {
    return constraints.contradictionReason;
  }
  if (constraints.isNonStandardCustomPc && !officialSummary) {
    return "단일 제조사의 정식 출시 모델명이 없는 조립 PC 구성입니다. 아래 정식 리테일 단품 부품 또는 동급 정식 출시 완제품으로 정확한 공인 스펙을 확인해 보세요.";
  }
  if (officialSummary && officialSummary.trim().length >= 8) {
    return officialSummary.trim();
  }
  if (ontologyReason && ontologyReason.trim().length >= 8) {
    return ontologyReason.trim();
  }
  if (status === "unreleased_or_rumor") {
    return "아직 정식 발표·출시되지 않은 세대이거나 모델명 오타일 수 있습니다.";
  }
  if (status === "nonexistent_or_contradictory") {
    return "입력한 브랜드·모델·칩셋 조합에 해당하는 정식 출시 하드웨어가 존재하지 않습니다.";
  }
  return "아직 출시되지 않은 세대이거나 모델명 오타일 수 있습니다. 아래 정식 출시 모델로 바로 조회해 보세요.";
}
