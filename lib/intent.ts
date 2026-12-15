// 일상 의도·물성 문장 → 물리 스펙 조건 번역 + 검증된 대표 테크 기기 후보 압축.
// 모델명/KREAM 상품명 쿼리는 parseIntent 가 null 을 돌려 기존 스펙 검색으로 그대로 직행한다.
// 시세·가격은 다루지 않는다(하드코딩 금지). 제원은 제조사 공식 사양 기준.

export type IntentDomain = "camera" | "laptop" | "headphone" | "tablet" | "console";

export type IntentTag =
  | "pocket" // 주머니·한손 휴대
  | "retract" // 침동식 경통(전원 OFF 시 렌즈 수납)
  | "snap" // 단초점·고정 렌즈 스냅
  | "vlog" // 셀피 회전·플립 액정, 브이로그 기능
  | "film" // 필름 시뮬레이션·감성 색
  | "fullframe" // 35mm 풀프레임 센서
  | "fanless" // 팬리스 무소음
  | "pro" // 영상편집급 고성능
  | "fold" // 접히는 힌지
  | "anc" // 노이즈 캔슬링
  | "pen" // 펜 필기
  | "oled"; // OLED 화면

export interface IntentDevice {
  id: string;
  domain: IntentDomain;
  brand: string;
  name: string;
  /** DELTA. 스펙 검색(/?q=)에 그대로 넘기는 모델 쿼리 */
  query: string;
  refurb?: boolean;
  weightG: number;
  thicknessMm?: number;
  batteryWh?: number;
  batteryMah?: number;
  /** 핵심 센서·칩·구조 한 줄 */
  core: string;
  tags: IntentTag[];
  /** 1줄 매칭 근거 배지 */
  reason: string;
}

const d = (x: IntentDevice) => x;

