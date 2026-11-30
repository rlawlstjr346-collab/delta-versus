# DELTA. — 초직관 하드웨어 스펙 · 체감 비교 서비스

## 최상위 강제 참조 스킬 8종 (매 UI·기능 작업 전 반드시 선열람 및 준수)

### 1) 프로젝트 최상위 화이트 UI 헌법 (1종 — 로컬)
- `.claude/skills/apple-kream-clarity/SKILL.md` — **Apple 기기 비교 × KREAM × 토스 스타일 화이트 카드 UI 헌법**: 맑은 쿨 화이트 배경(`#F5F5F7`) + 순백 카드(`#FFFFFF`, `20~24px`) + 고대비 잉크(`#111111`/`#4B5563`) + 일상 한국어(개발자 용어 0%) + 4단 Progressive Disclosure + 전문용어 호버 툴팁. (기존 다크 3D 계기판·터미널 모달 강제 조항 해제됨; 이전 버전은 `archive/v5-dark-3d` 브랜치에 보관)

### 2) 프로젝트 백엔드 코어 스킬 (3종 — 로컬)
- `.claude/skills/openworld-hardware-grounding/SKILL.md` — 스펙 수집·가짜 점수 0%·그라운딩/폴백·줄글 차단
- `.claude/skills/youtube-real-video-resolver/SKILL.md` — 실존 유튜브 리졸브·Lite Facade 플레이어
- `.claude/skills/device-ingest-and-delta-engine/SKILL.md` — 단일↔비교 분기·델타 엔진·OS 스펙 파서

### 3) 전역 디자인 · 물리 모션 · 시각 검수 스킬 (4종 — 전역)
- `~/.gemini/skills/tactile-motion-physics/SKILL.md` — GPU 가속 60fps 물리 감속 커브·슬라이딩 캡슐 탭·`prefers-reduced-motion`
- `~/.gemini/skills/culture-editorial-typography/SKILL.md` — Pretendard + `tabular-nums`·`word-break: keep-all`·명도 대비 4.5:1+(본문 7:1+)·이모지 0%
- `~/.gemini/skills/reference-visual-qa/SKILL.md` — 레퍼런스 실측 이식 및 완료 전 Playwright `390×844` · `1440×900` · `3840×2160` 스크린샷 직접 육안 검수(`Read`) 의무
- `~/.gemini/skills/taste-skill/SKILL.md` — 안티-슬롭 하이엔드 프로덕트 완성도 기준

## 규칙
- `.env.local` 비밀키 원문 출력 금지. 다른 프로젝트 폴더 수정 금지.
- 백엔드 엔진(`/api/analyze`, `/api/videos`, `lib/benchmarks/*`, `lib/pipeline.ts`, `lib/compare.ts`, `lib/parseMyDevice.ts`, `lib/markets.ts`, `lib/youtube.ts`, `lib/cache.ts`, 무-KV Cloudflare Workers 설정) 100% Zero-Regression 보존.
- 마감 게이트: `npx tsc --noEmit` → `npx vitest run` → `npm run build` → `npx opennextjs-cloudflare build`. 개발 서버: `npm run dev` (port 3005).
- `tests/live.*.test.ts`는 실제 YouTube·Wikipedia·Geekbench·Gemini 네트워크를 호출한다(오프라인이면 실패로 보고).
