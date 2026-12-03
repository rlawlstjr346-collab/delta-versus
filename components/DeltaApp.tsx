"use client";

import { useCallback, useEffect, useState } from "react";
import { parseView, viewToSearch, type Selection, type Side, type ViewState } from "@/lib/derive";
import { KREAM_CATALOG, KREAM_CATEGORIES, KREAM_MATCHUPS, type KreamCategoryId } from "@/lib/kream";
import { NOT_FOUND_MESSAGE } from "@/lib/types";
import Loading, { type LoadingSide } from "./Loading";
import { SearchBox } from "./ui";
import { useSpec, type SpecState } from "./useSpec";
import { CompareView, SingleView, type DisplayMode } from "./Views";

const emptySel = (): Record<Side, Selection> => ({ a: {}, b: {} });

export default function DeltaApp({ initial }: { initial: ViewState }) {
  const [view, setView] = useState<ViewState>(initial);
  const [nonce, setNonce] = useState<Record<Side, number>>({ a: 0, b: 0 });
  const [viewMode, setViewMode] = useState<DisplayMode>("kream");
  const [homeCat, setHomeCat] = useState<KreamCategoryId | "all">("all");
  const sa = useSpec(view.a, nonce.a);
  const sb = useSpec(view.b, nonce.b);

  const commit = useCallback((next: ViewState, push: boolean) => {
    setView(next);
    const url = `${window.location.pathname}${viewToSearch(next)}`;
    if (push) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }, []);

  useEffect(() => {
    const onPop = () => setView(parseView(new URLSearchParams(window.location.search)));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const name = (s: SpecState, q?: string) => (s.status === "done" && s.res.found ? s.res.spec.name : q);
    const t = view.a && view.b ? `${name(sa, view.a)} vs ${name(sb, view.b)}` : view.a ? name(sa, view.a) : "";
    document.title = t ? `${t} — DELTA.` : "DELTA. — KREAM 테크 스펙 · 실측 체급 비교";
  }, [view, sa, sb]);

  const search = (q: string) => {
    setNonce({ a: 0, b: 0 });
    commit({ a: q, sel: emptySel() }, true);
    window.scrollTo({ top: 0 });
  };
  const comparePair = (a: string, b: string) => {
    setNonce({ a: 0, b: 0 });
    commit({ a, b, sel: emptySel() }, true);
    window.scrollTo({ top: 0 });
  };
  const home = () => commit({ sel: emptySel() }, true);
  const refresh = (side: Side) => setNonce((n) => ({ ...n, [side]: n[side] + 1 }));

  const header = (
    <header className="topbar">
      <div className="wrap">
        <button className="wordmark" onClick={home} aria-label="DELTA. 처음으로">
          DELTA.
        </button>
        {view.a ? <SearchBox key={view.a + (view.b ?? "")} onSubmit={search} placeholder="기기명 또는 KREAM 상품명 검색" label="헤더 검색" /> : null}
      </div>
    </header>
  );

  let body: React.ReactNode;
  if (!view.a) {
    const visibleCatalog = homeCat === "all" ? KREAM_CATALOG.filter((it) => it.featured) : KREAM_CATALOG.filter((it) => it.category === homeCat);
    body = (
      <main className="wrap home-kream fade-in">
        <section className="hero-band">
          <div className="kream-crumb">
            <span>SHOP</span>
            <span aria-hidden>›</span>
            <span>테크</span>
            <span aria-hidden>›</span>
            <span>상세 스펙 · 체급 모듈</span>
          </div>
          <h1>
            KREAM 테크 상세 스펙과
            <br />
            실측 체급을 한눈에.
          </h1>
          <p className="lead">
            기기명이나 KREAM 상품명(리퍼비시 등급·용량 포함)을 입력하면 공식 사양서와 벤치마크 DB에서 스펙을 정리하고, 신품과 리퍼·세대 간 체급 차이를 1:1로 비교합니다.
          </p>
          <SearchBox
            onSubmit={search}
            big
            autoFocus
            label="홈 검색"
            placeholder="예: 씽크패드 X1, [S등급] 리퍼비시 2024 맥미니 M4 Pro 512기가 24기가 램"
          />
        </section>

        <section className="section">
          <div className="sec-title">
            <span>KREAM 테크 10대 카테고리</span>
            <span className="meta">케이스·생활가전 제외 · 실제 등록 본체 하드웨어 {KREAM_CATALOG.length}종</span>
          </div>
          <div className="cat-tabs" role="tablist" aria-label="KREAM 테크 카테고리 필터">
            <button
              type="button"
              role="tab"
              aria-selected={homeCat === "all"}
              className={homeCat === "all" ? "on" : ""}
              onClick={() => setHomeCat("all")}
            >
              대표 인기
            </button>
            {KREAM_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={homeCat === c.id}
                className={homeCat === c.id ? "on" : ""}
                onClick={() => setHomeCat(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="cat-grid">
            {visibleCatalog.map((it) => (
              <button key={it.id} type="button" className="cat-item" onClick={() => search(it.query)}>
                <div className="cat-item-top">
                  <span className="cat-brand">{it.brand}</span>
                  {it.grade ? <span className="grade-badge sm">{it.grade} 리퍼</span> : <span className="new-tag">신품 기준</span>}
                </div>
                <div className="cat-ko">{it.titleKo}</div>
                <div className="cat-en">{it.titleEn}</div>
              </button>
            ))}
          </div>
        </section>

        <section className="section">
          <div className="sec-title">
            <span>초보자 인기 고민 1:1 매치업</span>
            <span className="meta">신품 vs S등급 리퍼 · 세대 업그레이드 즉시 비교</span>
          </div>
          <div className="match-grid">
            {KREAM_MATCHUPS.map((m) => (
              <button key={m.id} type="button" className="match-item" onClick={() => comparePair(m.a, m.b)}>
                <span className="match-tag">{m.tag}</span>
                <div className="match-vs">
                  <span>{m.labelA}</span>
                  <span className="vs">vs</span>
                  <span>{m.labelB}</span>
                </div>
                <span className="meta">{m.title} →</span>
              </button>
            ))}
          </div>
        </section>
      </main>
    );
  } else {
    const sides: Array<{ side: Side; q: string; s: SpecState }> = [{ side: "a", q: view.a, s: sa }];
    if (view.b) sides.push({ side: "b", q: view.b, s: sb });
    const loading = sides.filter((x) => x.s.status === "loading" || x.s.status === "idle");
    const errored = sides.find((x) => x.s.status === "error");
    if (loading.length > 0) {
      body = (
        <Loading
          key={sides.map((x) => `${x.q}#${nonce[x.side]}`).join("|")}
          sides={sides.map((x): LoadingSide => ({ key: x.side, query: x.q, stage: x.s.status === "loading" ? x.s.stage : x.s.status === "done" ? 6 : 1 }))}
        />
      );
    } else if (errored) {
      body = (
        <main className="wrap empty fade-in">
          <h2>잠시 검색이 원활하지 않습니다</h2>
          <p>
            &lsquo;{errored.q}&rsquo; 검색 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.
          </p>
          <button className="btn solid" onClick={() => refresh(errored.side)}>
            다시 시도
          </button>
        </main>
      );
    } else {
      const res = { a: sa.status === "done" ? sa.res : null, b: sb.status === "done" ? sb.res : null };
      const missing = sides.find((x) => !res[x.side]?.found);
      if (missing) {
        const other = missing.side === "a" ? "b" : "a";
        body = (
          <main className="wrap empty fade-in">
            <h2>{NOT_FOUND_MESSAGE}</h2>
            <p>
              &lsquo;{missing.q}&rsquo;에 해당하는 실제 기기를 웹에서 찾지 못했습니다. 정확한 모델명으로 다시 검색해 보세요.
            </p>
            <SearchBox
              key={missing.q}
              initial={missing.q}
              big
              autoFocus
              cta="재검색"
              label="재검색"
              onSubmit={(q) => {
                setNonce((n) => ({ ...n, [missing.side]: 0 }));
                commit({ ...view, [missing.side]: q, sel: { ...view.sel, [missing.side]: {} } }, true);
              }}
            />
            {view.b ? (
              <div className="actions">
                <button className="btn" onClick={() => commit({ a: view[other], sel: { a: view.sel[other], b: {} } }, true)}>
                  {view[other]}만 보기
                </button>
              </div>
            ) : null}
          </main>
        );
      } else if (view.b && res.a?.found && res.b?.found) {
        body = (
          <CompareView
            specs={{ a: res.a.spec, b: res.b.spec }}
            sel={view.sel}
            viewMode={viewMode}
            onViewMode={setViewMode}
            onSel={(side, s) => commit({ ...view, sel: { ...view.sel, [side]: s } }, false)}
            onReplace={(side, q) => {
              setNonce((n) => ({ ...n, [side]: 0 }));
              commit({ ...view, [side]: q, sel: { ...view.sel, [side]: {} } }, true);
            }}
            onRemove={(side) => {
              const keep = side === "a" ? "b" : "a";
              setNonce({ a: nonce[keep], b: 0 });
              commit({ a: view[keep], sel: { a: view.sel[keep], b: {} } }, true);
            }}
            onRefresh={refresh}
            onPatchSpec={(side, next) => (side === "a" ? sa.patchSpec(next) : sb.patchSpec(next))}
          />
        );
      } else if (res.a?.found) {
        body = (
          <SingleView
            spec={res.a.spec}
            sel={view.sel.a}
            viewMode={viewMode}
            onViewMode={setViewMode}
            onSel={(s) => commit({ ...view, sel: { ...view.sel, a: s } }, false)}
            onAdd={(q) => {
              setNonce((n) => ({ ...n, b: 0 }));
              commit({ a: view.a, b: q, sel: { a: view.sel.a, b: {} } }, true);
            }}
            onRefresh={() => refresh("a")}
            onSwitchModel={search}
            onPatchSpec={(next) => sa.patchSpec(next)}
          />
        );
      }
    }
  }

  return (
    <>
      {header}
      {body}
      <footer className="wrap foot">DELTA. · 사양과 벤치마크는 공식 사양서·하드웨어 백과·정형 벤치마크 DB에서 실시간 정리하며 모든 수치의 출처를 함께 표시합니다.</footer>
    </>
  );
}