/** 카테고리별 대표 테크 기기 28종 — 무게는 배터리 포함 공식 표기 */
export const INTENT_CATALOG: IntentDevice[] = [
  // ── 카메라 ──
  d({ id: "ricoh-gr4", domain: "camera", brand: "Ricoh", name: "리코 GR IV", query: "리코 GR IV", weightG: 262, thicknessMm: 32.7, core: "APS-C 2,574만 화소 · 28mm 단초점", tags: ["pocket", "retract", "snap", "film"], reason: "262g · 전원 OFF 32.7mm 침동식 포켓 수납" }),
  d({ id: "sony-zv1m2", domain: "camera", brand: "Sony", name: "소니 ZV-1 II", query: "소니 ZV-1 II", weightG: 292, thicknessMm: 46.4, core: "1인치 2,010만 화소 · 18-50mm 줌", tags: ["pocket", "retract", "snap", "vlog"], reason: "292g · 18mm 초광각 셀카 · 회전 액정" }),
  d({ id: "dji-pocket3", domain: "camera", brand: "DJI", name: "DJI 오즈모 포켓 3", query: "DJI 오즈모 포켓 3", weightG: 179, core: "1인치 CMOS · 3축 짐벌 · 4K 120fps", tags: ["pocket", "vlog"], reason: "179g · 3축 짐벌 · 회전 2인치 화면" }),
  d({ id: "fuji-x100vi", domain: "camera", brand: "Fujifilm", name: "후지필름 X100VI", query: "후지필름 X100VI", weightG: 521, thicknessMm: 55.3, core: "APS-C 4,020만 화소 · 23mm 단초점 · 손떨림 보정", tags: ["snap", "film"], reason: "521g · 필름 시뮬레이션 20종 · 광학 뷰파인더" }),
  d({ id: "fuji-xm5", domain: "camera", brand: "Fujifilm", name: "후지필름 X-M5", query: "후지필름 X-M5", weightG: 355, thicknessMm: 38, core: "APS-C 2,610만 화소 · 렌즈 교환식", tags: ["vlog", "film"], reason: "355g · 필름 시뮬레이션 다이얼 · 회전 액정" }),
  d({ id: "sony-zve10m2", domain: "camera", brand: "Sony", name: "소니 ZV-E10 II", query: "소니 ZV-E10 II", weightG: 377, core: "APS-C 2,600만 화소 · 렌즈 교환식", tags: ["vlog"], reason: "377g · 4K 60p · 회전 액정 브이로그 바디" }),
  d({ id: "sigma-fpl", domain: "camera", brand: "Sigma", name: "시그마 fp L", query: "시그마 fp L", weightG: 427, thicknessMm: 45.3, core: "풀프레임 6,100만 화소 · 렌즈 교환식", tags: ["fullframe", "film"], reason: "427g · 풀프레임 최소급 바디 · 시네 모드" }),
  d({ id: "sony-a7c2", domain: "camera", brand: "Sony", name: "소니 a7C II", query: "소니 a7C II", weightG: 514, thicknessMm: 63.4, core: "풀프레임 3,300만 화소 · 5축 손떨림 보정", tags: ["fullframe", "vlog"], reason: "514g · 풀프레임 · 회전 액정 컴팩트 바디" }),

  // ── 노트북 ──
  d({ id: "mba13-m4", domain: "laptop", brand: "Apple", name: "맥북 에어 13 M4", query: "맥북 에어 13 M4", weightG: 1240, thicknessMm: 11.3, batteryWh: 53.8, core: "Apple M4 · 10코어 CPU", tags: ["fanless"], reason: "1.24kg · 53.8Wh · 팬리스 무소음" }),
  d({ id: "mba15-m4", domain: "laptop", brand: "Apple", name: "맥북 에어 15 M4", query: "맥북 에어 15 M4", weightG: 1510, thicknessMm: 11.5, batteryWh: 66.5, core: "Apple M4 · 15.3형 화면", tags: ["fanless"], reason: "1.51kg · 66.5Wh · 15형 팬리스" }),
  d({ id: "x1c-g13", domain: "laptop", brand: "Lenovo", name: "씽크패드 X1 카본 13세대", query: "씽크패드 X1 카본 13세대", weightG: 986, batteryWh: 57, core: "Intel Core Ultra 200V · 14형", tags: [], reason: "986g · 57Wh · 1kg 미만 14형" }),
  d({ id: "gb4pro14", domain: "laptop", brand: "Samsung", name: "갤럭시북4 프로 14", query: "갤럭시북4 프로 14", weightG: 1230, batteryWh: 63, core: "Intel Core Ultra 5·7 · 14형 AMOLED 120Hz", tags: ["oled"], reason: "1.23kg · 63Wh · 14형 AMOLED" }),
  d({ id: "mbp14-m4pro", domain: "laptop", brand: "Apple", name: "맥북 프로 14 M4 Pro", query: "맥북 프로 14 M4 Pro", weightG: 1600, thicknessMm: 15.5, batteryWh: 72.4, core: "Apple M4 Pro · 최대 14코어 CPU", tags: ["pro"], reason: "1.60kg · M4 Pro · 썬더볼트 5 영상 편집" }),
  d({ id: "mbp16-m4pro", domain: "laptop", brand: "Apple", name: "맥북 프로 16 M4 Pro", query: "맥북 프로 16 M4 Pro", weightG: 2140, thicknessMm: 16.8, batteryWh: 100, core: "Apple M4 Pro · 16.2형 미니 LED", tags: ["pro"], reason: "2.14kg · 100Wh · 16형 미니 LED" }),
  d({ id: "mba13-m2-refurb", domain: "laptop", brand: "Apple", name: "맥북 에어 13 M2", query: "[S등급] 리퍼비시 맥북 에어 13 M2", refurb: true, weightG: 1240, thicknessMm: 11.3, batteryWh: 52.6, core: "Apple M2 · 8코어 CPU", tags: ["fanless"], reason: "1.24kg · 52.6Wh · 팬리스 무소음" }),
  d({ id: "mbp14-m4-refurb", domain: "laptop", brand: "Apple", name: "맥북 프로 14 M4", query: "[S등급] 리퍼비시 맥북 프로 14 M4", refurb: true, weightG: 1550, thicknessMm: 15.5, batteryWh: 72.4, core: "Apple M4 · 미니 LED 120Hz", tags: ["pro"], reason: "1.55kg · 72.4Wh · 미니 LED 120Hz" }),

  // ── 헤드폰 ──
  d({ id: "wh1000xm6", domain: "headphone", brand: "Sony", name: "소니 WH-1000XM6", query: "소니 WH-1000XM6", weightG: 254, core: "QN3 노이즈 캔슬링 · 최대 30시간", tags: ["anc", "fold"], reason: "254g · 스위블+폴딩 힌지 휴대 수납" }),
  d({ id: "wh1000xm5", domain: "headphone", brand: "Sony", name: "소니 WH-1000XM5", query: "소니 WH-1000XM5", weightG: 250, core: "QN1 노이즈 캔슬링 · 최대 30시간", tags: ["anc"], reason: "250g · 노캔 30시간 · 스위블 평면 수납" }),
  d({ id: "bose-qcu", domain: "headphone", brand: "Bose", name: "보스 QC 울트라 헤드폰", query: "보스 QC 울트라 헤드폰", weightG: 250, core: "노이즈 캔슬링 · 최대 24시간", tags: ["anc", "fold"], reason: "250g · 접이식 힌지 · 노캔" }),
  d({ id: "momentum4", domain: "headphone", brand: "Sennheiser", name: "젠하이저 모멘텀 4", query: "젠하이저 모멘텀 4", weightG: 293, core: "노이즈 캔슬링 · 최대 60시간", tags: ["anc"], reason: "293g · 배터리 최대 60시간" }),
  d({ id: "airpods-max", domain: "headphone", brand: "Apple", name: "에어팟 맥스", query: "에어팟 맥스", weightG: 385, core: "H1 노이즈 캔슬링 · 최대 20시간", tags: ["anc"], reason: "385g · 알루미늄 이어컵 · 노캔" }),

  // ── 태블릿 ──
  d({ id: "ipad-mini7", domain: "tablet", brand: "Apple", name: "아이패드 미니 7세대", query: "아이패드 미니 7세대", weightG: 293, thicknessMm: 6.3, batteryWh: 19.3, core: "A17 Pro · 8.3형", tags: ["pen"], reason: "293g · 8.3형 · 애플 펜슬 Pro 필기" }),
  d({ id: "ipad-air11-m2", domain: "tablet", brand: "Apple", name: "아이패드 에어 11 M2", query: "아이패드 에어 11 M2", weightG: 462, thicknessMm: 6.1, batteryWh: 28.93, core: "Apple M2 · 11형", tags: ["pen"], reason: "462g · 6.1mm · 애플 펜슬 Pro 필기" }),
  d({ id: "tab-s9", domain: "tablet", brand: "Samsung", name: "갤럭시 탭 S9", query: "갤럭시 탭 S9", weightG: 498, thicknessMm: 5.9, batteryMah: 8400, core: "스냅드래곤 8 Gen 2 · 11형 AMOLED", tags: ["pen", "oled"], reason: "498g · S펜 기본 포함 · 5.9mm" }),

  // ── 휴대용 게임기 ──
  d({ id: "switch2", domain: "console", brand: "Nintendo", name: "닌텐도 스위치 2", query: "닌텐도 스위치 2", weightG: 534, thicknessMm: 13.9, batteryMah: 5220, core: "7.9형 1080p 120Hz", tags: [], reason: "534g · 7.9형 120Hz · 조이콘 분리" }),
  d({ id: "switch-oled", domain: "console", brand: "Nintendo", name: "닌텐도 스위치 OLED", query: "닌텐도 스위치 OLED", weightG: 420, batteryMah: 4310, core: "7형 OLED · TV 독 연결", tags: ["oled"], reason: "420g · 7형 OLED · 조이콘 분리" }),
  d({ id: "steamdeck-oled", domain: "console", brand: "Valve", name: "스팀덱 OLED", query: "스팀덱 OLED", weightG: 640, batteryWh: 50, core: "AMD Zen 2 APU · 7.4형 OLED 90Hz", tags: ["oled"], reason: "640g · 50Wh · 7.4형 OLED" }),
  d({ id: "rog-ally-x", domain: "console", brand: "ASUS", name: "ROG 엘라이 X", query: "ROG 엘라이 X", weightG: 678, batteryWh: 80, core: "AMD Ryzen Z1 Extreme · 7형 120Hz", tags: [], reason: "678g · 80Wh · 7형 120Hz" }),
];

