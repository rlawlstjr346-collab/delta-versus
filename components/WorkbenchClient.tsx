"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  detectClientDeviceEnv,
  loadSavedVerifiedDevice,
  type DetectedClientEnv,
  type SavedVerifiedDevice,
} from "@/lib/clientDeviceDetect";
import { makeShortDeviceLabel, profileToConstellationPeer } from "@/lib/constellation";
import { parseIntent } from "@/lib/intent";
import type { AnalyzeResult, ConstellationPeer, RegionSku } from "@/lib/types";
import { MyDeviceModal } from "./MyDeviceModal";
import { SpatialConstellationCube } from "./SpatialConstellationCube";
import { TelemetryInspector, type InspectorTab } from "./TelemetryInspector";

interface WorkbenchClientProps {
  initialPeers: ConstellationPeer[];
}

const LAUNCHER_PILLS: Array<{ label: string; query: string; region?: RegionSku }> = [
  { label: "맥북 에어 M1 vs M4", query: "맥북 에어 M1 vs 맥북 에어 M4" },
  { label: "샤오신패드 프로 2025", query: "샤오신패드 프로 12.7 2025", region: "cn_import" },
  { label: "WH-1000XM5 vs XM6", query: "XM5 vs XM6" },
  { label: "Akai MPC Live III", query: "Akai MPC Live III" },
];

const DEFAULT_CLIENT_ENV: DetectedClientEnv = {
  os: "unknown",
  gpu: null,
  gpuMasked: false,
  uaModel: null,
  cores: null,
  memoryGb: null,
  statusBadge: "BROWSER · 100% 실측 복붙 지원",
  ctaLabel: "지금 쓰는 내 기기 실측 띄우기",
  ctaSub: "3초 OS 실측 복붙 · 추측 0%",
  directLaunchQuery: null,
  liveCard: null,
};

