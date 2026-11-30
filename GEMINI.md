# DELTA. — 오픈월드 하드웨어 해부·비교 엔진

## 강제 참조 프로젝트 스킬 (매 작업 적용)
- `.gemini/skills/openworld-hardware-grounding/SKILL.md` — 스펙 수집·가짜 점수 0%·그라운딩/폴백
- `.gemini/skills/youtube-real-video-resolver/SKILL.md` — 실존 유튜브 리졸브·Lite Facade 플레이어
- `.gemini/skills/device-ingest-and-delta-engine/SKILL.md` — 단일↔비교 분기·델타 엔진·OS 스펙 파서

## 규칙
- `.env.local` 비밀키 원문 출력 금지. 다른 프로젝트 폴더 수정 금지.
- 1단계: 장식보다 기능 완결성. 기능형 워크벤치 UI.
- 마감 게이트: `npx tsc --noEmit` → `npx vitest run` → `npm run build`. 개발 서버: `npm run dev` (port 3005).
- `tests/live.*.test.ts`는 실제 YouTube·Wikipedia·Gemini 네트워크를 호출한다(오프라인이면 실패로 보고).
