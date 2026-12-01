import { extractIdentityConstraints, isCandidateCompatibleWithQuery } from "./entityGate";
import type { GenerationOption } from "./types";

export interface AliasResolution {
  canonicalName: string;
  matchedAlias: boolean;
  familyKey?: string;
  generations?: GenerationOption[];
  siliconHint?: string;
  wikiQuery?: string;
  geekbenchQuery?: string;
}

const GENERATION_FAMILIES: Record<string, GenerationOption[]> = {
  macbook_air_13: [
    { label: "M1 (2020)", query: "Apple MacBook Air 13 (M1, 2020)" },
    { label: "M2 (2022)", query: "Apple MacBook Air 13 (M2, 2022)" },
    { label: "M3 (2024)", query: "Apple MacBook Air 13 (M3, 2024)" },
    { label: "M4 (2025)", query: "Apple MacBook Air 13 (M4, 2025)" },
  ],
  macbook_pro_m4: [
    { label: "14형 · M4", query: "Apple MacBook Pro 14 (M4, 2024)" },
    { label: "14형 · M4 Pro", query: "Apple MacBook Pro 14 (M4 Pro, 2024)" },
    { label: "16형 · M4 Pro", query: "Apple MacBook Pro 16 (M4 Pro, 2024)" },
    { label: "16형 · M4 Max", query: "Apple MacBook Pro 16 (M4 Max, 2024)" },
  ],
  mac_mini: [
    { label: "M4 (2024)", query: "Apple Mac mini (M4, 2024)" },
    { label: "M4 Pro (2024)", query: "Apple Mac mini (M4 Pro, 2024)" },
    { label: "M2 (2023)", query: "Apple Mac mini (M2, 2023)" },
  ],
  ipad_pro_11: [
    { label: "Pro 11형 M4", query: "Apple iPad Pro 11 (M4, 2024)" },
    { label: "Pro 13형 M4", query: "Apple iPad Pro 13 (M4, 2024)" },
    { label: "Air M3 (2025)", query: "Apple iPad Air 11 (M3, 2025)" },
    { label: "mini 7 (A17 Pro)", query: "Apple iPad mini (A17 Pro)" },
  ],
  xiaoxin_pad_12_7: [
    { label: "2023 (SD 870)", query: "Lenovo Xiaoxin Pad Pro 12.7 2023" },
    { label: "2025 (Dimensity 8300)", query: "Lenovo Xiaoxin Pad Pro 12.7 2025" },
  ],
  galaxy_tab_s: [
    { label: "Tab S9 (SD 8 Gen 2)", query: "Samsung Galaxy Tab S9" },
    { label: "Tab S10 Ultra (D9300+)", query: "Samsung Galaxy Tab S10 Ultra" },
  ],
  iphone_pro: [
    { label: "13 Pro (A15)", query: "Apple iPhone 13 Pro" },
    { label: "15 Pro (A17 Pro)", query: "Apple iPhone 15 Pro" },
    { label: "16 Pro (A18 Pro)", query: "Apple iPhone 16 Pro" },
    { label: "16 Pro Max", query: "Apple iPhone 16 Pro Max" },
  ],
  iphone_base: [
    { label: "16e (A18)", query: "Apple iPhone 16e" },
    { label: "16 (A18)", query: "Apple iPhone 16" },
    { label: "16 Pro", query: "Apple iPhone 16 Pro" },
  ],
  galaxy_s_ultra: [
    { label: "S24 Ultra", query: "Samsung Galaxy S24 Ultra" },
    { label: "S25", query: "Samsung Galaxy S25" },
    { label: "S25+", query: "Samsung Galaxy S25+" },
    { label: "S25 Edge", query: "Samsung Galaxy S25 Edge" },
    { label: "S25 Ultra", query: "Samsung Galaxy S25 Ultra" },
  ],
  sony_xm: [
    { label: "WH-1000XM5 (2022)", query: "Sony WH-1000XM5" },
    { label: "WH-1000XM6 (2025)", query: "Sony WH-1000XM6" },
  ],
  mpc_live: [
    { label: "MPC Live II (2020)", query: "Akai MPC Live II" },
    { label: "MPC Live III (2025)", query: "Akai MPC Live III" },
  ],
};