export function WorkbenchClient({ initialPeers }: WorkbenchClientProps) {
  const [queryText, setQueryText] = useState("");
  const [regionSku, setRegionSku] = useState<RegionSku>("kr_official");
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTarget, setModalTarget] = useState<"A" | "B">("A");
  const [comparePromptOpen, setComparePromptOpen] = useState(false);
  const [compareDraft, setCompareDraft] = useState("");
  const [clientEnv, setClientEnv] = useState<DetectedClientEnv>(DEFAULT_CLIENT_ENV);
  const [savedDevice, setSavedDevice] = useState<SavedVerifiedDevice | null>(null);

  // Synced state between 3D Stage & 3-Tab Inspector
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("metrics");
  const [focusedMetricKey, setFocusedMetricKey] = useState<string | null>(null);
  const [focusedAxisTag, setFocusedAxisTag] = useState<"X" | "Y" | "Z" | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const compareInputRef = useRef<HTMLInputElement | null>(null);

  // Detect client OS / unmasked WebGL GPU / Android UA-CH + load saved verified device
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

  // Global "/" shortcut focuses the unified command capsule (Perplexity / Raycast ergonomics)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpen) return;
      const tag = (document.activeElement?.tagName ?? "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen]);

  useEffect(() => {
    if (comparePromptOpen) {
      window.setTimeout(() => compareInputRef.current?.focus(), 30);
    }
  }, [comparePromptOpen]);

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
      setQueryText("");
      setComparePromptOpen(false);
      setCompareDraft("");
      setRegionSku(region);

      if (!options.skipPushState) {
        syncUrl(intent.a, intent.b ?? "", region, false);
      }

      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            inputA: intent.a,
            inputB: intent.b ?? undefined,
            regionSku: region,
            forceRefresh: Boolean(options.forceRefresh),
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || `분석 요청 실패 (${res.status})`);
        }
        setResult(json as AnalyzeResult);
        setFocusedMetricKey(null);
        setFocusedAxisTag(null);
        setInspectorTab("metrics");
      } catch (e) {
        setError(e instanceof Error ? e.message : "분석 중 오류가 발생했습니다.");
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
      }
    };

    readUrlAndRun();
    window.addEventListener("popstate", readUrlAndRun);
    return () => window.removeEventListener("popstate", readUrlAndRun);
  }, [runAnalyze]);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!queryText.trim()) return;
    runAnalyze(queryText, "", regionSku);
  }

  function handleCompareDraftSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!compareDraft.trim() || !result) return;
    const baseA = result.mode === "compare" ? result.a.device.name : result.device.name;
    runAnalyze(baseA, compareDraft, regionSku);
  }

  function handleMyDevicePrimaryClick() {
    // 1. Saved 100% verified device -> launch immediately without modal
    if (savedDevice && !result) {
      runAnalyze(savedDevice.displayName, "", regionSku);
      return;
    }
    // 2. Android UA-CH exact model -> direct launch
    if (clientEnv.directLaunchQuery && !result) {
      runAnalyze(clientEnv.directLaunchQuery, "", regionSku);
      return;
    }
    setModalTarget("A");
    setModalOpen(true);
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

  function handleCompareRival(rivalName: string) {
    if (!result) {
      runAnalyze(rivalName, "", regionSku);
      return;
    }
    const baseA = result.mode === "compare" ? result.a.device.name : result.device.name;
    runAnalyze(baseA, rivalName, regionSku);
  }

  function handleSwap() {
    if (result && result.mode === "compare") {
      runAnalyze(result.b.device.name, result.a.device.name, regionSku);
    }
  }

  function handleClearCompareB() {
    if (result && result.mode === "compare") {
      runAnalyze(result.a.device.name, "", regionSku);
    }
  }

  function handleOpenSingle(deviceName: string) {
    runAnalyze(deviceName, "", regionSku);
  }

  function handleResetHome() {
    setQueryText("");
    setResult(null);
    setError(null);
    setComparePromptOpen(false);
    setFocusedMetricKey(null);
    setFocusedAxisTag(null);
    const url = new URL(window.location.href);
    url.search = "";
    window.history.pushState({}, "", url.toString());
  }

  const stageData = useMemo(() => {
    if (!result) return null;
    if (result.mode === "single") {
      return {
        mode: "single" as const,
        primaryPeer: profileToConstellationPeer(result),
        secondaryPeer: null,
        peers: result.peers && result.peers.length > 0 ? result.peers : initialPeers,
        generations: result.device.generations,
        suggestedRivals: result.suggestedRivals,
        currentDeviceName: result.device.name,
      };
    }
    return {
      mode: "compare" as const,
      primaryPeer: profileToConstellationPeer(result.a),
      secondaryPeer: profileToConstellationPeer(result.b),
      peers: result.peers && result.peers.length > 0 ? result.peers : initialPeers,
      generations: result.b.device.generations ?? result.a.device.generations,
      suggestedRivals: result.b.suggestedRivals,
      currentDeviceName: result.b.device.name,
    };
  }, [result, initialPeers]);

  const handleFocusAxis = useCallback((metricKey: string, axisTag: "X" | "Y" | "Z") => {
    setFocusedMetricKey(metricKey);
    setFocusedAxisTag(axisTag);
    setInspectorTab("metrics");
  }, []);

  const handleFocusMetric = useCallback((metricKey: string) => {
    setFocusedMetricKey(metricKey);
    setFocusedAxisTag(null);
  }, []);

  // =========================================================================
  // 1. PERPLEXITY-STYLE CENTRAL FOCUS LAUNCHER (`/` without query)
  // =========================================================================
  if (!result && !loading) {
    return (
      <main className="launcher-shell" data-testid="launcher-home">
        <div className="launcher-center">
          <div className="launcher-brand">
            <h1 className="launcher-title">
              DELTA<span className="brand-dot">.</span>
            </h1>
            <p className="launcher-slogan">실측 벤치마크 3D 좌표계 · 기변 체감 판독기</p>
          </div>

          {/* Primary 1-Button: Launch My Current Device (Instant launch if verified device saved) */}
          <div className="launcher-mydevice-wrap">
            <button
              type="button"
              className="launcher-mydevice-btn"
              onClick={handleMyDevicePrimaryClick}
              data-testid="open-my-device-modal"
            >
              <span className="lmb-main">
                {savedDevice ? `내 기기 바로 띄우기 · ${savedDevice.displayName}` : clientEnv.ctaLabel}
              </span>
              <span className="lmb-sub">
                {savedDevice
                  ? "저장된 100% 실측 사양으로 모달 없이 즉시 3D 좌표계 착륙"
                  : clientEnv.ctaSub}
              </span>
            </button>
            {savedDevice && (
              <button
                type="button"
                className="launcher-remeasure-btn"
                onClick={() => {
                  setModalTarget("A");
                  setModalOpen(true);
                }}
                data-testid="open-remeasure-modal"
              >
                실측 사양 다시 측정 / 변경
              </button>
            )}
          </div>

          {/* Perplexity Unified Search Capsule */}
          <form className="launcher-search-form" onSubmit={handleSearchSubmit}>
            <div className="launcher-search-capsule">
              <input
                ref={searchInputRef}
                type="text"
                className="launcher-search-input"
                placeholder="기기명 입력 또는 'M1 에어 vs M4 에어' 바로 비교..."
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                aria-label="기기명 또는 비교식 검색"
                data-testid="input-a"
              />
              <kbd className="kbd-cap" title="검색창 바로가기 (/)">
                /
              </kbd>
              <button
                type="submit"
                className="capsule-go-btn"
                disabled={!queryText.trim()}
                aria-label="검색 실행"
                data-testid="submit-analyze"
              >
                →
              </button>
            </div>
          </form>

          {error && <div className="launcher-error">{error}</div>}

          {/* 4 Curated One-Click Starter Pills */}
          <div className="launcher-pills" role="group" aria-label="추천 체험 기기">
            {LAUNCHER_PILLS.map((pill) => (
              <button
                key={pill.label}
                type="button"
                className="launcher-pill"
                onClick={() => runAnalyze(pill.query, "", pill.region ?? "kr_official")}
              >
                {pill.label}
              </button>
            ))}
          </div>
        </div>

        <MyDeviceModal
          open={modalOpen}
          clientEnv={clientEnv}
          savedDevice={savedDevice}
          targetSlot={modalTarget}
          onClose={() => setModalOpen(false)}
          onApply={(name, target) => runAnalyze(name, target === "B" ? "" : "", regionSku)}
          onSavedDeviceChange={setSavedDevice}
        />
      </main>
    );
  }

  // =========================================================================
  // 2. MINIMAL 56px HEADER + CONCENTRIC 16px ROUNDED DARK BEZEL COCKPIT
  // =========================================================================
  return (
    <main className="cockpit-shell cockpit-enter">
      {/* Ultra-Clean 56px Header: Brand + Single Unified Search Capsule + 2 Action Pills */}
      <header className="cockpit-topbar">
        <button
          type="button"
          className="brand-mark"
          onClick={handleResetHome}
          title="홈 런처로 돌아가기"
        >
          DELTA<span className="brand-dot">.</span>
        </button>

        {/* Unified Search Capsule with Embedded Active Device/Compare Chip */}
        <form className="unified-capsule-form" onSubmit={handleSearchSubmit}>
          <div className="unified-capsule">
            {result && (
              <div className="capsule-context-chip">
                <span className="ccc-name">
                  {result.mode === "compare"
                    ? makeShortDeviceLabel(result.a.device.name)
                    : makeShortDeviceLabel(result.device.name)}
                </span>
                {result.mode === "compare" && (
                  <>
                    <button
                      type="button"
                      className="ccc-icon-btn"
                      onClick={handleSwap}
                      title="A와 B 자리 바꾸기"
                      aria-label="A와 B 스왑"
                      data-testid="capsule-swap"
                    >
                      ⇄
                    </button>
                    <span className="ccc-name ccc-b">{makeShortDeviceLabel(result.b.device.name)}</span>
                    <button
                      type="button"
                      className="ccc-icon-btn"
                      onClick={handleClearCompareB}
                      title="비교 해제하고 단독 보기"
                      aria-label="비교 해제"
                      data-testid="capsule-clear-compare"
                    >
                      ×
                    </button>
                  </>
                )}
              </div>
            )}

            <input
              ref={searchInputRef}
              type="text"
              className="unified-capsule-input"
              placeholder="다른 기기 검색 또는 'A vs B' 비교..."
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              aria-label="통합 기기 검색"
              data-testid="input-a"
            />
            <kbd className="kbd-cap kbd-hide-sm">/</kbd>
          </div>
        </form>

        {/* Right: Strictly 2 Pill Triggers */}
        <div className="topbar-pills">
          <button
            type="button"
            className="header-pill"
            onClick={() => {
              setModalTarget("A");
              setModalOpen(true);
            }}
            data-testid="open-my-device-modal"
          >
            내 기기 띄우기
          </button>
          <button
            type="button"
            className="header-pill header-pill-accent"
            onClick={() => setComparePromptOpen((v) => !v)}
            data-testid="add-compare-pill"
          >
            + 비교 기기 추가
          </button>
        </div>
      </header>

      {/* Inline Contextual Compare Add Popover (only when "+ 비교 기기 추가" clicked) */}
      {comparePromptOpen && result && (
        <form className="compare-popover" onSubmit={handleCompareDraftSubmit} data-testid="compare-popover">
          <input
            ref={compareInputRef}
            type="text"
            className="compare-popover-input"
            placeholder={`${makeShortDeviceLabel(
              result.mode === "compare" ? result.a.device.name : result.device.name
            )}와 비교할 기기 B 입력 (예: MacBook Air M4, Mac Studio)`}
            value={compareDraft}
            onChange={(e) => setCompareDraft(e.target.value)}
          />
          <button type="submit" className="pill-cta pill-cta-sm" disabled={!compareDraft.trim()}>
            비교 실행
          </button>
          <button
            type="button"
            className="rm-util-pill"
            onClick={() => setComparePromptOpen(false)}
          >
            취소
          </button>
        </form>
      )}

      {error && (
        <div className="cockpit-error-bar" role="alert">
          <span>{error}</span>
          <button type="button" className="rm-util-pill" onClick={() => setError(null)}>
            닫기
          </button>
        </div>
      )}

      {/* Concentric 16px Rounded Dark Bezel Split Workspace */}
      {loading && !result ? (
        <div className="cockpit-loading-screen">
          <span className="signal-dot" />
          <span>실측 벤치마크 · 3D 별자리 좌표 동기화 중...</span>
        </div>
      ) : (
        result &&
        stageData && (
          <div className="cockpit-workspace">
            <SpatialConstellationCube
              mode={stageData.mode}
              primaryPeer={stageData.primaryPeer}
              secondaryPeer={stageData.secondaryPeer}
              peers={stageData.peers}
              focusedMetricKey={focusedMetricKey}
              generations={stageData.generations}
              suggestedRivals={stageData.suggestedRivals}
              currentDeviceName={stageData.currentDeviceName}
              loading={loading}
              onFocusAxis={handleFocusAxis}
              onSelectPeerForCompare={handleCompareRival}
              onSelectDeviceSingle={handleOpenSingle}
              onCompareRival={handleCompareRival}
            />

            <TelemetryInspector
              result={result}
              regionSku={regionSku}
              activeTab={inspectorTab}
              focusedMetricKey={focusedMetricKey}
              focusedAxisTag={focusedAxisTag}
              onTabChange={setInspectorTab}
              onRegionChange={handleRegionChange}
              onFocusMetric={handleFocusMetric}
              onOpenSingle={handleOpenSingle}
            />
          </div>
        )
      )}

      <MyDeviceModal
        open={modalOpen}
        clientEnv={clientEnv}
        savedDevice={savedDevice}
        targetSlot={modalTarget}
        onClose={() => setModalOpen(false)}
        onApply={(name, target) => {
          if (target === "B" && result) {
            const baseA = result.mode === "compare" ? result.a.device.name : result.device.name;
            runAnalyze(baseA, name, regionSku);
          } else {
            runAnalyze(name, "", regionSku);
          }
        }}
        onSavedDeviceChange={setSavedDevice}
      />
    </main>
  );
}
