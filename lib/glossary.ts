export interface GlossaryEntry {
  id: string;
  term: string;
  patterns: string[];
  definition: string;
}

/**
 * 36 beginner-friendly plain Korean explanations for hardware & benchmark terms.
 * Shown as hover / tap glass tooltips via TermTooltip.tsx.
 */
export const GLOSSARY_ENTRIES: GlossaryEntry[] = [
  {
    id: "cinebench",
    term: "Cinebench",
    patterns: ["Cinebench R23", "Cinebench 2024", "Cinebench", "시네벤치"],
    definition: "영상 렌더링처럼 CPU를 끝까지 쓰는 무거운 작업 속도를 측정하는 대표 성능 테스트입니다.",
  },
  {
    id: "geekbench",
    term: "Geekbench",
    patterns: ["Geekbench 6", "Geekbench", "긱벤치"],
    definition: "웹 서핑·문서·앱 실행 등 일상적인 CPU 및 그래픽 처리 속도를 비교하는 표준 점수입니다.",
  },
  {
    id: "3dmark",
    term: "3DMark",
    patterns: ["3DMark Time Spy", "3DMark Wild Life Extreme", "3DMark", "Time Spy", "Wild Life Extreme"],
    definition: "3D 게임과 그래픽 작업에서 화면이 얼마나 매끄럽게 돌아가는지 측정하는 테스트입니다.",
  },
  {
    id: "nits",
    term: "nits (니트)",
    patterns: ["nits", "니트"],
    definition: "화면의 밝기 단위입니다. 400니트는 실내에 적당하고, 500니트 이상이면 맑은 날 창가나 야외에서도 선명합니다.",
  },
  {
    id: "pwm",
    term: "PWM 깜빡임",
    patterns: ["PWM 프리", "PWM", "DC 디밍", "플리커"],
    definition: "화면을 어둡게 할 때 눈에 보이지 않게 깜빡이는 방식입니다. PWM 프리(DC 디밍)는 장시간 봐도 눈이 덜 피곤합니다.",
  },
  {
    id: "delta_e",
    term: "ΔE (색정확도)",
    patterns: ["ColorChecker ΔE", "색정확도", "ΔE"],
    definition: "화면 색상이 실제 원본 색과 얼마나 가까운지 나타냅니다. 숫자가 2 이하로 낮을수록 색이 정확합니다.",
  },
  {
    id: "widevine",
    term: "Widevine L1",
    patterns: ["Widevine L1", "Widevine L3", "Widevine"],
    definition: "넷플릭스·쿠팡플레이 같은 OTT를 고화질(FHD 이상)로 볼 수 있는 보안 인증입니다. L3로 낮아지면 저화질로 제한됩니다.",
  },
  {
    id: "stability",
    term: "발열 유지율",
    patterns: ["20분 연속 부하 유지율", "발열 유지율", "연속 부하 유지율", "쓰로틀링"],
    definition: "게임이나 영상 편집을 오래 해도 열 때문에 속도가 느려지지 않고 처음 성능을 얼마나 유지하는지 보여줍니다.",
  },
  {
    id: "unified_mem",
    term: "통합 메모리",
    patterns: ["통합 메모리"],
    definition: "CPU와 그래픽이 메모리를 함께 나눠 쓰는 애플 실리콘 구조로, 영상·AI 작업 시 데이터 이동이 빠릅니다.",
  },
  {
    id: "anc",
    term: "ANC (노이즈 캔슬링)",
    patterns: ["ANC", "노이즈 캔슬링", "액티브 노이즈 캔슬링"],
    definition: "지하철·비행기 같은 주변 소음을 반대 파동으로 줄여 음악과 목소리에 집중하게 해주는 기능입니다.",
  },
  {
    id: "tdp",
    term: "TDP (소비 전력)",
    patterns: ["TDP", "벽전력", "풀로드 전력"],
    definition: "부품이 최대 성능을 낼 때 쓰는 전력과 발열의 기준입니다. 높을수록 전기요금과 쿨링 부담이 커집니다.",
  },
  {
    id: "vram",
    term: "VRAM (그래픽 메모리)",
    patterns: ["VRAM"],
    definition: "고해상도 게임 텍스처나 AI 모델을 담아두는 그래픽카드 전용 메모리입니다. 12~16GB 이상이면 QHD·4K 게임에 여유롭습니다.",
  },
  {
    id: "bandwidth",
    term: "메모리 대역폭",
    patterns: ["메모리 대역폭", "GB/s"],
    definition: "메모리가 1초에 주고받는 데이터 통로 넓이입니다. 높을수록 대용량 영상 편집과 AI 연산이 빠릅니다.",
  },
  {
    id: "refresh_hz",
    term: "주사율 (Hz)",
    patterns: ["ProMotion", "주사율", "144Hz", "120Hz", "60Hz"],
    definition: "화면이 1초에 몇 번 바뀌는지 뜻합니다. 120Hz 이상이면 스크롤과 펜 필기가 훨씬 부드럽게 느껴집니다.",
  },
  {
    id: "single_core",
    term: "싱글코어",
    patterns: ["싱글코어"],
    definition: "코어 1개의 처리 속도입니다. 앱을 켜고 웹 페이지를 넘기는 일상적인 빠릿함에 가장 큰 영향을 줍니다.",
  },
  {
    id: "multi_core",
    term: "멀티코어",
    patterns: ["멀티코어"],
    definition: "여러 코어가 동시에 일하는 힘입니다. 영상 인코딩, 대용량 압축, 코드 빌드처럼 무거운 작업 시간을 줄여줍니다.",
  },
  {
    id: "oled",
    term: "OLED",
    patterns: ["Tandem OLED", "AMOLED", "OLED"],
    definition: "화소 하나하나가 스스로 빛을 내어 검은색이 완벽하게 깊고 명암비가 뛰어난 디스플레이입니다.",
  },
  {
    id: "ips_lcd",
    term: "IPS LCD",
    patterns: ["Liquid Retina", "IPS LCD", "IPS"],
    definition: "시야각이 넓고 번인(화면 잔상) 걱정이 적어 문서 작업·공부용으로 오래 쓰기 좋은 화면 방식입니다.",
  },
  {
    id: "mini_led",
    term: "Mini-LED",
    patterns: ["Mini-LED"],
    definition: "수천 개의 아주 작은 조명으로 밝기를 섬세하게 조절해 HDR 영상이 매우 밝고 선명한 디스플레이입니다.",
  },
  {
    id: "fanless",
    term: "팬리스 (무소음)",
    patterns: ["팬리스", "0 dBA", "dBA"],
    definition: "냉각 팬이 없어 도서관이나 조용한 방에서도 기계 소음이 전혀 나지 않는 설계입니다.",
  },
  {
    id: "ram",
    term: "RAM (메모리)",
    patterns: ["LPDDR5X", "LPDDR5", "RAM"],
    definition: "여러 앱과 브라우저 탭을 동시에 열어둘 수 있는 작업 책상 크기입니다. 16GB 이상이면 오래 쾌적하게 씁니다.",
  },
  {
    id: "ssd_nand",
    term: "듀얼/싱글 NAND",
    patterns: ["싱글 NAND", "듀얼 NAND", "UFS 4.0", "UFS 3.1"],
    definition: "저장공간 칩의 구성 및 속도 규격입니다. 듀얼 NAND와 UFS 4.0은 대용량 파일 복사와 앱 로딩이 더 빠릅니다.",
  },
  {
    id: "soc_ap",
    term: "SoC / AP (칩셋)",
    patterns: ["SoC", "칩셋"],
    definition: "기기의 두뇌 역할을 하는 핵심 칩으로, CPU·그래픽·AI 연산 기능이 하나로 통합되어 있습니다.",
  },
  {
    id: "thunderbolt",
    term: "Thunderbolt / USB 4",
    patterns: ["Thunderbolt", "USB-PD", "MagSafe"],
    definition: "고속 데이터 전송, 고해상도 외부 모니터 연결, 빠른 충전을 케이블 하나로 처리하는 규격입니다.",
  },
  {
    id: "rom_cn",
    term: "순정롬 · 반글화",
    patterns: ["글로벌롬", "순정롬", "반글화"],
    definition: "중국 내수 기기의 원래 소프트웨어(순정롬)를 유지한 채 한글만 적용하는 방식이 업데이트와 화질 유지에 안전합니다.",
  },
  {
    id: "impedance",
    term: "임피던스 (Ω)",
    patterns: ["임피던스"],
    definition: "헤드폰의 전기 저항값입니다. 32Ω 이하는 스마트폰에 바로 꽂아도 소리가 크고, 250~300Ω은 전용 앰프가 좋습니다.",
  },
  {
    id: "driver_mm",
    term: "드라이버 구경",
    patterns: ["드라이버"],
    definition: "이어폰·헤드폰 안에서 실제로 소리를 울리는 작은 스피커의 지름입니다.",
  },
  {
    id: "ldac",
    term: "LDAC (고음질 블루투스)",
    patterns: ["LDAC", "aptX"],
    definition: "일반 블루투스보다 최대 3배 많은 음악 데이터를 보내 원음에 가까운 소리를 들려주는 무선 코덱입니다.",
  },
  {
    id: "sensor_size",
    term: "이미지 센서",
    patterns: ["풀프레임", "APS-C", "센서 면적"],
    definition: "카메라에서 빛을 받아들이는 판 크기입니다. 센서가 클수록 어두운 밤 사진이 깨끗하고 배경 흐림이 자연스럽습니다.",
  },
  {
    id: "aperture",
    term: "조리개 (f값)",
    patterns: ["조리개"],
    definition: "렌즈가 빛을 받아들이는 구멍 크기입니다. f/1.4처럼 숫자가 낮을수록 어두운 곳에서 밝게 찍히고 배경이 잘 흐려집니다.",
  },
  {
    id: "cipa",
    term: "CIPA 촬영 매수",
    patterns: ["CIPA"],
    definition: "카메라 배터리 1회 완충으로 찍을 수 있는 국제 표준 매수이며, 실제 연사 촬영 시에는 보통 이보다 더 많이 찍힙니다.",
  },
  {
    id: "standalone",
    term: "스탠드얼론",
    patterns: ["스탠드얼론", "MPCe"],
    definition: "컴퓨터에 연결하지 않고 악기 본체 하나만으로 녹음·샘플링·곡 작업을 끝낼 수 있는 방식입니다.",
  },
  {
    id: "av1",
    term: "AV1 하드웨어 디코딩",
    patterns: ["AV1", "ProRes"],
    definition: "고화질 유튜브나 전문 영상을 칩셋이 직접 처리해 배터리를 아끼고 끊김 없이 재생·편집하는 기술입니다.",
  },
  {
    id: "dlss",
    term: "DLSS / 레이트레이싱",
    patterns: ["DLSS", "레이트레이싱"],
    definition: "AI로 게임 화면을 부드럽게 올려주거나(DLSS), 실제 빛 반사를 정교하게 표현하는 그래픽 기술입니다.",
  },
  {
    id: "dci_p3",
    term: "DCI-P3 광색역",
    patterns: ["DCI-P3", "sRGB"],
    definition: "디스플레이가 표현할 수 있는 색상 범위 기준입니다. DCI-P3는 영화·사진 작업에 쓰이는 넓고 풍부한 색 영역입니다.",
  },
  {
    id: "clamshell",
    term: "클램쉘 모드",
    patterns: ["클램쉘", "DisplayLink"],
    definition: "노트북 덮개를 닫은 상태에서 외부 모니터와 키보드를 연결해 데스크톱처럼 쓰는 방식입니다.",
  },
];