interface AliasRule {
  canonicalName: string;
  aliases: string[];
  familyKey?: string;
  siliconHint?: string;
  wikiQuery?: string;
  geekbenchQuery?: string;
}

const ALIAS_RULES: AliasRule[] = [
  // MacBook Air Family
  {
    canonicalName: "Apple MacBook Air 13 (M1, 2020)",
    familyKey: "macbook_air_13",
    siliconHint: "Apple M1",
    aliases: [
      "맥북에어 m1",
      "맥북 에어 m1",
      "m1 에어",
      "m1 맥북에어",
      "m1 맥북 에어",
      "맥에어 m1",
      "macbook air m1",
      "macbook air 13 m1",
      "macbook air 13 m1 2020",
      "apple macbook air m1",
      "apple macbook air 13 m1 2020",
    ],
  },
  {
    canonicalName: "Apple MacBook Air 13 (M2, 2022)",
    familyKey: "macbook_air_13",
    siliconHint: "Apple M2",
    aliases: [
      "맥북에어 m2",
      "맥북 에어 m2",
      "m2 에어",
      "m2 맥북에어",
      "맥에어 m2",
      "macbook air m2",
      "macbook air 13 m2",
      "macbook air 13 m2 2022",
      "apple macbook air 13 m2 2022",
    ],
  },
  {
    canonicalName: "Apple MacBook Air 13 (M3, 2024)",
    familyKey: "macbook_air_13",
    siliconHint: "Apple M3",
    aliases: [
      "맥북에어 m3",
      "맥북 에어 m3",
      "m3 에어",
      "m3 맥북에어",
      "맥에어 m3",
      "macbook air m3",
      "macbook air 13 m3",
      "macbook air 13 m3 2024",
      "apple macbook air 13 m3 2024",
    ],
  },
  {
    canonicalName: "Apple MacBook Air 13 (M4, 2025)",
    familyKey: "macbook_air_13",
    siliconHint: "Apple M4",
    aliases: [
      "맥북에어 m4",
      "맥북 에어 m4",
      "m4 에어",
      "m4 맥북에어",
      "맥에어 m4",
      "macbook air m4",
      "macbook air 13 m4",
      "macbook air 13 m4 2025",
      "apple macbook air 13 m4 2025",
      // Family-only fallback -> representative latest generation + generation chips
      "맥북에어",
      "맥북 에어",
      "맥에어",
      "macbook air",
    ],
  },
  // MacBook Pro & Mac mini & Mac Studio
  {
    canonicalName: "Apple MacBook Pro 14 (M4, 2024)",
    familyKey: "macbook_pro_m4",
    siliconHint: "Apple M4",
    aliases: [
      "맥북프로 14 m4",
      "맥북 프로 14 m4",
      "맥북프로 m4",
      "맥북 프로 m4",
      "m4 맥북프로",
      "m4 맥북 프로",
      "맥북프로",
      "맥북 프로",
      "macbook pro 14 m4",
      "macbook pro m4",
      "macbook pro",
      "apple macbook pro 14 m4 2024",
    ],
  },
  {
    canonicalName: "Apple MacBook Pro 14 (M4 Pro, 2024)",
    familyKey: "macbook_pro_m4",
    siliconHint: "Apple M4 Pro",
    aliases: [
      "맥북 프로 14 m4 pro",
      "맥북프로 14 m4 pro",
      "맥북프로 m4 pro",
      "맥북 프로 m4 pro",
      "맥북프로 m4 프로",
      "맥북 프로 m4 프로",
      "macbook pro 14 m4 pro",
      "macbook pro m4 pro",
      "apple macbook pro 14 m4 pro 2024",
    ],
  },
  {
    canonicalName: "Apple MacBook Pro 16 (M4 Pro, 2024)",
    familyKey: "macbook_pro_m4",
    siliconHint: "Apple M4 Pro",
    aliases: [
      "맥북 프로 16 m4 pro",
      "맥북프로 16 m4 pro",
      "맥북프로 16 m4 프로",
      "macbook pro 16 m4 pro",
      "apple macbook pro 16 m4 pro 2024",
    ],
  },
  {
    canonicalName: "Apple MacBook Pro 16 (M4 Max, 2024)",
    familyKey: "macbook_pro_m4",
    siliconHint: "Apple M4 Max",
    aliases: [
      "맥북 프로 16 m4 max",
      "맥북프로 16 m4 max",
      "맥북프로 m4 max",
      "맥북 프로 m4 max",
      "맥북프로 m4 맥스",
      "macbook pro 16 m4 max",
      "macbook pro m4 max",
      "apple macbook pro 16 m4 max 2024",
    ],
  },
  {
    canonicalName: "Apple Mac mini (M4, 2024)",
    familyKey: "mac_mini",
    siliconHint: "Apple M4",
    aliases: [
      "맥미니 m4",
      "맥 미니 m4",
      "m4 맥미니",
      "mac mini m4",
      "apple mac mini m4",
      "apple mac mini m4 2024",
    ],
  },
  {
    canonicalName: "Apple Mac mini (M4 Pro, 2024)",
    familyKey: "mac_mini",
    siliconHint: "Apple M4 Pro",
    aliases: [
      "맥미니 m4 pro",
      "맥미니 m4 프로",
      "맥 미니 m4 pro",
      "맥 미니 m4 프로",
      "mac mini m4 pro",
      "apple mac mini m4 pro",
      "apple mac mini m4 pro 2024",
    ],
  },
  {
    canonicalName: "Apple Mac mini (M2, 2023)",
    familyKey: "mac_mini",
    siliconHint: "Apple M2",
    aliases: [
      "맥미니 m2",
      "맥 미니 m2",
      "m2 맥미니",
      "mac mini m2",
      "apple mac mini m2",
      "apple mac mini m2 2023",
    ],
  },
  {
    canonicalName: "Apple Mac Studio (M4 Max)",
    siliconHint: "Apple M4 Max",
    aliases: [
      "맥스튜디오 m4 max",
      "맥 스튜디오 m4 max",
      "mac studio m4 max",
      "apple mac studio m4 max",
    ],
  },
  // iPad Family
  {
    canonicalName: "Apple iPad Pro 11 (M4, 2024)",
    familyKey: "ipad_pro_11",
    siliconHint: "Apple M4",
    aliases: [
      "아이패드 프로 m4 11",
      "아이패드 프로 11 m4",
      "아이패드프로 m4",
      "아이패드 프로 m4",
      "ipad pro m4 11",
      "ipad pro 11 m4",
      "ipad pro m4",
      "아이패드 프로",
      "아이패드프로",
      "ipad pro",
    ],
  },
  {
    canonicalName: "Apple iPad Pro 13 (M4, 2024)",
    familyKey: "ipad_pro_11",
    siliconHint: "Apple M4",
    aliases: [
      "아이패드 프로 13 m4",
      "아이패드 프로 m4 13",
      "아이패드프로 13 m4",
      "ipad pro 13 m4",
      "ipad pro m4 13",
      "apple ipad pro 13 m4 2024",
    ],
  },
  {
    canonicalName: "Apple iPad Air 11 (M3, 2025)",
    familyKey: "ipad_pro_11",
    siliconHint: "Apple M3",
    aliases: [
      "아이패드 에어 m3",
      "아이패드에어 m3",
      "아이패드 에어 7세대",
      "아이패드 에어",
      "아이패드에어",
      "ipad air",
      "ipad air m3",
      "ipad air 11 m3",
      "ipad air m3 13",
    ],
  },
  {
    canonicalName: "Apple iPad Air 11 (M2, 2024)",
    familyKey: "ipad_pro_11",
    siliconHint: "Apple M2",
    aliases: [
      "아이패드 에어 m2",
      "아이패드에어 m2",
      "아이패드 에어 6세대",
      "ipad air m2",
      "ipad air 11 m2",
      "ipad air m2 13",
    ],
  },
  // Non-seed alias-mapped devices (go through Layer 2 Open-World + Silicon DB + Geekbench/Wiki)
  {
    canonicalName: "Apple iPad mini (A17 Pro)",
    familyKey: "ipad_pro_11",
    siliconHint: "Apple A17 Pro",
    wikiQuery: "iPad Mini (7th generation)",
    geekbenchQuery: "iPad mini A17 Pro",
    aliases: [
      "아이패드 미니 7",
      "아이패드미니 7",
      "아이패드 미니 7세대",
      "아이패드 미니 a17 pro",
      "ipad mini 7",
      "ipad mini 7th generation",
      "ipad mini a17 pro",
      "apple ipad mini a17 pro",
    ],
  },
  {
    canonicalName: "Samsung Galaxy Book5 Pro 14",
    siliconHint: "Intel Core Ultra 7 258V",
    aliases: [
      "갤럭시북5 프로",
      "갤럭시 북5 프로",
      "갤북5 프로",
      "galaxy book5 pro",
      "galaxy book 5 pro",
      "samsung galaxy book5 pro",
    ],
  },
  {
    canonicalName: "Samsung Galaxy Book4 Pro",
    siliconHint: "Intel Core Ultra 7 155H",
    wikiQuery: "Samsung Galaxy Book4 Pro",
    geekbenchQuery: "Galaxy Book4 Pro",
    aliases: [
      "갤럭시북4 프로",
      "갤럭시 북4 프로",
      "갤북4 프로",
      "galaxy book4 pro",
      "galaxy book 4 pro",
      "samsung galaxy book4 pro",
    ],
  },
  {
    canonicalName: "LG gram Pro 16 (2025)",
    siliconHint: "Intel Core Ultra 7 258V",
    aliases: ["그램 프로", "lg 그램 프로", "그램 프로 16", "lg gram pro", "lg gram pro 16", "gram pro"],
  },
  {
    canonicalName: "Ricoh GR IIIx",
    wikiQuery: "Ricoh GR digital cameras",
    aliases: ["리코 gr3x", "리코 gr iiix", "gr3x", "gr iiix", "ricoh gr3x", "ricoh gr iiix"],
  },
  {
    canonicalName: "Sennheiser HD 600",
    wikiQuery: "Sennheiser HD 600",
    aliases: ["젠하이저 hd600", "젠하이저 hd 600", "hd600", "hd 600", "sennheiser hd600", "sennheiser hd 600"],
  },
  // Tablets (Android / China domestic)
  {
    canonicalName: "Lenovo Xiaoxin Pad Pro 12.7 2025",
    familyKey: "xiaoxin_pad_12_7",
    siliconHint: "MediaTek Dimensity 8300",
    aliases: [
      "샤오신패드 프로 12.7 2025",
      "샤오신패드 프로 2025",
      "샤오신패드 프로",
      "샤오신패드 2025",
      "샤오신패드",
      "xiaoxin pad pro 12.7 2025",
      "xiaoxin pad pro 2025",
      "xiaoxin pad pro",
      "tb375fc",
    ],
  },
  {
    canonicalName: "Lenovo Xiaoxin Pad Pro 12.7 2023",
    familyKey: "xiaoxin_pad_12_7",
    siliconHint: "Qualcomm Snapdragon 870",
    aliases: [
      "샤오신패드 프로 12.7 2023",
      "샤오신패드 프로 2023",
      "샤오신패드 2023",
      "xiaoxin pad pro 12.7 2023",
      "xiaoxin pad pro 2023",
      "tb371fc",
    ],
  },
  {
    canonicalName: "Lenovo Legion Y700 3rd Gen (2025)",
    siliconHint: "Qualcomm Snapdragon 8 Gen 3",
    aliases: [
      "리전 y700 3세대",
      "레노버 y700 3세대",
      "y700 3세대",
      "y700 2025",
      "legion y700 3rd gen",
      "legion y700 2025",
      "legion tab gen 3",
    ],
  },
  {
    canonicalName: "Samsung Galaxy Tab S9",
    familyKey: "galaxy_tab_s",
    siliconHint: "Qualcomm Snapdragon 8 Gen 2",
    aliases: ["갤럭시탭 s9", "갤럭시 탭 s9", "갤탭 s9", "galaxy tab s9", "tab s9"],
  },
  {
    canonicalName: "Samsung Galaxy Tab S10 Ultra",
    familyKey: "galaxy_tab_s",
    siliconHint: "MediaTek Dimensity 9300+",
    aliases: [
      "갤럭시탭 s10 울트라",
      "갤럭시 탭 s10 울트라",
      "갤탭 s10 울트라",
      "갤럭시탭 s10",
      "갤럭시 탭 s10",
      "갤탭 s10",
      "galaxy tab s10 ultra",
      "galaxy tab s10",
      "tab s10 ultra",
      "tab s10",
      "갤럭시탭",
    ],
  },
  // Smartphones
  {
    canonicalName: "Apple iPhone 13 Pro",
    familyKey: "iphone_pro",
    siliconHint: "Apple A15 Bionic",
    aliases: ["아이폰 13 프로", "아이폰 13프로", "아이폰13 프로", "아이폰13프로", "iphone 13 pro"],
  },
  {
    canonicalName: "Apple iPhone 15 Pro",
    familyKey: "iphone_pro",
    siliconHint: "Apple A17 Pro",
    aliases: ["아이폰 15 프로", "아이폰 15프로", "아이폰15 프로", "아이폰15프로", "iphone 15 pro"],
  },
  {
    canonicalName: "Apple iPhone 16",
    familyKey: "iphone_base",
    siliconHint: "Apple A18",
    aliases: ["아이폰 16", "아이폰16", "iphone 16"],
  },
  {
    canonicalName: "Apple iPhone 16e",
    familyKey: "iphone_base",
    siliconHint: "Apple A18",
    aliases: ["아이폰 16e", "아이폰16e", "iphone 16e", "iphone se 4"],
  },
  {
    canonicalName: "Apple iPhone 16 Pro",
    familyKey: "iphone_pro",
    siliconHint: "Apple A18 Pro",
    aliases: ["아이폰 16 프로", "아이폰 16프로", "아이폰16 프로", "아이폰16프로", "iphone 16 pro", "아이폰 프로"],
  },
  {
    canonicalName: "Apple iPhone 16 Pro Max",
    familyKey: "iphone_pro",
    siliconHint: "Apple A18 Pro",
    aliases: ["아이폰 16 프로 맥스", "아이폰 16프로맥스", "아이폰16 프로맥스", "16 프맥", "iphone 16 pro max"],
  },
  {
    canonicalName: "Samsung Galaxy S24 Ultra",
    familyKey: "galaxy_s_ultra",
    siliconHint: "Qualcomm Snapdragon 8 Gen 3",
    aliases: ["갤럭시 s24 울트라", "갤럭시s24 울트라", "s24 울트라", "galaxy s24 ultra", "s24 ultra"],
  },
  {
    canonicalName: "Samsung Galaxy S25",
    familyKey: "galaxy_s_ultra",
    siliconHint: "Qualcomm Snapdragon 8 Elite",
    aliases: ["갤럭시 s25", "갤럭시s25", "s25", "galaxy s25"],
  },
  {
    canonicalName: "Samsung Galaxy S25+",
    familyKey: "galaxy_s_ultra",
    siliconHint: "Qualcomm Snapdragon 8 Elite",
    aliases: [
      "갤럭시 s25+",
      "갤럭시 s25 플러스",
      "갤럭시s25 플러스",
      "s25+",
      "s25 플러스",
      "galaxy s25+",
      "galaxy s25 plus",
    ],
  },
  {
    canonicalName: "Samsung Galaxy S25 Edge",
    familyKey: "galaxy_s_ultra",
    siliconHint: "Qualcomm Snapdragon 8 Elite",
    aliases: ["갤럭시 s25 엣지", "갤럭시s25 엣지", "s25 엣지", "s25 edge", "galaxy s25 edge"],
  },
  {
    canonicalName: "Samsung Galaxy S25 Ultra",
    familyKey: "galaxy_s_ultra",
    siliconHint: "Qualcomm Snapdragon 8 Elite",
    aliases: ["갤럭시 s25 울트라", "갤럭시s25 울트라", "s25 울트라", "galaxy s25 ultra", "s25 ultra"],
  },
  // Audio
  {
    canonicalName: "Sony WH-1000XM5",
    familyKey: "sony_xm",
    aliases: ["xm5", "wh-1000xm5", "wh1000xm5", "소니 xm5", "소니 wh-1000xm5"],
  },
  {
    canonicalName: "Sony WH-1000XM6",
    familyKey: "sony_xm",
    aliases: ["xm6", "wh-1000xm6", "wh1000xm6", "소니 xm6", "소니 wh-1000xm6"],
  },
  {
    canonicalName: "Sony WF-1000XM5",
    aliases: ["wf-1000xm5", "wf1000xm5", "소니 wf-1000xm5", "소니 버즈 xm5"],
  },
  {
    canonicalName: "Bose QuietComfort Ultra Headphones",
    aliases: ["보스 qc 울트라", "보스 qc ultra", "bose qc ultra", "qc ultra", "quietcomfort ultra"],
  },
  {
    canonicalName: "Apple AirPods Pro 2 (USB-C)",
    aliases: ["에어팟 프로 2", "에어팟프로 2", "에어팟 프로2", "airpods pro 2", "airpods pro 2 usb-c"],
  },
  // Instruments / Samplers
  {
    canonicalName: "Akai MPC Live II",
    familyKey: "mpc_live",
    aliases: ["mpc live 2", "mpc live ii", "akai mpc live 2", "mpc 라이브 2"],
  },
  {
    canonicalName: "Akai MPC Live III",
    familyKey: "mpc_live",
    aliases: ["mpc live 3", "mpc live iii", "akai mpc live 3", "mpc 라이브 3"],
  },
  {
    canonicalName: "Roland SP-404MKII",
    aliases: ["sp-404mk2", "sp404mk2", "sp-404mkii", "sp404mkii", "sp 404 mk2", "롤랜드 sp404"],
  },
  {
    canonicalName: "Teenage Engineering OP-XY",
    aliases: ["op-xy", "op xy", "opxy", "teenage engineering op-xy", "틴에이지 엔지니어링 op-xy"],
  },
  // Cameras
  {
    canonicalName: "DJI Osmo Pocket 3",
    aliases: ["오스모 포켓 3", "오즈모 포켓 3", "오스모포켓3", "osmo pocket 3", "dji osmo pocket 3", "포켓3"],
  },
  {
    canonicalName: "Sony a7C II",
    aliases: ["소니 a7c2", "a7c2", "a7c ii", "a7cm2", "sony a7c2", "sony a7c ii", "소니 a7c ii"],
  },
  {
    canonicalName: "Fujifilm X100VI",
    aliases: ["후지 x100vi", "후지필름 x100vi", "x100vi", "x1006", "fujifilm x100vi"],
  },
  {
    canonicalName: "Contax T2",
    aliases: ["콘탁스 t2", "콘탁스t2", "contax t2"],
  },
  // UMPC
  {
    canonicalName: "Valve Steam Deck OLED",
    siliconHint: "AMD Custom APU 6nm (Sephiroth)",
    aliases: ["스팀덱 oled", "스팀덱 올레드", "스팀덱", "steam deck oled", "steam deck", "valve steam deck oled"],
  },
  {
    canonicalName: "ASUS ROG Ally X",
    siliconHint: "AMD Ryzen Z1 Extreme",
    aliases: ["rog ally x", "로그 앨라이 x", "로그앨라이 x", "로갈리 x", "로갈리x", "asus rog ally x", "ally x"],
  },
  {
    canonicalName: "ASUS ROG Ally",
    siliconHint: "AMD Ryzen Z1 Extreme",
    aliases: ["rog ally", "로그 앨라이", "로그앨라이", "로갈리", "로갈리 1세대", "asus rog ally"],
  },
  {
    canonicalName: "Lenovo Legion Go",
    siliconHint: "AMD Ryzen Z1 Extreme",
    aliases: ["legion go", "lenovo legion go", "리전 고", "리전고", "레노버 리전 고"],
  },
  {
    canonicalName: "Lenovo Legion Go S",
    siliconHint: "AMD Ryzen Z2 Go",
    aliases: ["legion go s", "lenovo legion go s", "리전 고 s", "리전고 s", "레노버 리전 고 s"],
  },
  {
    canonicalName: "MSI Claw 8 AI+",
    siliconHint: "Intel Core Ultra 7 258V",
    aliases: ["msi claw 8 ai+", "msi claw 8", "claw 8 ai+", "claw 8", "클로 8", "msi 클로 8", "클로 8 ai+"],
  },
  {
    canonicalName: "GPD WIN Mini HX 370",
    siliconHint: "AMD Ryzen AI 9 HX 370",
    aliases: [
      "gpd win mini hx 370",
      "gpd win mini 2025",
      "gpd win mini",
      "gpd 윈미니",
      "gpd 윈 미니",
      "윈미니 hx 370",
      "윈미니 2025",
      "윈미니",
    ],
  },
  {
    canonicalName: "Nintendo Switch 2",
    aliases: ["닌텐도 스위치 2", "스위치 2", "스위치2", "nintendo switch 2", "switch 2"],
  },
];

