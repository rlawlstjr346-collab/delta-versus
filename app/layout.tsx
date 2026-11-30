import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://delta-versus.workers.dev"),
  title: "DELTA. — 기기 스펙 · 체감 비교",
  description:
    "노트북, 스마트폰, 태블릿, 그래픽카드, 헤드폰, 카메라까지 어려운 숫자 대신 실생활 체감으로 한눈에 비교하세요.",
  openGraph: {
    title: "DELTA. — 기기 스펙 · 체감 비교",
    description: "지금 쓰는 기기와 바꿀 기기의 실생활 체감 차이를 한눈에 비교합니다.",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "DELTA. 기기 스펙 체감 비교" }],
    type: "website",
    locale: "ko_KR",
  },
  twitter: {
    card: "summary_large_image",
    title: "DELTA. — 기기 스펙 · 체감 비교",
    description: "지금 쓰는 기기와 바꿀 기기의 실생활 체감 차이를 한눈에 비교합니다.",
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
      </head>
      <body>{children}</body>
    </html>
  );
}