interface PatternBinding {
  pattern: string;
  regex: RegExp;
  entry: GlossaryEntry;
}

const SORTED_BINDINGS: PatternBinding[] = (() => {
  const list: Array<{ pattern: string; entry: GlossaryEntry }> = [];
  for (const entry of GLOSSARY_ENTRIES) {
    for (const p of entry.patterns) {
      list.push({ pattern: p, entry });
    }
  }
  // Longest pattern first so "Cinebench R23" matches before "Cinebench"
  list.sort((a, b) => b.pattern.length - a.pattern.length);
  return list.map(({ pattern, entry }) => {
    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const isAsciiWord = /^[A-Za-z0-9]+$/.test(pattern);
    const source = isAsciiWord ? `(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])` : escaped;
    return { pattern, regex: new RegExp(source, "i"), entry };
  });
})();

export function findGlossaryEntry(query: string): GlossaryEntry | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  for (const entry of GLOSSARY_ENTRIES) {
    if (entry.id === q || entry.term.toLowerCase() === q) return entry;
    if (entry.patterns.some((p) => p.toLowerCase() === q)) return entry;
  }
  for (const b of SORTED_BINDINGS) {
    if (b.regex.test(query)) return b.entry;
  }
  return null;
}

export interface GlossaryTextSegment {
  text: string;
  entry?: GlossaryEntry;
}