function normAlias(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[(),]/g, " ")
    .replace(/[\s\-_+·]+/g, " ")
    .trim();
}

const EXACT_ALIAS_MAP = new Map<string, AliasRule>();
for (const rule of ALIAS_RULES) {
  EXACT_ALIAS_MAP.set(normAlias(rule.canonicalName), rule);
  for (const a of rule.aliases) {
    EXACT_ALIAS_MAP.set(normAlias(a), rule);
  }
}

export function resolveDeviceAlias(rawQuery: string): AliasResolution {
  const cleaned = rawQuery.trim();
  const constraints = extractIdentityConstraints(cleaned);

  // Never resolve a physically contradictory query (e.g., "맥북프로 라이젠") to a real device alias
  if (constraints.hasBrandContradiction) {
    return {
      canonicalName: cleaned,
      matchedAlias: false,
    };
  }

  const normalized = normAlias(cleaned);
  const direct = EXACT_ALIAS_MAP.get(normalized);
  if (direct && isCandidateCompatibleWithQuery(constraints, direct.canonicalName, direct.siliconHint ?? "")) {
    return {
      canonicalName: direct.canonicalName,
      matchedAlias: true,
      familyKey: direct.familyKey,
      generations: direct.familyKey ? GENERATION_FAMILIES[direct.familyKey] : undefined,
      siliconHint: direct.siliconHint,
      wikiQuery: direct.wikiQuery,
      geekbenchQuery: direct.geekbenchQuery,
    };
  }

  // Handle "7500F + 4070 Ti" or "Ryzen 7 7500F + 4070 Ti" custom PC normalization
  if (/7500f/i.test(normalized) && /4070\s*ti/i.test(normalized)) {
    const comboCanonical = "AMD Ryzen 5 7500F + NVIDIA GeForce RTX 4070 Ti 조립 PC";
    if (isCandidateCompatibleWithQuery(constraints, comboCanonical)) {
      return {
        canonicalName: comboCanonical,
        matchedAlias: true,
        siliconHint: "AMD Ryzen 5 7500F NVIDIA GeForce RTX 4070 Ti",
      };
    }
  }

  // Compact spacing match (e.g. "맥북에어m1" or "아이폰16프로" without space)
  const compact = normalized.replace(/\s+/g, "");
  for (const [k, rule] of EXACT_ALIAS_MAP.entries()) {
    if (
      k.replace(/\s+/g, "") === compact &&
      isCandidateCompatibleWithQuery(constraints, rule.canonicalName, rule.siliconHint ?? "")
    ) {
      return {
        canonicalName: rule.canonicalName,
        matchedAlias: true,
        familyKey: rule.familyKey,
        generations: rule.familyKey ? GENERATION_FAMILIES[rule.familyKey] : undefined,
        siliconHint: rule.siliconHint,
        wikiQuery: rule.wikiQuery,
        geekbenchQuery: rule.geekbenchQuery,
      };
    }
  }

  return {
    canonicalName: cleaned,
    matchedAlias: false,
  };
}

export function getGenerationsForDevice(canonicalName: string): GenerationOption[] | undefined {
  const rule = EXACT_ALIAS_MAP.get(normAlias(canonicalName));
  if (!rule?.familyKey) return undefined;
  return GENERATION_FAMILIES[rule.familyKey];
}
