import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://delta-versus.rlawlstjr346.workers.dev"),
  title: "DELTA. — 테크 기기 성능 · 벤치마크 · 3D 체급 비교",
  description:
    "모델명 하나로 공인 벤치마크 · 3D 체급 포지션 · 세부 하드웨어 제원을 한눈에 확인하고 원하는 기기와 1:1로 대조하세요.",
  openGraph: {
    title: "DELTA. — 테크 기기 성능 · 벤치마크 · 3D 체급 비교",
    description:
      "모델명 하나로 공인 벤치마크 · 3D 체급 포지션 · 세부 하드웨어 제원을 확인하고 원하는 기기와 1:1로 비교합니다.",
    type: "website",
    locale: "ko_KR",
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
