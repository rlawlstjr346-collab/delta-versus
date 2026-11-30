import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DELTA. — 오픈월드 하드웨어 해부 · 비교 엔진",
  description:
    "카테고리 제한 없이 어떤 하드웨어든 실측 스펙·체감 번역·한국 로컬 체크포인트·실존 유튜브 리뷰·1:1 델타 비교를 한 화면에서 검증하는 워크벤치",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