export const DOMAIN_LABEL: Record<IntentDomain, string> = {
  camera: "카메라",
  laptop: "노트북",
  headphone: "헤드폰",
  tablet: "태블릿",
  console: "휴대용 게임기",
};

export const TAG_LABEL: Record<IntentTag, string> = {
  pocket: "포켓/한손 휴대",
  retract: "침동식 경통",
  snap: "단초점·고정 렌즈 스냅",
  vlog: "브이로그 회전 액정",
  film: "필름 감성 색",
  fullframe: "풀프레임",
  fanless: "팬리스 무소음",
  pro: "영상편집 고성능",
  fold: "접이식 힌지",
  anc: "노이즈 캔슬링",
  pen: "펜 필기",
  oled: "OLED 화면",
};

/** '가벼운'만 있을 때 적용하는 도메인별 기본 무게 상한(후보가 2종 미만이 되면 무게순 정렬로 대체) */
const LIGHT_CAP_G: Record<IntentDomain, number> = { camera: 350, laptop: 1300, headphone: 260, tablet: 500, console: 550 };

const DOMAIN_WORDS: Array<[IntentDomain, RegExp]> = [
  ["camera", /카메라|디카|똑딱이|미러리스|브이로그|vlog|스냅|필름\s*감성|풀\s*프레임/i],
  ["laptop", /노트북|랩탑|laptop|맥북|코딩|영상\s*편집/i],
  ["headphone", /헤드폰|헤드셋|headphone|노캔|노이즈\s*캔슬링/i],
  ["tablet", /태블릿|아이패드|갤럭시\s*탭|필기/i],
  ["console", /게임기|콘솔|휴대용\s*게임|핸드헬드/i],
];

