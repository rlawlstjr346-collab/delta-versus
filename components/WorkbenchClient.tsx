"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseIntent } from "@/lib/intent";
import {
  clearPinnedMarketDevice,
  loadPinnedMarketDevice,
  savePinnedMarketDevice,
  type PinnedMarketDevice,
} from "@/lib/pinnedDevice";
import { SHOWCASE_CARDS, SHOWCASE_TABS, type ShowcaseTabId } from "@/lib/showcase";
import type { AnalyzeResult, ConstellationPeer, RegionSku } from "@/lib/types";
import { DeviceSearchInput } from "./DeviceSearchInput";
import { ResultView } from "./ResultView";

interface WorkbenchClientProps {
  initialPeers?: ConstellationPeer[];
  initialEmbed?: boolean;
}

export function WorkbenchClient({ initialEmbed = false }: WorkbenchClientProps) {
  const [inputA, setInputA] = useState("");
  const [inputB, setInputB] = useState("");
  const [regionSku, setRegionSku] = useState<RegionSku>("kr_official");
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTabId>("all");
  const [embedMode, setEmbedMode] = useState(initialEmbed);
  const [pinnedDevice, setPinnedDevice] = useState<PinnedMarketDevice | null>(null);

  const inputARef = useRef<HTMLInputElement | null>(null);
  const inputBRef = useRef<HTMLInputElement | null>(null);
  const shellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPinnedDevice(loadPinnedMarketDevice());
  }, []);

  // Post dynamic height updates to parent commerce PDP frame in embed mode
  useEffect(() => {
    if (!embedMode || typeof window === "undefined") return;
    const el = shellRef.current ?? document.body;
    const postHeight = () => {
      const h = Math.ceil(el.scrollHeight || document.documentElement.scrollHeight);
      if (h > 0 && window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "DELTA_EMBED_HEIGHT", height: h }, "*");
      }
    };
    postHeight();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(postHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [embedMode, result, loading]);

  const syncUrl = useCallback(
    (aVal: string, bVal: string, region: RegionSku, replace = false) => {
      const intent = parseIntent(aVal, bVal);
      const url = new URL(window.location.href);
      url.searchParams.delete("q");
      url.searchParams.delete("a");
      url.searchParams.delete("b");
      if (intent.mode === "compare") {
        url.searchParams.set("a", intent.a);
        url.searchParams.set("b", intent.b);
      } else if (intent.a) {
        url.searchParams.set("q", intent.a);
      }
      if (region !== "kr_official") {
        url.searchParams.set("region", region);
      } else {
        url.searchParams.delete("region");
      }
      if (replace) {
        window.history.replaceState({}, "", url.toString());
      } else {
        window.history.pushState({}, "", url.toString());
      }
    },
    []
  );

  const runAnalyze = useCallback(
    async (
      aVal: string,
      bVal: string,
      region: RegionSku,
      options: { forceRefresh?: boolean; skipPushState?: boolean } = {}
    ) => {
      const cleanA = aVal.trim();
      const cleanB = bVal.trim();
      if (!cleanA) return;

      const intent = parseIntent(cleanA, cleanB);
      setInputA(intent.a);
      setInputB(intent.mode === "compare" ? intent.b : "");
      setRegionSku(region);

      if (!options.skipPushState) {
        syncUrl(intent.a, intent.mode === "compare" ? intent.b : "", region, false);
      }

      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            inputA: intent.a,
            inputB: intent.mode === "compare" ? intent.b : undefined,
            regionSku: region,
            forceRefresh: Boolean(options.forceRefresh),
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || `기기를 불러오지 못했습니다 (${res.status})`);
        }
        const parsed = json as AnalyzeResult;
        setResult(parsed);
        if (parsed.mode === "compare") {
          setInputA(parsed.a.device.name);
          setInputB(parsed.b.device.name);
        } else {
          setInputA(parsed.device.name);
          setInputB("");
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "분석 중 잠시 문제가 생겼습니다. 다시 시도해 주세요.");
      } finally {
        setLoading(false);
      }
    },
    [syncUrl]
  );

  useEffect(() => {
    const readUrlAndRun = () => {
      const params = new URLSearchParams(window.location.search);
      const q = (params.get("q") ?? "").trim();
      const a = (params.get("a") ?? "").trim();
      const b = (params.get("b") ?? "").trim();
      const isEmbedParam = params.get("embed") === "1" || params.get("embed") === "true";
      if (initialEmbed || isEmbedParam) {
        setEmbedMode(true);
      }
      const regRaw = params.get("region");
      const reg: RegionSku =
        regRaw === "cn_import" || regRaw === "global" || regRaw === "kr_official" ? regRaw : "kr_official";
      setRegionSku(reg);

      if (a && b) {
        runAnalyze(a, b, reg, { skipPushState: true });
      } else if (q) {
        runAnalyze(q, "", reg, { skipPushState: true });
      } else {
        setResult(null);
        setInputA("");
        setInputB("");
      }
    };

    readUrlAndRun();
    window.addEventListener("popstate", readUrlAndRun);
    return () => window.removeEventListener("popstate", readUrlAndRun);
  }, [runAnalyze, initialEmbed]);

  function handleFormSubmit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!inputA.trim()) {
      inputARef.current?.focus();
      return;
    }
    runAnalyze(inputA, inputB, regionSku);
  }

  function handleSwapInputs() {
    const nextA = inputB;
    const nextB = inputA;
    setInputA(nextA);
    setInputB(nextB);
    if (result && nextA.trim() && nextB.trim()) {
      runAnalyze(nextA, nextB, regionSku);
    }
  }

  function handleResetHome() {
    setInputA("");
    setInputB("");
    setResult(null);
    setError(null);
    const url = new URL(window.location.href);
    url.search = "";
    window.history.pushState({}, "", url.toString());
  }

  function handleRegionChange(nextRegion: RegionSku) {
    setRegionSku(nextRegion);
    if (result) {
      if (result.mode === "compare") {
        runAnalyze(result.a.device.name, result.b.device.name, nextRegion);
      } else {
        runAnalyze(result.device.name, "", nextRegion);
      }
    }
  }

  function handlePinDevice(device: PinnedMarketDevice) {
    savePinnedMarketDevice(device);
    setPinnedDevice(device);
  }

  function handleUnpinDevice() {
    clearPinnedMarketDevice();
    setPinnedDevice(null);
  }

  const filteredShowcase = useMemo(() => {
    if (showcaseTab === "all") return SHOWCASE_CARDS;
    return SHOWCASE_CARDS.filter((c) => c.tab === showcaseTab);
  }, [showcaseTab]);

  const isCompareDraft = inputB.trim().length > 0 || /\s+vs\.?\s+/i.test(inputA);
  const submitLabel = isCompareDraft ? "비교하기" : "스펙 보기";

  const canQuickCompareWithPinned = Boolean(
    pinnedDevice &&
      result &&
      result.mode === "single" &&
      result.meta.pipeline[0] !== "unresolved" &&
      result.device.name.toLowerCase() !== pinnedDevice.name.toLowerCase()
  );

  return (
    <div ref={shellRef} className={`page-shell ${embedMode ? "is-embed" : ""}`} data-embed={embedMode ? "true" : "false"}>
      {/* Slim 56px Solid #FFFFFF Top Header (Pure & Empty on Right unless a Verified Market Device is Pinned) */}
      {!embedMode && (
        <header className="site-header">
          <div className="site-wrap site-header-inner">
            <button
              type="button"
              className="site-brand"
              onClick={handleResetHome}
              aria-label="DELTA 홈으로 돌아가기"
            >
              DELTA<span className="site-brand-dot">.</span>
            </button>

            {pinnedDevice && (
              <div className="header-pin-capsule" data-testid="pinned-header-capsule">
                <button
                  type="button"
                  className="header-pin-label"
                  onClick={() => runAnalyze(pinnedDevice.name, "", regionSku)}
                  title={`고정된 내 기준 기기: ${pinnedDevice.name}${pinnedDevice.optionSummary ? ` (${pinnedDevice.optionSummary})` : ""}`}
                >
                  <span className="header-pin-dot" aria-hidden="true" />
                  <span>내 기기: {pinnedDevice.shortLabel}</span>
                </button>
                {canQuickCompareWithPinned && result && result.mode === "single" && (
                  <button
                    type="button"
                    className="header-pin-compare-btn"
                    onClick={() => runAnalyze(pinnedDevice.name, result.device.name, regionSku)}
                    data-testid="header-quick-compare-btn"
                  >
                    1:1 비교
                  </button>
                )}
                <button
                  type="button"
                  className="header-pin-clear-btn"
                  onClick={handleUnpinDevice}
                  aria-label="내 기준 기기 해제"
                  title="내 기준 기기 해제"
                  data-testid="header-unpin-btn"
                >
                  ×
                </button>
              </div>
            )}
          </div>
        </header>
      )}

      <main className="site-main" data-testid={result ? "result-workspace" : "home-landing"}>
        {error && (
          <div className="site-wrap">
            <div className="error-strip" role="alert">
              <span>{error}</span>
              <button type="button" className="btn-outline btn-xs" onClick={() => setError(null)}>
                닫기
              </button>
            </div>
          </div>
        )}

        {/* Loading State — Top Search Input Bar NEVER disappears while loading */}
        {loading && !result && (
          <>
            {!embedMode && (
              <div className="ac-selector-bar" data-testid="loading-search-bar">
                <div className={`site-wrap ac-selector-inner ${inputB.trim() ? "is-compare" : ""}`}>
                  <div className="ac-selector-slot">
                    <DeviceSearchInput
                      variant="sticky"
                      dotTone="a"
                      value={inputA}
                      onChange={setInputA}
                      onSelectOption={(opt) => runAnalyze(opt.name, inputB, regionSku)}
                      onSubmitEnter={() => handleFormSubmit()}
                      placeholder="기준 기기 검색 (예: 씽패 T480, 맥북 에어 M1)"
                      label="기준 기기"
                      testId="sticky-input-a"
                    />
                  </div>
                  <div className="ac-selector-slot">
                    <DeviceSearchInput
                      variant="sticky"
                      dotTone={inputB.trim() ? "b" : "none"}
                      value={inputB}
                      onChange={setInputB}
                      onSelectOption={(opt) => {
                        if (inputA.trim()) runAnalyze(inputA, opt.name, regionSku);
                      }}
                      onSubmitEnter={() => handleFormSubmit()}
                      placeholder="+ 비교 기기 추가 (예: 맥북프로 M4)"
                      label="비교할 기기"
                      testId="sticky-input-b"
                    />
                  </div>
                </div>
              </div>
            )}
            <div className="site-wrap">
              <section className="loading-strip" aria-live="polite">
                <span className="loading-spinner" aria-hidden="true" />
                <span className="loading-text">스펙과 벤치마크 데이터를 불러오고 있습니다...</span>
              </section>
            </div>
          </>
        )}

        {/* ====================================================================
            HOME (/): Minimal Apple Compare Selector + 1-Line Popular List
           ==================================================================== */}
        {!result && !loading && !embedMode && (
          <div className="site-wrap home-sheet">
            {/* Compact Centered Apple Compare 2-Column Selector */}
            <section className="home-selector-section" aria-label="기기 비교 검색">
              <div className="home-selector-head">
                <h1 className="home-title">기기 스펙 비교</h1>
                <p className="home-meta">
                  Mac · Windows 노트북 · 스마트폰 · 태블릿 · UMPC · 정식 단품 GPU·CPU
                </p>
              </div>

              <form className="home-search-form" onSubmit={handleFormSubmit}>
                <div className="home-search-grid">
                  <div className="home-slot">
                    <DeviceSearchInput
                      value={inputA}
                      onChange={setInputA}
                      onSelectOption={(opt) => {
                        if (inputB.trim()) {
                          runAnalyze(opt.name, inputB, regionSku);
                        }
                      }}
                      onSubmitEnter={() => handleFormSubmit()}
                      placeholder="기준 기기 검색 (예: 맥북 에어 M1)"
                      label="기준 기기"
                      testId="input-a"
                      inputRef={inputARef}
                    />
                    {pinnedDevice && (
                      <button
                        type="button"
                        className="saved-quick-link"
                        onClick={() => setInputA(pinnedDevice.name)}
                        data-testid="home-pinned-quick-link"
                      >
                        내 기준 기기 입력: {pinnedDevice.name}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    className="home-swap-btn"
                    onClick={handleSwapInputs}
                    aria-label="두 기기 자리 바꾸기"
                    title="두 기기 자리 바꾸기"
                    data-testid="swap-inputs-btn"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4" />
                    </svg>
                  </button>

                  <div className="home-slot">
                    <DeviceSearchInput
                      value={inputB}
                      onChange={setInputB}
                      onSelectOption={(opt) => {
                        if (inputA.trim()) {
                          runAnalyze(inputA, opt.name, regionSku);
                        }
                      }}
                      onSubmitEnter={() => handleFormSubmit()}
                      placeholder="비교할 기기 검색 (비워두면 단독 조회)"
                      label="비교할 기기"
                      testId="input-b"
                      inputRef={inputBRef}
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn-ink home-submit-btn"
                    disabled={loading}
                    data-testid="submit-analyze"
                  >
                    {loading ? "불러오는 중..." : submitLabel}
                  </button>
                </div>
              </form>
            </section>

            {/* Minimal 1-Line Popular Comparisons Separated by 1px #E5E5EA Hairlines */}
            <section className="popular-section" aria-label="인기 비교" data-testid="showcase-section">
              <div className="popular-head">
                <h2 className="popular-title">인기 비교</h2>
                <div className="domain-tabs" role="tablist" aria-label="기기군 필터">
                  {SHOWCASE_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={showcaseTab === tab.id}
                      className={`ac-pill ${showcaseTab === tab.id ? "is-active" : ""}`}
                      onClick={() => setShowcaseTab(tab.id)}
                      data-testid={`showcase-tab-${tab.id}`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="popular-list">
                {filteredShowcase.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="popular-row"
                    onClick={() =>
                      runAnalyze(item.inputA, item.inputB, item.regionSku ?? "kr_official")
                    }
                    data-testid={`showcase-card-${item.id}`}
                  >
                    <div className="popular-row-left">
                      <span className="popular-cat">{item.categoryTag}</span>
                      <span className="popular-pair">{item.title}</span>
                    </div>
                    <div className="popular-row-right">
                      <span className="popular-metric tabular">{item.previewBadge}</span>
                      <span className="popular-arrow" aria-hidden="true">→</span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ====================================================================
            RESULT VIEW: Apple Compare Sticky Header + Full-Width 3D + 2-Col Sheet
           ==================================================================== */}
        {result && (
          <ResultView
            result={result}
            regionSku={regionSku}
            pinnedDevice={pinnedDevice}
            embedMode={embedMode}
            onPinDevice={handlePinDevice}
            onUnpinDevice={handleUnpinDevice}
            onRegionChange={handleRegionChange}
            onSelectSingle={(name) => runAnalyze(name, "", regionSku)}
            onCompareWith={(a, b) => runAnalyze(a, b, regionSku)}
            onSwapCompare={() => {
              if (result.mode === "compare") {
                runAnalyze(result.b.device.name, result.a.device.name, regionSku);
              }
            }}
          />
        )}
      </main>
    </div>
  );
}
