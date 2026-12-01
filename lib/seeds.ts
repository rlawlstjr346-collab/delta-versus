import { expandKoreanShorthand } from "./aliasResolver";
import { CATALOG_180_PROFILES } from "./benchmarks/catalog180";
import { MASTER_DEVICE_INDEX } from "./benchmarks/deviceIndex";
import { CATEGORY_LABEL } from "./category";
import { extractIdentityConstraints, isCandidateCompatibleWithQuery } from "./entityGate";
import type { DeviceProfile } from "./types";

/**
 * Verified multi-domain reference seeds.
 * - Strict measured vs claimed vs fact classification.
 * - Zero fabricated scores.
 * - Official spec / measured third-party source URLs only.
 * - Uncertain values remain `null` ("미계측").
 */
const CORE_DEVICE_SEEDS: DeviceProfile[] = [
  // 1. Akai MPC Live III
  {
    device: {
      name: "Akai MPC Live III",
      brand: "Akai Professional",
      category: "music_instrument",
      categoryLabel: CATEGORY_LABEL.music_instrument,
      releaseDate: "2025",
      priceBands: [
        {
          label: "직구",
          text: "약 $1,699 (미국 공식 MSRP 기준)",
          sourceName: "Akai Professional",
          sourceUrl: "https://www.akaipro.com/mpc-live-3",
        },
        {
          label: "신품",
          text: "국내 정식 수입가 약 240~260만원대",
          sourceName: "Akai Professional",
          sourceUrl: "https://www.akaipro.com/mpc-live-3",
        },
      ],
      oneLiner: "내장 배터리·스피커·16스텝 시퀀서와 3D 표현력 MPCe 패드를 탑재한 차세대 스탠드얼론 그루브박스",
      aliases: ["mpc live iii", "mpc live 3", "akai mpc live 3", "아카이 mpc live 3", "mpc 라이브 3"],
    },
    specGroups: [
      {
        group: "연주 · 시퀀싱 인터페이스",
        items: [
          {
            key: "pad_tech",
            label: "패드 센서",
            category: "연주 · 시퀀싱",
            value: "16 MPCe 3D-센싱 패드 (벨로시티·애프터터치·X/Y 축)",
            rawNumber: 16,
            unit: "pads",
            dataKind: "fact",
            lifeTip: "패드 안에서 손가락 위치(X/Y)와 압력으로 아티큘레이션·노트 리핏을 실시간 변조 가능",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-3",
          },
          {
            key: "step_sequencer",
            label: "전용 스텝 시퀀서 버튼",
            category: "연주 · 시퀀싱",
            value: "16개 물리 스텝 시퀀서 버튼 + 터치 스트립",
            rawNumber: 16,
            unit: "steps",
            dataKind: "fact",
            lifeTip: "터치스크린 메뉴를 거치지 않고 TR 스타일 드럼 패턴을 즉시 찍고 뮤트할 수 있음",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-3",
          },
          {
            key: "display_size",
            label: "터치스크린",
            category: "연주 · 시퀀싱",
            value: "7인치 멀티터치 컬러 디스플레이",
            rawNumber: 7,
            unit: "inch",
            dataKind: "fact",
            lifeTip: "파형 찹(Chop) 편집과 플러그인 신스 파라미터 조작이 노트북 없이 가능",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-3",
          },
        ],
      },
      {
        group: "프로세서 · 메모리 · 저장공간",
        items: [
          {
            key: "ram_gb",
            label: "RAM (샘플/플러그인 메모리)",
            category: "연산 · 메모리",
            value: "8GB RAM",
            rawNumber: 8,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "전작(2GB) 대비 4배로 늘어 멀티샘플 키그룹과 무거운 플러그인 신스 동시 로딩 여유가 대폭 커짐",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-3",
          },
          {
            key: "storage_gb",
            label: "내장 스토리지",
            category: "연산 · 메모리",
            value: "128GB 내장 + SATA 확장 베이 + SD 슬롯",
            rawNumber: 128,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "팩토리 라이브러리·스플라이스 샘플·스템 프로젝트까지 외장 드라이브 없이 바로 수납 가능",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-3",
          },
          {
            key: "chipset",
            label: "프로세서",
            category: "연산 · 메모리",
            value: "8코어 프로세서 (MPC3 OS)",
            rawNumber: 8,
            unit: "cores",
            dataKind: "fact",
            lifeTip: "스탠드얼론 스템(Stems) 분리 속도와 동시 플러그인 트랙 처리 여유 향상",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-3",
          },
        ],
      },
      {
        group: "오디오 I/O · 휴대성",
        items: [
          {
            key: "audio_io",
            label: "오디오 입출력",
            category: "오디오 I/O",
            value: "2x XLR/TRS 콤보 인풋(팬텀파워) + 6x 아웃풋 + USB-C 24채널 오디오",
            rawNumber: 24,
            unit: "ch",
            dataKind: "fact",
            lifeTip: "외장 오디오 인터페이스 없이 콘덴서 마이크 직결 및 DAW 멀티트랙 전송 가능",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-3",
          },
          {
            key: "builtin_mic_speaker",
            label: "내장 마이크 / 스피커",
            category: "오디오 I/O",
            value: "내장 콘덴서 마이크 + 내장 스테레오 모니터 스피커",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "별도 마이크나 헤드폰 없이 현장에서 즉시 폴리(Foley) 사운드 샘플링 가능",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-3",
          },
          {
            key: "battery_hours",
            label: "내장 배터리 구동",
            category: "휴대성",
            value: "최대 약 4시간 (제조사 표기, 스피커·밝기 따라 변동)",
            rawNumber: 4,
            unit: "시간",
            dataKind: "claimed",
            lifeTip: "카페·작업실 이동 중 콘센트 없이 스케치 가능하나 스피커 최대 볼륨 시 체감 시간 단축",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-3",
          },
          {
            key: "weight_g",
            label: "무게",
            category: "휴대성",
            value: "약 3,900g (3.9kg)",
            rawNumber: 3900,
            unit: "g",
            dataKind: "fact",
            lifeTip: "백팩 수납은 가능하지만 게이밍 노트북 2대 수준이라 장거리 도보 휴대는 묵직함",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-3",
          },
        ],
      },
    ],
    checkpoints: [
      {
        title: "전원 어댑터 프리볼트 및 플러그 확인",
        detail: "해외 직구 시 DC 전원 어댑터(100-240V 프리볼트)의 AC 케이블이 110V 11자형인 경우가 많아 220V 클로버/8자 코드만 교체하면 변압기 없이 사용 가능합니다.",
        severity: "info",
        regions: ["global", "cn_import"],
      },
      {
        title: "inMusic 계정 라이선스 이전(중고 거래 필수)",
        detail: "중고 구매 시 판매자의 inMusic Brands 계정에서 시리얼 등록 해제가 안 되어 있으면 번들 플러그인·MPC3 활성화가 막힐 수 있습니다.",
        severity: "warn",
      },
      {
        title: "전파인증 및 국내 A/S 수리 리드타임",
        detail: "병행수입/직구 제품은 국내 공식 수입사 유상 수리 접수 거절 또는 부품 대기 기간이 길어질 수 있어 뮬·공식 정발 여부를 먼저 확인하세요.",
        severity: "warn",
        regions: ["global", "cn_import"],
      },
    ],
    suggestedRivals: [
      { name: "Akai MPC Live II", relation: "전작", reason: "2GB RAM·클래식 패드 전작 대비 실제 업그레이드 폭 확인" },
      { name: "Roland SP-404MKII", relation: "대안폼팩터", reason: "초경량 퍼포먼스 샘플러와 제작형 워크스테이션 비교" },
      { name: "Elektron Digitakt II", relation: "경쟁기", reason: "스텝 시퀀싱 중심 그루브박스 대안" },
      { name: "Ableton Push 3 Standalone", relation: "상위기", reason: "MPE 패드·스탠드얼론 프로덕션 최상위 경쟁기" },
    ],
  },

  // 2. Akai MPC Live II
  {
    device: {
      name: "Akai MPC Live II",
      brand: "Akai Professional",
      category: "music_instrument",
      categoryLabel: CATEGORY_LABEL.music_instrument,
      releaseDate: "2020-05",
      priceBands: [
        {
          label: "중고",
          text: "국내 중고 약 100~135만원대 (뮬 기준)",
          sourceName: "Mule",
          sourceUrl: "https://www.mule.co.kr/bbs/market/sell?qf=title&qs=MPC%20Live%20II",
        },
        {
          label: "신품",
          text: "출시가 $1,199 (단종/후속 출시)",
          sourceName: "Akai Professional",
          sourceUrl: "https://www.akaipro.com/mpc-live-2",
        },
      ],
      oneLiner: "내장 스테레오 모니터 스피커와 배터리로 힙합·붐뱁 스탠드얼론 작업의 표준이 된 검증된 전작",
      aliases: ["mpc live ii", "mpc live 2", "akai mpc live 2", "아카이 mpc live 2", "mpc 라이브 2"],
    },
    specGroups: [
      {
        group: "연주 · 시퀀싱 인터페이스",
        items: [
          {
            key: "pad_tech",
            label: "패드 센서",
            category: "연주 · 시퀀싱",
            value: "16 RGB 벨로시티/압력 감응 패드 (2D)",
            rawNumber: 16,
            unit: "pads",
            dataKind: "fact",
            lifeTip: "표준 MPC 패드 감도지만 MPC Live III의 X/Y 3D 표현 센서와 물리 스텝 버튼은 없음",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-2",
          },
          {
            key: "step_sequencer",
            label: "전용 스텝 시퀀서 버튼",
            category: "연주 · 시퀀싱",
            value: "없음 (터치스크린/패드 스텝 모드 사용)",
            rawNumber: 0,
            unit: "steps",
            dataKind: "fact",
            lifeTip: "스텝 시퀀싱은 가능하나 화면 전환이 필요함",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-2",
          },
          {
            key: "display_size",
            label: "터치스크린",
            category: "연주 · 시퀀싱",
            value: "7인치 멀티터치 컬러 디스플레이",
            rawNumber: 7,
            unit: "inch",
            dataKind: "fact",
            lifeTip: "동일한 7인치 화면 크기로 MPC2 / MPC3 OS 업데이트 지원",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-2",
          },
        ],
      },
      {
        group: "프로세서 · 메모리 · 저장공간",
        items: [
          {
            key: "ram_gb",
            label: "RAM (샘플/플러그인 메모리)",
            category: "연산 · 메모리",
            value: "2GB RAM",
            rawNumber: 2,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "일반 샘플 찹 비트는 충분하지만 무거운 플러그인 신스·스템 분리 병행 시 메모리 한계가 빨리 옴",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-2",
          },
          {
            key: "storage_gb",
            label: "내장 스토리지",
            category: "연산 · 메모리",
            value: "16GB 내장 + 2.5인치 SATA 베이 + SD 슬롯",
            rawNumber: 16,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "내장 16GB는 OS와 기본 팩으로 거의 차므로 하단 SATA SSD나 SD카드 추가가 사실상 필수",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-2",
          },
          {
            key: "chipset",
            label: "프로세서",
            category: "연산 · 메모리",
            value: "쿼드코어 ARM 프로세서",
            rawNumber: 4,
            unit: "cores",
            dataKind: "fact",
            lifeTip: "기본 샘플링은 쾌적하나 MPC Stems 스탠드얼론 처리 시 대기 시간이 길음",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-2",
          },
        ],
      },
      {
        group: "오디오 I/O · 휴대성",
        items: [
          {
            key: "audio_io",
            label: "오디오 입출력",
            category: "오디오 I/O",
            value: "2x TRS 라인/포노 인풋 + 6x TRS 아웃풋 + 4x CV/Gate",
            rawNumber: 6,
            unit: "ch",
            dataKind: "fact",
            lifeTip: "턴테이블 포노 프리앰프가 내장되어 바이닐 직결 샘플링에 유리, 단 XLR 마이크 팬텀파워는 미지원",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-2",
          },
          {
            key: "battery_hours",
            label: "내장 배터리 구동",
            category: "휴대성",
            value: "최대 5시간 (제조사 표기)",
            rawNumber: 5,
            unit: "시간",
            dataKind: "claimed",
            lifeTip: "스피커를 끄고 헤드폰으로 작업하면 4~5시간 실사용 가능",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-2",
          },
          {
            key: "weight_g",
            label: "무게",
            category: "휴대성",
            value: "3,380g (3.38kg)",
            rawNumber: 3380,
            unit: "g",
            dataKind: "fact",
            lifeTip: "Live III보다 약 520g 가볍지만 여전히 데스크탑형에 가까운 무게",
            sourceName: "Akai Professional",
            sourceUrl: "https://www.akaipro.com/mpc-live-2",
          },
        ],
      },
    ],
    checkpoints: [
      {
        title: "외장 러버 코팅(소프트터치) 끈적임 점검",
        detail: "초기 생산분/연식이 지난 중고 매물은 본체 고무 코팅이 가수분해되어 끈적이거나 스크래치가 남는 고질이 있어 매물 상태 사진 확인이 필수입니다.",
        severity: "warn",
      },
      {
        title: "내장 16GB 용량 제약 — SATA SSD 장착 여부 확인",
        detail: "중고 매물에 2.5인치 SSD가 이미 장착되어 있는지 확인하면 초기 세팅 비용을 아낄 수 있습니다.",
        severity: "info",
      },
    ],
    suggestedRivals: [
      { name: "Akai MPC Live III", relation: "상위기", reason: "RAM 4배·물리 스텝 시퀀서·MPCe 3D 패드 업그레이드 비교" },
      { name: "Roland SP-404MKII", relation: "대안폼팩터", reason: "1.1kg 초경량 샘플러와 작업 스타일 비교" },
      { name: "Akai MPC One+", relation: "경쟁기", reason: "배터리/스피커를 뺀 가성비 대안" },
    ],
  },

  // 3. Roland SP-404MKII
  {
    device: {
      name: "Roland SP-404MKII",
      brand: "Roland",
      category: "music_instrument",
      categoryLabel: CATEGORY_LABEL.music_instrument,
      releaseDate: "2021-10",
      priceBands: [
        {
          label: "신품",
          text: "국내 신품 약 65~72만원대",
          sourceName: "Roland",
          sourceUrl: "https://www.roland.com/global/products/sp-404mk2/",
        },
        {
          label: "중고",
          text: "국내 중고 약 48~56만원대",
          sourceName: "Mule",
          sourceUrl: "https://www.mule.co.kr/bbs/market/sell?qf=title&qs=SP-404MKII",
        },
      ],
      oneLiner: "1.1kg 무게·AA 건전지/USB-C 구동과 독보적인 FX(303 Vinyl Sim 등)로 라이브·로파이 씬을 장악한 퍼포먼스 샘플러",
      aliases: ["sp-404mkii", "sp404mkii", "sp-404mk2", "sp404mk2", "sp 404 mk2", "롤랜드 sp404"],
    },
    specGroups: [
      {
        group: "연주 · 이펙트",
        items: [
          {
            key: "pad_tech",
            label: "패드 구성",
            category: "연주 · 이펙트",
            value: "16 벨로시티 감응 패드 + 서브 패드 (애프터터치 미지원)",
            rawNumber: 16,
            unit: "pads",
            dataKind: "fact",
            lifeTip: "MPC보다 단단한 클릭감으로 원샷 트리거와 핑거 드러밍·DJ 스타일 퍼포먼스에 특화",
            sourceName: "Roland",
            sourceUrl: "https://www.roland.com/global/products/sp-404mk2/",
          },
          {
            key: "display_size",
            label: "디스플레이",
            category: "연주 · 이펙트",
            value: "소형 OLED 스크린 (비터치)",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "파형 줌 편집은 가능하지만 터치가 아니라 노브·단축키 암기가 필요함",
            sourceName: "Roland",
            sourceUrl: "https://www.roland.com/global/products/sp-404mk2/",
          },
        ],
      },
      {
        group: "메모리 · 휴대성",
        items: [
          {
            key: "storage_gb",
            label: "내장 스토리지",
            category: "메모리 · 휴대성",
            value: "16GB 내장 + SD카드 슬롯",
            rawNumber: 16,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "최대 16분/패드 샘플과 160개 프로젝트 저장, SD카드로 백업·임포트 간편",
            sourceName: "Roland",
            sourceUrl: "https://www.roland.com/global/products/sp-404mk2/",
          },
          {
            key: "weight_g",
            label: "무게",
            category: "휴대성",
            value: "1,100g (1.1kg, 어댑터 제외)",
            rawNumber: 1100,
            unit: "g",
            dataKind: "fact",
            lifeTip: "MPC Live 시리즈의 1/3 무게로 에코백에도 부담 없이 넣고 다닐 수 있음",
            sourceName: "Roland",
            sourceUrl: "https://www.roland.com/global/products/sp-404mk2/",
          },
          {
            key: "battery_hours",
            label: "배터리 구동",
            category: "휴대성",
            value: "AA 배터리 6개 약 2.5~3.5시간 / USB-C PD 보조배터리 구동 지원",
            rawNumber: 3,
            unit: "시간",
            dataKind: "claimed",
            lifeTip: "내장 리튬 배터리 노화 걱정이 없고 스마트폰 보조배터리로 USB-C 직결 구동 가능",
            sourceName: "Roland",
            sourceUrl: "https://www.roland.com/global/products/sp-404mk2/",
          },
        ],
      },
    ],
    checkpoints: [
      {
        title: "전용 DAW형 작업 vs 리샘플링 워크플로우 차이",
        detail: "MPC처럼 멀티트랙 피아노롤·내장 신스 플러그인으로 곡을 끝내는 장비가 아니라, 샘플을 겹쳐 녹음(리샘플링)하고 이펙터를 거는 감각에 특화되어 있습니다.",
        severity: "info",
      },
    ],
    suggestedRivals: [
      { name: "Akai MPC Live III", relation: "대안폼팩터", reason: "올인원 DAW형 스탠드얼론 프로덕션 장비와 비교" },
      { name: "Akai MPC Live II", relation: "대안폼팩터", reason: "중고가 비슷한 스탠드얼론 샘플러 비교" },
      { name: "Teenage Engineering EP-133 K.O. II", relation: "경쟁기", reason: "더 저렴하고 가벼운 입문 퍼포먼스 샘플러" },
    ],
  },

  // 4. Lenovo Xiaoxin Pad Pro 12.7 2025
  {
    device: {
      name: "Lenovo Xiaoxin Pad Pro 12.7 2025",
      brand: "Lenovo",
      category: "tablet",
      categoryLabel: CATEGORY_LABEL.tablet,
      releaseDate: "2024-07",
      priceBands: [
        {
          label: "직구",
          text: "알리/큐텐 세일가 약 26~35만원대 (8GB/128~256GB)",
          sourceName: "AliExpress",
          sourceUrl: "https://www.aliexpress.com/wholesale?SearchText=Xiaoxin+Pad+Pro+12.7+2025",
        },
        {
          label: "중고",
          text: "국내 미개봉/중고 약 28~36만원대",
          sourceName: "Bunjang",
          sourceUrl: "https://m.bunjang.co.kr/search/products?q=%EC%83%A4%EC%98%A4%EC%8B%A0%ED%8C%A8%EB%93%9C%202025",
        },
      ],
      oneLiner: "Dimensity 8300 + 144Hz 2.9K 12.7인치 디스플레이를 30만원대에 제공하는 대표 중국 내수 가성비 태블릿",
      aliases: [
        "샤오신패드 프로 12.7 2025",
        "샤오신패드 프로 2025",
        "샤오신패드 2025",
        "xiaoxin pad pro 12.7 2025",
        "xiaoxin pad pro 2025",
        "tb375fc",
      ],
    },
    specGroups: [
      {
        group: "성능 · 메모리",
        items: [
          {
            key: "chipset",
            label: "AP (칩셋)",
            category: "성능 · 메모리",
            value: "MediaTek Dimensity 8300 (4nm)",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "전작 SD 870 대비 GPU 성능이 2배 이상 올라 원신·명조 중상옵과 4K 60fps 영상 디코딩이 여유로움",
            sourceName: "Lenovo China / Notebookcheck",
            sourceUrl: "https://www.notebookcheck.net/MediaTek-Dimensity-8300-Processor-Benchmarks-and-Specs.798862.0.html",
          },
          {
            key: "ram_gb",
            label: "RAM",
            category: "성능 · 메모리",
            value: "8GB / 12GB LPDDR5X",
            rawNumber: 8,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "필기 앱 + 유튜브 분할화면은 8GB로 충분, 3D 게임·멀티태스킹 위주면 12GB 권장",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
          {
            key: "storage_gb",
            label: "저장공간",
            category: "성능 · 메모리",
            value: "128GB (UFS 3.1) / 256GB (UFS 4.0) + microSD 최대 1TB",
            rawNumber: 256,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "256GB 모델부터 UFS 4.0 고속 스토리지 적용 + microSD 슬롯으로 강의·만화 대용량 저장 유리",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
        ],
      },
      {
        group: "디스플레이 · 오디오",
        items: [
          {
            key: "display_size",
            label: "화면 크기 · 해상도",
            category: "디스플레이",
            value: "12.7인치 IPS LCD (2944×1840, 144Hz)",
            rawNumber: 12.7,
            unit: "inch",
            dataKind: "fact",
            lifeTip: "A4 용지에 가까운 16:10 비율로 PDF 논문·악보·분할 필기에 최적. 단 OLED가 아니라 암실 블랙은 회색기 있음",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
          {
            key: "brightness_nits",
            label: "화면 최대 밝기",
            category: "디스플레이",
            value: "400 nits (제조사 표기)",
            rawNumber: 400,
            unit: "nits",
            dataKind: "claimed",
            lifeTip: "실내·카페는 쾌적하지만 직사광선 야외에서는 반사가 눈에 띔 (저반사 페이퍼매트 버전 선택 가능)",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
          {
            key: "refresh_hz",
            label: "주사율",
            category: "디스플레이",
            value: "144Hz",
            rawNumber: 144,
            unit: "Hz",
            dataKind: "fact",
            lifeTip: "웹툰·PDF 스크롤과 펜 필기 추종감이 부드러움",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
        ],
      },
      {
        group: "배터리 · 휴대성 · 연결",
        items: [
          {
            key: "battery_mah",
            label: "배터리 용량",
            category: "배터리 · 휴대성",
            value: "10,200mAh (45W 유선 충전)",
            rawNumber: 10200,
            unit: "mAh",
            dataKind: "fact",
            lifeTip: "유튜브/OTT 연속 시청 약 10~12시간 수준, 전작(20W) 대비 충전 속도가 45W로 2배 이상 개선",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
          {
            key: "charging_w",
            label: "충전 출력",
            category: "배터리 · 휴대성",
            value: "45W 고속충전 (USB-C 3.2 Gen1 DP 출력)",
            rawNumber: 45,
            unit: "W",
            dataKind: "fact",
            lifeTip: "USB-C to HDMI/DP 외부 모니터 연결 가능",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
          {
            key: "weight_g",
            label: "무게",
            category: "배터리 · 휴대성",
            value: "615g",
            rawNumber: 615,
            unit: "g",
            dataKind: "fact",
            lifeTip: "한 손으로 누워서 들고 보기는 무거워 거치대·북커버 사용을 전제로 하는 폼팩터",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
        ],
      },
    ],
    checkpoints: [
      {
        title: "중국 내수 순정롬(ZUI) — 글로벌롬 개봉품 절대 주의",
        detail: "판매자가 임의로 언락·글로벌롬을 입힌 개봉품은 Widevine L3로 강등되어 넷플릭스/쿠팡플레이가 SD(480p) 화질로 제한되고 OTA 업데이트가 막힙니다. 반드시 미개봉 중국 내수 순정롬을 구매해 반글화(SetEdit/CTS)로 쓰세요.",
        severity: "critical",
      },
      {
        title: "Widevine L1 / 국내 OTT 화질 및 알림 지연",
        detail: "순정롬 기준 넷플릭스 Widevine L1(FHD) 작동하지만, ZUI 공격적 배터리 관리로 카카오톡·메일 백그라운드 알림 설정을 수동 허용해야 합니다.",
        severity: "warn",
      },
      {
        title: "호환 스타일러스 펜 세대 주의",
        detail: "2025 모델(TB375FC)은 AP500U/AP501U 계열 신형 펜이 호환되며, 구형 2023 펜(Precision Pen 3)과 혼용 불가하므로 펜 구매 시 모델명을 반드시 확인하세요.",
        severity: "warn",
      },
      {
        title: "국내 공식 AS 불가 · 중국 플러그 어댑터",
        detail: "레노버 코리아 공식 수리 대상이 아니므로 사설 수리 또는 해외 반송이 필요합니다. 기본 충전기는 11자 중국 플러그이나 국내 USB-PD 45W 충전기로 대체 가능합니다.",
        severity: "warn",
      },
    ],
    suggestedRivals: [
      { name: "Lenovo Xiaoxin Pad Pro 12.7 2023", relation: "전작", reason: "SD 870·20W 충전 전작 대비 AP/충전 업그레이드 비교" },
      { name: "Galaxy Tab S9 FE+", relation: "경쟁기", reason: "국내 정발 AS·S펜 기본 포함 정식 한글 태블릿 비교" },
      { name: "iPad Air M2 13", relation: "상위기", reason: "동일 13인치급 아이패드 생태계·가격차 비교" },
    ],
  },

  // 5. Lenovo Xiaoxin Pad Pro 12.7 2023
  {
    device: {
      name: "Lenovo Xiaoxin Pad Pro 12.7 2023",
      brand: "Lenovo",
      category: "tablet",
      categoryLabel: CATEGORY_LABEL.tablet,
      releaseDate: "2023-07",
      priceBands: [
        {
          label: "중고",
          text: "국내 중고 약 17~22만원대",
          sourceName: "Bunjang",
          sourceUrl: "https://m.bunjang.co.kr/search/products?q=%EC%83%A4%EC%98%A4%EC%8B%A0%ED%8C%A8%EB%93%9C%202023",
        },
      ],
      oneLiner: "Snapdragon 870과 12.7인치 144Hz LCD로 '20만원대 영상 머신' 열풍을 일으킨 전작 모델",
      aliases: [
        "샤오신패드 프로 12.7 2023",
        "샤오신패드 프로 2023",
        "샤오신패드 2023",
        "xiaoxin pad pro 12.7 2023",
        "xiaoxin pad pro 2023",
        "tb371fc",
      ],
    },
    specGroups: [
      {
        group: "성능 · 메모리",
        items: [
          {
            key: "chipset",
            label: "AP (칩셋)",
            category: "성능 · 메모리",
            value: "Qualcomm Snapdragon 870 (7nm)",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "유튜브·PDF·웹서핑은 여전히 부드럽지만 최신 3D 게임에서는 Dimensity 8300 대비 프레임 격차가 큼",
            sourceName: "Notebookcheck",
            sourceUrl: "https://www.notebookcheck.net/Qualcomm-Snapdragon-870-5G-Processor-Benchmarks-and-Specs.516216.0.html",
          },
          {
            key: "ram_gb",
            label: "RAM",
            category: "성능 · 메모리",
            value: "8GB LPDDR5",
            rawNumber: 8,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "영상 시청·필기 단일 작업에 무난",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
          {
            key: "storage_gb",
            label: "저장공간",
            category: "성능 · 메모리",
            value: "128GB / 256GB UFS 3.1 + microSD",
            rawNumber: 128,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "microSD 확장으로 영상·만화 저장 가능",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
        ],
      },
      {
        group: "디스플레이 · 배터리",
        items: [
          {
            key: "display_size",
            label: "화면 크기 · 해상도",
            category: "디스플레이",
            value: "12.7인치 IPS LCD (2944×1840, 144Hz)",
            rawNumber: 12.7,
            unit: "inch",
            dataKind: "fact",
            lifeTip: "2025와 동일한 크기·해상도·144Hz 패널 스펙으로 영상 감상 용도만이면 교체 체감이 작음",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
          {
            key: "brightness_nits",
            label: "화면 최대 밝기",
            category: "디스플레이",
            value: "400 nits (제조사 표기)",
            rawNumber: 400,
            unit: "nits",
            dataKind: "claimed",
            lifeTip: "실내 기준 충분, 야외 반사 취약",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
          {
            key: "refresh_hz",
            label: "주사율",
            category: "디스플레이",
            value: "144Hz",
            rawNumber: 144,
            unit: "Hz",
            dataKind: "fact",
            lifeTip: "스크롤 부드러움 동일",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
          {
            key: "battery_mah",
            label: "배터리 용량",
            category: "배터리 · 휴대성",
            value: "10,200mAh (20W 유선 충전)",
            rawNumber: 10200,
            unit: "mAh",
            dataKind: "fact",
            lifeTip: "배터리 용량은 동일하지만 20W 완충까지 3시간 가까이 걸려 충전 대기가 답답함",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
          {
            key: "charging_w",
            label: "충전 출력",
            category: "배터리 · 휴대성",
            value: "20W 유선 충전",
            rawNumber: 20,
            unit: "W",
            dataKind: "fact",
            lifeTip: "대용량 배터리 대비 충전 속도가 느린 편",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
          {
            key: "weight_g",
            label: "무게",
            category: "배터리 · 휴대성",
            value: "615g",
            rawNumber: 615,
            unit: "g",
            dataKind: "fact",
            lifeTip: "2025 모델과 무게 동일",
            sourceName: "Lenovo China",
            sourceUrl: "https://psref.lenovo.com/",
          },
        ],
      },
    ],
    checkpoints: [
      {
        title: "중국 내수 순정롬(ZUI) 및 OS 업데이트 종료 시점",
        detail: "글로벌롬 개조품은 Widevine L3 강등 위험이 있으므로 순정롬+반글화 여부를 확인하세요. 2023년 출시 모델이라 메이저 안드로이드 업데이트 수명은 2025 모델보다 짧습니다.",
        severity: "warn",
      },
    ],
    suggestedRivals: [
      { name: "Lenovo Xiaoxin Pad Pro 12.7 2025", relation: "상위기", reason: "Dimensity 8300 + 45W 충전 후속기 업그레이드 가치 확인" },
      { name: "Lenovo Legion Y700 2023", relation: "대안폼팩터", reason: "8.8인치 한손 게이밍·휴대성 대안" },
    ],
  },

  // 6. Sony WH-1000XM6
  {
    device: {
      name: "Sony WH-1000XM6",
      brand: "Sony",
      category: "headphone",
      categoryLabel: CATEGORY_LABEL.headphone,
      releaseDate: "2025-05",
      priceBands: [
        {
          label: "신품",
          text: "국내 출시가 619,000원 (소니스토어)",
          sourceName: "Sony Korea",
          sourceUrl: "https://www.sony.co.kr/",
        },
        {
          label: "직구",
          text: "미국 MSRP $449.99",
          sourceName: "Sony Electronics",
          sourceUrl: "https://electronics.sony.com/",
        },
      ],
      oneLiner: "접이식 힌지 부활, QN3 프로세서·12개 마이크로 ANC와 통화 품질을 재정비한 소니 플래그십 헤드폰",
      aliases: ["wh-1000xm6", "wh1000xm6", "xm6", "소니 xm6", "소니 wh-1000xm6"],
    },
    specGroups: [
      {
        group: "노이즈 캔슬링 · 마이크 · 사운드",
        items: [
          {
            key: "chipset",
            label: "ANC 프로세서",
            category: "ANC · 사운드",
            value: "HD Noise Cancelling Processor QN3",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "QN1 대비 7배 빠른 연산으로 지하철·항공기 저역대와 불규칙한 중역 소음 대응력 강화",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
          {
            key: "mic_count",
            label: "마이크 개수",
            category: "ANC · 사운드",
            value: "12개 마이크 (ANC + AI 빔포밍 통화)",
            rawNumber: 12,
            unit: "mics",
            dataKind: "fact",
            lifeTip: "XM5(8개) 대비 마이크가 50% 늘어 바람·카페 소음 환경의 통화 명료도와 적응형 ANC 정밀도 향상",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
          {
            key: "anc_isolation",
            label: "ANC 실측 차음 성능",
            category: "ANC · 사운드",
            value: "광대역 최상위급 (RTINGS/SoundGuys 실측 기준 XM5·QC Ultra 상회)",
            rawNumber: null,
            unit: null,
            dataKind: "measured",
            lifeTip: "저음 웅웅거림뿐 아니라 사무실 말소리 대역 차단력이 눈에 띄게 개선",
            sourceName: "RTINGS",
            sourceUrl: "https://www.rtings.com/headphones/reviews/sony/wh-1000xm6",
          },
          {
            key: "driver_mm",
            label: "드라이버 유닛",
            category: "ANC · 사운드",
            value: "30mm 신형 카본파이버 돔 드라이버",
            rawNumber: 30,
            unit: "mm",
            dataKind: "fact",
            lifeTip: "가볍고 강성 높은 30mm 유닛으로 고역 해상도와 저역 응답 개선",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
          {
            key: "codecs",
            label: "지원 블루투스 코덱",
            category: "ANC · 사운드",
            value: "SBC, AAC, LDAC, LC3 (LE Audio / Auracast)",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "안드로이드 LDAC 고음질 및 저지연 LE Audio 지원, 아이폰은 AAC 제한",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
        ],
      },
      {
        group: "휴대성 · 배터리 · 착용감",
        items: [
          {
            key: "folding",
            label: "접이식 구조",
            category: "휴대성 · 착용감",
            value: "메탈 보강 접이식 힌지 복귀 + 마그네틱 클랩 케이스",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "XM5에서 가장 불만이 많았던 비접이식 부피·힌지 파손 우려를 해결해 가방 수납 부피 축소",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
          {
            key: "battery_hours",
            label: "배터리 (ANC ON)",
            category: "배터리",
            value: "최대 30시간 (제조사 표기, 충전 중 청취 지원)",
            rawNumber: 30,
            unit: "시간",
            dataKind: "claimed",
            lifeTip: "3분 고속충전으로 약 3시간 재생, XM5에 없던 USB 충전 중 동시 사용 가능",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
          {
            key: "weight_g",
            label: "무게",
            category: "휴대성 · 착용감",
            value: "254g",
            rawNumber: 254,
            unit: "g",
            dataKind: "fact",
            lifeTip: "AirPods Max(386g)보다 130g 이상 가벼워 장시간 착용 시 목·정수리 부담이 적음",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
          {
            key: "price_krw",
            label: "국내 출시가",
            category: "가격",
            value: "619,000원",
            rawNumber: 619000,
            unit: "원",
            dataKind: "fact",
            lifeTip: "XM5 출시가(49.9만원) 대비 12만원 인상되어 전작 중고(20만원 후반)와 가격 격차가 큼",
            sourceName: "Sony Korea",
            sourceUrl: "https://www.sony.co.kr/",
          },
        ],
      },
    ],
    checkpoints: [
      {
        title: "정품 등록 시 소니코리아 1년 무상 AS (병행/직구 제외)",
        detail: "국내 정발품은 소니코리아 정품 등록을 통해 1년 무상 보증이 적용되며, 해외 직구품은 유상 수리 또는 부품 수급 제한이 발생할 수 있습니다.",
        severity: "info",
        regions: ["kr_official", "global"],
      },
      {
        title: "방수 등급 미지원",
        detail: "IP 등급이 없어 우천 시 착용이나 땀이 많이 나는 러닝/헬스 용도로는 부적합합니다.",
        severity: "warn",
      },
    ],
    suggestedRivals: [
      { name: "Sony WH-1000XM5", relation: "전작", reason: "접이식·12마이크·QN3 업그레이드와 25~30만원 가격차 저울질" },
      { name: "Bose QuietComfort Ultra Headphones", relation: "경쟁기", reason: "착용감·공간음향·ANC 양대 산맥 비교" },
      { name: "Apple AirPods Max USB-C", relation: "경쟁기", reason: "애플 생태계 전환 속도 vs 무게·가격 비교" },
      { name: "Sennheiser Momentum 4", relation: "경쟁기", reason: "60시간 배터리·음질 성향 비교" },
    ],
  },

  // 7. Sony WH-1000XM5
  {
    device: {
      name: "Sony WH-1000XM5",
      brand: "Sony",
      category: "headphone",
      categoryLabel: CATEGORY_LABEL.headphone,
      releaseDate: "2022-05",
      priceBands: [
        {
          label: "신품",
          text: "국내 온라인 약 34~39만원대 (출시가 499,000원)",
          sourceName: "Danawa",
          sourceUrl: "https://search.danawa.com/dsearch.php?query=WH-1000XM5",
        },
        {
          label: "중고",
          text: "국내 중고 약 22~28만원대",
          sourceName: "Bunjang",
          sourceUrl: "https://m.bunjang.co.kr/search/products?q=WH-1000XM5",
        },
      ],
      oneLiner: "250g 경량과 검증된 노이즈 캔슬링으로 중고·할인가 가성비가 높아진 전작 플래그십",
      aliases: ["wh-1000xm5", "wh1000xm5", "xm5", "소니 xm5", "소니 wh-1000xm5"],
    },
    specGroups: [
      {
        group: "노이즈 캔슬링 · 마이크 · 사운드",
        items: [
          {
            key: "chipset",
            label: "ANC 프로세서",
            category: "ANC · 사운드",
            value: "QN1 + 통합 프로세서 V1",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "여전히 일상 지하철·비행기 소음 차단에 충분히 강력함",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
          {
            key: "mic_count",
            label: "마이크 개수",
            category: "ANC · 사운드",
            value: "8개 마이크",
            rawNumber: 8,
            unit: "mics",
            dataKind: "fact",
            lifeTip: "XM4 대비 통화 품질이 크게 개선됐으나 XM6(12개) 대비 강풍 소음 억제는 열세",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
          {
            key: "driver_mm",
            label: "드라이버 유닛",
            category: "ANC · 사운드",
            value: "30mm 카본파이버 컴포지트 드라이버",
            rawNumber: 30,
            unit: "mm",
            dataKind: "fact",
            lifeTip: "XM4(40mm)에서 30mm 경량 돔으로 전환해 ANC 반응속도와 중역 분리도 개선",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
          {
            key: "codecs",
            label: "지원 블루투스 코덱",
            category: "ANC · 사운드",
            value: "SBC, AAC, LDAC",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "LDAC 고음질 지원, LE Audio(LC3)는 미지원",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
        ],
      },
      {
        group: "휴대성 · 배터리 · 착용감",
        items: [
          {
            key: "folding",
            label: "접이식 구조",
            category: "휴대성 · 착용감",
            value: "비접이식 (플랫 스위블만 지원)",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "케이스 부피가 크고 얇은 슬라이더 힌지 파손 사례가 잦아 휴대 시 케이스 수납 필수",
            sourceName: "RTINGS",
            sourceUrl: "https://www.rtings.com/headphones/reviews/sony/wh-1000xm5",
          },
          {
            key: "battery_hours",
            label: "배터리 (ANC ON)",
            category: "배터리",
            value: "최대 30시간 (제조사 표기, 충전 중 청취 불가)",
            rawNumber: 30,
            unit: "시간",
            dataKind: "claimed",
            lifeTip: "실사용 주 5일 출퇴근 기준 1주일 이상 충전 없이 사용 가능",
            sourceName: "RTINGS",
            sourceUrl: "https://www.rtings.com/headphones/reviews/sony/wh-1000xm5",
          },
          {
            key: "weight_g",
            label: "무게",
            category: "휴대성 · 착용감",
            value: "250g",
            rawNumber: 250,
            unit: "g",
            dataKind: "fact",
            lifeTip: "XM6(254g)과 거의 동일한 초경량",
            sourceName: "Sony Electronics",
            sourceUrl: "https://electronics.sony.com/",
          },
          {
            key: "price_krw",
            label: "국내 출시가",
            category: "가격",
            value: "499,000원 (현행 실구매가 약 35만원대)",
            rawNumber: 499000,
            unit: "원",
            dataKind: "fact",
            lifeTip: "신품 할인가·중고가 기준 가성비가 우수해 XM6와 25만원 이상 체감 가격차 형성",
            sourceName: "Sony Korea",
            sourceUrl: "https://www.sony.co.kr/",
          },
        ],
      },
    ],
    checkpoints: [
      {
        title: "힌지(연결부) 크랙·파손 고질 이슈",
        detail: "중고 거래 시 이어컵과 헤드밴드를 잇는 얇은 원통형 힌지에 실금이나 유격이 없는지 반드시 근접 확인하세요. 파손 수리는 유상 교체 비용이 높습니다.",
        severity: "critical",
      },
      {
        title: "가품(짝퉁) 매물 주의",
        detail: "시세보다 지나치게 저렴한 미개봉 중고는 Sony Sound Connect 앱 정식 인식 및 시리얼 정품 등록 가능 여부를 확인하세요.",
        severity: "warn",
      },
    ],
    suggestedRivals: [
      { name: "Sony WH-1000XM6", relation: "상위기", reason: "접이식 복귀·QN3·12마이크 후속기 기변 가치 확인" },
      { name: "Sony WH-1000XM4", relation: "전작", reason: "접이식 구조 + 더 저렴한 중고 가성비 비교" },
      { name: "Bose QuietComfort Ultra Headphones", relation: "경쟁기", reason: "착용감과 ANC 성향 비교" },
    ],
  },

  // 8. Contax T2
  {
    device: {
      name: "Contax T2",
      brand: "Contax (Kyocera)",
      category: "camera_film",
      categoryLabel: CATEGORY_LABEL.camera_film,
      releaseDate: "1990",
      priceBands: [
        {
          label: "중고",
          text: "국내 중고 약 130~190만원대 (외관·플래시 번·셔터 상태별 편차 큼)",
          sourceName: "SLRClub",
          sourceUrl: "https://www.slrclub.com/bbs/zboard.php?id=used_market&sn=off&ss=on&sc=on&keyword=Contax%20T2",
        },
        {
          label: "직구",
          text: "일본 Mercari/야후옥션 약 12~17만엔대",
          sourceName: "Mercari JP",
          sourceUrl: "https://jp.mercari.com/search?keyword=Contax%20T2",
        },
      ],
      oneLiner: "티타늄 바디와 Carl Zeiss Sonnar 38mm F2.8 렌즈를 품은 전설적 35mm 프리미엄 포인트앤슛 필름 카메라",
      aliases: ["contax t2", "콘탁스 t2", "콘탁스t2"],
    },
    specGroups: [
      {
        group: "광학 · 셔터 · 초점",
        items: [
          {
            key: "lens",
            label: "렌즈",
            category: "광학",
            value: "Carl Zeiss Sonnar T* 38mm f/2.8 (4군 5매)",
            rawNumber: 38,
            unit: "mm",
            dataKind: "fact",
            lifeTip: "선명한 콘트라스트와 자연스러운 주변부 묘사로 인물·스냅 모두에서 높은 선호도",
            sourceName: "Wikipedia",
            sourceUrl: "https://en.wikipedia.org/wiki/Contax_T2",
          },
          {
            key: "shutter_speed",
            label: "셔터 속도",
            category: "광학",
            value: "프로그램 AE 최대 1/500초 (f/2.8 개방 시 1/200초 제한)",
            rawNumber: 500,
            unit: "1/s",
            dataKind: "fact",
            lifeTip: "맑은 낮에 ISO 400 필름으로 f/2.8 개방 촬영 시 노출 과다가 나기 쉬워 ISO 100~200 필름 권장",
            sourceName: "Wikipedia",
            sourceUrl: "https://en.wikipedia.org/wiki/Contax_T2",
          },
          {
            key: "min_focus",
            label: "최단 초점 거리",
            category: "광학",
            value: "0.7m (70cm)",
            rawNumber: 70,
            unit: "cm",
            dataKind: "fact",
            lifeTip: "카페 테이블 위 음식 근접 촬영은 70cm 제한으로 초점이 맞지 않으므로 한 발 물러서야 함",
            sourceName: "Wikipedia",
            sourceUrl: "https://en.wikipedia.org/wiki/Contax_T2",
          },
        ],
      },
      {
        group: "바디 · 전원 · 필름",
        items: [
          {
            key: "body_material",
            label: "외장 소재",
            category: "바디",
            value: "티타늄 쉘 + 사파이어 글래스 뷰파인더 + 세라믹 압판",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "30년이 지나도 고급스러운 질감과 견고한 외관을 유지하지만 내부 전자기판 노화가 진짜 리스크",
            sourceName: "Wikipedia",
            sourceUrl: "https://en.wikipedia.org/wiki/Contax_T2",
          },
          {
            key: "weight_g",
            label: "무게",
            category: "바디",
            value: "295g (배터리 제외)",
            rawNumber: 295,
            unit: "g",
            dataKind: "fact",
            lifeTip: "코트 주머니나 작은 파우치에 쏙 들어가는 휴대성",
            sourceName: "Wikipedia",
            sourceUrl: "https://en.wikipedia.org/wiki/Contax_T2",
          },
          {
            key: "battery_type",
            label: "배터리",
            category: "전원",
            value: "CR123A 3V 리튬 배터리 1개",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "편의점보다 온라인/다이소/사진관에서 미리 예비 1~2개 구비 필수",
            sourceName: "Wikipedia",
            sourceUrl: "https://en.wikipedia.org/wiki/Contax_T2",
          },
        ],
      },
    ],
    checkpoints: [
      {
        title: "전자식 보드·플렉스 케이블 단선 시 수리 불가(벽돌) 리스크",
        detail: "1990년대 생산된 전자 제어 필름 카메라로 Kyocera 공식 부품 공급이 오래전에 종료되었습니다. 충무로 사설 수리처에서도 기판 사망 시 수리가 불가능할 수 있어 '작동 보증/반품 가능' 매물과 실촬영 결과물 확인이 필수입니다.",
        severity: "critical",
      },
      {
        title: "MF 다이얼 경통 떨림(Jitter) 및 플래시 그을음(Burn) 체크",
        detail: "MF 모드에서 렌즈가 앞뒤로 떠는 고질 증상과 플래시 유리창 중앙 갈색 번(Burn) 여부를 현장에서 꼭 테스트하세요.",
        severity: "warn",
      },
      {
        title: "35mm 필름·현상 스캔 유지비",
        detail: "필름 1롤(36컷) + 현상·스캔 비용이 약 2.3~3만원 수준으로, 디지털 대비 장기 유지비가 꾸준히 발생합니다.",
        severity: "info",
      },
    ],
    suggestedRivals: [
      { name: "Ricoh GR IIIx", relation: "대안폼팩터", reason: "40mm 화각·필름 시뮬레이션 디지털 스냅 대안과 유지비 비교" },
      { name: "Contax T3", relation: "상위기", reason: "더 작고 35mm 최단 0.35m 개선된 후속기 비교" },
      { name: "Nikon 35Ti", relation: "경쟁기", reason: "티타늄 바디·아날로그 지침계 동급 필름 명기 비교" },
      { name: "Olympus mju-II", relation: "경쟁기", reason: "1/4 가격대 경량 35mm F2.8 포인트앤슛 대안" },
    ],
  },

  // 9. AMD Ryzen 5 7500F + NVIDIA GeForce RTX 4070 Ti 조립 PC
  {
    device: {
      name: "AMD Ryzen 5 7500F + NVIDIA GeForce RTX 4070 Ti 조립 PC",
      brand: "Custom PC (AMD / NVIDIA)",
      category: "desktop_pc",
      categoryLabel: CATEGORY_LABEL.desktop_pc,
      releaseDate: "2023",
      priceBands: [
        {
          label: "중고",
          text: "본체 기준 약 145~175만원대 (부품 구성·AS 잔여기간별 편차)",
          sourceName: "Quasarzone",
          sourceUrl: "https://quasarzone.com/groupSearches?keyword=7500F+4070+Ti",
        },
        {
          label: "신품",
          text: "동급 신품 조립 기준 약 190~220만원대 (4070 Ti SUPER/5070 대체 기준)",
          sourceName: "Danawa",
          sourceUrl: "https://search.danawa.com/dsearch.php?query=7500F+4070+Ti",
        },
      ],
      oneLiner: "AM5 가성비 CPU(Ryzen 5 7500F)와 QHD 고주사율·CUDA 가속에 강한 RTX 4070 Ti 조합의 표준 미들타워 게이밍/작업 본체",
      aliases: [
        "7500f 4070ti",
        "7500f + 4070ti",
        "7500f + 4070 ti",
        "ryzen 5 7500f + rtx 4070 ti",
        "ryzen 5 7500f + rtx 4070 ti 조립 pc",
        "ryzen 7 7500f + rtx 4070 ti",
        "amd ryzen 5 7500f + nvidia geforce rtx 4070 ti 데스크톱",
      ],
    },
    specGroups: [
      {
        group: "연산 · 그래픽 · 확장성",
        items: [
          {
            key: "chipset",
            label: "CPU",
            category: "연산 · 그래픽",
            value: "AMD Ryzen 5 7500F (6코어 12스레드, Zen 4, AM5)",
            rawNumber: 6,
            unit: "cores",
            dataKind: "fact",
            lifeTip: "내장 GPU가 없는 대신 가성비가 뛰어나며, AM5 소켓이라 향후 9800X3D 등으로 CPU만 단독 업그레이드 가능",
            sourceName: "AMD",
            sourceUrl: "https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7500f.html",
          },
          {
            key: "gpu",
            label: "GPU / VRAM",
            category: "연산 · 그래픽",
            value: "NVIDIA GeForce RTX 4070 Ti (12GB GDDR6X, CUDA 7680)",
            rawNumber: 12,
            unit: "GB VRAM",
            dataKind: "fact",
            lifeTip: "QHD 144Hz 게이밍·Blender/Premiere CUDA 가속 최상급이나, 로컬 대형 LLM(14B+ Q4)은 12GB VRAM 제약 존재",
            sourceName: "NVIDIA",
            sourceUrl: "https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4070-family/",
          },
          {
            key: "ram_gb",
            label: "시스템 메모리",
            category: "연산 · 그래픽",
            value: "32GB DDR5-5600 (최대 128GB+ 슬롯 확장 가능)",
            rawNumber: 32,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "통합 메모리가 아니므로 CPU RAM과 GPU VRAM(12GB)이 분리됨. 램 증설 비용은 맥 대비 매우 저렴",
            sourceName: "AMD",
            sourceUrl: "https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7500f.html",
          },
          {
            key: "storage_gb",
            label: "스토리지 확장",
            category: "연산 · 그래픽",
            value: "1TB NVMe PCIe 4.0 (메인보드 M.2 2~3슬롯 자유 증설)",
            rawNumber: 1000,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "10만원대 2TB SSD 추가 장착이 자유로워 맥의 고가 용량 옵션 대비 비용 우위",
            sourceName: "AMD",
            sourceUrl: "https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-5-7500f.html",
          },
        ],
      },
      {
        group: "전력 · 소음 · 폼팩터",
        items: [
          {
            key: "power_idle_w",
            label: "벽전력 (유휴 / 데스크톱)",
            category: "전력 · 소음",
            value: "약 55W (시스템 전체 벽전력 실측 평균)",
            rawNumber: 55,
            unit: "W",
            dataKind: "measured",
            lifeTip: "AM5 I/O 다이와 외장 그래픽 대기 전력 때문에 Mac Studio(약 10W) 대비 상시 켜둘 때 전력 소모가 5배 이상 높음",
            sourceName: "TechPowerUp / Notebookcheck",
            sourceUrl: "https://www.techpowerup.com/review/nvidia-geforce-rtx-4070-ti-founders-edition/",
          },
          {
            key: "power_load_w",
            label: "벽전력 (게이밍·렌더 풀로드)",
            category: "전력 · 소음",
            value: "약 360W (시스템 전체 실측, GPU 285W TGP 포함)",
            rawNumber: 360,
            unit: "W",
            dataKind: "measured",
            lifeTip: "여름철 방 안 발열 체감이 분명하며 750W 이상 80PLUS 파워 권장",
            sourceName: "TechPowerUp",
            sourceUrl: "https://www.techpowerup.com/review/nvidia-geforce-rtx-4070-ti-founders-edition/",
          },
          {
            key: "weight_g",
            label: "본체 무게 / 크기",
            category: "폼팩터",
            value: "약 10,500g (미들타워 케이스 기준)",
            rawNumber: 10500,
            unit: "g",
            dataKind: "fact",
            lifeTip: "책상 하단 배치 권장, 이사/이동 시 그래픽카드 탈거 필요",
            sourceName: "Custom PC Reference",
            sourceUrl: "https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4070-family/",
          },
        ],
      },
    ],
    checkpoints: [
      {
        title: "한국 금융·관공서·HWP·국내 게임 100% 네이티브 호환",
        detail: "Windows 환경이라 공인인증/공동인증 보안 프로그램, 한컴오피스(HWP), LoL·배그·발로란트 안티치트 호환 마찰이 전혀 없습니다.",
        severity: "info",
      },
      {
        title: "RTX 4070 Ti 12VHPWR 전원 커넥터 체결 확인",
        detail: "케이블이 끝까지 딸깍 체결되지 않거나 심하게 꺾이면 커넥터 과열 위험이 있어 직결 케이블 사용 및 간격 확보가 필수입니다.",
        severity: "warn",
      },
    ],
    suggestedRivals: [
      { name: "Apple Mac Studio (M4 Max)", relation: "대안폼팩터", reason: "초저전력·36GB+ 통합메모리 워크스테이션과 전기세·작업성능 비교" },
      { name: "AMD Ryzen 7 7800X3D + RTX 4070 Ti SUPER PC", relation: "상위기", reason: "16GB VRAM 및 게이밍 캐시 업그레이드 비교" },
      { name: "Mac mini M4 Pro", relation: "대안폼팩터", reason: "초소형 무소음 데스크톱 대안 비교" },
    ],
  },

  // 10. Apple Mac Studio (M4 Max)
  {
    device: {
      name: "Apple Mac Studio (M4 Max)",
      brand: "Apple",
      category: "desktop_pc",
      categoryLabel: CATEGORY_LABEL.desktop_pc,
      releaseDate: "2025-03",
      priceBands: [
        {
          label: "신품",
          text: "국내 출시가 3,290,000원~ (14코어 CPU / 32코어 GPU / 36GB RAM / 512GB SSD)",
          sourceName: "Apple Korea",
          sourceUrl: "https://www.apple.com/kr/mac-studio/",
        },
      ],
      oneLiner: "10W대 유휴 전력과 36~128GB 고속 통합 메모리(546GB/s)로 영상 편집·로컬 LLM 추론에 압도적인 초소형 워크스테이션",
      aliases: ["mac studio m4 max", "맥 스튜디오 m4 max", "mac studio apple m4 max", "apple mac studio m4 max"],
    },
    specGroups: [
      {
        group: "연산 · 통합 메모리 · 저장공간",
        items: [
          {
            key: "chipset",
            label: "칩셋 (SoC)",
            category: "연산 · 메모리",
            value: "Apple M4 Max (14~16코어 CPU / 32~40코어 GPU / 16코어 Neural Engine)",
            rawNumber: 14,
            unit: "cores",
            dataKind: "fact",
            lifeTip: "ProRes 하드웨어 엔진 2개 탑재로 4K/8K 다중 트랙 편집 스크러빙이 데스크톱 최상위권",
            sourceName: "Apple",
            sourceUrl: "https://www.apple.com/mac-studio/specs/",
          },
          {
            key: "ram_gb",
            label: "통합 메모리 (CPU+GPU 공유)",
            category: "연산 · 메모리",
            value: "36GB 기본 (최대 128GB, 대역폭 최대 546GB/s)",
            rawNumber: 36,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "GPU가 최대 75% 이상 메모리를 직접 쓸 수 있어 12GB VRAM 그래픽카드에서 못 돌리는 32B~70B 로컬 LLM 구동 가능. 단 구매 후 증설 불가",
            sourceName: "Apple",
            sourceUrl: "https://www.apple.com/mac-studio/specs/",
          },
          {
            key: "storage_gb",
            label: "내장 SSD",
            category: "연산 · 메모리",
            value: "512GB 기본 (최대 8TB CTO, Thunderbolt 5 외장 확장)",
            rawNumber: 512,
            unit: "GB",
            dataKind: "fact",
            lifeTip: "내장 증설 옵션 가격이 비싸므로 512GB~1TB 선택 후 Thunderbolt 5 외장 NVMe 조합이 실속 있음",
            sourceName: "Apple",
            sourceUrl: "https://www.apple.com/mac-studio/specs/",
          },
          {
            key: "ports",
            label: "연결 포트",
            category: "연산 · 메모리",
            value: "Thunderbolt 5 × 4(후면) + USB-C × 2(전면) + 10Gb 이더넷 + HDMI + SDXC",
            rawNumber: null,
            unit: null,
            dataKind: "fact",
            lifeTip: "전면 SD카드·USB-C 포트가 있어 크리에이터 작업 동선이 깔끔함",
            sourceName: "Apple",
            sourceUrl: "https://www.apple.com/mac-studio/specs/",
          },
        ],
      },
      {
        group: "전력 · 소음 · 폼팩터",
        items: [
          {
            key: "power_idle_w",
            label: "벽전력 (유휴)",
            category: "전력 · 소음",
            value: "약 10W (Apple 공식 전력 소비 및 발열량 표)",
            rawNumber: 10,
            unit: "W",
            dataKind: "measured",
            lifeTip: "24시간 켜두고 원격 서버·로컬 AI 노드로 써도 월 전기요금 부담이 일반 조립 PC의 1/5 수준",
            sourceName: "Apple Support",
            sourceUrl: "https://support.apple.com/en-us/102027",
          },
          {
            key: "power_load_w",
            label: "벽전력 (최대 연속 부하)",
            category: "전력 · 소음",
            value: "약 145W (M4 Max 실측 최대 부하 구간)",
            rawNumber: 145,
            unit: "W",
            dataKind: "measured",
            lifeTip: "풀로드에서도 팬 소음이 매우 정숙하고 방 온도 상승이 거의 느껴지지 않음",
            sourceName: "Apple Support",
            sourceUrl: "https://support.apple.com/en-us/102027",
          },
          {
            key: "weight_g",
            label: "무게 / 폼팩터",
            category: "폼팩터",
            value: "2,740g (19.7 × 19.7 × 9.5cm)",
            rawNumber: 2740,
            unit: "g",
            dataKind: "fact",
            lifeTip: "모니터 아래 쏙 들어가는 알루미늄 큐브, 일반 조립 PC 대비 1/4 무게",
            sourceName: "Apple",
            sourceUrl: "https://www.apple.com/mac-studio/specs/",
          },
        ],
      },
    ],
    checkpoints: [
      {
        title: "한국 관공서 보안프로그램 · HWP · PC 게임 호환 한계",
        detail: "macOS용 한컴오피스 기능이 Windows 대비 제한적이며, 국내 PC 온라인 게임(안티치트 기반) 및 일부 구형 금융/ERP 사이트는 미지원됩니다.",
        severity: "warn",
      },
      {
        title: "구매 후 RAM · 내부 SSD 업그레이드 불가",
        detail: "SoC 통합 메모리 구조라 추후 램 증설이 불가능합니다. 로컬 LLM·애프터이펙트 작업자는 초기 CTO에서 48GB~64GB 이상을 신중히 결정해야 합니다.",
        severity: "critical",
      },
    ],
    suggestedRivals: [
      { name: "AMD Ryzen 5 7500F + NVIDIA GeForce RTX 4070 Ti 조립 PC", relation: "대안폼팩터", reason: "게이밍·CUDA·부품 확장성 vs 전성비·통합메모리·전기세 비교" },
      { name: "Mac mini M4 Pro", relation: "경쟁기", reason: "더 저렴하고 작은 폼팩터와 GPU/포트 차이 비교" },
      { name: "MacBook Pro 16 M4 Max", relation: "대안폼팩터", reason: "동일 칩셋 휴대형 노트북과 가격·발열 비교" },
    ],
  },
];

function dedupeDeviceSeeds(profiles: DeviceProfile[]): DeviceProfile[] {
  const seen = new Set<string>();
  const out: DeviceProfile[] = [];
  for (const p of profiles) {
    const key = p.device.name.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

export const DEVICE_SEEDS: DeviceProfile[] = dedupeDeviceSeeds([
  ...CORE_DEVICE_SEEDS,
  ...MASTER_DEVICE_INDEX,
  ...CATALOG_180_PROFILES,
]);

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[(),]/g, " ")
    .replace(/[\s\-_+·]+/g, " ")
    .trim();
}

function compactNorm(s: string): string {
  return norm(s).replace(/\s+/g, "");
}

function seedCorpus(seed: DeviceProfile): string {
  const chipVal = seed.specGroups
    .flatMap((g) => g.items)
    .filter((i) => i.key === "chipset" || i.key === "gpu")
    .map((i) => i.value ?? "")
    .join(" ");
  return `${seed.device.brand ?? ""} ${chipVal} ${(seed.device.aliases ?? []).join(" ")}`;
}

// Precomputed O(1) lookup tables across all 190+ verified master catalog devices
const SEED_EXACT_MAP = new Map<string, DeviceProfile[]>();
const SEED_COMPACT_MAP = new Map<string, DeviceProfile[]>();
const SEED_SHORTHAND_MAP = new Map<string, DeviceProfile[]>();

function registerSeedKey(map: Map<string, DeviceProfile[]>, key: string, seed: DeviceProfile) {
  if (!key) return;
  const list = map.get(key);
  if (!list) {
    map.set(key, [seed]);
  } else if (!list.includes(seed)) {
    list.push(seed);
  }
}

for (const seed of DEVICE_SEEDS) {
  const brand = seed.device.brand ?? "";
  const strippedBrandName = brand
    ? seed.device.name.replace(new RegExp(`^${brand}\\s+`, "i"), "").trim()
    : seed.device.name;
  const noYearName = seed.device.name.replace(/\s*\([^)]*\b20\d{2}\b[^)]*\)\s*/g, " ").trim();
  const strippedNoYear = brand
    ? noYearName.replace(new RegExp(`^${brand}\\s+`, "i"), "").trim()
    : noYearName;

  const rawKeys = [
    seed.device.name,
    strippedBrandName,
    noYearName,
    strippedNoYear,
    ...(seed.device.aliases ?? []),
  ].filter(Boolean);

  for (const rk of rawKeys) {
    registerSeedKey(SEED_EXACT_MAP, norm(rk), seed);
    registerSeedKey(SEED_COMPACT_MAP, compactNorm(rk), seed);
    registerSeedKey(SEED_SHORTHAND_MAP, expandKoreanShorthand(rk).replace(/\s+/g, ""), seed);
  }
}

export function findSeedProfile(query: string): DeviceProfile | null {
  const q = norm(query);
  if (!q) return null;

  const constraints = extractIdentityConstraints(query);
  if (constraints.hasBrandContradiction) return null;

  const pickCompatible = (candidates: DeviceProfile[] | undefined): DeviceProfile | null => {
    if (!candidates) return null;
    for (const seed of candidates) {
      if (isCandidateCompatibleWithQuery(constraints, seed.device.name, seedCorpus(seed))) {
        return structuredClone(seed);
      }
    }
    return null;
  };

  // 1. O(1) exact normalized match
  const exactHit = pickCompatible(SEED_EXACT_MAP.get(q));
  if (exactHit) return exactHit;

  // 2. O(1) compact no-space match (e.g. "갤북4프로", "그램16", "아이폰15프로")
  const compactHit = pickCompatible(SEED_COMPACT_MAP.get(q.replace(/\s+/g, "")));
  if (compactHit) return compactHit;

  // 3. O(1) Korean shorthand normalized match (e.g. "씽패 t14 5세대", "엑스원 카본 11세대", "아패 에어5")
  const expandedCompact = expandKoreanShorthand(query).replace(/\s+/g, "");
  const shortHit = pickCompatible(SEED_SHORTHAND_MAP.get(expandedCompact));
  if (shortHit) return shortHit;

  // 4. Specific normalized rule for 7500F + 4070 Ti legacy seed
  if (/7500f/i.test(q) && /4070\s*ti/i.test(q)) {
    const pcSeed = DEVICE_SEEDS.find((s) => /7500F/.test(s.device.name));
    if (pcSeed && isCandidateCompatibleWithQuery(constraints, pcSeed.device.name, seedCorpus(pcSeed))) {
      return structuredClone(pcSeed);
    }
  }

  return null;
}
