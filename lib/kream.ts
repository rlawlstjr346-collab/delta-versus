// KREAM 테크 10대 본체 카테고리 · 상품명 파서 · 0ms 프리셀렉트 · 실시간 KREAM 매물 딥링크
// 선언형 등록 모델 목록은 data/kream-models.json 에서 관리한다.

import modelsData from "@/data/kream-models.json";
import type { Resolved, Selection } from "./derive";
import { chipKey } from "./normalize";
import type { Category, DeviceSpec } from "./types";

export type KreamCategoryId =
  | "laptop"
  | "phone"
  | "tablet"
  | "desktop"
  | "gpu"
  | "camera"
  | "headphone"
  | "speaker"
  | "console"
  | "watch";

export interface KreamCategoryDef {
  id: KreamCategoryId;
  label: string;
  /** 실제 KREAM 테크 shop_category_id */
  kreamShopCategoryId: number;
  /** DELTA. 내부 Category 매핑 */
  deltaCategory: Category;
}

/** KREAM 테크(11) 하위 본체 하드웨어/부품 10대 카테고리 (케이스·헤어·게임타이틀·생활가전 제외) */
export const KREAM_CATEGORIES: readonly KreamCategoryDef[] = [
  { id: "laptop", label: "노트북", kreamShopCategoryId: 131, deltaCategory: "laptop" },
  { id: "phone", label: "스마트폰", kreamShopCategoryId: 56, deltaCategory: "phone" },
  { id: "tablet", label: "태블릿", kreamShopCategoryId: 51, deltaCategory: "tablet" },
  { id: "desktop", label: "데스크탑", kreamShopCategoryId: 204, deltaCategory: "desktop" },
  { id: "gpu", label: "그래픽카드", kreamShopCategoryId: 12, deltaCategory: "other" },
  { id: "camera", label: "카메라", kreamShopCategoryId: 207, deltaCategory: "camera" },
  { id: "headphone", label: "헤드폰/이어폰", kreamShopCategoryId: 133, deltaCategory: "audio" },
  { id: "speaker", label: "스피커", kreamShopCategoryId: 134, deltaCategory: "audio" },
  { id: "console", label: "게임기", kreamShopCategoryId: 137, deltaCategory: "console" },
  { id: "watch", label: "스마트워치", kreamShopCategoryId: 31, deltaCategory: "wearable" },
] as const;

export interface RegisteredModelEntry {
  query: string;
  brand?: string;
  category?: string;
  grade?: string;
}

/** data/kream-models.json 에서 로드한 선언형 등록 모델 목록 */
export const REGISTERED_MODELS: readonly RegisteredModelEntry[] = modelsData.models;

export interface ParsedKreamQuery {
  /** 사용자가 입력한 원문 */
  raw: string;
  /** 리퍼·쿠폰·색상·용량 노이즈를 걷어낸 3계층 파이프라인용 정규 모델 검색어 */
  cleanQuery: string;
  /** 리퍼비시/중고 등급 배지 (예: "S등급 리퍼비시", "S+등급 리퍼비시", "A등급 리퍼비시", "95점 검수") */
  grade?: string;
  /** KREAM 상품명에서 추출한 자동 프리셀렉트 힌트 */
  preselect: {
    year?: number;
    chipHint?: string;
    ramGb?: number;
    storageGb?: number;
    sizeInch?: number;
  };
  /** KREAM 특유 상품명 패턴(등급/리퍼/용량/국내 정식 발매 등)이 감지되었는지 */
  isKreamTitle: boolean;
}

const COLOR_NOISE =
  /\b(silver|space\s*gray|space\s*grey|space\s*black|midnight|starlight|sky\s*blue|graphite|titanium\s*(?:gray|grey|black|blue|green|yellow|jetblack|silver|natural|desert)?|violet\s*shadow|cobalt\s*violet|amber\s*yellow|marble\s*gray|essence\s*white|dark\s*oak|burgundy|white|black|blue|pink|green|yellow|purple|red|gold|beige)\b|(?:실버|스페이스\s*그레이|스페이스\s*블랙|미드나이트|스타라이트|스카이블루|그래파이트|티타늄\s*(?:그레이|블랙|블루|그린|옐로우|제트블랙|실버)?|바이올렛\s*섀도우|코발트\s*바이올렛|앰버\s*옐로우|마블\s*그레이|에센스\s*화이트|다크\s*오크|버건디|화이트|블랙|블루|핑크|그린|옐로우|퍼플|골드|베이지)/gi;

/**
 * KREAM 상품명(예: "[S등급] 리퍼비시 2024 맥미니 M4 Pro 512기가 SSD 24기가 램 실버")에서
 * 리퍼 등급 배지 · 정규 기기명 · 자동 프리셀렉트 사양(year/chip/ram/storage)을 분리한다.
 */
