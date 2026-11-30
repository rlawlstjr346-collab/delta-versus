import type { RegionSku } from "./types";

export type ShowcaseTabId = "all" | "mac_laptop" | "phone_tablet" | "umpc_pc";

export interface ShowcaseTab {
  id: ShowcaseTabId;
  label: string;
}

export interface ShowcaseCardItem {
  id: string;
  tab: Exclude<ShowcaseTabId, "all">;
  categoryTag: string;
  title: string;
  previewBadge: string;
  inputA: string;
  inputB: string;
  regionSku?: RegionSku;
}

export const SHOWCASE_TABS: ShowcaseTab[] = [
  { id: "all", label: "전체" },
  { id: "mac_laptop", label: "맥 · 노트북" },
  { id: "phone_tablet", label: "스마트폰 · 태블릿" },
  { id: "umpc_pc", label: "UMPC · PC부품" },
];

export const SHOWCASE_CARDS: ShowcaseCardItem[] = [
  {
    id: "macbook-air-m1-pro-m4",
    tab: "mac_laptop",
    categoryTag: "Mac",
    title: "MacBook Air M1 vs MacBook Pro 14 M4",
    previewBadge: "멀티 1.8× · 밝기 +588 nits",
    inputA: "Apple MacBook Air 13 (M1, 2020)",
    inputB: "Apple MacBook Pro 14 (M4, 2024)",
  },
  {
    id: "macbook-air-m1-m4",
    tab: "mac_laptop",
    categoryTag: "Mac",
    title: "MacBook Air M1 vs M4",
    previewBadge: "멀티 1.8× · 무게 -50g",
    inputA: "Apple MacBook Air 13 (M1, 2020)",
    inputB: "Apple MacBook Air 13 (M4, 2025)",
  },
  {
    id: "iphone-13pro-16pro",
    tab: "phone_tablet",
    categoryTag: "스마트폰",
    title: "iPhone 13 Pro vs 16 Pro",
    previewBadge: "멀티 1.6× · 120Hz",
    inputA: "Apple iPhone 13 Pro",
    inputB: "Apple iPhone 16 Pro",
  },
  {
    id: "xiaoxin-2023-2025",
    tab: "phone_tablet",
    categoryTag: "태블릿",
    title: "샤오신패드 프로 2023 vs 2025",
    previewBadge: "성능 1.6× · 45W 충전",
    inputA: "Lenovo Xiaoxin Pad Pro 12.7 2023",
    inputB: "Lenovo Xiaoxin Pad Pro 12.7 2025",
    regionSku: "cn_import",
  },
  {
    id: "rog-ally-x-steam-deck",
    tab: "umpc_pc",
    categoryTag: "UMPC",
    title: "ASUS ROG Ally X vs Steam Deck OLED",
    previewBadge: "그래픽 1.8× · 80Wh vs OLED",
    inputA: "ASUS ROG Ally X",
    inputB: "Valve Steam Deck OLED",
  },
  {
    id: "rtx-4070s-5070",
    tab: "umpc_pc",
    categoryTag: "GPU",
    title: "RTX 4070 Super vs RTX 5070",
    previewBadge: "12GB GDDR7 · 대역폭 1.3×",
    inputA: "NVIDIA GeForce RTX 4070 Super",
    inputB: "NVIDIA GeForce RTX 5070",
  },
];
