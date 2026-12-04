"use client";

import { useEffect, useState } from "react";

interface Item {
  label: string;
  query: string;
  sub?: string;
}

/** [리퍼 매물 비교] — 같은 군 KREAM 리퍼 매물 알약을 즉시 펼치고, 71종 안에서 빠른 필터 검색을 함께 제공한다 */
export default function RefurbPanel({ name, category, onPick }: { name: string; category: string; onPick: (query: string) => void }) {
  const [near, setNear] = useState<Item[] | null>(null);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Item[]>([]);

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

  const list = q.trim() ? hits : near ?? [];

  return (
    <section className="cmp-panel fade-in" aria-label="리퍼 매물 비교">
      <h3>리퍼 매물 비교</h3>
      <p className="panel-note">KREAM 리퍼비시 등록 매물 중 비슷한 경쟁·전작 모델입니다. 누르면 바로 1:1 비교합니다.</p>
      {near === null && !q.trim() ? <p className="meta">매물 목록을 불러오는 중…</p> : null}
      {list.length > 0 ? (
        <div className="pill-row">
          {list.map((it) => (
            <button key={it.query} type="button" className="pill" onClick={() => onPick(it.query)}>
              {it.label}
              {it.sub ? <small>{it.sub}</small> : null}
            </button>
          ))}
        </div>
      ) : q.trim() ? (
        <p className="meta">리퍼 등록 매물 중 일치하는 모델이 없습니다.</p>
      ) : null}
      <input
        className="quick-filter"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="리퍼 매물 71종 안에서 찾기 (예: 아이폰 15, 그램 16)"
        aria-label="리퍼 매물 빠른 필터"
      />
    </section>
  );
}