export function parseKreamQuery(input: string): ParsedKreamQuery {
  const raw = input.replace(/\s+/g, " ").trim();
  if (!raw) return { raw: "", cleanQuery: "", preselect: {}, isKreamTitle: false };

  let grade: string | undefined;
  let isKreamTitle = false;

  const gradeBracket = raw.match(/\[(S\+|S|A|B)등급\]/i) ?? raw.match(/\[Grade\s*(S\+|S|A|B)\]/i);
  if (gradeBracket) {
    grade = `${gradeBracket[1].toUpperCase()}등급 리퍼비시`;
    isKreamTitle = true;
  } else if (/95점/i.test(raw)) {
    grade = "95점 검수";
    isKreamTitle = true;
  } else if (/리퍼비시|refurbished/i.test(raw)) {
    grade = "리퍼비시";
    isKreamTitle = true;
  }

  if (/\(국내\s*정식\s*발매|\(Korean\s*Ver|\(4colors\)|기가\s*(?:SSD|메모리|램)|미개통|자급제|풀박스/i.test(raw)) {
    isKreamTitle = true;
  }

  const preselect: ParsedKreamQuery["preselect"] = {};

  const yearM = raw.match(/\b(201\d|202\d)\b/);
  if (yearM) preselect.year = Number(yearM[1]);

  const chipM =
    raw.match(/\b(M\d+(?:\s*(?:Pro|Max|Ultra))?(?:\s*\d{1,2}\s*(?:-?\s*core|코어|c))?)\b/i) ??
    raw.match(/\b(A\d{2}\s*(?:Pro|Bionic)?)\b/i) ??
    raw.match(/\b((?:Core\s*)?Ultra\s*[579]\s*\d{3}[HVU]?)\b/i) ??
    raw.match(/\b(i[3579]-\d{4,5}[A-Z]{0,2})\b/i) ??
    raw.match(/\b(Ryzen\s*[3579]\s*(?:AI\s*)?\d{3,4}[A-Z]{0,2})\b/i);
  if (chipM) {
    preselect.chipHint = chipM[1].replace(/코어/g, "-core").replace(/\s+/g, " ").trim();
  }

  const ramM =
    raw.match(/(?:RAM|램|메모리)\s*(\d{1,3})\s*(?:GB|G|기가)/i) ??
    raw.match(/(\d{1,3})\s*(?:GB|G|기가)\s*(?:RAM|램|메모리)/i);
  if (ramM) {
    const g = Number(ramM[1]);
    if (g >= 4 && g <= 512) preselect.ramGb = g;
  }

  const tbM = raw.match(/(?:SSD\s*)?(\d+(?:\.\d+)?)\s*(?:TB|테라)(?:\s*SSD)?/i);
  const ssdGbM =
    raw.match(/(?:SSD\s*)?(\d{2,4})\s*(?:GB|G|기가)\s*SSD/i) ??
    raw.match(/SSD\s*(\d{2,4})\s*(?:GB|G|기가)/i);
  if (tbM) {
    preselect.storageGb = Math.round(Number(tbM[1]) * 1024);
  } else if (ssdGbM) {
    preselect.storageGb = Number(ssdGbM[1]);
  } else {
    for (const m of raw.matchAll(/\b(64|128|256|512|1024)\s*(?:GB|G|기가)\b/gi)) {
      const val = Number(m[1]);
      if (val !== preselect.ramGb) {
        preselect.storageGb = val;
        break;
      }
    }
  }

  const inchM = raw.match(/(\d{1,2}(?:\.\d)?)\s*(?:인치|형|-?inch)/i);
  if (inchM) preselect.sizeInch = Number(inchM[1]);

  let clean = raw
    .replace(/\[[^\]]*(?:등급|Grade|쿠폰|사은품|무료배송|빠른배송)[^\]]*\]/gi, " ")
    .replace(/\((?:국내\s*정식\s*발매[^)]*|Korean\s*Ver\.?|SIEK[^)]*|소니\s*코리아[^)]*|\d+colors?)\)/gi, " ")
    .replace(/(?:리퍼비시|refurbished|미개통|자급제|풀박스|납품취소|미개봉|새상품|스탠다드\s*글래스|Standard\s*Glass|나노\s*텍스처|와이파이|Wi-?Fi|셀룰러|Cellular|GPS|4포트|70W\s*USB-?C|96W\s*USB-?C|노이즈\s*캔슬링\s*헤드폰|무선\s*블루투스\s*스피커|블루투스\s*스피커|포터블\s*블루투스\s*스피커|미러리스\s*바디|바디|Body)/gi, " ")
    // 용량 단위는 독립 토큰일 때만 지운다 — "T14 Gen 5"의 "14 G"처럼 모델번호·다음 단어를 삼키지 않도록 앞뒤 경계를 둔다
    .replace(/(?:RAM|램|메모리)\s*\d{1,3}\s*(?:GB|G|기가)(?![a-z])/gi, " ")
    .replace(/(?<![a-z\d])\d{1,3}\s*(?:GB|G|기가)(?![a-z])\s*(?:RAM|램|메모리)/gi, " ")
    .replace(/(?:SSD\s*)?(?<![a-z\d.])\d+(?:\.\d+)?\s*(?:TB|테라|GB|G|기가)(?![a-z])\s*(?:SSD)?/gi, " ")
    .replace(/\b(?:SSD)\b/gi, " ")
    .replace(/\b\d{1,2}\s*(?:코어|-?core|c)\b/gi, " ")
    .replace(/\b(?:GDDR7|GDDR6X?|FE)\b/gi, " ")
    .replace(COLOR_NOISE, " ")
    .replace(/[\/·|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (clean.length < 3) {
    clean = raw.replace(/\[[^\]]+\]/g, " ").replace(/\s+/g, " ").trim();
  }

  return { raw, cleanQuery: clean, grade, preselect, isKreamTitle };
}

