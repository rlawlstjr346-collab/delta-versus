// KREAM 테크 10대 본체 카테고리 카탈로그 · 상품명 파서 · 0ms 프리셀렉트 · 실시간 KREAM 매물 딥링크
// (가짜 시세·가짜 체결량·하드코딩 스펙 0% — 모든 스펙·벤치마크는 3계층 파이프라인 & D1에서 실시간 조회)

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

export interface KreamCatalogItem {
  id: string;
  category: KreamCategoryId;
  brand: string;
  /** 실제 KREAM 표기 한글 상품명 */
  titleKo: string;
  /** 실제 KREAM 표기 영문 상품명 */
  titleEn: string;
  /** 클릭 시 DELTA.로 전달되는 검색어 (리퍼 등급·사양 포함 시 자동 프리셀렉트) */
  query: string;
  /** 리퍼비시/중고 등급 배지 (신품은 undefined) */
  grade?: "S+등급" | "S등급" | "A등급";
  /** 홈 대표 워밍 대상 여부 */
  featured?: boolean;
}

/** 실제 KREAM 테크 등록 확인 대표 하드웨어 라인업 38종 (신품 + S+/S/A등급 리퍼비시) */
export const KREAM_CATALOG: readonly KreamCatalogItem[] = [
  // 1. 노트북 (131)
  {
    id: "mbp14-m6",
    category: "laptop",
    brand: "Apple",
    titleKo: "애플 2026 맥북 프로 14 M6 12코어 1TB SSD / 32GB 메모리",
    titleEn: "Apple 2026 MacBook Pro 14 M6 12-Core 1TB / 32GB",
    query: "애플 2026 맥북 프로 14 M6 12코어 1TB SSD / 32GB 메모리",
    featured: true,
  },
  {
    id: "mbp14-m4-refurb",
    category: "laptop",
    brand: "Apple",
    titleKo: "[S등급] 리퍼비시 2024 맥북 프로 14 M4 512기가 SSD 16기가 램",
    titleEn: "[Grade S] Refurbished 2024 MacBook Pro 14 M4 512GB / 16GB",
    query: "[S등급] 리퍼비시 2024 맥북 프로 14 M4 512기가 SSD 16기가 램",
    grade: "S등급",
    featured: true,
  },
  {
    id: "mba13-m5",
    category: "laptop",
    brand: "Apple",
    titleKo: "애플 2026 맥북 에어 13 M5 512기가 SSD / 16기가 메모리",
    titleEn: "Apple 2026 MacBook Air 13 M5 512GB / 16GB",
    query: "애플 2026 맥북 에어 13 M5 512기가 SSD / 16기가 메모리",
    featured: true,
  },
  {
    id: "lg-gram14-225h",
    category: "laptop",
    brand: "LG",
    titleKo: "LG 그램 14 Ultra 5 225H 16GB 256GB",
    titleEn: "LG Gram 14 Ultra 5 225H 16GB 256GB",
    query: "LG 그램 14 Ultra 5 225H 16GB 256GB",
  },
  {
    id: "x1-carbon-g13",
    category: "laptop",
    brand: "Lenovo",
    titleKo: "레노버 씽크패드 X1 카본 Gen 13",
    titleEn: "Lenovo ThinkPad X1 Carbon Gen 13",
    query: "씽크패드 x1",
    featured: true,
  },
  {
    id: "t480-refurb",
    category: "laptop",
    brand: "Lenovo",
    titleKo: "[A등급] 리퍼비시 씽크패드 T480 i5-8250U",
    titleEn: "[Grade A] Refurbished ThinkPad T480 i5-8250U",
    query: "[A등급] 리퍼비시 ThinkPad T480 i5-8250U",
    grade: "A등급",
  },

  // 2. 스마트폰 (56)
  {
    id: "iphone17",
    category: "phone",
    brand: "Apple",
    titleKo: "애플 아이폰 17 256기가 화이트",
    titleEn: "Apple iPhone 17 256GB White",
    query: "애플 아이폰 17 256기가",
    featured: true,
  },
  {
    id: "iphone15-refurb",
    category: "phone",
    brand: "Apple",
    titleKo: "[S등급] 리퍼비시 아이폰 15 256기가 블랙",
    titleEn: "[Grade S] Refurbished iPhone 15 256GB Black",
    query: "[S등급] 리퍼비시 아이폰 15 256기가",
    grade: "S등급",
    featured: true,
  },
  {
    id: "s25-ultra",
    category: "phone",
    brand: "Samsung",
    titleKo: "삼성 갤럭시 S25 울트라 256기가",
    titleEn: "Samsung Galaxy S25 Ultra 256GB",
    query: "삼성 갤럭시 S25 울트라 256기가",
    featured: true,
  },
  {
    id: "s24-ultra",
    category: "phone",
    brand: "Samsung",
    titleKo: "삼성 갤럭시 S24 울트라 512기가",
    titleEn: "Samsung Galaxy S24 Ultra 512GB",
    query: "삼성 갤럭시 S24 울트라 512기가",
    featured: true,
  },
  {
    id: "s25-edge-refurb",
    category: "phone",
    brand: "Samsung",
    titleKo: "[S+등급] 리퍼비시 삼성 갤럭시 S25 엣지 256G 미개통",
    titleEn: "[Grade S+] Refurbished Samsung Galaxy S25 Edge 256GB",
    query: "[S+등급] 리퍼비시 삼성 갤럭시 S25 엣지 256G",
    grade: "S+등급",
  },

  // 3. 태블릿 (51)
  {
    id: "ipad-pro-13-m5",
    category: "tablet",
    brand: "Apple",
    titleKo: "애플 아이패드 프로 13인치 M5 와이파이 256기가",
    titleEn: "Apple iPad Pro 13-inch M5 Wi-Fi 256GB",
    query: "애플 아이패드 프로 13인치 M5 256기가",
    featured: true,
  },
  {
    id: "ipad-air-11-m4",
    category: "tablet",
    brand: "Apple",
    titleKo: "애플 아이패드 에어 11인치 M4 와이파이 128기가",
    titleEn: "Apple iPad Air 11-inch M4 Wi-Fi 128GB",
    query: "애플 아이패드 에어 11인치 M4 128기가",
  },
  {
    id: "ipad-mini-7",
    category: "tablet",
    brand: "Apple",
    titleKo: "애플 아이패드 미니 7세대 와이파이 128기가",
    titleEn: "Apple iPad Mini 7th Gen Wi-Fi 128GB",
    query: "애플 아이패드 미니 7세대 128기가",
  },
  {
    id: "tab-s10-ultra-refurb",
    category: "tablet",
    brand: "Samsung",
    titleKo: "[A등급] 리퍼비시 갤럭시 탭 S10 울트라 256GB",
    titleEn: "[Grade A] Refurbished Galaxy Tab S10 Ultra 256GB",
    query: "[A등급] 리퍼비시 갤럭시 탭 S10 울트라 256GB",
    grade: "A등급",
  },

  // 4. 데스크탑 (204)
  {
    id: "mac-mini-m5pro",
    category: "desktop",
    brand: "Apple",
    titleKo: "애플 2026 맥미니 M5 Pro / M6",
    titleEn: "Apple 2026 Mac mini M5 Pro / M6",
    query: "맥미니 m5",
    featured: true,
  },
  {
    id: "mac-mini-m4pro-refurb",
    category: "desktop",
    brand: "Apple",
    titleKo: "[S등급] 리퍼비시 2024 맥미니 M4 Pro 512기가 SSD 24기가 램",
    titleEn: "[Grade S] Refurbished 2024 Mac mini M4 Pro 512GB / 24GB",
    query: "[S등급] 리퍼비시 2024 맥미니 M4 Pro 512기가 SSD 24기가 램",
    grade: "S등급",
  },
  {
    id: "mac-studio-m2max-refurb",
    category: "desktop",
    brand: "Apple",
    titleKo: "[A등급] 리퍼비시 2023 맥 스튜디오 M2 Max 512기가 SSD 32기가 램",
    titleEn: "[Grade A] Refurbished 2023 Mac Studio M2 Max 512GB / 32GB",
    query: "[A등급] 리퍼비시 2023 맥 스튜디오 M2 Max 512기가 SSD 32기가 램",
    grade: "A등급",
  },

  // 5. 그래픽카드 (12)
  {
    id: "rtx-5090",
    category: "gpu",
    brand: "NVIDIA",
    titleKo: "엔비디아 지포스 RTX 5090 GDDR7 32기가",
    titleEn: "NVIDIA GeForce RTX 5090 GDDR7 32GB",
    query: "NVIDIA GeForce RTX 5090",
    featured: true,
  },
  {
    id: "rtx-5080",
    category: "gpu",
    brand: "NVIDIA",
    titleKo: "엔비디아 지포스 RTX 5080 FE GDDR7 16기가",
    titleEn: "NVIDIA GeForce RTX 5080 FE GDDR7 16GB",
    query: "NVIDIA GeForce RTX 5080",
  },
  {
    id: "rtx-4090",
    category: "gpu",
    brand: "NVIDIA",
    titleKo: "엔비디아 지포스 RTX 4090 24기가",
    titleEn: "NVIDIA GeForce RTX 4090 24GB",
    query: "NVIDIA GeForce RTX 4090",
  },

  // 6. 카메라 (207)
  {
    id: "fuji-x100vi",
    category: "camera",
    brand: "Fujifilm",
    titleKo: "후지필름 X100VI 실버",
    titleEn: "Fujifilm X100VI Silver",
    query: "후지필름 X100VI",
    featured: true,
  },
  {
    id: "ricoh-gr4",
    category: "camera",
    brand: "Ricoh",
    titleKo: "리코 GR IV 블랙",
    titleEn: "Ricoh GR IV Black",
    query: "리코 GR IV",
    featured: true,
  },
  {
    id: "sony-a7c2",
    category: "camera",
    brand: "Sony",
    titleKo: "소니 a7C II 미러리스 바디",
    titleEn: "Sony a7C II Body",
    query: "소니 a7c2",
    featured: true,
  },
  {
    id: "canon-r5m2",
    category: "camera",
    brand: "Canon",
    titleKo: "캐논 EOS R5 Mark II 바디",
    titleEn: "Canon EOS R5 Mark II Body",
    query: "캐논 EOS R5 Mark II",
  },

  // 7. 헤드폰/이어폰 (133)
  {
    id: "sony-xm6",
    category: "headphone",
    brand: "Sony",
    titleKo: "소니 WH-1000XM6 노이즈 캔슬링 헤드폰",
    titleEn: "Sony WH-1000XM6 Wireless Headphones",
    query: "소니 WH-1000XM6",
    featured: true,
  },
  {
    id: "sony-xm5",
    category: "headphone",
    brand: "Sony",
    titleKo: "소니 WH-1000XM5 블랙",
    titleEn: "Sony WH-1000XM5 Black",
    query: "소니 WH-1000XM5",
    featured: true,
  },
  {
    id: "bose-qc",
    category: "headphone",
    brand: "BOSE",
    titleKo: "보스 QuietComfort 헤드폰",
    titleEn: "BOSE QuietComfort Headphones",
    query: "Bose QuietComfort Headphones",
  },
  {
    id: "airpods-max",
    category: "headphone",
    brand: "Apple",
    titleKo: "애플 에어팟 맥스 USB-C",
    titleEn: "Apple AirPods Max USB-C",
    query: "Apple AirPods Max USB-C",
  },

  // 8. 스피커 (134)
  {
    id: "bo-a5",
    category: "speaker",
    brand: "Bang & Olufsen",
    titleKo: "뱅앤올룹슨 베오사운드 A5 다크 오크",
    titleEn: "Bang & Olufsen Beosound A5 Dark Oak",
    query: "Bang & Olufsen Beosound A5",
    featured: true,
  },
  {
    id: "jbl-charge5",
    category: "speaker",
    brand: "JBL",
    titleKo: "JBL 차지 5 블루투스 스피커",
    titleEn: "JBL Charge 5 Bluetooth Speaker",
    query: "JBL Charge 5",
  },
  {
    id: "hk-luna",
    category: "speaker",
    brand: "Harman Kardon",
    titleKo: "하만카돈 루나 포터블 블루투스 스피커",
    titleEn: "Harman Kardon Luna Bluetooth Speaker",
    query: "Harman Kardon Luna",
  },

  // 9. 게임기 (137)
  {
    id: "switch2",
    category: "console",
    brand: "Nintendo",
    titleKo: "닌텐도 스위치 2 블랙",
    titleEn: "Nintendo Switch 2 Black",
    query: "닌텐도 스위치 2",
    featured: true,
  },
  {
    id: "switch-oled",
    category: "console",
    brand: "Nintendo",
    titleKo: "닌텐도 스위치 OLED 화이트",
    titleEn: "Nintendo Switch OLED White",
    query: "닌텐도 스위치 OLED",
    featured: true,
  },
  {
    id: "ps5-pro",
    category: "console",
    brand: "Sony",
    titleKo: "플레이스테이션 5 프로",
    titleEn: "PlayStation 5 Pro",
    query: "PlayStation 5 Pro",
  },
  {
    id: "rog-ally-x",
    category: "console",
    brand: "ASUS",
    titleKo: "아수스 ROG 앨리 X 2024",
    titleEn: "Asus ROG Ally X 2024",
    query: "Asus ROG Ally X",
  },

  // 10. 스마트워치 (31)
  {
    id: "watch-ultra2",
    category: "watch",
    brand: "Apple",
    titleKo: "애플 워치 울트라 2 49mm",
    titleEn: "Apple Watch Ultra 2 49mm",
    query: "Apple Watch Ultra 2",
    featured: true,
  },
  {
    id: "watch-10",
    category: "watch",
    brand: "Apple",
    titleKo: "애플 워치 시리즈 10 46mm GPS",
    titleEn: "Apple Watch Series 10 46mm",
    query: "Apple Watch Series 10",
  },
  {
    id: "galaxy-watch-ultra",
    category: "watch",
    brand: "Samsung",
    titleKo: "삼성 갤럭시 워치 울트라 47mm",
    titleEn: "Samsung Galaxy Watch Ultra",
    query: "Samsung Galaxy Watch Ultra",
  },
] as const;

