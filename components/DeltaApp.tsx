"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Device } from "@/lib/schema";
import type { SearchResult, Stage } from "@/lib/spec-search";
import SearchBox from "./SearchBox";
import SpecSheet, { type SideState } from "./SpecSheet";

export interface Initial {
  a: string;
  b: string;
  sa: string;
  sb: string;
}

export type FetchState =
  | { phase: "loading"; stage: Stage | null; startedAt: number }
  | { phase: "found"; device: Device; cached: boolean; stale?: boolean }
  | { phase: "not_found"; message: string }
  | { phase: "error"; message: string; suggestions?: string[] };

const EXAMPLES = [
  { cat: "노트북", q: "맥북프로 m2" },
  { cat: "데스크톱", q: "맥미니 m5" },
  { cat: "스마트폰", q: "갤럭시 S25" },
  { cat: "카메라", q: "소니 a7c2" },
  { cat: "그래픽카드", q: "RTX 5080" },
];

export const STAGES: Stage[] = ["identify", "collect", "compose", "verify"];

/**
 * NDJSON 스트림으로 실제 진행 단계를 받아온다.
 * 대기 상태는 effect 를 기다리지 않고 렌더 중에 요청 키로 파생한다 → Enter·클릭과 같은 커밋(1프레임)에서 이전 화면이 대기 화면으로 바뀐다.
 */
function useDevice(query: string, nonce: number, refresh: boolean): FetchState | null {
  const key = query ? `${query}\u0000${nonce}\u0000${refresh}` : "";
  const [state, setState] = useState<{ key: string; s: FetchState } | null>(null);
  // 요청 키마다 경과 타이머 기준 시각 (Date.now 는 키가 바뀔 때만 다시 읽는다)
  // eslint-disable-next-line react-hooks/purity
  const startedAt = useMemo(() => Date.now(), [key]);
  useEffect(() => {
    if (!key) return;
    const ac = new AbortController();
    const put = (s: FetchState) => setState({ key, s });
    (async () => {
      try {
        const res = await fetch(`/api/v1/spec?stream=1&q=${encodeURIComponent(query)}${refresh ? "&refresh=1" : ""}`, { signal: ac.signal });
        if (!res.body) throw new Error("no body");
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        let result: SearchResult | null = null;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const lineStr = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!lineStr) continue;
            const msg = JSON.parse(lineStr) as { type: "stage"; stage: Stage } | { type: "result"; result: SearchResult };
            if (msg.type === "stage") put({ phase: "loading", stage: msg.stage, startedAt });
            else result = msg.result;
          }
        }
        if (!result) throw new Error("no result");
        if (result.status === "found") put({ phase: "found", device: result.device, cached: result.cached, stale: result.stale });
        else if (result.status === "not_found") put({ phase: "not_found", message: result.message });
        else put({ phase: "error", message: result.message, suggestions: result.suggestions });
      } catch (e) {
        if (ac.signal.aborted) return;
        void e;
        put({ phase: "error", message: "네트워크 연결이 불안정합니다. 다시 시도해 주세요." });
      }
    })();
    return () => ac.abort();
    // query · refresh 는 key 에 포함된다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!key) return null;
  if (!state || state.key !== key) return { phase: "loading", stage: null, startedAt };
  return state.s;
}

interface Slot {
  query: string;
  sel: string;
  nonce: number;
  refresh: boolean;
}

const slot = (query: string, sel = ""): Slot | null => (query ? { query, sel, nonce: 0, refresh: false } : null);

