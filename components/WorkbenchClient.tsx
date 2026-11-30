"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { parseIntent } from "@/lib/intent";
import type { AnalyzeResult, RegionSku } from "@/lib/types";
import { CompareSection } from "./CompareSection";
import { MyDeviceModal } from "./MyDeviceModal";
import { SpecSection } from "./SpecSection";

const SINGLE_SAMPLES = [
  "맥북 에어 M1",
  "샤오신패드 프로 12.7 2025",
  "Akai MPC Live III",
  "Sony WH-1000XM6",
];

const COMPARE_SAMPLES = [
  "맥북 에어 M1 vs 맥북 에어 M4",
  "샤오신패드 프로 2023 vs 2025",
  "Mac Studio M4 Max vs 7500F + 4070 Ti",
  "XM5 vs XM6",
];

const REGIONS: Array<{ id: RegionSku; label: string }> = [
  { id: "kr_official", label: "국내 정발" },
  { id: "cn_import", label: "중국 직구" },
  { id: "global", label: "해외 직구" },
];

export function WorkbenchClient() {
  const [inputA, setInputA] = useState("");
  const [inputB, setInputB] = useState("");
  const [showSlotB, setShowSlotB] = useState(false);
  const [regionSku, setRegionSku] = useState<RegionSku>("kr_official");
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const previewIntent = useMemo(() => parseIntent(inputA, showSlotB ? inputB : ""), [inputA, inputB, showSlotB]);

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
    if (!result || result.mode !== "single") return;
    runAnalyze(result.device.name, rivalName, regionSku);
  }

  function handleSwap() {
    if (!result || result.mode !== "compare") return;
    runAnalyze(result.b.device.name, result.a.device.name, regionSku);
  }

  function handleOpenSingle(deviceName: string) {
    runAnalyze(deviceName, "", regionSku);
  }

  function handleForceRefresh() {
    if (!result) return;
    if (result.mode === "compare") {
      runAnalyze(result.a.device.name, result.b.device.name, regionSku, { forceRefresh: true, skipPushState: true });
    } else {
      runAnalyze(result.device.name, "", regionSku, { forceRefresh: true, skipPushState: true });
    }
  }

  function handleReset() {
    setInputA("");
    setInputB("");
    setShowSlotB(false);
    setResult(null);
    setError(null);
    const url = new URL(window.location.href);
    url.search = "";
    window.history.pushState({}, "", url.toString());
  }

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand-group">
          <button type="button" className="brand-mark" onClick={handleReset}>
            DELTA.
          </button>
          <span className="brand-sub">하드웨어 원본 스펙 · Cinebench · Geekbench · 3DMark 실측 계측 워크벤치</span>
        </div>

        <div className="region-switch" role="group" aria-label="유통 기준 선택">
          {REGIONS.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`region-btn ${regionSku === r.id ? "active" : ""}`}
              onClick={() => handleRegionChange(r.id)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </header>

      <section className="panel">
        <form className="search-form" onSubmit={handleSubmit}>
          <div className={`search-row ${showSlotB ? "two-slot" : ""}`}>
            <input
              type="text"
              className="input-box"
              placeholder='기기명 또는 비교식 입력 (예: "맥북에어 M1", "맥북에어 M1 vs M4", "아이패드 미니 7", "젠하이저 HD600")'
              value={inputA}
              onChange={(e) => setInputA(e.target.value)}
              aria-label="기기 A 또는 비교 검색어"
              data-testid="input-a"
            />

            {showSlotB && (
              <>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: "0 11px" }}
                  onClick={() => {
                    const tmp = inputA;
                    setInputA(inputB);
                    setInputB(tmp);
                  }}
                  title="A와 B 자리 바꾸기"
                >
                  ⇄
                </button>
                <input
                  type="text"
                  className="input-box"
                  placeholder="비교 대상 기기 B (예: 맥북 에어 M4)"
                  value={inputB}
                  onChange={(e) => setInputB(e.target.value)}
                  aria-label="비교 기기 B"
                  data-testid="input-b"
                />
              </>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading || !inputA.trim()}
              data-testid="submit-analyze"
            >
              {loading ? "계측 조회 중..." : previewIntent.mode === "compare" ? "1:1 막대 비교" : "스펙 · 벤치 해부"}
            </button>
          </div>

          <div className="toolbar-row">
            <div className="toolbar-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setShowSlotB((v) => {
                    if (v) setInputB("");
                    return !v;
                  });
                }}
              >
                {showSlotB ? "− 비교 슬롯 닫기" : "+ 비교 기기 추가"}
              </button>

              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setModalOpen(true)}
                data-testid="open-my-device-modal"
              >
                내 PC/기기 스펙 복붙
              </button>
            </div>

            {inputA.trim() && (
              <span className="intent-pill">
                {previewIntent.mode === "compare"
                  ? `비교 자동 인식: ${previewIntent.a} vs ${previewIntent.b}`
                  : "단독 벤치마크 · 스펙 해부 모드"}
              </span>
            )}
          </div>

          <div className="sample-bar">
            <span className="sample-label">단독 프리셋</span>
            {SINGLE_SAMPLES.map((s) => (
              <button
                key={s}
                type="button"
                className="chip"
                onClick={() => runAnalyze(s, "", regionSku)}
              >
                {s}
              </button>
            ))}
          </div>

          <div className="sample-bar" style={{ borderTop: 0, paddingTop: 2 }}>
            <span className="sample-label">비교 프리셋</span>
            {COMPARE_SAMPLES.map((s) => (
              <button
                key={s}
                type="button"
                className="chip"
                onClick={() => runAnalyze(s, "", regionSku)}
              >
                {s}
              </button>
            ))}
          </div>
        </form>
      </section>

      {error && <div className="status-banner error">{error}</div>}

      {loading && !result && (
        <div className="status-banner">
          실리콘 벤치마크 DB · Geekbench 6 · 영문 Infobox · 실측 수치 정규화 중...
        </div>
      )}

      {result && result.mode === "single" && (
        <SpecSection
          result={result}
          onSelectDevice={handleOpenSingle}
          onCompareRival={handleCompareRival}
          onForceRefresh={handleForceRefresh}
          loading={loading}
        />
      )}

      {result && result.mode === "compare" && (
        <CompareSection
          result={result}
          onSwap={handleSwap}
          onOpenSingle={handleOpenSingle}
          onForceRefresh={handleForceRefresh}
          loading={loading}
        />
      )}

      {!result && !loading && (
        <section className="panel">
          <h2 className="section-title">하드웨어 원본 스펙 & 실측 벤치마크 계기판</h2>
          <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--ink-secondary)" }}>
            위키백과 줄글 요약이나 근거 없는 100점 점수 대신, <strong>Cinebench R23/2024 · Geekbench 6 · 3DMark · 화면 실측 밝기(nits/PWM/ΔE) · 배터리 · 무게</strong>와
            도메인별 물리 제원을 체급 기준선 막대그래프와 1:1 델타 보드로 즉시 대조합니다. 위 프리셋을 누르거나 원하는 기기명을 입력하세요.
          </p>
        </section>
      )}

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
