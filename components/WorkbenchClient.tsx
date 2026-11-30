"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { profileToConstellationPeer } from "@/lib/constellation";
import { parseIntent } from "@/lib/intent";
import type { AnalyzeResult, ConstellationPeer, RegionSku } from "@/lib/types";
import { MyDeviceModal } from "./MyDeviceModal";
import { SpatialConstellationCube } from "./SpatialConstellationCube";
import { TelemetryInspector, type InspectorTab } from "./TelemetryInspector";

interface WorkbenchClientProps {
  initialPeers: ConstellationPeer[];
}

const REGIONS: Array<{ id: RegionSku; label: string }> = [
  { id: "kr_official", label: "국내 정발" },
  { id: "cn_import", label: "중국 직구" },
  { id: "global", label: "해외 직구" },
];

const QUICK_PRESETS: Array<{ label: string; tag: string; query: string; region?: RegionSku }> = [
  { label: "M1 Air", tag: "SINGLE", query: "맥북 에어 M1" },
  { label: "M1 vs M4 Air", tag: "COMPARE", query: "맥북 에어 M1 vs 맥북 에어 M4" },
  { label: "샤오신패드 2023 vs 2025", tag: "CN IMPORT", query: "샤오신패드 프로 2023 vs 2025", region: "cn_import" },
  { label: "Mac Studio M4 Max vs 7500F+4070Ti", tag: "TCO", query: "Mac Studio M4 Max vs 7500F + 4070 Ti" },
  { label: "XM5 vs XM6", tag: "AUDIO", query: "XM5 vs XM6" },
  { label: "MPC Live II vs III", tag: "GEAR", query: "MPC Live II vs III" },
];