function buildUrl(embed: boolean, a: Slot | null, b: Slot | null): string {
  const base = embed ? "/embed" : "/";
  const p = new URLSearchParams();
  if (a && b) {
    p.set("a", a.query);
    p.set("b", b.query);
    if (a.sel) p.set("sa", a.sel);
    if (b.sel) p.set("sb", b.sel);
  } else if (a) {
    p.set("q", a.query);
    if (a.sel) p.set("sa", a.sel);
  }
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

export default function DeltaApp({ embed, initial }: { embed: boolean; initial: Initial }) {
  const [a, setA] = useState<Slot | null>(() => slot(initial.a, initial.sa));
  const [b, setB] = useState<Slot | null>(() => (initial.a ? slot(initial.b, initial.sb) : null));
  const fa = useDevice(a?.query ?? "", a?.nonce ?? 0, a?.refresh ?? false);
  const fb = useDevice(b?.query ?? "", b?.nonce ?? 0, b?.refresh ?? false);
  const pushNext = useRef(false);

  // URL 동기화 (기기 변경은 push, 사양 변경은 replace)
  useEffect(() => {
    const url = buildUrl(embed, a, b);
    if (url === window.location.pathname + window.location.search) return;
    if (pushNext.current) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
    pushNext.current = false;
  }, [a, b, embed]);

  useEffect(() => {
    const onPop = () => {
      const p = new URLSearchParams(window.location.search);
      const qa = p.get("q") || p.get("a") || "";
      setA(slot(qa, p.get("sa") ?? ""));
      setB(qa ? slot(p.get("b") ?? "", p.get("sb") ?? "") : null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const go = useCallback((q: string) => {
    pushNext.current = true;
    setA(slot(q));
    setB(null);
    window.scrollTo({ top: 0 });
  }, []);

  const loadings = [fa, fb].filter((f): f is Extract<FetchState, { phase: "loading" }> => f?.phase === "loading");
  // 진행 바: 가장 늦은 쪽 단계 기준 (단계 수신 전에도 즉시 표시)
  const progress = loadings.length ? Math.min(...loadings.map((f) => (f.stage ? STAGES.indexOf(f.stage) + 1 : 0.4))) / (STAGES.length + 0.6) : 0;

  const sides: SideState[] = [];
  if (a) sides.push({ query: a.query, sel: a.sel, fetch: fa ?? { phase: "loading", stage: null, startedAt: 0 } });
  if (b) sides.push({ query: b.query, sel: b.sel, fetch: fb ?? { phase: "loading", stage: null, startedAt: 0 } });

  const setSel = (i: number, sel: string) => (i === 0 ? setA((s) => (s ? { ...s, sel } : s)) : setB((s) => (s ? { ...s, sel } : s)));
  const retry = (i: number, refresh: boolean) =>
    (i === 0 ? setA : setB)((s) => (s ? { ...s, nonce: s.nonce + 1, refresh } : s));

  return (
    <>
      {loadings.length > 0 && (
        <div className="loadbar" role="progressbar" aria-label="검색 진행" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          <span className="loadbar-fill" style={{ transform: `scaleX(${Math.max(0.08, progress)})` }} />
        </div>
      )}
      {!embed && a && <GlobalNav onSearch={go} names={sides.map((s) => (s.fetch.phase === "found" ? s.fetch.device.name : s.query))} />}
      {!a ? (
        <Home onSearch={go} />
      ) : (
        <SpecSheet
          embed={embed}
          sides={sides}
          onSelect={setSel}
          onRetry={(i) => retry(i, false)}
          onRefresh={(i) => retry(i, true)}
          onReplace={(i, q) => {
            pushNext.current = true;
            (i === 0 ? setA : setB)(slot(q));
          }}
          onAddCompare={(q) => {
            pushNext.current = true;
            setB(slot(q));
          }}
          onRemoveCompare={(i) => {
            pushNext.current = true;
            if (i === 0) {
              setA(b);
              setB(null);
            } else setB(null);
          }}
        />
      )}
    </>
  );
}

function GlobalNav({ onSearch, names }: { onSearch: (q: string) => void; names: string[] }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 180);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return (
    <header className="gnav">
      <div className="gnav-in">
        <a className="wordmark sm" href="/" aria-label="DELTA. 홈">
          DELTA.
        </a>
        <p className={`gnav-names${scrolled ? " on" : ""}`} aria-hidden={!scrolled}>
          {names.join("  vs  ")}
        </p>
        <div className="gnav-search">
          <SearchBox size="sm" onSubmit={onSearch} placeholder="다른 기기 검색" />
        </div>
      </div>
    </header>
  );
}

function Home({ onSearch }: { onSearch: (q: string) => void }) {
  return (
    <main className="home">
      <div className="home-in fade-in">
        <p className="wordmark">DELTA.</p>
        <h1 className="home-h1">모든 테크 기기, 공식 스펙과 실측 성능으로 한눈에.</h1>
        <SearchBox size="lg" onSubmit={onSearch} autoFocus placeholder="예: 맥북프로 m2, RTX 5080" />
        <ul className="chips" aria-label="검색 예시">
          {EXAMPLES.map((e) => (
            <li key={e.q}>
              <button type="button" onClick={() => onSearch(e.q)}>
                <span className="chip-cat">{e.cat}</span>
                {e.q}
              </button>
            </li>
          ))}
        </ul>
        <p className="home-note">제조사 공식 스펙 문서와 Geekbench 6 공개 측정값을 실시간으로 찾아 정리합니다.</p>
      </div>
    </main>
  );
}
