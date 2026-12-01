import { resolveDeviceAlias } from "./aliasResolver";
import { SILICON_DB, type SiliconKind } from "./benchmarks/siliconDb";
import { DEVICE_SEEDS } from "./seeds";
import type { CategoryKey } from "./types";

/**
 * 5 Core Compute Hardware Domains ONLY (Mac, Windows Laptop/Desktop + CPU/GPU, Phone, Tablet, UMPC).
 * Non-compute devices (headphones, earbuds, instruments, cameras) are strictly excluded from UI search & showcase.
 */
export const ALLOWED_COMPUTE_CATEGORIES = new Set<CategoryKey>([
  "laptop",
  "desktop_pc",
  "mini_pc",
  "phone",
  "tablet",
  "umpc",
]);

export interface AutocompleteOption {
  id: string;
  name: string;
  displayLabel: string;
  category: CategoryKey | SiliconKind;
  categoryLabel: string;
  releaseDate: string | null;
  subtitle: string;
  searchTokens: string[];
  compactTokens: string[];
  priority: number;
}

const SILICON_KIND_LABEL: Record<SiliconKind, string> = {
  gpu: "그래픽카드",
  x86_cpu: "CPU",
  apple_soc: "애플 실리콘",
  mobile_ap: "모바일 칩셋",
};

const EXTRA_KOREAN_KEYWORDS: Array<{ test: RegExp; tags: string[] }> = [
  { test: /macbook air/i, tags: ["맥북", "맥북에어", "맥북 에어", "맥에어", "애플 노트북", "mac"] },
  { test: /macbook pro/i, tags: ["맥북", "맥북프로", "맥북 프로", "애플 노트북", "mac"] },
  { test: /mac mini/i, tags: ["맥미니", "맥 미니", "미니pc", "mac"] },
  { test: /mac studio/i, tags: ["맥스튜디오", "맥 스튜디오", "mac"] },
  { test: /ipad pro/i, tags: ["아이패드", "아이패드 프로", "아이패드프로", "패드", "태블릿"] },
  { test: /ipad air/i, tags: ["아이패드", "아이패드 에어", "아이패드에어", "패드", "태블릿"] },
  { test: /ipad mini/i, tags: ["아이패드", "아이패드 미니", "아이패드미니", "패드", "태블릿"] },
  { test: /iphone/i, tags: ["아이폰", "스마트폰"] },
  { test: /galaxy book/i, tags: ["갤럭시", "갤럭시북", "갤럭시 북", "갤북", "윈도우 노트북"] },
  { test: /galaxy tab/i, tags: ["갤럭시", "갤럭시탭", "갤럭시 탭", "갤탭", "태블릿"] },
  { test: /galaxy s/i, tags: ["갤럭시", "갤럭시 s", "스마트폰", "울트라"] },
  { test: /lg gram/i, tags: ["그램", "lg 그램", "윈도우 노트북"] },
  { test: /thinkpad/i, tags: ["씽패", "싱크패드", "씽크패드", "레노버", "윈도우 노트북"] },
  { test: /x1 carbon/i, tags: ["엑스원", "엑스원 카본", "x1 카본"] },
  { test: /zenbook/i, tags: ["젠북", "에이수스", "아수스", "윈도우 노트북"] },
  { test: /zephyrus/i, tags: ["제피러스", "로그", "에이수스", "게이밍 노트북"] },
  { test: /elitebook/i, tags: ["엘리트북", "hp", "윈도우 노트북"] },
  { test: /zbook/i, tags: ["지북", "hp", "워크스테이션"] },
  { test: /xiaoxin/i, tags: ["샤오신", "샤오신패드", "레노버 패드", "태블릿"] },
  { test: /legion y700/i, tags: ["리전", "레노버", "y700", "게이밍 태블릿"] },
  { test: /steam deck/i, tags: ["스팀덱", "밸브", "umpc", "핸드헬드"] },
  { test: /rog ally/i, tags: ["로그 앨라이", "로그앨라이", "로갈리", "에이수스", "umpc", "핸드헬드"] },
  { test: /legion go/i, tags: ["리전 고", "리전고", "레노버", "umpc", "핸드헬드"] },
  { test: /claw 8/i, tags: ["클로 8", "msi 클로", "루나레이크", "umpc", "핸드헬드"] },
  { test: /gpd win mini/i, tags: ["윈미니", "gpd", "hx 370", "umpc", "핸드헬드"] },
  { test: /switch 2/i, tags: ["닌텐도", "스위치", "스위치2", "핸드헬드"] },
  { test: /rtx/i, tags: ["엔비디아", "지포스", "그래픽카드", "글카", "rtx"] },
  { test: /radeon rx/i, tags: ["라데온", "amd", "그래픽카드", "글카", "rx"] },
  { test: /ryzen/i, tags: ["라이젠", "amd", "씨피유", "cpu"] },
  { test: /intel core/i, tags: ["인텔", "코어", "씨피유", "cpu"] },
  { test: /apple m[1-4]/i, tags: ["애플 실리콘", "맥 칩셋", "m칩"] },
  { test: /snapdragon/i, tags: ["스냅드래곤", "퀄컴", "모바일 칩"] },
  { test: /dimensity/i, tags: ["디멘시티", "미디어텍", "모바일 칩"] },
];

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[(),·•/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactText(input: string): string {
  return normalizeText(input).replace(/[\s\-_]+/g, "");
}

let cachedCatalog: AutocompleteOption[] | null = null;

export function getAutocompleteCatalog(): AutocompleteOption[] {
  if (cachedCatalog) return cachedCatalog;

  const seenNames = new Set<string>();
  const items: AutocompleteOption[] = [];

  // 1. Complete devices strictly from the 5 compute domains
  for (const seed of DEVICE_SEEDS) {
    if (!ALLOWED_COMPUTE_CATEGORIES.has(seed.device.category)) continue;

    const key = normalizeText(seed.device.name);
    if (seenNames.has(key)) continue;
    seenNames.add(key);

    const extraTags: string[] = [];
    for (const rule of EXTRA_KOREAN_KEYWORDS) {
      if (rule.test.test(seed.device.name)) {
        extraTags.push(...rule.tags);
      }
    }

    const rawTokens = [
      seed.device.name,
      seed.device.brand ?? "",
      seed.device.categoryLabel,
      ...(seed.device.aliases ?? []),
      ...extraTags,
    ].filter(Boolean);

    const searchTokens = Array.from(new Set(rawTokens.map(normalizeText)));
    const compactTokens = Array.from(new Set(rawTokens.map(compactText)));

    const chipSpec = seed.specGroups
      .flatMap((g) => g.items)
      .find((i) => i.key === "chipset")?.value;
    const chipBrief = chipSpec
      ? chipSpec.replace(/\s*\([^)]*\)/g, "").trim().slice(0, 32)
      : null;

    items.push({
      id: `dev:${key}`,
      name: seed.device.name,
      displayLabel: seed.device.name.trim(),
      category: seed.device.category,
      categoryLabel: seed.device.categoryLabel,
      releaseDate: seed.device.releaseDate,
      subtitle: [seed.device.releaseDate?.slice(0, 4), chipBrief].filter(Boolean).join(" · "),
      searchTokens,
      compactTokens,
      priority: 100,
    });
  }

  // 2. Standalone GPUs, CPUs, SoCs from SILICON_DB
  for (const entry of SILICON_DB) {
    const key = normalizeText(entry.name);
    if (seenNames.has(key)) continue;
    seenNames.add(key);

    const extraTags: string[] = [];
    for (const rule of EXTRA_KOREAN_KEYWORDS) {
      if (rule.test.test(entry.name)) {
        extraTags.push(...rule.tags);
      }
    }

    const rawTokens = [
      entry.name,
      entry.arch,
      SILICON_KIND_LABEL[entry.kind],
      ...entry.aliases,
      ...extraTags,
    ].filter(Boolean);

    const searchTokens = Array.from(new Set(rawTokens.map(normalizeText)));
    const compactTokens = Array.from(new Set(rawTokens.map(compactText)));

    const specBrief = [
      entry.vramGb ? `VRAM ${entry.vramGb}GB` : null,
      entry.cores ?? null,
      entry.tdpW ? `${entry.tdpW}W` : null,
    ]
      .filter(Boolean)
      .slice(0, 2)
      .join(" · ");

    items.push({
      id: `sil:${entry.id}`,
      name: entry.name,
      displayLabel: entry.name,
      category: entry.kind,
      categoryLabel: SILICON_KIND_LABEL[entry.kind],
      releaseDate: null,
      subtitle: specBrief || entry.arch,
      searchTokens,
      compactTokens,
      priority: entry.kind === "gpu" ? 85 : entry.kind === "x86_cpu" ? 80 : 65,
    });
  }

  cachedCatalog = items;
  return items;
}

