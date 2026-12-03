# DELTA.

**KREAM 테크·리퍼비시 상세페이지 하단에 붙는 실측 스펙 · 3D 체급 비교 모듈.**
기기명이나 KREAM 상품명(`[S등급] 리퍼비시 2024 맥미니 M4 512기가 SSD …`)을 넣으면 해외 공식 사양서와 벤치마크 DB를 결합해, 지어낸 환산 점수 없이 실제 측정 수치만으로 단독 체급과 1:1 차이(`1.8배 빠름`, `240g 더 가벼움`)를 보여줍니다.

- 실서버: https://delta-versus.rlawlstjr346.workers.dev
- 스택: Next.js 16 (App Router) · React 19 · TypeScript · Cloudflare Workers (OpenNext) · Cloudflare D1 · Tavily · Gemini

## 핵심 아키텍처

### 1. 3계층 해외 사양서 · 벤치 DB 결합 파이프라인 (`lib/search.ts`)

| 계층 | 역할 | 구현 |
|---|---|---|
| 1계층 | 칩 벤치마크 DB | D1 `chip_benchmarks` (Geekbench 6 Single/Multi/GPU, Cinebench R23, 3DMark Time Spy). 칩 이름으로 0ms 결합하고, 미등재 신형 칩만 웹에서 보강한 뒤 D1에 적재 (`lib/bench.ts`) |
| 2계층 | 계보 판별 | D1 `alias_dictionary`(한↔영 별칭) + Wikipedia `action=parse`로 "씽크패드 x1" 같은 포괄 시리즈를 실제 하위 모델 목록과 대표 모델로 확정 (`lib/lineage.ts`) |
| 3계층 | 카테고리별 황금 도메인 | Lenovo PSREF PDF(Intel·AMD 플랫폼 분리 수집) · EveryMac · GSMArena · Notebookcheck · DPReview 등에서 원문을 모아 Gemini가 세대 × CPU/GPU 옵션 × 무게·배터리·밝기로 구조화 (`lib/normalize.ts`) |

- 벤치마크 수치는 받아온 문서 본문에 그 숫자가 실제로 적혀 있을 때만 남깁니다.
- 결과(`found: true`만)는 D1 `device_cache`에 저장되어 다음 검색부터 즉시 응답합니다.

### 2. 무-Roll 3D 턴테이블 그래프 (`components/Graph3D.tsx`)

- 의존성 없는 SVG 3D 투영. Yaw·Pitch만 쓰고 Roll은 0으로 고정해 축이 뒤집히지 않습니다.
- `성능`(싱글·멀티·그래픽) / `물리`(무게·배터리·밝기 등) 3축 전환. 벤치가 없는 기기는 자동으로 상세 스펙 3D로 시작합니다.
- 1:1 비교 시 두 점 사이 벡터와 `3축 합산 +N%` 배지 표시. 드래그 회전, 휠·버튼 확대, 축 클릭 포커스.

### 3. 실측 시트 (`lib/compare.ts`, `components/Views.tsx`)

- 막대는 카테고리 현실 상한(GB6 싱글 5,000 · 멀티 32,000 · R23 40,000 · GPU 25,000/120,000/320,000) 대비 비율로 그려 단독 조회에서도 체급이 보입니다.
- 실측 비율로 성향 태그(`단일 반응속도 특화`, `멀티 작업 특화`, `그래픽 연산 특화`, `전성비 · 경량 특화`, `고성능 올라운드`)를 도출합니다.
- 1:1 비교에서 1.15배 이상 차이가 나면 배수 배지를 붙입니다.

### 4. 선언형 모델 확장 — `models:sync`

`data/kream-models.json`에 모델명(KREAM 상품명 그대로 가능)만 추가하고 동기화하면, 실서버 파이프라인으로 검증한 결과를 로컬·원격 D1에 적재합니다.

```bash
npm run models:sync                                  # 목록 전체 중 미적재 모델 동기화
node scripts/add-models.mjs "ThinkPad T14 Gen 5"     # 목록 추가 + 검증 + D1 적재
node scripts/add-models.mjs --refresh "맥미니 m4"    # 강제 재수집
node scripts/add-models.mjs --dry-run                # 등록 목록만 확인
```

## URL과 임베드

| 용도 | URL |
|---|---|
| 단독 조회 | `/?q=맥미니+m4` |
| 1:1 비교 | `/?a=맥북+프로+14+M6&b=[S등급]+맥북+프로+14+M4` |
| 그래프 임베드 (단독) | `/embed?q=Apple+Mac+mini` |
| 그래프 임베드 (비교) | `/embed?a=Nikon+Z9&b=Nikon+D850` |

선택 옵션도 URL에 남습니다(단독 `&v=…&cpu=…&ram=…`, 비교 `&a.cpu=…&b.ram=…`).

임베드 페이지는 높이가 바뀔 때마다 부모 창에 `DELTA_EMBED_HEIGHT` 메시지를 보냅니다.

```html
<iframe
  id="delta-embed"
  src="https://delta-versus.rlawlstjr346.workers.dev/embed?a=Nikon+Z9&b=Nikon+D850"
  style="width:100%;border:0"
  height="560"
  loading="lazy"
  title="DELTA. 실측 체급 비교"
></iframe>
<script>
  window.addEventListener("message", (e) => {
    if (e.origin !== "https://delta-versus.rlawlstjr346.workers.dev") return;
    if (e.data?.type === "DELTA_EMBED_HEIGHT") document.getElementById("delta-embed").height = e.data.height;
  });
</script>
```

## API

| 엔드포인트 | 설명 |
|---|---|
| `GET /api/v1/spec?q=…[&stream=1][&refresh=1]` | 기기 사양 조회. `stream=1`이면 진행 단계를 NDJSON으로 전송 |
| `GET /api/v1/suggest?q=…` | 실시간 자동완성 |
| `GET /api/v1/chips?q=…&part=cpu\|gpu` | D1 칩 벤치마크 검색 (칩 변경 슬롯) |
| `POST /api/v1/bench` | 지정 칩 벤치마크 조회·보강 |

## 로컬 실행

```bash
npm install
# .dev.vars 에 TAVILY_API_KEY, GEMINI_API_KEY 설정 (커밋 금지)
npm run dev                # http://localhost:3005
```

D1 초기화와 사전 적재:

```bash
npx wrangler d1 migrations apply delta-versus-db --local
node scripts/seed-d1.mjs --local   # Geekbench 6 · Notebookcheck 벤치, Wikidata 별칭 적재
```

## 품질 게이트 · 배포

```bash
npx next typegen && npx tsc --noEmit && npx vitest run && npm run build
npx opennextjs-cloudflare build
npx wrangler deploy
```

`tests/live.*.test.ts`는 실제 Tavily·Gemini 파이프라인을 호출하므로 기본 실행에서는 건너뛰고, `LIVE=1 TAVILY_API_KEY=… GEMINI_API_KEY=… npx vitest run tests/live.pipeline.test.ts`로 따로 실행합니다.

## 디렉터리

```
app/            페이지(/, /embed)와 API 라우트(/api/v1/*)
components/     DeltaApp · Views(단독/비교 시트) · Graph3D · Parts(세대·옵션 선택) · ui
lib/            search(파이프라인) · lineage · bench · normalize · derive · compare · kream · cache
data/           kream-models.json (선언형 모델 목록)
migrations/     D1 스키마
scripts/        seed-d1.mjs · add-models.mjs
tests/          vitest 단위 테스트
```
