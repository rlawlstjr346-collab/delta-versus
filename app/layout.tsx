import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://delta-versus.workers.dev"),
  title: "DELTA. — 3D 하드웨어 텔레메트리 · 실측 비교 워크벤치",
  description:
    "다크 3D 별자리 좌표계와 실측 벤치마크(Geekbench 6 · Cinebench R23 · 3DMark · 디스플레이 광학 · 배터리 · 무게)로 모든 하드웨어를 입체 해부·비교하는 정밀 텔레메트리 조종석",
  openGraph: {
    title: "DELTA. — 3D 하드웨어 텔레메트리 · 실측 비교 워크벤치",
    description: "실측 벤치마크 3D 좌표계 · 기변 체감 판독기",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "DELTA. 3D Hardware Telemetry Workbench" }],
    type: "website",
    locale: "ko_KR",
  },
  twitter: {
    card: "summary_large_image",
    title: "DELTA. — 3D 하드웨어 텔레메트리 · 실측 비교 워크벤치",
    description: "실측 벤치마크 3D 좌표계 · 기변 체감 판독기",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