/**
 * KREAM 상품명에서 추출한 preselect 힌트를 DeviceSpec 의 실제 옵션 ID로 0ms 매칭한다.
 * 사용자가 이미 명시한 URL/클릭 선택(currentSel)은 절대 덮어쓰지 않는다.
 */
export function applyKreamPreselect(spec: DeviceSpec, parsed: ParsedKreamQuery, currentSel: Selection): Selection {
  const { year, chipHint, ramGb, storageGb } = parsed.preselect;
  if (!year && !chipHint && !ramGb && !storageGb) return currentSel;

  const next: Selection = { ...currentSel };

  let variant = spec.variants.find((v) => v.id === next.v) ?? spec.variants[0];
  if (!next.v && spec.variants.length > 1) {
    const chipKeyHint = chipHint ? chipKey(chipHint) : "";
    const byChip = chipKeyHint
      ? spec.variants.find(
          (v) =>
            chipKey(v.label).includes(chipKeyHint) ||
            v.cpus.some((c) => chipKey(c.name).includes(chipKeyHint)),
        )
      : undefined;
    const byYear = year ? spec.variants.find((v) => v.year === year || v.label.includes(String(year))) : undefined;
    const matched = byChip ?? byYear;
    if (matched) {
      variant = matched;
      next.v = matched.id;
    }
  }

  if (!variant) return next;

  if (!next.cpu && chipHint && variant.cpus.length > 1) {
    const hk = chipKey(chipHint);
    const hit =
      variant.cpus.find((c) => chipKey(c.name) === hk) ??
      variant.cpus.find((c) => chipKey(c.name).includes(hk) || hk.includes(chipKey(c.name)));
    if (hit) next.cpu = hit.id;
  }

  if (!next.ram && ramGb && variant.rams.length > 1) {
    const hit = variant.rams.find((r) => r.gb === ramGb || new RegExp(`\\b${ramGb}\\s*GB\\b`, "i").test(r.label));
    if (hit) next.ram = hit.id;
  }

  if (!next.ssd && storageGb && variant.storages.length > 1) {
    const hit = variant.storages.find((s) => s.gb === storageGb || (storageGb >= 1024 && new RegExp(`\\b${storageGb / 1024}\\s*TB\\b`, "i").test(s.label)));
    if (hit) next.ssd = hit.id;
  }

  return next;
}

/** DELTA. Category → KREAM 테크 브레드크럼 카테고리명 */
export function kreamBreadcrumbCategory(spec: DeviceSpec): string {
  const n = spec.name.toLowerCase();
  if (/rtx\s*\d{4}|radeon\s*rx|geforce/i.test(n) && spec.category !== "laptop") return "그래픽카드";
  if (/headphone|airpods|wh-1000|quietcomfort|earbud|buds/i.test(n)) return "헤드폰/이어폰";
  if (/speaker|beosound|charge\s*\d|luna|stanmore|acton/i.test(n)) return "스피커";
  const map: Record<Category, string> = {
    laptop: "노트북",
    desktop: "데스크탑 컴퓨터",
    phone: "스마트폰",
    tablet: "태블릿",
    camera: "카메라",
    audio: "헤드폰/이어폰",
    wearable: "스마트워치",
    console: "게임기",
    other: "테크",
  };
  return map[spec.category] ?? "테크";
}

/** 선택한 옵션 조합(칩·RAM·저장공간)을 반영한 실제 KREAM 매물 검색 딥링크 생성 */
export function buildKreamSearchUrl(spec: DeviceSpec, r: Resolved): string {
  const parts: string[] = [spec.name];
  if (r.cpu) {
    const shortChip = r.cpu.name
      .replace(/^(Apple|Intel|AMD|Qualcomm)\s+/i, "")
      .replace(/\bCore\b\s*/i, "")
      .replace(/\s*\d+-core$/i, "")
      .trim();
    if (shortChip && !spec.name.toLowerCase().includes(shortChip.toLowerCase())) {
      parts.push(shortChip);
    }
  }
  if (r.ram?.gb && (spec.category === "laptop" || spec.category === "desktop")) {
    parts.push(`${r.ram.gb}GB`);
  }
  if (r.storage?.gb) {
    parts.push(r.storage.gb >= 1024 && r.storage.gb % 1024 === 0 ? `${r.storage.gb / 1024}TB` : `${r.storage.gb}GB`);
  }
  const keyword = parts.join(" ").replace(/\s+/g, " ").trim();
  return `https://kream.co.kr/search?keyword=${encodeURIComponent(keyword)}`;
}