/**
 * Splits a plain string into text and matched glossary tokens (deduplicating same term per sentence
 * so tooltips stay calm and readable).
 */
export function tokenizeTextWithGlossary(text: string, maxTooltips = 4): GlossaryTextSegment[] {
  if (!text) return [];
  const matches: Array<{ start: number; end: number; matchedText: string; entry: GlossaryEntry }> = [];
  const usedIds = new Set<string>();

  for (const binding of SORTED_BINDINGS) {
    if (usedIds.size >= maxTooltips) break;
    if (usedIds.has(binding.entry.id)) continue;

    const m = binding.regex.exec(text);
    if (!m || m.index === undefined) continue;
    const start = m.index;
    const end = start + m[0].length;

    const overlaps = matches.some((ex) => !(end <= ex.start || start >= ex.end));
    if (overlaps) continue;

    matches.push({ start, end, matchedText: m[0], entry: binding.entry });
    usedIds.add(binding.entry.id);
  }

  if (matches.length === 0) {
    return [{ text }];
  }

  matches.sort((a, b) => a.start - b.start);

  const segments: GlossaryTextSegment[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.start > cursor) {
      segments.push({ text: text.slice(cursor, m.start) });
    }
    segments.push({ text: m.matchedText, entry: m.entry });
    cursor = m.end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) });
  }

  return segments;
}
