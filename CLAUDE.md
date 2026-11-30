# DELTA. — 오픈월드 하드웨어 해부·비교 엔진

## 최상위 강제 참조 스킬 9종 (매 UI·기능 작업 전 반드시 선열람 및 준수)

### 1) 프로젝트 기능 코어 스킬 (3종 — 로컬)
- `.claude/skills/openworld-hardware-grounding/SKILL.md` — 스펙 수집·가짜 점수 0%·그라운딩/폴백·줄글 차단
- `.claude/skills/youtube-real-video-resolver/SKILL.md` — 실존 유튜브 리졸브·Lite Facade 플레이어
- `.claude/skills/device-ingest-and-delta-engine/SKILL.md` — 단일↔비교 분기·델타 엔진·OS 스펙 파서

### 2) 프로젝트 다크 테크 디자인 · 3D 별자리 모션 스킬 (2종 — 로컬)
- `.claude/skills/dark-telemetry-industrial/SKILL.md` — Linear×Resend×Nothing×KREAM Dark 4단계 옵시디언·1px 헤어라인·단일 시그널(`#FF4F00`)·`100dvh` 제로스크롤 조종석 헌법(양산형 보라 그라데이션·`shadow-lg`·네온 글로우 전면 금지)
- `.claude/skills/spatial-constellation-physics/SKILL.md` — AI IQ 3D×Artificial Analysis 60fps 회전 3D 다축 별자리 좌표계·관성 감쇠(`0.92`)·Painter Z정렬·A→B 3D 벡터($\vec{\Delta}$)·`380ms` 축 모드 보간

### 3) 전역 디자인 · 물리 모션 · 시각 검수 스킬 (4종 — 전역)
- `~/.gemini/skills/tactile-motion-physics/SKILL.md` — GPU 가속 60fps 물리 감속 커브·슬라이딩 캡슐 탭·`prefers-reduced-motion`
- `~/.gemini/skills/culture-editorial-typography/SKILL.md` — Pretendard + JetBrains Mono·`tabular-nums`·`word-break: keep-all`·명도 대비 4.5:1+·이모지 0%
- `~/.gemini/skills/reference-visual-qa/SKILL.md` — 레퍼런스 1:1 실측 이식 및 완료 전 Playwright `1440×900` · `3840×2160` · `390×844` 스크린샷 직접 육안 검수(`Read`) 의무
- `~/.gemini/skills/taste-skill/SKILL.md` — 안티-슬롭 하이엔드 프로덕트 완성도 기준

## 규칙
- `.env.local` 비밀키 원문 출력 금지. 다른 프로젝트 폴더 수정 금지.
- 기존 정상 기능(`parseMyDevice.ts`, `markets.ts`, `youtube.ts`, `LiteYouTube.tsx`, 91/91 테스트) Zero-Regression 보존.
- 마감 게이트: `npx tsc --noEmit` → `npx vitest run` → `npm run build`. 개발 서버: `npm run dev` (port 3005).
- `tests/live.*.test.ts`는 실제 YouTube·Wikipedia·Geekbench·Gemini 네트워크를 호출한다(오프라인이면 실패로 보고).