export interface KreamMatchup {
  id: string;
  tag: string;
  title: string;
  a: string;
  b: string;
  labelA: string;
  labelB: string;
}

/** 초보자 인기 고민 1:1 매치업 (신품 vs 리퍼 · 세대 업그레이드 · 동급 라이벌) */
export const KREAM_MATCHUPS: readonly KreamMatchup[] = [
  {
    id: "mbp-m6-vs-m4",
    tag: "신품 vs S등급 리퍼",
    title: "맥북 프로 14 신형 vs 2년 전 리퍼",
    a: "애플 2026 맥북 프로 14 M6 12코어 1TB SSD / 32GB 메모리",
    b: "[S등급] 리퍼비시 2024 맥북 프로 14 M4 512기가 SSD 16기가 램",
    labelA: "맥북 프로 14 M6",
    labelB: "[S등급] 맥북 프로 14 M4",
  },
  {
    id: "iphone17-vs-15",
    tag: "신품 vs S등급 리퍼",
    title: "아이폰 신형 vs 가성비 리퍼",
    a: "애플 아이폰 17 256기가",
    b: "[S등급] 리퍼비시 아이폰 15 256기가",
    labelA: "아이폰 17",
    labelB: "[S등급] 아이폰 15",
  },
  {
    id: "s25u-vs-s24u",
    tag: "플래그십 세대 비교",
    title: "갤럭시 S25 울트라 vs S24 울트라",
    a: "삼성 갤럭시 S25 울트라 256기가",
    b: "삼성 갤럭시 S24 울트라 512기가",
    labelA: "갤럭시 S25 울트라",
    labelB: "갤럭시 S24 울트라",
  },
  {
    id: "xm6-vs-xm5",
    tag: "인기 헤드폰 비교",
    title: "소니 WH-1000XM6 vs WH-1000XM5",
    a: "소니 WH-1000XM6",
    b: "소니 WH-1000XM5",
    labelA: "소니 WH-1000XM6",
    labelB: "소니 WH-1000XM5",
  },
  {
    id: "x100vi-vs-gr4",
    tag: "프리미엄 똑딱이",
    title: "후지필름 X100VI vs 리코 GR IV",
    a: "후지필름 X100VI",
    b: "리코 GR IV",
    labelA: "후지필름 X100VI",
    labelB: "리코 GR IV",
  },
  {
    id: "switch2-vs-oled",
    tag: "휴대용 콘솔 세대 비교",
    title: "닌텐도 스위치 2 vs 스위치 OLED",
    a: "닌텐도 스위치 2",
    b: "닌텐도 스위치 OLED",
    labelA: "닌텐도 스위치 2",
    labelB: "닌텐도 스위치 OLED",
  },
] as const;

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

  // 연도 추출 (예: 2024, 2026)
  const yearM = raw.match(/\b(201\d|202\d)\b/);
  if (yearM) preselect.year = Number(yearM[1]);

  // 칩셋 힌트 추출 (Apple Silicon, Intel Core/Ultra, AMD Ryzen, Snapdragon)
  const chipM =
    raw.match(/\b(M\d+(?:\s*(?:Pro|Max|Ultra))?(?:\s*\d{1,2}\s*(?:-?\s*core|코어|c))?)\b/i) ??
    raw.match(/\b(A\d{2}\s*(?:Pro|Bionic)?)\b/i) ??
    raw.match(/\b((?:Core\s*)?Ultra\s*[579]\s*\d{3}[HVU]?)\b/i) ??
    raw.match(/\b(i[3579]-\d{4,5}[A-Z]{0,2})\b/i) ??
    raw.match(/\b(Ryzen\s*[3579]\s*(?:AI\s*)?\d{3,4}[A-Z]{0,2})\b/i);
  if (chipM) {
    preselect.chipHint = chipM[1].replace(/코어/g, "-core").replace(/\s+/g, " ").trim();
  }

  // RAM 추출 (예: "24기가 램", "32GB 메모리", "RAM 16GB", "램 16G", "16GB RAM")
  const ramM =
    raw.match(/(?:RAM|램|메모리)\s*(\d{1,3})\s*(?:GB|G|기가)/i) ??
    raw.match(/(\d{1,3})\s*(?:GB|G|기가)\s*(?:RAM|램|메모리)/i);
  if (ramM) {
    const g = Number(ramM[1]);
    if (g >= 4 && g <= 512) preselect.ramGb = g;
  }

  // Storage 추출 (예: "512기가 SSD", "1TB SSD", "1테라", "256기가", "256GB")
  const tbM =
    raw.match(/(?:SSD\s*)?(\d+(?:\.\d+)?)\s*(?:TB|테라)(?:\s*SSD)?/i);
  const ssdGbM =
    raw.match(/(?:SSD\s*)?(\d{2,4})\s*(?:GB|G|기가)\s*SSD/i) ??
    raw.match(/SSD\s*(\d{2,4})\s*(?:GB|G|기가)/i);
  if (tbM) {
    preselect.storageGb = Math.round(Number(tbM[1]) * 1024);
  } else if (ssdGbM) {
    preselect.storageGb = Number(ssdGbM[1]);
  } else {
    // 스마트폰/태블릿 단독 용량 표기 (예: "아이폰 17 256기가", "갤럭시 S25 울트라 512GB") — RAM과 겹치지 않는 64/128/256/512/1024
    for (const m of raw.matchAll(/\b(64|128|256|512|1024)\s*(?:GB|G|기가)\b/gi)) {
      const val = Number(m[1]);
      if (val !== preselect.ramGb) {
        preselect.storageGb = val;
        break;
      }
    }
  }

  // 화면 인치 힌트
  const inchM = raw.match(/(\d{1,2}(?:\.\d)?)\s*(?:인치|형|-?inch)/i);
  if (inchM) preselect.sizeInch = Number(inchM[1]);

  // cleanQuery 생성: KREAM 부가 배지·유통문구·용량·RAM·색상 제거
  let clean = raw
    .replace(/\[[^\]]*(?:등급|Grade|쿠폰|사은품|무료배송|빠른배송)[^\]]*\]/gi, " ")
    .replace(/\((?:국내\s*정식\s*발매[^)]*|Korean\s*Ver\.?|SIEK[^)]*|소니\s*코리아[^)]*|\d+colors?)\)/gi, " ")
    .replace(/(?:리퍼비시|refurbished|미개통|자급제|풀박스|납품취소|미개봉|새상품|스탠다드\s*글래스|Standard\s*Glass|나노\s*텍스처|와이파이|Wi-?Fi|셀룰러|Cellular|GPS|4포트|70W\s*USB-?C|96W\s*USB-?C|노이즈\s*캔슬링\s*헤드폰|무선\s*블루투스\s*스피커|블루투스\s*스피커|포터블\s*블루투스\s*스피커|미러리스\s*바디|바디|Body)/gi, " ")
    .replace(/(?:RAM|램|메모리)\s*\d{1,3}\s*(?:GB|G|기가)/gi, " ")
    .replace(/\d{1,3}\s*(?:GB|G|기가)\s*(?:RAM|램|메모리)/gi, " ")
    .replace(/(?:SSD\s*)?\d+(?:\.\d+)?\s*(?:TB|테라|GB|G|기가)\s*(?:SSD)?/gi, " ")
    .replace(/\b(?:SSD)\b/gi, " ")
    .replace(/\b\d{1,2}\s*(?:코어|-?core|c)\b/gi, " ")
    .replace(/\b(?:GDDR7|GDDR6X?|FE)\b/gi, " ")
    .replace(COLOR_NOISE, " ")
    .replace(/[\/·|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // 너무 짧아졌으면 원문에서 대괄호만 제거해 안전 복구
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

  // 1) Variant 매칭 (chipHint 우선, 그다음 year)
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

  // 2) CPU 매칭
  if (!next.cpu && chipHint && variant.cpus.length > 1) {
    const hk = chipKey(chipHint);
    const hit =
      variant.cpus.find((c) => chipKey(c.name) === hk) ??
      variant.cpus.find((c) => chipKey(c.name).includes(hk) || hk.includes(chipKey(c.name)));
    if (hit) next.cpu = hit.id;
  }

  // 3) RAM 매칭
  if (!next.ram && ramGb && variant.rams.length > 1) {
    const hit = variant.rams.find((r) => r.gb === ramGb || new RegExp(`\\b${ramGb}\\s*GB\\b`, "i").test(r.label));
    if (hit) next.ram = hit.id;
  }

  // 4) Storage 매칭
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
  // 칩 이름에 이미 모델명에 들어있지 않은 핵심 칩셋 토큰이 있으면 추가 (예: M5 Pro, i5-8250U, Ultra 7 258V)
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

/** 현재 기기 하단에 띄울 추천 1:1 비교 대상 (전작 리퍼 · 동급 경쟁기) */
export function recommendedRivals(spec: DeviceSpec): Array<{ label: string; query: string; grade?: string }> {
  const curLow = `${spec.query} ${spec.name}`.toLowerCase();
  const out: Array<{ label: string; query: string; grade?: string }> = [];
  const seen = new Set<string>();

  const push = (label: string, query: string, grade?: string) => {
    const k = query.toLowerCase();
    if (seen.has(k) || curLow.includes(label.toLowerCase().replace(/^\[[^\]]+\]\s*/, ""))) return;
    seen.add(k);
    out.push({ label, query, grade });
  };

  // 1) 매치업 페어에서 직접 대응하는 라이벌 우선
  for (const m of KREAM_MATCHUPS) {
    const aNorm = parseKreamQuery(m.a).cleanQuery.toLowerCase();
    const bNorm = parseKreamQuery(m.b).cleanQuery.toLowerCase();
    if (curLow.includes(aNorm) || aNorm.includes(spec.name.toLowerCase())) {
      push(m.labelB, m.b, parseKreamQuery(m.b).grade);
    } else if (curLow.includes(bNorm) || bNorm.includes(spec.name.toLowerCase())) {
      push(m.labelA, m.a, parseKreamQuery(m.a).grade);
    }
  }

  // 2) 같은 KREAM 카테고리의 다른 대표 모델(신품 + 리퍼 섞어) 3개까지 채우기
  const bc = kreamBreadcrumbCategory(spec);
  const sameCat = KREAM_CATALOG.filter((it) => {
    const def = KREAM_CATEGORIES.find((c) => c.id === it.category);
    if (!def) return false;
    if (bc === "그래픽카드") return it.category === "gpu";
    if (bc === "스피커") return it.category === "speaker";
    if (bc === "헤드폰/이어폰") return it.category === "headphone";
    return def.deltaCategory === spec.category;
  });

  for (const it of sameCat) {
    if (out.length >= 4) break;
    const cleanIt = parseKreamQuery(it.query).cleanQuery.toLowerCase();
    if (curLow.includes(cleanIt) || cleanIt.includes(spec.name.toLowerCase())) continue;
    push(it.titleKo.replace(/\s+\d+(?:기가|GB|TB|G).*$/i, "").trim(), it.query, it.grade);
  }

  return out.slice(0, 4);
}
