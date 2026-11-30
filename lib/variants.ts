import { buildMarketLinks, PLATFORMS } from "./markets";
import type { CategoryKey, DeviceProfile, MarketLink, RegionSku } from "./types";

export interface ModelTrimOption {
  label: string;
  query: string;
  chipTag?: string;
}

export interface SkuOption {
  id: string;
  label: string;
  ramGb?: number;
  storageGb?: number;
  vramGb?: number;
  priceNew: string;
  priceUsed: string;
  workloadNote: string;
  identSummary: string;
  marketQuery: string;
}

export interface DeviceVariantConfig {
  familyLabel: string;
  modelTrims: ModelTrimOption[];
  skuOptions: SkuOption[];
}

const MACBOOK_PRO_M4_TRIMS: ModelTrimOption[] = [
  { label: "14형 · M4", query: "Apple MacBook Pro 14 (M4, 2024)", chipTag: "10코어" },
  { label: "14형 · M4 Pro", query: "Apple MacBook Pro 14 (M4 Pro, 2024)", chipTag: "14코어" },
  { label: "16형 · M4 Pro", query: "Apple MacBook Pro 16 (M4 Pro, 2024)", chipTag: "14코어" },
  { label: "16형 · M4 Max", query: "Apple MacBook Pro 16 (M4 Max, 2024)", chipTag: "16코어" },
];

const MACBOOK_AIR_TRIMS: ModelTrimOption[] = [
  { label: "Air 13 · M1", query: "Apple MacBook Air 13 (M1, 2020)" },
  { label: "Air 13 · M2", query: "Apple MacBook Air 13 (M2, 2022)" },
  { label: "Air 13 · M3", query: "Apple MacBook Air 13 (M3, 2024)" },
  { label: "Air 13 · M4", query: "Apple MacBook Air 13 (M4, 2025)" },
];

const GALAXY_S25_TRIMS: ModelTrimOption[] = [
  { label: "S25", query: "Samsung Galaxy S25" },
  { label: "S25+", query: "Samsung Galaxy S25+" },
  { label: "S25 Edge", query: "Samsung Galaxy S25 Edge" },
  { label: "S25 Ultra", query: "Samsung Galaxy S25 Ultra" },
];

const IPAD_PRO_M4_TRIMS: ModelTrimOption[] = [
  { label: "11형 · M4", query: "Apple iPad Pro 11 (M4, 2024)" },
  { label: "13형 · M4", query: "Apple iPad Pro 13 (M4, 2024)" },
];

const IPAD_AIR_TRIMS: ModelTrimOption[] = [
  { label: "Air M2 (2024)", query: "Apple iPad Air 11 (M2, 2024)" },
  { label: "Air M3 (2025)", query: "Apple iPad Air 11 (M3, 2025)" },
];

const IPHONE_16_TRIMS: ModelTrimOption[] = [
  { label: "16e", query: "Apple iPhone 16e" },
  { label: "16", query: "Apple iPhone 16" },
  { label: "16 Pro", query: "Apple iPhone 16 Pro" },
  { label: "16 Pro Max", query: "Apple iPhone 16 Pro Max" },
];

const XIAOXIN_TRIMS: ModelTrimOption[] = [
  { label: "2023 (SD 870)", query: "Lenovo Xiaoxin Pad Pro 12.7 2023" },
  { label: "2025 (D8300)", query: "Lenovo Xiaoxin Pad Pro 12.7 2025" },
];

const RTX_4070_TRIMS: ModelTrimOption[] = [
  { label: "RTX 4070", query: "NVIDIA GeForce RTX 4070" },
  { label: "RTX 4070 Super", query: "NVIDIA GeForce RTX 4070 Super" },
  { label: "RTX 4070 Ti", query: "NVIDIA GeForce RTX 4070 Ti" },
  { label: "RTX 4070 Ti Super", query: "NVIDIA GeForce RTX 4070 Ti Super" },
];

const RTX_5070_TRIMS: ModelTrimOption[] = [
  { label: "RTX 5070", query: "NVIDIA GeForce RTX 5070" },
  { label: "RTX 5070 Ti", query: "NVIDIA GeForce RTX 5070 Ti" },
  { label: "RTX 5080", query: "NVIDIA GeForce RTX 5080" },
];

const UMPC_TRIMS: ModelTrimOption[] = [
  { label: "Steam Deck OLED", query: "Valve Steam Deck OLED" },
  { label: "ROG Ally", query: "ASUS ROG Ally" },
  { label: "ROG Ally X", query: "ASUS ROG Ally X" },
  { label: "Legion Go", query: "Lenovo Legion Go" },
  { label: "Legion Go S", query: "Lenovo Legion Go S" },
  { label: "Claw 8 AI+", query: "MSI Claw 8 AI+" },
  { label: "WIN Mini HX 370", query: "GPD WIN Mini HX 370" },
];