export function WorkbenchClient({ initialPeers }: WorkbenchClientProps) {
  const [inputA, setInputA] = useState("");
  const [inputB, setInputB] = useState("");
  const [showSlotB, setShowSlotB] = useState(false);
  const [regionSku, setRegionSku] = useState<RegionSku>("kr_official");
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [presetsOpen, setPresetsOpen] = useState(false);

  // Synced state between 3D Constellation Cube & Right Telemetry Inspector
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("metrics");
  const [focusedMetricKey, setFocusedMetricKey] = useState<string | null>(null);
  const [focusedAxisTag, setFocusedAxisTag] = useState<"X" | "Y" | "Z" | null>(null);

  const presetMenuRef = useRef<HTMLDivElement | null>(null);

  const previewIntent = useMemo(
    () => parseIntent(inputA, showSlotB ? inputB : ""),
    [inputA, inputB, showSlotB]
  );

  // Close preset dropdown on outside click or Escape
  useEffect(() => {
    if (!presetsOpen) return;
    const onDown = (e: MouseEvent) => {
      if (presetMenuRef.current && !presetMenuRef.current.contains(e.target as Node)) {
        setPresetsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPresetsOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [presetsOpen]);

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
      setInputA(intent.mode === "compare" ? intent.a : cleanA);
      setInputB(intent.mode === "compare" ? intent.b : "");
      setShowSlotB(intent.mode === "compare");
      setRegionSku(region);
      setPresetsOpen(false);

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

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runAnalyze(inputA, showSlotB ? inputB : "", regionSku);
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
      return;
    }
    const tmp = inputA;
    setInputA(inputB);
    setInputB(tmp);
  }

  function handleOpenSingle(deviceName: string) {
    runAnalyze(deviceName, "", regionSku);
  }

  function handleForceRefresh() {
    if (!result) return;
    if (result.mode === "compare") {
      runAnalyze(result.a.device.name, result.b.device.name, regionSku, {
        forceRefresh: true,
        skipPushState: true,
      });
    } else {
      runAnalyze(result.device.name, "", regionSku, {
        forceRefresh: true,
        skipPushState: true,
      });
    }
  }

  function handleReset() {
    setInputA("");
    setInputB("");
    setShowSlotB(false);
    setResult(null);
    setError(null);
    setFocusedMetricKey(null);
    setFocusedAxisTag(null);
    const url = new URL(window.location.href);
    url.search = "";
    window.history.pushState({}, "", url.toString());
  }

  // Convert active result into ConstellationPeer(s)
  const { stageMode, primaryPeer, secondaryPeer, activePeersList, generations, suggestedRivals, currentDeviceName } =
    useMemo(() => {
      if (!result) {
        return {
          stageMode: "landing" as const,
          primaryPeer: null,
          secondaryPeer: null,
          activePeersList: initialPeers,
          generations: undefined,
          suggestedRivals: undefined,
          currentDeviceName: null,
        };
      }
      if (result.mode === "single") {
        return {
          stageMode: "single" as const,
          primaryPeer: profileToConstellationPeer(result),
          secondaryPeer: null,
          activePeersList: result.peers && result.peers.length > 0 ? result.peers : initialPeers,
          generations: result.device.generations,
          suggestedRivals: result.suggestedRivals,
          currentDeviceName: result.device.name,
        };
      }
      return {
        stageMode: "compare" as const,
        primaryPeer: profileToConstellationPeer(result.a),
        secondaryPeer: profileToConstellationPeer(result.b),
        activePeersList: result.peers && result.peers.length > 0 ? result.peers : initialPeers,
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

  const handleFocusMetricFromInspector = useCallback((metricKey: string) => {
    setFocusedMetricKey(metricKey);
    setFocusedAxisTag(null);
  }, []);

  return (
    <main className="cockpit-shell">
      {/* ==================== TOP SLIM COMMAND HEADER (54px) ==================== */}
      <header className="cockpit-topbar">
        <div className="topbar-left">
          <button type="button" className="brand-mark" onClick={handleReset} title="초기 화면으로">
            DELTA<span className="brand-dot">.</span>
          </button>
          <span className="brand-index">3D TELEMETRY · ZERO-GUESS SPEC</span>
        </div>

        <form className="cmd-form" onSubmit={handleSubmit}>
          <div className={`cmd-bar ${showSlotB ? "dual" : ""}`}>
            <input
              type="text"
              className="cmd-input"
              placeholder='기기명 또는 "A vs B" (예: 맥북에어 M1, M1 vs M4, MPC Live III)'
              value={inputA}
              onChange={(e) => setInputA(e.target.value)}
              aria-label="기기 A 또는 비교 검색어"
              data-testid="input-a"
            />

            {showSlotB && (
              <>
                <button
                  type="button"
                  className="cmd-icon-btn"
                  onClick={handleSwap}
                  title="A와 B 자리 스왑"
                  aria-label="A와 B 자리 스왑"
                >
                  ⇄
                </button>
                <input
                  type="text"
                  className="cmd-input"
                  placeholder="비교 대상 B (예: 맥북 에어 M4)"
                  value={inputB}
                  onChange={(e) => setInputB(e.target.value)}
                  aria-label="비교 기기 B"
                  data-testid="input-b"
                />
              </>
            )}

            <button
              type="button"
              className={`cmd-inline-btn ${showSlotB ? "active" : ""}`}
              onClick={() => {
                setShowSlotB((v) => {
                  if (v) setInputB("");
                  return !v;
                });
              }}
              title="1:1 비교 슬롯 토글"
            >
              {showSlotB ? "− 비교" : "+ 비교"}
            </button>

            <button
              type="button"
              className="cmd-inline-btn"
              onClick={() => setModalOpen(true)}
              data-testid="open-my-device-modal"
              title="내 기기 OS 사양 자동인식 · 복붙"
            >
              내 기기
            </button>

            <button
              type="submit"
              className="cmd-submit-btn"
              disabled={loading || !inputA.trim()}
              data-testid="submit-analyze"
            >
              {loading ? "동기화..." : previewIntent.mode === "compare" ? "1:1 비교" : "해부"}
            </button>
          </div>
        </form>

        <div className="topbar-right">
          <div className="region-switch" role="group" aria-label="유통 기준 선택">
            {REGIONS.map((r) => (
              <button
                key={r.id}
                type="button"
                className={`region-btn ${regionSku === r.id ? "active" : ""}`}
                onClick={() => handleRegionChange(r.id)}
                data-testid={`region-${r.id}`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="preset-menu-wrap" ref={presetMenuRef}>
            <button
              type="button"
              className={`preset-trigger ${presetsOpen ? "open" : ""}`}
              onClick={() => setPresetsOpen((o) => !o)}
              aria-expanded={presetsOpen}
              data-testid="presets-dropdown-btn"
            >
              <span>프리셋</span>
              <span className="caret">▾</span>
            </button>

            {presetsOpen && (
              <div className="preset-popover" role="menu" data-testid="presets-popover">
                <div className="preset-pop-head">QUICK DOMAIN PRESETS</div>
                {QUICK_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    role="menuitem"
                    className="preset-pop-item"
                    onClick={() => runAnalyze(p.query, "", p.region ?? regionSku)}
                  >
                    <span className="ppi-label">{p.label}</span>
                    <span className="ppi-tag">{p.tag}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      {error && (
        <div className="cockpit-error-bar" role="alert">
          <span>{error}</span>
          <button type="button" className="micro-btn" onClick={() => setError(null)}>
            닫기
          </button>
        </div>
      )}

      {/* ==================== SPLIT WORKSPACE (63% 3D STAGE / 37% INSPECTOR) ==================== */}
      <div className="cockpit-workspace">
        <SpatialConstellationCube
          mode={stageMode}
          primaryPeer={primaryPeer}
          secondaryPeer={secondaryPeer}
          peers={activePeersList}
          focusedMetricKey={focusedMetricKey}
          generations={generations}
          suggestedRivals={suggestedRivals}
          currentDeviceName={currentDeviceName}
          loading={loading}
          onFocusAxis={handleFocusAxis}
          onSelectPeerForCompare={handleCompareRival}
          onSelectDeviceSingle={handleOpenSingle}
          onCompareRival={handleCompareRival}
        />

        <TelemetryInspector
          result={result}
          regionSku={regionSku}
          loading={loading}
          activeTab={inspectorTab}
          focusedMetricKey={focusedMetricKey}
          focusedAxisTag={focusedAxisTag}
          initialPeers={initialPeers}
          onTabChange={setInspectorTab}
          onFocusMetric={handleFocusMetricFromInspector}
          onSwap={handleSwap}
          onOpenSingle={handleOpenSingle}
          onComparePreset={(q) => runAnalyze(q, "", regionSku)}
          onForceRefresh={handleForceRefresh}
        />
      </div>

      <MyDeviceModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onApply={(name, target) => {
          if (target === "A") {
            runAnalyze(name, showSlotB ? inputB : "", regionSku);
          } else {
            setShowSlotB(true);
            setInputB(name);
            if (inputA.trim()) {
              runAnalyze(inputA, name, regionSku);
            }
          }
        }}
      />
    </main>
  );
}