const TAG_WORDS: Array<[IntentTag, RegExp]> = [
  ["pocket", /주머니|포켓|한\s*손/],
  ["retract", /침동/],
  ["snap", /스냅|단초점/],
  ["vlog", /브이로그|vlog|회전\s*액정|셀카|플립/i],
  ["film", /필름|감성/],
  ["fullframe", /풀\s*프레임|full\s*frame/i],
  ["fanless", /팬리스|무소음|조용/],
  ["pro", /영상\s*편집|고성능|편집용/],
  ["fold", /접히|접이|폴딩/],
  ["anc", /노캔|노이즈\s*캔슬링/],
  ["pen", /필기|펜/],
  ["oled", /oled/i],
];

/** 의도 문장 신호(형용사·용도·제약) — 하나라도 있어야 의도 모드로 분기 */
const CUE = /가벼|가볍|경량|작은|휴대|주머니|포켓|한\s*손|이하|미만|이내|아래|브이로그|vlog|감성|풀\s*프레임|코딩|개발용|대학생|학생|영상\s*편집|고성능|가성비|리퍼|출퇴근|통근|노캔|접히|접이|폴딩|필기|침대|누워|스냅|입문|여행|오래\s*가는|배터리\s*오래|무소음|팬리스/i;

const BRAND_WORDS: Array<[string, RegExp]> = [
  ["Apple", /애플|apple|맥북|아이패드|에어팟/i],
  ["Sony", /소니|sony/i],
  ["Canon", /캐논|canon/i],
  ["Fujifilm", /후지|fuji/i],
  ["Ricoh", /리코|ricoh/i],
  ["Samsung", /삼성|갤럭시|samsung/i],
  ["Lenovo", /레노버|씽크패드|lenovo|thinkpad/i],
  ["Nintendo", /닌텐도|nintendo/i],
  ["Bose", /보스|bose/i],
  ["Sennheiser", /젠하이저|sennheiser/i],
  ["DJI", /\bdji\b/i],
  ["Sigma", /시그마|sigma/i],
];

