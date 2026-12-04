"use client";

import { useEffect, useRef, useState } from "react";

interface Item {
  label: string;
  query: string;
  sub?: string;
}

/** [테크기기 비교] 글래스 팝오버 — Spotlight 검색 + 같은 군 경쟁·전작 기기 2열 타일 (1클릭 비교) */
export default function TechPanel({ name, category, onPick }: { name: string; category: string; onPick: (query: string) => void }) {
  const [near, setNear] = useState<Item[] | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Item[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // 팝오버가 열리면 검색창에 바로 입력할 수 있게 (모바일은 키보드가 화면을 가리지 않도록 자동 포커스 생략)
    if (window.matchMedia("(min-width: 641px)").matches) inputRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/v1/suggest?near=${encodeURIComponent(name)}&cat=${encodeURIComponent(category)}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((j: { items?: Item[] }) => setNear(j.items ?? []))
      .catch(() => setNear((cur) => cur ?? []));
    return () => ctrl.abort();
  }, [name, category]);

  useEffect(() => {
    const t = q.trim();
    if (!t) {
      setHits([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/v1/suggest?q=${encodeURIComponent(t)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((j: { items?: Item[] }) => setHits((j.items ?? []).filter((x) => x.sub !== name)))
        .catch(() => undefined);
    }, 140);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, name]);

  const searching = q.trim().length > 0;
  const list = searching ? hits : near ?? [];

  return (
    <div className="pop-body">
      <label className="spot">
        <svg viewBox="0 0 16 16" aria-hidden>
          <circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="m10.6 10.6 3.4 3.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <span className="sr">비교할 테크기기 검색</span>
        <input
          ref={inputRef}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && list[0]) onPick(list[0].query);
          }}
          placeholder="비교할 테크기기 검색 (예: 맥북 프로 M4, 아이폰 15 프로, X1 카본)"
        />
      </label>
      <p className="pop-cap">{searching ? "검색 결과" : "비슷한 경쟁·전작 기기"}</p>
      {near === null && !searching ? <p className="meta">불러오는 중…</p> : null}
      {list.length > 0 ? (
        <div className="tile-grid">
          {list.map((it) => (
            <button key={it.query} type="button" className="tile" onClick={() => onPick(it.query)}>
              <span className="tt">
                <span className="tn">{it.label}</span>
                {it.sub ? <small>{it.sub}</small> : null}
              </span>
              <svg className="arr" viewBox="0 0 12 12" aria-hidden>
                <path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          ))}
        </div>
      ) : searching ? (
        <p className="meta">일치하는 테크기기가 없습니다. 다른 모델명으로 검색해 보세요.</p>
      ) : null}
    </div>
  );
}
