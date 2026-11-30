import { resolveDeviceAlias } from "./aliasResolver";
import { SILICON_DB, type SiliconKind } from "./benchmarks/siliconDb";
import { DEVICE_SEEDS } from "./seeds";
import type { CategoryKey } from "./types";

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
  x86_cpu: "데스크톱·노트북 CPU",
  apple_soc: "애플 실리콘 칩셋",
  mobile_ap: "모바일 칩셋",
};

/**
 * Additional everyday Korean phonetic / shorthand keywords so typing 1~2 Hangul chars
 * ("맥북", "아이폰", "샤오신", "갤럭시", "xm", "rtx", "mpc", "소니", "스팀덱", "에어팟" etc.)
 * matches every relevant official model immediately.
 */
const EXTRA_KOREAN_KEYWORDS: Array<{ test: RegExp; tags: string[] }> = [
  { test: /macbook air/i, tags: ["맥북", "맥북에어", "맥북 에어", "맥에어", "애플 노트북"] },
  { test: /macbook pro/i, tags: ["맥북", "맥북프로", "맥북 프로", "애플 노트북"] },
  { test: /mac mini/i, tags: ["맥미니", "맥 미니", "애플 미니피씨", "미니pc"] },
  { test: /mac studio/i, tags: ["맥스튜디오", "맥 스튜디오", "애플 데스크톱"] },
  { test: /ipad pro/i, tags: ["아이패드", "아이패드 프로", "아이패드프로", "패드"] },
  { test: /ipad air/i, tags: ["아이패드", "아이패드 에어", "아이패드에어", "패드"] },
  { test: /ipad mini/i, tags: ["아이패드", "아이패드 미니", "아이패드미니", "패드"] },
  { test: /iphone/i, tags: ["아이폰", "애플폰", "스마트폰"] },
  { test: /galaxy book/i, tags: ["갤럭시", "갤럭시북", "갤럭시 북", "갤북", "삼성 노트북"] },
  { test: /galaxy tab/i, tags: ["갤럭시", "갤럭시탭", "갤럭시 탭", "갤탭", "삼성 태블릿"] },
  { test: /galaxy s/i, tags: ["갤럭시", "갤럭시 s", "삼성 스마트폰", "울트라"] },
  { test: /lg gram/i, tags: ["그램", "lg 그램", "엘지 그램", "초경량 노트북"] },
  { test: /xiaoxin/i, tags: ["샤오신", "샤오신패드", "레노버 패드", "중국 태블릿", "가성비 태블릿"] },
  { test: /legion y700/i, tags: ["리전", "레노버", "y700", "게이밍 태블릿"] },
  { test: /wh-1000xm/i, tags: ["소니", "소니 헤드폰", "xm", "노이즈캔슬링 헤드폰"] },
  { test: /wf-1000xm/i, tags: ["소니", "소니 이어폰", "xm", "무선 이어폰"] },
  { test: /airpods/i, tags: ["에어팟", "애플 이어폰", "무선 이어폰"] },
  { test: /bose quietcomfort/i, tags: ["보스", "보스 헤드폰", "qc 울트라"] },
  { test: /sennheiser/i, tags: ["젠하이저", "오픈형 헤드폰", "레퍼런스 헤드폰"] },
  { test: /akai mpc/i, tags: ["아카이", "mpc", "샘플러", "비트메이킹", "그루브박스"] },
  { test: /sp-404/i, tags: ["롤랜드", "sp404", "샘플러", "로파이"] },
  { test: /op-xy/i, tags: ["틴에이지 엔지니어링", "신디사이저", "시퀀서"] },
  { test: /osmo pocket/i, tags: ["오스모", "오즈모", "포켓", "dji", "짐벌 카메라", "브이로그"] },
  { test: /a7c/i, tags: ["소니", "소니 카메라", "풀프레임", "미러리스"] },
  { test: /x100vi/i, tags: ["후지", "후지필름", "카메라", "필름 시뮬레이션"] },
  { test: /ricoh gr/i, tags: ["리코", "gr", "스냅 카메라", "똑딱이"] },
  { test: /contax/i, tags: ["콘탁스", "필름 카메라", "필카"] },
  { test: /steam deck/i, tags: ["스팀덱", "밸브", "휴대용 게임기", "umpc"] },
  { test: /rog ally/i, tags: ["로그 앨라이", "에이수스", "휴대용 게임기", "umpc"] },
  { test: /switch 2/i, tags: ["닌텐도", "스위치", "스위치2", "휴대용 게임기"] },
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

function buildFriendlyLabel(name: string): string {
  // Keep official name clear and recognizable while removing redundant outer clutter
  return name.trim();
}

let cachedCatalog: AutocompleteOption[] | null = null;

export function getAutocompleteCatalog(): AutocompleteOption[] {
  if (cachedCatalog) return cachedCatalog;

  const seenNames = new Set<string>();
  const items: AutocompleteOption[] = [];

  // 1. Complete devices from DEVICE_SEEDS (CORE_DEVICE_SEEDS + MASTER_DEVICE_INDEX)
  for (const seed of DEVICE_SEEDS) {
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

    const priceHint = seed.device.priceBands[0]?.text
      ? seed.device.priceBands[0].text.replace(/\s*\([^)]*\)/g, "").slice(0, 32)
      : null;

    items.push({
      id: `dev:${key}`,
      name: seed.device.name,
      displayLabel: buildFriendlyLabel(seed.device.name),
      category: seed.device.category,
      categoryLabel: seed.device.categoryLabel,
      releaseDate: seed.device.releaseDate,
      subtitle: [seed.device.releaseDate?.slice(0, 4), priceHint].filter(Boolean).join(" · "),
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

/**
 * Searches devices and standalone GPUs/CPUs in real time for Korean and English input.
 * Supports multi-word queries ("맥북 m4", "샤오신 2025", "rtx 4070") and alias resolution.
 */
export function searchAutocompleteDevices(query: string, limit = 8): AutocompleteOption[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const catalog = getAutocompleteCatalog();
  const normQ = normalizeText(trimmed);
  const compQ = compactText(trimmed);
  const parts = normQ.split(" ").filter(Boolean);

  // Also check exact alias resolver so known shorthands always rank #1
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

    // Multi-word AND match across combined tokens (e.g. "맥북 m4", "아이폰 16 프로", "소니 xm6")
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
      // Slightly prefer newer release dates among equal matches
      const year = item.releaseDate ? parseInt(item.releaseDate.slice(0, 4), 10) : 0;
      if (year >= 2020) score += (year - 2019) * 1.5;
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  return scored.slice(0, limit).map((s) => s.item);
}