/** 숫자 단위 토큰(300g · 1.3kg · 12mm · 50wh · 30시간)은 모델 코드가 아니다 */
const UNIT_TOKEN = /^\d+(?:\.\d+)?(?:g|kg|mm|wh|mah|h|시간|그램|킬로|키로)?$/i;

/** 모델명·KREAM 상품명 신호: 등급 브래킷, 영문+숫자 품번(m4 · a7c2 · x100vi · wh-1000xm6) */
function looksLikeModel(q: string): boolean {
  if (/\[[^\]]*\]/.test(q)) return true;
  const tokens = q.toLowerCase().split(/[\s,·/]+/).filter(Boolean);
  return tokens.some((t) => {
    const core = t.replace(/(이하|미만|이내|아래|까지|안쪽|이상|짜리|대)$/u, "");
    if (UNIT_TOKEN.test(core)) return false;
    return /[a-z]/.test(core) && /\d/.test(core);
  });
}

export interface IntentQuery {
  raw: string;
  domain: IntentDomain;
  tags: IntentTag[];
  maxWeightG?: number;
  /** 사용자가 직접 쓴 무게 상한인지(아니면 '가벼운' 기본값) */
  weightExplicit: boolean;
  /** '미만'이면 상한 미포함 */
  weightStrict: boolean;
  maxThicknessMm?: number;
  minBatteryWh?: number;
  refurbOnly: boolean;
  light: boolean;
  brand?: string;
  sort: "weight" | "battery" | "curated";
}

function num(s: string) {
  return Number.parseFloat(s.replace(",", "."));
}

/** 모델명/상품명이면 null → 기존 스펙 검색 직행. 일상 의도 문장일 때만 조건 객체를 돌려준다. */
export function parseIntent(input: string | undefined | null): IntentQuery | null {
  const raw = (input ?? "").normalize("NFKC").replace(/\s+/g, " ").trim();
  if (raw.length < 2 || raw.length > 80) return null;
  if (/^my:/i.test(raw)) return null;
  if (looksLikeModel(raw)) return null;
  if (!CUE.test(raw)) return null;
  const domain = DOMAIN_WORDS.find(([, re]) => re.test(raw))?.[0];
  if (!domain) return null;

  const tags = TAG_WORDS.filter(([, re]) => re.test(raw)).map(([t]) => t);
  // 휴대용 게임기의 '휴대용'은 기기군 자체이므로 포켓 조건으로 보지 않는다
  const scoped = tags.filter((t) => DOMAIN_TAGS[domain].includes(t));

  // 무게 조건이 여러 개면(칩으로 좁힌 경우) 가장 엄격한 상한을 쓴다
  let maxWeightG: number | undefined;
  let w: RegExpMatchArray | undefined;
  for (const m of raw.matchAll(/(\d+(?:[.,]\d+)?)\s*(kg|킬로|키로|g|그램)(?![a-z])\s*(미만|이하|이내|아래|까지|안쪽)?/gi)) {
    const v = Math.round(num(m[1]) * (/^(kg|킬로|키로)$/i.test(m[2]) ? 1000 : 1));
    if (maxWeightG === undefined || v < maxWeightG) {
      maxWeightG = v;
      w = m;
    }
  }
  const t = raw.match(/(\d+(?:[.,]\d+)?)\s*mm\s*(미만|이하|이내|아래)?/i);
  const b = raw.match(/(\d+(?:[.,]\d+)?)\s*wh\s*(이상)?/i);
  const light = /가벼|가볍|경량|작은|출퇴근|통근|침대|누워|대학생|여행/.test(raw) || maxWeightG !== undefined;
  const brand = BRAND_WORDS.find(([, re]) => re.test(raw))?.[0];

  return {
    raw,
    domain,
    tags: [...new Set(scoped)],
    maxWeightG,
    weightExplicit: maxWeightG !== undefined,
    weightStrict: w?.[3] === "미만",
    maxThicknessMm: t ? num(t[1]) : undefined,
    minBatteryWh: b ? num(b[1]) : undefined,
    refurbOnly: /리퍼|refurb/i.test(raw),
    light,
    brand,
    sort: light ? "weight" : /오래|배터리/.test(raw) ? "battery" : "curated",
  };
}

