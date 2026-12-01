import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://delta-versus.rlawlstjr346.workers.dev"),
  title: "DELTA. — 3D 체급 포지셔닝 · 리퍼비시 스펙 검수",
  description:
    "내 기기를 입력하면 3D 공간에서 동급 리퍼비시 라인업 속 체급 위치를 즉시 확인하고, 6대 핵심 제원과 하드웨어 기반 검수 포인트를 1화면에서 대조합니다.",
  openGraph: {
    title: "DELTA. — 3D 체급 포지셔닝 · 리퍼비시 스펙 검수",
    description: "내 기기 입력 시 3D 체급 포지셔닝과 6대 핵심 제원 · 리퍼비시 검수 포인트를 즉시 비교합니다.",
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
