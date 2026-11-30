import type { CategoryKey, VideoBucket } from "./types";

export interface BucketQuerySpec {
  bucket: VideoBucket;
  label: string;
  query: string;
  relevanceTargets: string[];
}

const DOMAIN_TEST_KEYWORDS: Record<CategoryKey, { ko: string; global: string; labelKo: string }> = {
  headphone: { ko: "노캔 음질 통화 테스트", global: "ANC sound test microphone", labelKo: "노캔 · 음질 · 통화 실측" },
  earbuds: { ko: "노캔 음질 통화 테스트", global: "ANC sound test call quality", labelKo: "노캔 · 음질 · 통화 실측" },
  music_instrument: { ko: "사운드 데모 패드 워크플로우", global: "sound demo workflow beatmaking", labelKo: "사운드 데모 · 워크플로우" },
  audio_interface: { ko: "프리앰프 노이즈 레이턴시 테스트", global: "preamp noise floor latency test", labelKo: "프리앰프 · 레이턴시 실측" },
  phone: { ko: "카메라 발열 배터리 테스트", global: "camera battery thermals test", labelKo: "발열 · 밝기 · 배터리 실측" },
  tablet: { ko: "필기 발열 야외밝기 배터리 테스트", global: "display gaming battery stylus test", labelKo: "화면 · 필기 · 배터리 실측" },
  laptop: { ko: "벤치마크 소음 발열 배터리 테스트", global: "benchmark thermals fan noise battery", labelKo: "벤치마크 · 소음 · 발열" },
  desktop_pc: { ko: "벤치마크 소비전력 소음 테스트", global: "benchmark power consumption noise test", labelKo: "벤치마크 · 전력 · 소음" },
  mini_pc: { ko: "벤치마크 소음 소비전력 테스트", global: "benchmark fan noise power test", labelKo: "성능 · 소음 · 소비전력" },
  nas: { ko: "소비전력 소음 전송속도 테스트", global: "power consumption noise throughput test", labelKo: "전력 · 소음 · 속도 실측" },
  camera_digital: { ko: "AF 색감 저조도 샘플", global: "autofocus low light sample photos", labelKo: "AF · 색감 · 실촬영 샘플" },
  camera_film: { ko: "결과물 사진 필름 샘플 후기", global: "sample photos film review test", labelKo: "실촬영 결과물 · 필름 샘플" },
  action_cam: { ko: "야간 화질 손떨방 발열 테스트", global: "low light stabilization overheating test", labelKo: "야간 · 손떨방 · 발열 실측" },
  lens: { ko: "해상력 보케 AF 테스트", global: "sharpness bokeh autofocus test", labelKo: "해상력 · 보케 · AF 테스트" },
  monitor: { ko: "밝기 색감 잔상 실측 리뷰", global: "brightness color accuracy response time", labelKo: "밝기 · 색감 · 잔상 실측" },
  keyboard: { ko: "타건음 키감 레이턴시 테스트", global: "sound test typing latency review", labelKo: "타건음 · 키감 · 반응속도" },
  drone: { ko: "비행 바람 화질 테스트", global: "flight wind resistance camera test", labelKo: "비행 · 내풍 · 화질 테스트" },
  umpc: { ko: "게임 프레임 발열 배터리 테스트", global: "gaming fps thermals battery test", labelKo: "게임 프레임 · 발열 · 배터리" },
  wearable: { ko: "심박 GPS 정확도 배터리 테스트", global: "heart rate GPS accuracy battery test", labelKo: "센서 정확도 · 배터리 실측" },
  generic: { ko: "실측 테스트 리뷰", global: "hands on test benchmark", labelKo: "실측 · 테스트" },
};

export function buildVideoQueries(params: {
  mode: "single" | "compare";
  a: string;
  b?: string | null;
  category: CategoryKey;
  lang: "ko" | "global";
}): BucketQuerySpec[] {
  const { mode, a, b, category, lang } = params;
  const domain = DOMAIN_TEST_KEYWORDS[category] ?? DOMAIN_TEST_KEYWORDS.generic;

  if (mode === "compare" && b) {
    return [
      {
        bucket: "versus",
        label: "A vs B 직접 비교",
        query: lang === "ko" ? `${a} vs ${b} 비교` : `${a} vs ${b} comparison`,
        relevanceTargets: [a, b],
      },
      {
        bucket: "testA",
        label: `${a} — ${domain.labelKo}`,
        query: lang === "ko" ? `${a} ${domain.ko}` : `${a} ${domain.global}`,
        relevanceTargets: [a],
      },
      {
        bucket: "testB",
        label: `${b} — ${domain.labelKo}`,
        query: lang === "ko" ? `${b} ${domain.ko}` : `${b} ${domain.global}`,
        relevanceTargets: [b],
      },
    ];
  }

  return [
    {
      bucket: "review",
      label: "종합 리뷰",
      query: lang === "ko" ? `${a} 리뷰 실사용` : `${a} review`,
      relevanceTargets: [a],
    },
    {
      bucket: "issues",
      label: "단점 · 롱텀 후기",
      query: lang === "ko" ? `${a} 단점 후기 장기사용` : `${a} long term review cons issues`,
      relevanceTargets: [a],
    },
    {
      bucket: "test",
      label: domain.labelKo,
      query: lang === "ko" ? `${a} ${domain.ko}` : `${a} ${domain.global}`,
      relevanceTargets: [a],
    },
  ];
}