const DOMAIN_TAGS: Record<IntentDomain, IntentTag[]> = {
  camera: ["pocket", "retract", "snap", "vlog", "film", "fullframe"],
  laptop: ["fanless", "pro", "oled"],
  headphone: ["anc", "fold"],
  tablet: ["pen", "oled"],
  console: ["oled"],
};

export interface IntentResult {
  query: IntentQuery;
  /** 실제 적용된 무게 상한(명시값 또는 '가벼운' 기본값) */
  appliedMaxWeightG?: number;
  candidates: IntentDevice[];
  /** 번역 바에 표시할 해석 기준 */
  criteria: string[];
  /** 클릭하면 조건을 좁히는 칩: label 은 '+ 300g 이하', append 는 쿼리에 덧붙일 문구 */
  refine: Array<{ label: string; append: string }>;
}

export function formatWeight(g: number): string {
  return g >= 1000 ? `${String(Number((g / 1000).toFixed(2)))}kg` : `${Math.round(g)}g`;
}

function filterBase(q: IntentQuery): IntentDevice[] {
  return INTENT_CATALOG.filter(
    (x) =>
      x.domain === q.domain &&
      q.tags.every((t) => x.tags.includes(t)) &&
      (!q.refurbOnly || x.refurb) &&
      (!q.brand || x.brand === q.brand) &&
      (q.maxThicknessMm === undefined || (x.thicknessMm !== undefined && x.thicknessMm <= q.maxThicknessMm)) &&
      (q.minBatteryWh === undefined || (x.batteryWh !== undefined && x.batteryWh >= q.minBatteryWh)),
  );
}

const REFINE: Record<IntentDomain, Array<{ label: string; append: string; tag?: IntentTag; maxG?: number; refurb?: boolean }>> = {
  camera: [
    { label: "+ 300g 이하", append: "300g 이하", maxG: 300 },
    { label: "+ 침동식 경통", append: "침동식", tag: "retract" },
    { label: "+ 풀프레임", append: "풀프레임", tag: "fullframe" },
    { label: "+ 브이로그 회전 액정", append: "회전 액정", tag: "vlog" },
    { label: "+ 필름 감성", append: "필름 감성", tag: "film" },
    { label: "+ 주머니 수납", append: "주머니", tag: "pocket" },
  ],
  laptop: [
    { label: "+ 1.3kg 이하", append: "1.3kg 이하", maxG: 1300 },
    { label: "+ 1kg 이하", append: "1kg 이하", maxG: 1000 },
    { label: "+ 팬리스 무소음", append: "팬리스", tag: "fanless" },
    { label: "+ 영상편집 고성능", append: "영상편집", tag: "pro" },
    { label: "+ 리퍼 상품", append: "리퍼", refurb: true },
  ],
  headphone: [
    { label: "+ 접이식 힌지", append: "접히는", tag: "fold" },
    { label: "+ 260g 이하", append: "260g 이하", maxG: 260 },
    { label: "+ 노이즈 캔슬링", append: "노캔", tag: "anc" },
  ],
  tablet: [
    { label: "+ 300g 이하", append: "300g 이하", maxG: 300 },
    { label: "+ 500g 이하", append: "500g 이하", maxG: 500 },
  ],
  console: [
    { label: "+ 300g 이하", append: "300g 이하", maxG: 300 },
    { label: "+ 600g 이하", append: "600g 이하", maxG: 600 },
    { label: "+ OLED 화면", append: "OLED", tag: "oled" },
  ],
};