const DEVICE_VARIANT_MAP: Record<string, DeviceVariantConfig> = {
  // ---------------- MacBook Pro M4 Family ----------------
  "Apple MacBook Pro 14 (M4, 2024)": {
    familyLabel: "MacBook Pro M4 라인업",
    modelTrims: MACBOOK_PRO_M4_TRIMS,
    skuOptions: [
      {
        id: "16g-512g",
        label: "16GB · 512GB",
        ramGb: 16,
        storageGb: 512,
        priceNew: "신품 약 239만원",
        priceUsed: "중고 약 190~215만원",
        workloadNote: "16GB: 4K 컷편집·사진 보정·일상 멀티태스킹 쾌적",
        identSummary: "출시가 239만원 · 10코어 CPU / 10코어 GPU · 대역폭 120GB/s",
        marketQuery: "맥북 프로 14 M4 16GB 512GB",
      },
      {
        id: "24g-512g",
        label: "24GB · 512GB",
        ramGb: 24,
        storageGb: 512,
        priceNew: "신품 약 269만원",
        priceUsed: "중고 약 220~242만원",
        workloadNote: "24GB: 애프터이펙트·도커 컨테이너·로컬 AI 모델 여유",
        identSummary: "출시가 269만원 · 10코어 CPU / 10코어 GPU · 대역폭 120GB/s",
        marketQuery: "맥북 프로 14 M4 24GB",
      },
      {
        id: "24g-1t",
        label: "24GB · 1TB",
        ramGb: 24,
        storageGb: 1024,
        priceNew: "신품 약 299만원",
        priceUsed: "중고 약 245~270만원",
        workloadNote: "24GB · 1TB: 외장 SSD 없이 4K 영상 소스와 대용량 프로젝트 상시 보관",
        identSummary: "출시가 299만원 · 10코어 CPU / 10코어 GPU · 대역폭 120GB/s",
        marketQuery: "맥북 프로 14 M4 24GB 1TB",
      },
    ],
  },
  "Apple MacBook Pro 14 (M4 Pro, 2024)": {
    familyLabel: "MacBook Pro M4 라인업",
    modelTrims: MACBOOK_PRO_M4_TRIMS,
    skuOptions: [
      {
        id: "24g-512g",
        label: "24GB · 512GB",
        ramGb: 24,
        storageGb: 512,
        priceNew: "신품 약 299만원",
        priceUsed: "중고 약 255~278만원",
        workloadNote: "24GB: 멀티트랙 4K 편집·Xcode 대형 빌드·로컬 AI 작업 쾌적",
        identSummary: "출시가 299만원 · 12~14코어 CPU / 16~20코어 GPU · 대역폭 273GB/s",
        marketQuery: "맥북 프로 14 M4 Pro 24GB",
      },
      {
        id: "24g-1t",
        label: "24GB · 1TB",
        ramGb: 24,
        storageGb: 1024,
        priceNew: "신품 약 359만원",
        priceUsed: "중고 약 305~330만원",
        workloadNote: "24GB · 1TB: 14코어 풀칩 구성 + 1TB SSD로 프로덕션 표준 스펙",
        identSummary: "출시가 359만원 · 14코어 CPU / 20코어 GPU · 대역폭 273GB/s",
        marketQuery: "맥북 프로 14 M4 Pro 1TB",
      },
      {
        id: "48g-1t",
        label: "48GB · 1TB",
        ramGb: 48,
        storageGb: 1024,
        priceNew: "신품 약 419만원",
        priceUsed: "중고 약 355~385만원",
        workloadNote: "48GB: 대형 32B 로컬 LLM·모션그래픽·가상머신 다중 구동 여유",
        identSummary: "출시가 419만원 · 14코어 CPU / 20코어 GPU · 대역폭 273GB/s",
        marketQuery: "맥북 프로 14 M4 Pro 48GB",
      },
    ],
  },
  "Apple MacBook Pro 16 (M4 Pro, 2024)": {
    familyLabel: "MacBook Pro M4 라인업",
    modelTrims: MACBOOK_PRO_M4_TRIMS,
    skuOptions: [
      {
        id: "24g-512g",
        label: "24GB · 512GB",
        ramGb: 24,
        storageGb: 512,
        priceNew: "신품 약 369만원",
        priceUsed: "중고 약 310~342만원",
        workloadNote: "24GB: 16인치 대화면 타임라인 편집·개발 환경 기본 추천",
        identSummary: "출시가 369만원 · 14코어 CPU / 20코어 GPU · 대역폭 273GB/s",
        marketQuery: "맥북 프로 16 M4 Pro 24GB",
      },
      {
        id: "48g-512g",
        label: "48GB · 512GB",
        ramGb: 48,
        storageGb: 512,
        priceNew: "신품 약 429만원",
        priceUsed: "중고 약 360~395만원",
        workloadNote: "48GB: 애프터이펙트 RAM 프리뷰·대규모 로컬 AI 여유",
        identSummary: "출시가 429만원 · 14코어 CPU / 20코어 GPU · 대역폭 273GB/s",
        marketQuery: "맥북 프로 16 M4 Pro 48GB",
      },
      {
        id: "48g-1t",
        label: "48GB · 1TB",
        ramGb: 48,
        storageGb: 1024,
        priceNew: "신품 약 459만원",
        priceUsed: "중고 약 390~425만원",
        workloadNote: "48GB · 1TB: 외장 디스크 부담 없이 장기간 현업 메인 머신",
        identSummary: "출시가 459만원 · 14코어 CPU / 20코어 GPU · 대역폭 273GB/s",
        marketQuery: "맥북 프로 16 M4 Pro 48GB 1TB",
      },
    ],
  },
  "Apple MacBook Pro 16 (M4 Max, 2024)": {
    familyLabel: "MacBook Pro M4 라인업",
    modelTrims: MACBOOK_PRO_M4_TRIMS,
    skuOptions: [
      {
        id: "36g-1t",
        label: "36GB · 1TB",
        ramGb: 36,
        storageGb: 1024,
        priceNew: "신품 약 529만원",
        priceUsed: "중고 약 445~485만원",
        workloadNote: "36GB: 8K ProRes 다중 스트림·3D 렌더링 고속 처리",
        identSummary: "출시가 529만원 · 14코어 CPU / 32코어 GPU · 대역폭 410GB/s",
        marketQuery: "맥북 프로 16 M4 Max 36GB",
      },
      {
        id: "48g-1t",
        label: "48GB · 1TB",
        ramGb: 48,
        storageGb: 1024,
        priceNew: "신품 약 599만원",
        priceUsed: "중고 약 505~550만원",
        workloadNote: "48GB: 16코어 풀칩 + 546GB/s 대역폭으로 로컬 AI·3D 최상위",
        identSummary: "출시가 599만원 · 16코어 CPU / 40코어 GPU · 대역폭 546GB/s",
        marketQuery: "맥북 프로 16 M4 Max 48GB",
      },
      {
        id: "64g-2t",
        label: "64GB · 2TB",
        ramGb: 64,
        storageGb: 2048,
        priceNew: "신품 약 689만원",
        priceUsed: "중고 약 580~630만원",
        workloadNote: "64GB · 2TB: 대형 70B 양자화 모델·시네마 4K/8K 색보정 여유",
        identSummary: "출시가 689만원 · 16코어 CPU / 40코어 GPU · 대역폭 546GB/s",
        marketQuery: "맥북 프로 16 M4 Max 64GB",
      },
    ],
  },

  // ---------------- MacBook Air Family ----------------
  "Apple MacBook Air 13 (M1, 2020)": {
    familyLabel: "MacBook Air 라인업",
    modelTrims: MACBOOK_AIR_TRIMS,
    skuOptions: [
      {
        id: "8g-256g",
        label: "8GB · 256GB",
        ramGb: 8,
        storageGb: 256,
        priceNew: "단종 (출시가 129만원)",
        priceUsed: "중고 약 55~68만원",
        workloadNote: "8GB: 웹·문서·강의 위주 (크롬 탭 다수·AI 기능 동시 실행 시 병목 주의)",
        identSummary: "출시가 129만원 · 8코어 CPU / 7코어 GPU · 대역폭 68.3GB/s",
        marketQuery: "맥북 에어 M1 8GB 256GB",
      },
      {
        id: "16g-512g",
        label: "16GB · 512GB",
        ramGb: 16,
        storageGb: 512,
        priceNew: "단종 (출시가 183만원)",
        priceUsed: "중고 약 76~92만원",
        workloadNote: "16GB: 중고 가성비 핵심 옵션 — 일상 코딩·간단한 4K 컷편집까지 현역",
        identSummary: "출시가 183만원 · 8코어 CPU / 8코어 GPU · 대역폭 68.3GB/s",
        marketQuery: "맥북 에어 M1 16GB 512GB",
      },
    ],
  },
  "Apple MacBook Air 13 (M2, 2022)": {
    familyLabel: "MacBook Air 라인업",
    modelTrims: MACBOOK_AIR_TRIMS,
    skuOptions: [
      {
        id: "8g-256g",
        label: "8GB · 256GB",
        ramGb: 8,
        storageGb: 256,
        priceNew: "단종 (출시가 169만원)",
        priceUsed: "중고 약 78~90만원",
        workloadNote: "8GB: 문서·웹 위주 (싱글 NAND SSD + 8GB 조합은 스왑 시 속도 저하 주의)",
        identSummary: "출시가 169만원 · 8코어 CPU / 8코어 GPU · 대역폭 100GB/s",
        marketQuery: "맥북 에어 M2 8GB 256GB",
      },
      {
        id: "16g-512g",
        label: "16GB · 512GB",
        ramGb: 16,
        storageGb: 512,
        priceNew: "단종 (출시가 223만원)",
        priceUsed: "중고 약 102~118만원",
        workloadNote: "16GB · 512GB: 듀얼 NAND 고속 SSD + 넉넉한 메모리로 실사용 추천",
        identSummary: "출시가 223만원 · 8코어 CPU / 10코어 GPU · 대역폭 100GB/s",
        marketQuery: "맥북 에어 M2 16GB 512GB",
      },
    ],
  },
  "Apple MacBook Air 13 (M3, 2024)": {
    familyLabel: "MacBook Air 라인업",
    modelTrims: MACBOOK_AIR_TRIMS,
    skuOptions: [
      {
        id: "16g-256g",
        label: "16GB · 256GB",
        ramGb: 16,
        storageGb: 256,
        priceNew: "단종 (출시가 159만원)",
        priceUsed: "중고 약 105~120만원",
        workloadNote: "16GB: 웹·문서·개발·간단한 4K 편집까지 쾌적한 기본형",
        identSummary: "출시가 159만원 · 8코어 CPU / 8코어 GPU · 대역폭 100GB/s",
        marketQuery: "맥북 에어 M3 16GB 256GB",
      },
      {
        id: "16g-512g",
        label: "16GB · 512GB",
        ramGb: 16,
        storageGb: 512,
        priceNew: "단종 (출시가 189만원)",
        priceUsed: "중고 약 122~138만원",
        workloadNote: "16GB · 512GB: 10코어 GPU + 넉넉한 저장공간으로 장기간 사용 적합",
        identSummary: "출시가 189만원 · 8코어 CPU / 10코어 GPU · 대역폭 100GB/s",
        marketQuery: "맥북 에어 M3 16GB 512GB",
      },
    ],
  },
  "Apple MacBook Air 13 (M4, 2025)": {
    familyLabel: "MacBook Air 라인업",
    modelTrims: MACBOOK_AIR_TRIMS,
    skuOptions: [
      {
        id: "16g-256g",
        label: "16GB · 256GB",
        ramGb: 16,
        storageGb: 256,
        priceNew: "신품 약 159만원",
        priceUsed: "중고 약 132~145만원",
        workloadNote: "16GB: 4K 컷편집·일상 멀티태스킹·코딩 입문까지 가장 가성비 높은 기본형",
        identSummary: "출시가 159만원 · 10코어 CPU / 8코어 GPU · 대역폭 120GB/s",
        marketQuery: "맥북 에어 M4 16GB 256GB",
      },
      {
        id: "16g-512g",
        label: "16GB · 512GB",
        ramGb: 16,
        storageGb: 512,
        priceNew: "신품 약 189만원",
        priceUsed: "중고 약 158~172만원",
        workloadNote: "16GB · 512GB: 10코어 풀 GPU + 사진·앱 설치 공간 여유",
        identSummary: "출시가 189만원 · 10코어 CPU / 10코어 GPU · 대역폭 120GB/s",
        marketQuery: "맥북 에어 M4 16GB 512GB",
      },
      {
        id: "24g-512g",
        label: "24GB · 512GB",
        ramGb: 24,
        storageGb: 512,
        priceNew: "신품 약 219만원",
        priceUsed: "중고 약 185~202만원",
        workloadNote: "24GB: 무소음 1.24kg 바디에서 애프터이펙트·로컬 AI·도커 다중 구동 여유",
        identSummary: "출시가 219만원 · 10코어 CPU / 10코어 GPU · 대역폭 120GB/s",
        marketQuery: "맥북 에어 M4 24GB 512GB",
      },
    ],
  },

  // ---------------- Tablets ----------------
  "Lenovo Xiaoxin Pad Pro 12.7 2025": {
    familyLabel: "샤오신패드 프로 12.7",
    modelTrims: XIAOXIN_TRIMS,
    skuOptions: [
      {
        id: "8g-128g",
        label: "8GB · 128GB",
        ramGb: 8,
        storageGb: 128,
        priceNew: "직구 약 26~30만원",
        priceUsed: "중고 약 25~29만원",
        workloadNote: "8GB · UFS 3.1: 유튜브·OTT·PDF 필기 단일 용도 가성비 최강",
        identSummary: "직구가 20만원대 후반 · Dimensity 8300 · microSD 확장 지원",
        marketQuery: "샤오신패드 프로 2025 8GB 128GB",
      },
      {
        id: "8g-256g",
        label: "8GB · 256GB (UFS 4.0)",
        ramGb: 8,
        storageGb: 256,
        priceNew: "직구 약 30~34만원",
        priceUsed: "중고 약 29~33만원",
        workloadNote: "256GB부터 UFS 4.0 고속 저장장치 적용 — 앱 설치·로딩 속도 체감 우수",
        identSummary: "직구가 30만원대 초반 · Dimensity 8300 · UFS 4.0 고속 스토리지",
        marketQuery: "샤오신패드 프로 2025 256GB",
      },
      {
        id: "12g-256g",
        label: "12GB · 256GB",
        ramGb: 12,
        storageGb: 256,
        priceNew: "직구 약 34~39만원",
        priceUsed: "중고 약 33~37만원",
        workloadNote: "12GB: 원신·명조 등 3D 게임 + 화면 분할 멀티태스킹 여유",
        identSummary: "직구가 30만원대 중반 · Dimensity 8300 · 12GB LPDDR5X + UFS 4.0",
        marketQuery: "샤오신패드 프로 2025 12GB 256GB",
      },
    ],
  },
  "Lenovo Xiaoxin Pad Pro 12.7 2023": {
    familyLabel: "샤오신패드 프로 12.7",
    modelTrims: XIAOXIN_TRIMS,
    skuOptions: [
      {
        id: "8g-128g",
        label: "8GB · 128GB",
        ramGb: 8,
        storageGb: 128,
        priceNew: "단종 (직구 약 20만원대)",
        priceUsed: "중고 약 17~20만원",
        workloadNote: "8GB: 영상 감상·PDF 필기 전용 입문 가성비",
        identSummary: "중고가 10만원대 후반 · Snapdragon 870 · 20W 충전",
        marketQuery: "샤오신패드 프로 2023 128GB",
      },
      {
        id: "8g-256g",
        label: "8GB · 256GB",
        ramGb: 8,
        storageGb: 256,
        priceNew: "단종",
        priceUsed: "중고 약 19~23만원",
        workloadNote: "8GB · 256GB: 오프라인 강의·만화 대량 저장에 여유",
        identSummary: "중고가 20만원대 초반 · Snapdragon 870 · 20W 충전",
        marketQuery: "샤오신패드 프로 2023 256GB",
      },
    ],
  },
  "Apple iPad Pro 11 (M4, 2024)": {
    familyLabel: "iPad Pro M4 라인업",
    modelTrims: IPAD_PRO_M4_TRIMS,
    skuOptions: [
      {
        id: "8g-256g",
        label: "256GB (8GB RAM)",
        ramGb: 8,
        storageGb: 256,
        priceNew: "신품 약 149.9만원",
        priceUsed: "중고 약 115~132만원",
        workloadNote: "8GB · 9코어 M4: 필기·드로잉·영상 시청 및 일반 편집에 충분",
        identSummary: "출시가 149.9만원 · 9코어 M4 · 11형 탠덤 OLED 120Hz",
        marketQuery: "아이패드 프로 11 M4 256GB",
      },
      {
        id: "8g-512g",
        label: "512GB (8GB RAM)",
        ramGb: 8,
        storageGb: 512,
        priceNew: "신품 약 179.9만원",
        priceUsed: "중고 약 138~155만원",
        workloadNote: "512GB: 사진·영상 원본을 넉넉하게 담아 쓰는 크리에이터 선택",
        identSummary: "출시가 179.9만원 · 9코어 M4 · 11형 탠덤 OLED 120Hz",
        marketQuery: "아이패드 프로 11 M4 512GB",
      },
      {
        id: "16g-1t",
        label: "1TB (16GB RAM)",
        ramGb: 16,
        storageGb: 1024,
        priceNew: "신품 약 239.9만원",
        priceUsed: "중고 약 185~205만원",
        workloadNote: "16GB · 10코어 풀칩: 프로크리에이트 최대 레이어·파이널컷 전문가용",
        identSummary: "출시가 239.9만원 · 10코어 M4 풀칩 · 16GB RAM · 나노텍스처 옵션 가능",
        marketQuery: "아이패드 프로 11 M4 1TB",
      },
    ],
  },
  "Apple iPad Pro 13 (M4, 2024)": {
    familyLabel: "iPad Pro M4 라인업",
    modelTrims: IPAD_PRO_M4_TRIMS,
    skuOptions: [
      {
        id: "8g-256g",
        label: "256GB (8GB RAM)",
        ramGb: 8,
        storageGb: 256,
        priceNew: "신품 약 199.9만원",
        priceUsed: "중고 약 155~175만원",
        workloadNote: "8GB: A4 실물 크기 PDF 분할 필기·악보·일러스트 기본 추천",
        identSummary: "출시가 199.9만원 · 9코어 M4 · 13형 탠덤 OLED 5.1mm",
        marketQuery: "아이패드 프로 13 M4 256GB",
      },
      {
        id: "16g-1t",
        label: "1TB (16GB RAM)",
        ramGb: 16,
        storageGb: 1024,
        priceNew: "신품 약 289.9만원",
        priceUsed: "중고 약 225~250만원",
        workloadNote: "16GB · 10코어 풀칩: 대형 캔버스 일러스트·4K 편집 전문가 스펙",
        identSummary: "출시가 289.9만원 · 10코어 M4 풀칩 · 16GB RAM",
        marketQuery: "아이패드 프로 13 M4 1TB",
      },
    ],
  },
  "Apple iPad Air 11 (M3, 2025)": {
    familyLabel: "iPad Air 라인업",
    modelTrims: IPAD_AIR_TRIMS,
    skuOptions: [
      {
        id: "8g-128g",
        label: "128GB",
        ramGb: 8,
        storageGb: 128,
        priceNew: "신품 약 94.9만원",
        priceUsed: "중고 약 78~86만원",
        workloadNote: "128GB: 필기·강의·OTT 스트리밍 위주 가장 합리적인 선택",
        identSummary: "출시가 94.9만원 · Apple M3 · 8GB RAM",
        marketQuery: "아이패드 에어 M3 128GB",
      },
      {
        id: "8g-256g",
        label: "256GB",
        ramGb: 8,
        storageGb: 256,
        priceNew: "신품 약 109.9만원",
        priceUsed: "중고 약 90~98만원",
        workloadNote: "256GB: 게임·오프라인 강의·굿노트 자료가 많아도 여유로움",
        identSummary: "출시가 109.9만원 · Apple M3 · 8GB RAM",
        marketQuery: "아이패드 에어 M3 256GB",
      },
    ],
  },
  "Apple iPad Air 11 (M2, 2024)": {
    familyLabel: "iPad Air 라인업",
    modelTrims: IPAD_AIR_TRIMS,
    skuOptions: [
      {
        id: "8g-128g",
        label: "128GB",
        ramGb: 8,
        storageGb: 128,
        priceNew: "단종 (출시가 89.9만원)",
        priceUsed: "중고 약 65~74만원",
        workloadNote: "128GB: 필기·영상 시청 중고 가성비 추천",
        identSummary: "출시가 89.9만원 · Apple M2 · 8GB RAM",
        marketQuery: "아이패드 에어 M2 128GB",
      },
      {
        id: "8g-256g",
        label: "256GB",
        ramGb: 8,
        storageGb: 256,
        priceNew: "단종 (출시가 104.9만원)",
        priceUsed: "중고 약 75~85만원",
        workloadNote: "256GB: 앱·게임·대용량 PDF 장기 사용 여유",
        identSummary: "출시가 104.9만원 · Apple M2 · 8GB RAM",
        marketQuery: "아이패드 에어 M2 256GB",
      },
    ],
  },

  // ---------------- Smartphones (Galaxy S25 / iPhone 16) ----------------
  "Samsung Galaxy S25": {
    familyLabel: "Galaxy S25 라인업",
    modelTrims: GALAXY_S25_TRIMS,
    skuOptions: [
      {
        id: "12g-256g",
        label: "256GB (12GB RAM)",
        ramGb: 12,
        storageGb: 256,
        priceNew: "신품 약 115.5만원",
        priceUsed: "중고 약 78~92만원",
        workloadNote: "256GB: 162g 초경량 바디 + 12GB RAM으로 일상·게임 모두 쾌적",
        identSummary: "출시가 115.5만원 · Snapdragon 8 Elite · 12GB RAM · 162g",
        marketQuery: "갤럭시 S25 256GB",
      },
      {
        id: "12g-512g",
        label: "512GB (12GB RAM)",
        ramGb: 12,
        storageGb: 512,
        priceNew: "신품 약 129.8만원",
        priceUsed: "중고 약 88~102만원",
        workloadNote: "512GB: 4K 영상과 사진을 3~4년 이상 넉넉하게 저장",
        identSummary: "출시가 129.8만원 · Snapdragon 8 Elite · 12GB RAM · 162g",
        marketQuery: "갤럭시 S25 512GB",
      },
    ],
  },
  "Samsung Galaxy S25+": {
    familyLabel: "Galaxy S25 라인업",
    modelTrims: GALAXY_S25_TRIMS,
    skuOptions: [
      {
        id: "12g-256g",
        label: "256GB (12GB RAM)",
        ramGb: 12,
        storageGb: 256,
        priceNew: "신품 약 135.3만원",
        priceUsed: "중고 약 95~110만원",
        workloadNote: "256GB: 6.7인치 QHD+ 대화면과 45W 고속충전의 균형형",
        identSummary: "출시가 135.3만원 · Snapdragon 8 Elite · 12GB RAM · 190g",
        marketQuery: "갤럭시 S25 플러스 256GB",
      },
      {
        id: "12g-512g",
        label: "512GB (12GB RAM)",
        ramGb: 12,
        storageGb: 512,
        priceNew: "신품 약 149.6만원",
        priceUsed: "중고 약 105~120만원",
        workloadNote: "512GB: 대용량 게임·고화질 영상 보관 여유",
        identSummary: "출시가 149.6만원 · Snapdragon 8 Elite · 12GB RAM · 190g",
        marketQuery: "갤럭시 S25 플러스 512GB",
      },
    ],
  },
  "Samsung Galaxy S25 Edge": {
    familyLabel: "Galaxy S25 라인업",
    modelTrims: GALAXY_S25_TRIMS,
    skuOptions: [
      {
        id: "12g-256g",
        label: "256GB (12GB RAM)",
        ramGb: 12,
        storageGb: 256,
        priceNew: "신품 약 149.6만원",
        priceUsed: "중고 약 110~125만원",
        workloadNote: "256GB: 5.8mm 초슬림·163g 대화면 휴대성 특화",
        identSummary: "출시가 149.6만원 · Snapdragon 8 Elite · 12GB RAM · 163g",
        marketQuery: "갤럭시 S25 엣지 256GB",
      },
      {
        id: "12g-512g",
        label: "512GB (12GB RAM)",
        ramGb: 12,
        storageGb: 512,
        priceNew: "신품 약 163.9만원",
        priceUsed: "중고 약 120~136만원",
        workloadNote: "512GB: 2억 화소 카메라 원본 사진 다량 저장에 여유",
        identSummary: "출시가 163.9만원 · Snapdragon 8 Elite · 12GB RAM · 163g",
        marketQuery: "갤럭시 S25 엣지 512GB",
      },
    ],
  },
  "Samsung Galaxy S25 Ultra": {
    familyLabel: "Galaxy S25 라인업",
    modelTrims: GALAXY_S25_TRIMS,
    skuOptions: [
      {
        id: "12g-256g",
        label: "256GB (12GB RAM)",
        ramGb: 12,
        storageGb: 256,
        priceNew: "신품 약 169.8만원",
        priceUsed: "중고 약 122~138만원",
        workloadNote: "256GB: S펜·5배 광학 망원·반사방지 디스플레이 주력 트림",
        identSummary: "출시가 169.8만원 · Snapdragon 8 Elite · 12GB RAM · 218g",
        marketQuery: "갤럭시 S25 울트라 256GB",
      },
      {
        id: "12g-512g",
        label: "512GB (12GB RAM)",
        ramGb: 12,
        storageGb: 512,
        priceNew: "신품 약 184.1만원",
        priceUsed: "중고 약 134~152만원",
        workloadNote: "512GB: 4K 120fps·2억 화소 촬영이 잦다면 가장 인기 많은 매물",
        identSummary: "출시가 184.1만원 · Snapdragon 8 Elite · 12GB RAM · 218g",
        marketQuery: "갤럭시 S25 울트라 512GB",
      },
    ],
  },
  "Apple iPhone 16": {
    familyLabel: "iPhone 16 라인업",
    modelTrims: IPHONE_16_TRIMS,
    skuOptions: [
      {
        id: "8g-128g",
        label: "128GB",
        ramGb: 8,
        storageGb: 128,
        priceNew: "신품 약 125만원",
        priceUsed: "중고 약 88~102만원",
        workloadNote: "128GB: 클라우드 병행 일상 사용에 적합 (영상 촬영 많으면 256GB 권장)",
        identSummary: "출시가 125만원 · Apple A18 · 8GB RAM · 170g",
        marketQuery: "아이폰 16 128GB",
      },
      {
        id: "8g-256g",
        label: "256GB",
        ramGb: 8,
        storageGb: 256,
        priceNew: "신품 약 140만원",
        priceUsed: "중고 약 102~116만원",
        workloadNote: "256GB: 용량 걱정 없이 3~4년 이상 쓰는 가장 무난한 선택",
        identSummary: "출시가 140만원 · Apple A18 · 8GB RAM · 170g",
        marketQuery: "아이폰 16 256GB",
      },
    ],
  },
  "Apple iPhone 16e": {
    familyLabel: "iPhone 16 라인업",
    modelTrims: IPHONE_16_TRIMS,
    skuOptions: [
      {
        id: "8g-128g",
        label: "128GB",
        ramGb: 8,
        storageGb: 128,
        priceNew: "신품 약 99만원",
        priceUsed: "중고 약 78~88만원",
        workloadNote: "128GB: Apple Intelligence 지원 가장 가벼운 입문 아이폰",
        identSummary: "출시가 99만원 · Apple A18 · 8GB RAM · 167g",
        marketQuery: "아이폰 16e 128GB",
      },
      {
        id: "8g-256g",
        label: "256GB",
        ramGb: 8,
        storageGb: 256,
        priceNew: "신품 약 114만원",
        priceUsed: "중고 약 90~100만원",
        workloadNote: "256GB: 사진·앱 장기 보관 여유",
        identSummary: "출시가 114만원 · Apple A18 · 8GB RAM · 167g",
        marketQuery: "아이폰 16e 256GB",
      },
    ],
  },
  "Apple iPhone 16 Pro": {
    familyLabel: "iPhone 16 라인업",
    modelTrims: IPHONE_16_TRIMS,
    skuOptions: [
      {
        id: "8g-256g",
        label: "256GB",
        ramGb: 8,
        storageGb: 256,
        priceNew: "신품 약 170만원",
        priceUsed: "중고 약 128~146만원",
        workloadNote: "256GB: 4K 120fps 촬영·ProRAW 활용 시 가장 추천되는 주력 용량",
        identSummary: "출시가 170만원 · Apple A18 Pro · 120Hz ProMotion · 199g",
        marketQuery: "아이폰 16 프로 256GB",
      },
      {
        id: "8g-512g",
        label: "512GB",
        ramGb: 8,
        storageGb: 512,
        priceNew: "신품 약 200만원",
        priceUsed: "중고 약 148~168만원",
        workloadNote: "512GB: 여행 브이로그·ProRes 촬영 비중이 높은 사용자 추천",
        identSummary: "출시가 200만원 · Apple A18 Pro · 120Hz ProMotion · 199g",
        marketQuery: "아이폰 16 프로 512GB",
      },
    ],
  },
  "Apple iPhone 16 Pro Max": {
    familyLabel: "iPhone 16 라인업",
    modelTrims: IPHONE_16_TRIMS,
    skuOptions: [
      {
        id: "8g-256g",
        label: "256GB",
        ramGb: 8,
        storageGb: 256,
        priceNew: "신품 약 190만원",
        priceUsed: "중고 약 148~166만원",
        workloadNote: "256GB: 6.9인치 대화면 + 아이폰 역대 최장 배터리 기본 트림",
        identSummary: "출시가 190만원 · Apple A18 Pro · 6.9형 120Hz · 227g",
        marketQuery: "아이폰 16 프로 맥스 256GB",
      },
      {
        id: "8g-512g",
        label: "512GB",
        ramGb: 8,
        storageGb: 512,
        priceNew: "신품 약 220만원",
        priceUsed: "중고 약 168~188만원",
        workloadNote: "512GB: 고화질 영상·사진을 오래 쌓아두는 헤비 유저용",
        identSummary: "출시가 220만원 · Apple A18 Pro · 6.9형 120Hz · 227g",
        marketQuery: "아이폰 16 프로 맥스 512GB",
      },
    ],
  },

  // ---------------- GPUs (RTX 4070 / 5070) ----------------
  "NVIDIA GeForce RTX 4070": {
    familyLabel: "RTX 4070 라인업",
    modelTrims: RTX_4070_TRIMS,
    skuOptions: [
      {
        id: "12g-std",
        label: "12GB GDDR6X",
        vramGb: 12,
        priceNew: "신품 약 75~84만원",
        priceUsed: "중고 약 58~67만원",
        workloadNote: "12GB · 200W: 저전력·저발열로 650W 파워에서도 쾌적한 QHD 게이밍",
        identSummary: "200W TDP · 12GB GDDR6X · 대역폭 504GB/s",
        marketQuery: "RTX 4070 12GB",
      },
    ],
  },
  "NVIDIA GeForce RTX 4070 Super": {
    familyLabel: "RTX 4070 라인업",
    modelTrims: RTX_4070_TRIMS,
    skuOptions: [
      {
        id: "12g-super",
        label: "12GB GDDR6X",
        vramGb: 12,
        priceNew: "신품 약 86~98만원",
        priceUsed: "중고 약 70~80만원",
        workloadNote: "12GB · 220W: QHD 144Hz 주력 게이밍 가성비 베스트셀러",
        identSummary: "220W TDP · 12GB GDDR6X · 대역폭 504GB/s",
        marketQuery: "RTX 4070 Super 12GB",
      },
    ],
  },
  "NVIDIA GeForce RTX 4070 Ti": {
    familyLabel: "RTX 4070 라인업",
    modelTrims: RTX_4070_TRIMS,
    skuOptions: [
      {
        id: "12g-ti",
        label: "12GB GDDR6X",
        vramGb: 12,
        priceNew: "단종 (신품 약 110만원대)",
        priceUsed: "중고 약 82~94만원",
        workloadNote: "12GB · 285W: QHD 고주사율 쾌적 (4K VRAM 16GB 필요 시 Ti Super 권장)",
        identSummary: "285W TDP · 12GB GDDR6X · 대역폭 504GB/s",
        marketQuery: "RTX 4070 Ti 12GB",
      },
    ],
  },
  "NVIDIA GeForce RTX 4070 Ti Super": {
    familyLabel: "RTX 4070 라인업",
    modelTrims: RTX_4070_TRIMS,
    skuOptions: [
      {
        id: "16g-tis",
        label: "16GB GDDR6X",
        vramGb: 16,
        priceNew: "신품 약 118~132만원",
        priceUsed: "중고 약 98~112만원",
        workloadNote: "16GB · 285W: 4K 입문 게이밍·이미지 생성 AI(Flux/SDXL)에 여유로운 16GB VRAM",
        identSummary: "285W TDP · 16GB GDDR6X · 대역폭 672GB/s",
        marketQuery: "RTX 4070 Ti Super 16GB",
      },
    ],
  },
  "NVIDIA GeForce RTX 5070": {
    familyLabel: "RTX 50 시리즈 라인업",
    modelTrims: RTX_5070_TRIMS,
    skuOptions: [
      {
        id: "12g-g7",
        label: "12GB GDDR7",
        vramGb: 12,
        priceNew: "신품 약 90~105만원",
        priceUsed: "중고 약 82~94만원",
        workloadNote: "12GB GDDR7 · DLSS 4: 차세대 멀티 프레임 생성으로 QHD 고주사율 최적화",
        identSummary: "250W TDP · 12GB GDDR7 · 대역폭 672GB/s",
        marketQuery: "RTX 5070 12GB",
      },
    ],
  },
  "NVIDIA GeForce RTX 5070 Ti": {
    familyLabel: "RTX 50 시리즈 라인업",
    modelTrims: RTX_5070_TRIMS,
    skuOptions: [
      {
        id: "16g-g7",
        label: "16GB GDDR7",
        vramGb: 16,
        priceNew: "신품 약 132~152만원",
        priceUsed: "중고 약 120~138만원",
        workloadNote: "16GB GDDR7 · 896GB/s: 4K 게이밍과 로컬 AI를 모두 잡는 핵심 상급기",
        identSummary: "300W TDP · 16GB GDDR7 · 대역폭 896GB/s",
        marketQuery: "RTX 5070 Ti 16GB",
      },
    ],
  },
  "NVIDIA GeForce RTX 5080": {
    familyLabel: "RTX 50 시리즈 라인업",
    modelTrims: RTX_5070_TRIMS,
    skuOptions: [
      {
        id: "16g-5080",
        label: "16GB GDDR7",
        vramGb: 16,
        priceNew: "신품 약 175~205만원",
        priceUsed: "중고 약 160~185만원",
        workloadNote: "16GB GDDR7 · 960GB/s: 4K 풀옵션·고프레임 하이엔드 게이밍",
        identSummary: "360W TDP · 16GB GDDR7 · 대역폭 960GB/s",
        marketQuery: "RTX 5080 16GB",
      },
    ],
  },

  // ---------------- UMPC / Handheld ----------------
  "Valve Steam Deck OLED": {
    familyLabel: "UMPC 라인업",
    modelTrims: UMPC_TRIMS,
    skuOptions: [
      {
        id: "16g-512g",
        label: "16GB · 512GB",
        ramGb: 16,
        storageGb: 512,
        priceNew: "신품 약 83.9만원",
        priceUsed: "중고 약 64~74만원",
        workloadNote: "7.4형 90Hz OLED · SteamOS 최적화",
        identSummary: "출시가 83.9만원 · 6nm 4코어 APU · 50Wh · 640g",
        marketQuery: "스팀덱 OLED 512GB",
      },
      {
        id: "16g-1t",
        label: "16GB · 1TB (저반사)",
        ramGb: 16,
        storageGb: 1024,
        priceNew: "신품 약 98.9만원",
        priceUsed: "중고 약 76~86만원",
        workloadNote: "1TB + 안티글레어 에칭 글라스",
        identSummary: "출시가 98.9만원 · 6nm 4코어 APU · 50Wh · 640g",
        marketQuery: "스팀덱 OLED 1TB",
      },
    ],
  },
  "ASUS ROG Ally X": {
    familyLabel: "UMPC 라인업",
    modelTrims: UMPC_TRIMS,
    skuOptions: [
      {
        id: "24g-1t",
        label: "24GB · 1TB",
        ramGb: 24,
        storageGb: 1024,
        priceNew: "신품 약 119.9만원",
        priceUsed: "중고 약 92~105만원",
        workloadNote: "24GB RAM · 80Wh 대용량 배터리",
        identSummary: "출시가 119.9만원 · Ryzen Z1 Extreme · 80Wh · 678g",
        marketQuery: "ROG Ally X 1TB",
      },
      {
        id: "24g-2t",
        label: "24GB · 2TB",
        ramGb: 24,
        storageGb: 2048,
        priceNew: "신품 약 134만원",
        priceUsed: "중고 약 102~116만원",
        workloadNote: "2TB SSD 확장 매물 기준",
        identSummary: "출시가 134만원 · Ryzen Z1 Extreme · 80Wh · 678g",
        marketQuery: "ROG Ally X 2TB",
      },
    ],
  },
  "ASUS ROG Ally": {
    familyLabel: "UMPC 라인업",
    modelTrims: UMPC_TRIMS,
    skuOptions: [
      {
        id: "16g-512g",
        label: "16GB · 512GB (Z1E)",
        ramGb: 16,
        storageGb: 512,
        priceNew: "신품 약 99.9만원",
        priceUsed: "중고 약 48~58만원",
        workloadNote: "608g 경량 · Z1 Extreme 중고 가성비",
        identSummary: "출시가 99.9만원 · Ryzen Z1 Extreme · 40Wh · 608g",
        marketQuery: "ROG Ally Z1 Extreme",
      },
    ],
  },
  "Lenovo Legion Go": {
    familyLabel: "UMPC 라인업",
    modelTrims: UMPC_TRIMS,
    skuOptions: [
      {
        id: "16g-512g",
        label: "16GB · 512GB",
        ramGb: 16,
        storageGb: 512,
        priceNew: "신품 약 109.9만원",
        priceUsed: "중고 약 62~72만원",
        workloadNote: "8.8형 144Hz 대화면 · 탈착식 패드",
        identSummary: "출시가 109.9만원 · Ryzen Z1 Extreme · 49.2Wh · 854g",
        marketQuery: "리전 고 512GB",
      },
      {
        id: "16g-1t",
        label: "16GB · 1TB",
        ramGb: 16,
        storageGb: 1024,
        priceNew: "신품 약 119.9만원",
        priceUsed: "중고 약 70~82만원",
        workloadNote: "1TB 저장공간 여유",
        identSummary: "출시가 119.9만원 · Ryzen Z1 Extreme · 49.2Wh · 854g",
        marketQuery: "리전 고 1TB",
      },
    ],
  },
  "Lenovo Legion Go S": {
    familyLabel: "UMPC 라인업",
    modelTrims: UMPC_TRIMS,
    skuOptions: [
      {
        id: "16g-512g",
        label: "16GB · 512GB",
        ramGb: 16,
        storageGb: 512,
        priceNew: "신품 약 84만원",
        priceUsed: "중고 약 65~74만원",
        workloadNote: "8형 120Hz VRR · 일체형 경량",
        identSummary: "출시가 84만원 · Ryzen Z2 Go · 55.5Wh · 740g",
        marketQuery: "리전 고 S 512GB",
      },
      {
        id: "32g-1t",
        label: "32GB · 1TB",
        ramGb: 32,
        storageGb: 1024,
        priceNew: "신품 약 99만원",
        priceUsed: "중고 약 76~85만원",
        workloadNote: "32GB RAM · Windows 멀티태스킹 여유",
        identSummary: "출시가 99만원 · Ryzen Z2 Go · 55.5Wh · 740g",
        marketQuery: "리전 고 S 32GB",
      },
    ],
  },
  "MSI Claw 8 AI+": {
    familyLabel: "UMPC 라인업",
    modelTrims: UMPC_TRIMS,
    skuOptions: [
      {
        id: "32g-1t",
        label: "32GB · 1TB",
        ramGb: 32,
        storageGb: 1024,
        priceNew: "신품 약 149.9만원",
        priceUsed: "중고 약 120~135만원",
        workloadNote: "32GB 온패키지 RAM · 80Wh 최상위 지속력",
        identSummary: "출시가 149.9만원 · Core Ultra 7 258V · 80Wh · 795g",
        marketQuery: "MSI Claw 8 AI+",
      },
    ],
  },
  "GPD WIN Mini HX 370": {
    familyLabel: "UMPC 라인업",
    modelTrims: UMPC_TRIMS,
    skuOptions: [
      {
        id: "32g-1t",
        label: "32GB · 1TB",
        ramGb: 32,
        storageGb: 1024,
        priceNew: "직구 약 155만원",
        priceUsed: "중고 약 135~148만원",
        workloadNote: "555g 초경량 클램쉘 · HX 370 12코어",
        identSummary: "직구가 155만원 · Ryzen AI 9 HX 370 · 44.2Wh · 555g",
        marketQuery: "GPD WIN Mini HX 370",
      },
      {
        id: "32g-2t",
        label: "32GB · 2TB",
        ramGb: 32,
        storageGb: 2048,
        priceNew: "직구 약 175만원",
        priceUsed: "중고 약 150~165만원",
        workloadNote: "2TB 대용량 풀사이즈 2280 SSD",
        identSummary: "직구가 175만원 · Ryzen AI 9 HX 370 · 44.2Wh · 555g",
        marketQuery: "GPD WIN Mini 2TB",
      },
    ],
  },
};