export function searchAutocompleteDevices(query: string, limit = 8): AutocompleteOption[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const catalog = getAutocompleteCatalog();
  const normQ = normalizeText(trimmed);
  const compQ = compactText(trimmed);
  const parts = normQ.split(" ").filter(Boolean);

  const aliasRes = resolveDeviceAlias(trimmed);
  const resolvedNorm = aliasRes.matchedAlias ? normalizeText(aliasRes.canonicalName) : null;

  const scored: Array<{ item: AutocompleteOption; score: number }> = [];

  for (const item of catalog) {
    let score = 0;
    const itemNameNorm = normalizeText(item.name);
    const itemNameComp = compactText(item.name);

    if (resolvedNorm && itemNameNorm === resolvedNorm) {
      score += 500;
    }

    if (itemNameNorm === normQ || itemNameComp === compQ) {
      score += 420;
    } else if (itemNameNorm.startsWith(normQ) || itemNameComp.startsWith(compQ)) {
      score += 260;
    } else if (item.searchTokens.some((t) => t === normQ) || item.compactTokens.some((t) => t === compQ)) {
      score += 320;
    } else if (
      item.searchTokens.some((t) => t.startsWith(normQ)) ||
      item.compactTokens.some((t) => t.startsWith(compQ))
    ) {
      score += 210;
    } else if (
      item.searchTokens.some((t) => t.includes(normQ)) ||
      item.compactTokens.some((t) => t.includes(compQ))
    ) {
      score += 140;
    }

    if (parts.length > 1) {
      const joined = item.searchTokens.join(" ");
      const joinedComp = item.compactTokens.join(" ");
      const allMatched = parts.every((p) => {
        const pComp = p.replace(/[\s\-_]+/g, "");
        return joined.includes(p) || joinedComp.includes(pComp);
      });
      if (allMatched) {
        score += 190;
      }
    }

    if (score > 0) {
      score += item.priority * 0.25;
      const year = item.releaseDate ? parseInt(item.releaseDate.slice(0, 4), 10) : 0;
      if (year >= 2020) score += (year - 2019) * 1.5;
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  return scored.slice(0, limit).map((s) => s.item);
}