export function runIntent(q: IntentQuery, withRefine = true): IntentResult {
  const base = filterBase(q);
  let applied = q.maxWeightG;
  if (applied === undefined && q.light) {
    const cap = LIGHT_CAP_G[q.domain];
    if (base.filter((x) => x.weightG <= cap).length >= 2) applied = cap;
  }
  const strict = q.weightExplicit && q.weightStrict;
  let candidates = applied === undefined ? base : base.filter((x) => (strict ? x.weightG < applied! : x.weightG <= applied!));
  if (q.sort === "weight") candidates = [...candidates].sort((a, b) => a.weightG - b.weightG);
  else if (q.sort === "battery") candidates = [...candidates].sort((a, b) => (b.batteryWh ?? 0) - (a.batteryWh ?? 0));

  const criteria: string[] = [DOMAIN_LABEL[q.domain]];
  if (q.brand) criteria.push(q.brand);
  if (applied !== undefined) criteria.push(`무게 ${formatWeight(applied)} ${strict ? "미만" : "이하"}`);
  else if (q.light) criteria.push("가벼운 순");
  if (q.maxThicknessMm !== undefined) criteria.push(`두께 ${q.maxThicknessMm}mm 이하`);
  if (q.minBatteryWh !== undefined) criteria.push(`배터리 ${q.minBatteryWh}Wh 이상`);
  for (const t of q.tags) criteria.push(TAG_LABEL[t]);
  if (q.refurbOnly) criteria.push("리퍼 상품");
  if (q.light && !q.tags.includes("pocket") && q.domain === "camera" && applied !== undefined && applied <= 350) criteria.push(TAG_LABEL.pocket);

  // 실제로 후보를 좁히면서 0건으로 만들지 않는 칩만 노출
  const refine = !withRefine
    ? []
    : REFINE[q.domain]
        .filter((r) => !(r.tag && q.tags.includes(r.tag)) && !(r.refurb && q.refurbOnly) && !(r.maxG !== undefined && applied !== undefined && r.maxG >= applied))
        .filter((r) => {
          const next = parseIntent(refineQuery(q.raw, r.append));
          const k = next ? runIntent(next, false).candidates.length : 0;
          return k > 0 && k < candidates.length;
        })
        .map(({ label, append }) => ({ label, append }));

  return { query: q, appliedMaxWeightG: applied, candidates, criteria, refine };
}

/**
 * 기존 SKU(모델명 전용) 검색 대조: 같은 카탈로그에서 쿼리 단어가 모두 모델명·브랜드·품번에 들어 있어야만 매칭.
 * '가벼운 카메라' 같은 일상 문장은 0건이 된다.
 */
export function skuSearch(input: string): IntentDevice[] {
  const tokens = input.normalize("NFKC").toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  return INTENT_CATALOG.filter((x) => {
    const hay = `${x.brand} ${x.name} ${x.query}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
}

/** 칩 문구를 쿼리에 덧붙인다 */
export function refineQuery(raw: string, append: string): string {
  return `${raw} ${append}`.replace(/\s+/g, " ").trim();
}