export function getVariantConfig(canonicalName: string): DeviceVariantConfig | null {
  return DEVICE_VARIANT_MAP[canonicalName] ?? null;
}

/**
 * Applies a selected RAM/storage/VRAM SKU option onto a cloned DeviceProfile
 * so Big Number cards, Experience bars, and Full Spec tables reflect the chosen option immediately.
 */
export function applySkuToProfile(profile: DeviceProfile, sku: SkuOption | null): DeviceProfile {
  if (!sku) return profile;
  const cloned = structuredClone(profile);

  cloned.device.priceBands = [
    {
      label: "신품",
      text: sku.priceNew,
      sourceName: profile.device.priceBands[0]?.sourceName ?? null,
      sourceUrl: profile.device.priceBands[0]?.sourceUrl ?? null,
    },
    {
      label: "중고",
      text: sku.priceUsed,
      sourceName: profile.device.priceBands[1]?.sourceName ?? null,
      sourceUrl: profile.device.priceBands[1]?.sourceUrl ?? null,
    },
  ];

  for (const g of cloned.specGroups) {
    for (const item of g.items) {
      if (sku.ramGb !== undefined && item.key === "ram_gb") {
        item.rawNumber = sku.ramGb;
        item.value = `${sku.ramGb}GB (선택 옵션 · ${sku.label})`;
        item.lifeTip = sku.workloadNote;
      }
      if (sku.storageGb !== undefined && item.key === "storage_gb") {
        item.rawNumber = sku.storageGb;
        const disp = sku.storageGb >= 1024 ? `${sku.storageGb / 1024}TB` : `${sku.storageGb}GB`;
        item.value = `${disp} SSD/스토리지 (선택 옵션)`;
      }
      if (sku.vramGb !== undefined && item.key === "vram_gb") {
        item.rawNumber = sku.vramGb;
        item.value = `${sku.vramGb}GB`;
      }
    }
  }

  return cloned;
}

