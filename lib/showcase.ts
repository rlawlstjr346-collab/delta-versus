import type { RegionSku } from "./types";

export type ShowcaseTabId = "all" | "laptop_pc" | "mobile_tablet" | "audio_gear";

export interface ShowcaseTab {
  id: ShowcaseTabId;
  label: string;
}

export interface ShowcaseCardItem {
  id: string;
  tab: Exclude<ShowcaseTabId, "all">;
  categoryTag: string;
  title: string;
  subtitle: string;
  previewBadge: string;
  inputA: string;
  inputB: string;
  regionSku?: RegionSku;
}

export const SHOWCASE_TABS: ShowcaseTab[] = [
  { id: "all", label: "전체" },
  { id: "laptop_pc", label: "노트북·PC" },
  { id: "mobile_tablet", label: "스마트폰·태블릿" },
  { id: "audio_gear", label: "음향·악기·카메라" },
];

export const SHOWCASE_CARDS: ShowcaseCardItem[] = [
  {
    id: "macbook-air-m1-m4",
    tab: "laptop_pc",
    categoryTag: "노트북",
    title: "맥북 에어 M1 vs M4",
    subtitle: "4년 만의 세대 교체, 실제로 얼마나 빨라졌을까",
    previewBadge: "무거운 작업 1.8배 · 무게 -50g",
    inputA: "Apple MacBook Air 13 (M1, 2020)",
    inputB: "Apple MacBook Air 13 (M4, 2025)",
  },
  {
    id: "xiaoxin-2023-2025",
    tab: "mobile_tablet",
    categoryTag: "태블릿",
    title: "샤오신패드 프로 2023 vs 2025",
    subtitle: "30만원대 가성비 대화면 태블릿 세대 비교",
    previewBadge: "성능 1.6배 · 45W 고속충전",
    inputA: "Lenovo Xiaoxin Pad Pro 12.7 2023",
    inputB: "Lenovo Xiaoxin Pad Pro 12.7 2025",
    regionSku: "cn_import",
  },
  {
    id: "sony-xm5-xm6",
    tab: "audio_gear",
    categoryTag: "헤드폰",
    title: "WH-1000XM5 vs XM6",
    subtitle: "소니 플래그십 노이즈 캔슬링 헤드폰 비교",
    previewBadge: "접이식 폴딩 부활 · 12마이크",
    inputA: "Sony WH-1000XM5",
    inputB: "Sony WH-1000XM6",
  },
  {
    id: "rtx-4070s-5070",
    tab: "laptop_pc",
    categoryTag: "그래픽카드",
    title: "RTX 4070 Super vs RTX 5070",
    subtitle: "QHD 게이밍 인기 그래픽카드 세대 비교",
    previewBadge: "차세대 아키텍처 · 12GB VRAM",
    inputA: "NVIDIA GeForce RTX 4070 Super",
    inputB: "NVIDIA GeForce RTX 5070",
  },
  {
    id: "iphone-13pro-16pro",
    tab: "mobile_tablet",
    categoryTag: "스마트폰",
    title: "아이폰 13 프로 vs 16 프로",
    subtitle: "3세대 업그레이드 체감 속도·화면·무게 차이",
    previewBadge: "작업 속도 1.6배 · 티타늄 경량",
    inputA: "Apple iPhone 13 Pro",
    inputB: "Apple iPhone 16 Pro",
  },
  {
    id: "mpc-live-2-3",
    tab: "audio_gear",
    categoryTag: "악기·샘플러",
    title: "Akai MPC Live II vs III",
    subtitle: "스탠드얼론 그루브박스 세대 업그레이드",
    previewBadge: "메모리 4배 · 16스텝 시퀀서",
    inputA: "Akai MPC Live II",
    inputB: "Akai MPC Live III",
  },
];
