"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  detectClientDeviceEnv,
  loadSavedVerifiedDevice,
  type DetectedClientEnv,
  type SavedVerifiedDevice,
} from "@/lib/clientDeviceDetect";
import { parseIntent } from "@/lib/intent";
import { SHOWCASE_CARDS, SHOWCASE_TABS, type ShowcaseTabId } from "@/lib/showcase";
import type { AnalyzeResult, ConstellationPeer, RegionSku } from "@/lib/types";
import { DeviceSearchInput } from "./DeviceSearchInput";
import { MyDeviceModal } from "./MyDeviceModal";
import { ResultView } from "./ResultView";

interface WorkbenchClientProps {
  initialPeers?: ConstellationPeer[];
}

const DEFAULT_CLIENT_ENV: DetectedClientEnv = {
  os: "unknown",
  gpu: null,
  gpuMasked: false,
  uaModel: null,
  cores: null,
  memoryGb: null,
  statusBadge: "",
  ctaLabel: "",
  ctaSub: "",
  directLaunchQuery: null,
  liveCard: null,
};

export function WorkbenchClient(_props: WorkbenchClientProps) {
  const [inputA, setInputA] = useState("");
  const [inputB, setInputB] = useState("");
  const [regionSku, setRegionSku] = useState<RegionSku>("kr_official");
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTabId>("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [clientEnv, setClientEnv] = useState<DetectedClientEnv>(DEFAULT_CLIENT_ENV);
  const [savedDevice, setSavedDevice] = useState<SavedVerifiedDevice | null>(null);

  const inputARef = useRef<HTMLInputElement | null>(null);
  const inputBRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    setSavedDevice(loadSavedVerifiedDevice());
    detectClientDeviceEnv().then((env) => {
      if (active) setClientEnv(env);
    });
    return () => {
      active = false;
    };
  }, []);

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
  }, [runAnalyze]);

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

  const filteredShowcase = useMemo(() => {
    if (showcaseTab === "all") return SHOWCASE_CARDS;
    return SHOWCASE_CARDS.filter((c) => c.tab === showcaseTab);
  }, [showcaseTab]);

  const isCompareDraft = inputB.trim().length > 0 || /\s+vs\.?\s+/i.test(inputA);
  const submitLabel = isCompareDraft ? "비교하기" : "스펙 보기";

  return (
    <div className="page-shell">
      {/* Minimal Clean White Top Navigation */}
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

          {result && (
            <button type="button" className="btn-soft btn-xs" onClick={handleResetHome}>
              인기 비교 보기
            </button>
          )}
        </div>
      </header>

      <main className="site-wrap site-main" data-testid={result ? "result-workspace" : "home-landing"}>
        {/* Home Headline (only shown before search) */}
        {!result && !loading && (
          <section className="home-hero">
            <h1 className="home-hero-title">
              바꾸면 얼마나 달라질까,
              <br />
              기기 체감 차이를 한눈에 비교하세요
            </h1>
            <p className="home-hero-sub">
              노트북·스마트폰·태블릿부터 그래픽카드·헤드폰·카메라까지, 어려운 점수 대신 쉬운 말로 정리해 드립니다.
            </p>
          </section>
        )}

        {/* Dual Search Bar Card (Always cleanly accessible at top) */}
        <section className={`clarity-card search-card ${result ? "is-compact" : ""}`} aria-label="기기 검색 및 비교">
          <form className="dual-search-form" onSubmit={handleFormSubmit}>
            <div className="dual-search-row">
              <div className="dual-slot">
                <DeviceSearchInput
                  value={inputA}
                  onChange={setInputA}
                  onSelectOption={(opt) => {
                    if (inputB.trim()) {
                      runAnalyze(opt.name, inputB, regionSku);
                    }
                  }}
                  onSubmitEnter={() => handleFormSubmit()}
                  placeholder="지금 쓰는 기기 (예: 맥북 에어 M1)"
                  label="지금 쓰는 기기"
                  testId="input-a"
                  inputRef={inputARef}
                />
                <div className="slot-helper-row">
                  <button
                    type="button"
                    className="helper-text-btn"
                    onClick={() => setModalOpen(true)}
                    data-testid="open-my-device-modal"
                  >
                    내 컴퓨터 사양 붙여넣기로 찾기
                  </button>
                  {savedDevice && (
                    <button
                      type="button"
                      className="helper-saved-chip"
                      onClick={() => setInputA(savedDevice.displayName)}
                    >
                      저장됨: {savedDevice.displayName}
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="swap-circle-btn"
                onClick={handleSwapInputs}
                aria-label="두 기기 자리 바꾸기"
                title="두 기기 자리 바꾸기"
                data-testid="swap-inputs-btn"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4" />
                </svg>
              </button>

              <div className="dual-slot">
                <DeviceSearchInput
                  value={inputB}
                  onChange={setInputB}
                  onSelectOption={(opt) => {
                    if (inputA.trim()) {
                      runAnalyze(inputA, opt.name, regionSku);
                    }
                  }}
                  onSubmitEnter={() => handleFormSubmit()}
                  placeholder="비교할 기기 (비워두면 단독 상세 보기)"
                  label="비교할 기기"
                  testId="input-b"
                  inputRef={inputBRef}
                />
              </div>

              <button
                type="submit"
                className="btn-solid search-submit-btn"
                disabled={loading}
                data-testid="submit-analyze"
              >
                {loading ? "불러오는 중..." : submitLabel}
              </button>
            </div>
          </form>

          {error && (
            <div className="search-error-banner" role="alert">
              <span>{error}</span>
              <button type="button" className="btn-soft btn-xs" onClick={() => setError(null)}>
                닫기
              </button>
            </div>
          )}
        </section>

        {/* Loading State */}
        {loading && !result && (
          <section className="clarity-card loading-card" aria-live="polite">
            <span className="loading-spinner" aria-hidden="true" />
            <div>
              <strong className="loading-title">기기 스펙과 체감 데이터를 정리하고 있습니다</strong>
              <p className="loading-sub">잠시만 기다려 주세요.</p>
            </div>
          </section>
        )}

        {/* Initial Home Showcase: 6 Curated Popular Comparisons + KREAM Curation Tabs */}
        {!result && !loading && (
          <section className="showcase-section" aria-label="인기 비교 모음" data-testid="showcase-section">
            <div className="showcase-head">
              <h2 className="showcase-title">가장 많이 비교하는 인기 조합</h2>
              <div className="curation-tabs" role="tablist" aria-label="카테고리 필터">
                {SHOWCASE_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={showcaseTab === tab.id}
                    className={`curation-pill ${showcaseTab === tab.id ? "is-active" : ""}`}
                    onClick={() => setShowcaseTab(tab.id)}
                    data-testid={`showcase-tab-${tab.id}`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="showcase-grid">
              {filteredShowcase.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  className="clarity-card showcase-card"
                  onClick={() =>
                    runAnalyze(card.inputA, card.inputB, card.regionSku ?? "kr_official")
                  }
                  data-testid={`showcase-card-${card.id}`}
                >
                  <div className="sc-top">
                    <span className="sc-cat">{card.categoryTag}</span>
                    <span className="sc-arrow" aria-hidden="true">→</span>
                  </div>
                  <h3 className="sc-title">{card.title}</h3>
                  <p className="sc-sub">{card.subtitle}</p>
                  <div className="sc-badge tabular">{card.previewBadge}</div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 4-Tier Apple Compare x Toss Result View */}
        {result && (
          <ResultView
            result={result}
            regionSku={regionSku}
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

      <MyDeviceModal
        open={modalOpen}
        clientEnv={clientEnv}
        savedDevice={savedDevice}
        targetSlot="A"
        onClose={() => setModalOpen(false)}
        onApply={(name) => {
          setInputA(name);
          if (inputB.trim()) {
            runAnalyze(name, inputB, regionSku);
          } else {
            runAnalyze(name, "", regionSku);
          }
        }}
        onSavedDeviceChange={setSavedDevice}
      />
    </div>
  );
}