/**
 * Rebuilds platform market links (KREAM, Danawa, Bunjang, Daangn, Asamo, etc.)
 * using the selected option's exact search query (e.g. "맥북 프로 14 M4 24GB").
 */
export function buildOptionMarketLinks(
  fallbackLinks: MarketLink[],
  deviceName: string,
  category: CategoryKey,
  regionSku: RegionSku,
  sku: SkuOption | null
): MarketLink[] {
  if (!sku) return fallbackLinks;
  const query = sku.marketQuery;
  const links = buildMarketLinks(query, category, regionSku);

  // Include KREAM tech resale search for major consumer tech categories when not already present
  if (
    ["laptop", "tablet", "phone", "headphone", "earbuds", "camera_digital", "umpc", "desktop_pc"].includes(category) &&
    !links.some((l) => l.platform === "KREAM")
  ) {
    links.splice(1, 0, {
      platform: PLATFORMS.kream.name,
      kind: PLATFORMS.kream.kind,
      url: PLATFORMS.kream.url(query),
    });
  }

  // Ensure Apple devices always include Asamo search with the selected option query
  if (
    /macbook|iphone|ipad|맥북|아이폰|아이패드/i.test(deviceName) &&
    !links.some((l) => l.platform.includes("아사모"))
  ) {
    links.splice(Math.min(3, links.length), 0, {
      platform: PLATFORMS.asamo.name,
      kind: PLATFORMS.asamo.kind,
      url: PLATFORMS.asamo.url(query),
    });
  }

  return links;
}
