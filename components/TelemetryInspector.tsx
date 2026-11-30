"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  extractBenchmarkMetrics,
  extractCompareBarMetrics,
  type BenchmarkBarItem,
  type CompareBarItem,
} from "@/lib/benchmarks/metrics";
import { AXIS_METRICS } from "@/lib/constellation";
import type {
  AnalyzeResult,
  Checkpoint,
  ConstellationPeer,
  DataKind,
  MarketLink,
  RegionSku,
} from "@/lib/types";
import { VideoPanel } from "./VideoPanel";

export type InspectorTab = "metrics" | "specs" | "local" | "media";

interface TelemetryInspectorProps {
  result: AnalyzeResult | null;
  regionSku: RegionSku;
  loading: boolean;
  activeTab: InspectorTab;
  focusedMetricKey: string | null;
  focusedAxisTag: "X" | "Y" | "Z" | null;
  initialPeers: ConstellationPeer[];
  onTabChange: (tab: InspectorTab) => void;
  onFocusMetric: (metricKey: string) => void;
  onSwap: () => void;
  onOpenSingle: (deviceName: string) => void;
  onComparePreset: (query: string) => void;
  onForceRefresh: () => void;
}

const TABS: Array<{ id: InspectorTab; idx: string; label: string }> = [
  { id: "metrics", idx: "01", label: "수치 해부" },
  { id: "specs", idx: "02", label: "풀스펙" },
  { id: "local", idx: "03", label: "로컬·체크" },
  { id: "media", idx: "04", label: "영상·시세" },
];

const DATA_KIND_LABEL: Record<DataKind, string> = {
  measured: "실측",
  claimed: "표기",
  fact: "제원",
};

const MARKET_KIND_LABEL: Record<MarketLink["kind"], string> = {
  new: "신품",
  resale: "리셀",
  used: "중고",
  community: "커뮤니티",
  global: "글로벌",
};

const REGION_LABEL: Record<RegionSku, string> = {
  kr_official: "KR 정발",
  cn_import: "CN 직구",
  global: "GLOBAL 직구",
};

function getChipsetText(result: AnalyzeResult): string | null {
  const groups = result.mode === "single" ? result.specGroups : result.b.specGroups;
  for (const g of groups) {
    for (const item of g.items) {
      if (item.key === "chipset" && item.value) return item.value;
    }
  }
  return null;
}

function pctWidth(val: number | null, max: number): number {
  if (val === null || !Number.isFinite(val) || max <= 0) return 0;
  return Math.max(2, Math.min(100, (val / max) * 100));
}

export function TelemetryInspector({
  result,
  regionSku,
  loading,
  activeTab,
  focusedMetricKey,
  focusedAxisTag,
  initialPeers,
  onTabChange,
  onFocusMetric,
  onSwap,
  onOpenSingle,
  onComparePreset,
  onForceRefresh,
}: TelemetryInspectorProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const deepDiveRef = useRef<HTMLDivElement | null>(null);
  const [pulseFocus, setPulseFocus] = useState(false);

  // Scroll to deep-dive card smoothly when user clicks a 3D cube axis/node
  useEffect(() => {
    if (!focusedMetricKey || activeTab !== "metrics") return;
    setPulseFocus(true);
    const t = window.setTimeout(() => setPulseFocus(false), 650);
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
    return () => window.clearTimeout(t);
  }, [focusedMetricKey, focusedAxisTag, activeTab]);

  const tabIndex = TABS.findIndex((t) => t.id === activeTab);

  // Extract benchmark metrics for Single or Compare
  const singleBars: BenchmarkBarItem[] = useMemo(() => {
    if (!result || result.mode !== "single") return [];
    return extractBenchmarkMetrics(result);
  }, [result]);

  const compareBars: CompareBarItem[] = useMemo(() => {
    if (!result || result.mode !== "compare") return [];
    return extractCompareBarMetrics(result.a, result.b);
  }, [result]);

  // Resolve focused axis deep-dive group of related metrics
  const focusedAxisInfo = useMemo(() => {
    if (!result) return null;
    const key =
      focusedMetricKey ??
      (result.mode === "single" ? singleBars[0]?.key : compareBars[0]?.key) ??
      null;
    if (!key) return null;

    const axisDef = AXIS_METRICS[key];
    const relatedKeys = axisDef?.relatedKeys ?? [key];

    if (result.mode === "single") {
      const matched = singleBars.filter((b) => relatedKeys.includes(b.key) || b.key === key);
      const primary = singleBars.find((b) => b.key === key) ?? matched[0] ?? null;
      if (!primary) return null;
      return {
        mode: "single" as const,
        key,
        title: axisDef?.label ?? primary.label,
        code: axisDef?.code ?? key.toUpperCase(),
        primary,
        related: matched,
      };
    }

    const matched = compareBars.filter((b) => relatedKeys.includes(b.key) || b.key === key);
    const primary = compareBars.find((b) => b.key === key) ?? matched[0] ?? null;
    if (!primary) return null;
    return {
      mode: "compare" as const,
      key,
      title: axisDef?.label ?? primary.label,
      code: axisDef?.code ?? key.toUpperCase(),
      primary,
      related: matched,
    };
  }, [result, focusedMetricKey, singleBars, compareBars]);

  // Combined checkpoints for Local tab
  const localCheckpoints: Array<{ owner?: string; cp: Checkpoint }> = useMemo(() => {
    if (!result) return [];
    if (result.mode === "single") {
      return result.checkpoints.map((cp) => ({ cp }));
    }
    return [
      ...result.a.checkpoints.map((cp) => ({ owner: `A · ${result.a.device.name}`, cp })),
      ...result.b.checkpoints.map((cp) => ({ owner: `B · ${result.b.device.name}`, cp })),
    ];
  }, [result]);

  // ==================== LANDING STATE ====================
  if (!result) {
    return (
      <aside className="inspector-pane" data-testid="telemetry-inspector">
        <div className="insp-header">
          <div className="insp-meta-row">
            <span className="code-tag">STANDBY · 3D CONSTELLATION</span>
            <span className="code-tag telemetry-num">{initialPeers.length} VERIFIED DEVICES</span>
          </div>
          <h1 className="insp-title">하드웨어 3D 실측 텔레메트리 조종석</h1>
          <p className="insp-sub">
            추측성 100점 점수나 위키백과 줄글 대신 Geekbench 6 · Cinebench R23 · 3DMark · 화면 실측 밝기(nits/ΔE/PWM) ·
            배터리 · 무게를 3차원 별자리 좌표와 1:1 델타로 즉시 판독합니다.
          </p>
        </div>

        <div className="inspector-scroll">
          <div className="insp-section">
            <div className="insp-section-head">
              <span className="micro-index">01 · QUICK BENCHMARK RUNS</span>
            </div>
            <div className="landing-preset-list">
              {[
                { label: "Apple MacBook Air 13 (M1, 2020)", sub: "단독 해부 · 팬리스 기준점", query: "맥북 에어 M1" },
                { label: "MacBook Air M1 vs M4", sub: "4세대 점프 · 멀티 +78% · 510 nits", query: "맥북 에어 M1 vs 맥북 에어 M4" },
                { label: "샤오신패드 프로 12.7 2023 vs 2025", sub: "중국 직구 태블릿 · Widevine L1/ROM 체크", query: "샤오신패드 프로 2023 vs 2025" },
                { label: "Mac Studio M4 Max vs 7500F + 4070 Ti", sub: "이종 폼팩터 · 한전 누진세 월 전기세 TCO", query: "Mac Studio M4 Max vs 7500F + 4070 Ti" },
                { label: "Sony WH-1000XM5 vs XM6", sub: "음향 물리 3축 · 마이크 어레이 · ANC 배터리", query: "XM5 vs XM6" },
                { label: "Akai MPC Live II vs III", sub: "스탠드얼론 악기 · RAM 4배 · 스토리지 8배", query: "MPC Live II vs III" },
              ].map((item) => (
                <button
                  key={item.query}
                  type="button"
                  className="landing-preset-card"
                  onClick={() => onComparePreset(item.query)}
                >
                  <div className="lpc-title">{item.label}</div>
                  <div className="lpc-sub">{item.sub}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="insp-section" style={{ marginTop: 14 }}>
            <div className="insp-section-head">
              <span className="micro-index">02 · ACTIVE CONSTELLATION NODES</span>
              <span className="micro-index">CLICK TO INSPECT</span>
            </div>
            <div className="peer-mini-grid">
              {initialPeers.slice(0, 12).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="peer-mini-btn"
                  onClick={() => onOpenSingle(p.name)}
                >
                  <span className="pmb-name">{p.shortLabel}</span>
                  <span className="pmb-cat">{p.categoryLabel}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </aside>
    );
  }

  const isCompare = result.mode === "compare";
  const chipsetText = getChipsetText(result);
  const priceBands = isCompare ? [] : result.device.priceBands;
  const crossCategory = isCompare && result.a.device.category !== result.b.device.category;
  const missingText = crossCategory ? "해당 없음" : "미계측";

  return (
    <aside
      className="inspector-pane"
      data-testid={isCompare ? "compare-result" : "single-result"}
    >
      {/* Sticky Identity Header */}
      <div className="insp-header">
        <div className="insp-meta-row">
          <div className="insp-tags">
            <span className="code-tag code-tag-accent">
              {isCompare
                ? `1:1 DELTA${crossCategory ? " · CROSS" : ""}`
                : result.device.category.toUpperCase()}
            </span>
            <span className="code-tag">{REGION_LABEL[regionSku]}</span>
            {!isCompare && result.device.releaseDate && (
              <span className="code-tag telemetry-num">{result.device.releaseDate}</span>
            )}
            <span className="code-tag telemetry-num">
              {result.meta.pipeline[0]?.toUpperCase()}
              {result.meta.cached ? " · CACHE" : ""}
            </span>
          </div>

          <div className="insp-head-actions">
            {isCompare && (
              <button
                type="button"
                className="micro-btn"
                onClick={onSwap}
                disabled={loading}
                title="A와 B 자리 스왑"
                data-testid="inspector-swap"
              >
                ⇄ 스왑
              </button>
            )}
            <button
              type="button"
              className="micro-btn"
              onClick={onForceRefresh}
              disabled={loading}
              title="최신 수치 재조회"
            >
              재조회
            </button>
          </div>
        </div>

        {isCompare ? (
          <>
            <h1 className="insp-title insp-title-compare">
              <button
                type="button"
                className="compare-link-a"
                onClick={() => onOpenSingle(result.a.device.name)}
                title="기기 A 단독 상세 보기"
              >
                <span className="dot-a" />
                {result.a.device.name}
              </button>
              <span className="vs-sep">vs</span>
              <button
                type="button"
                className="compare-link-b"
                onClick={() => onOpenSingle(result.b.device.name)}
                title="기기 B 단독 상세 보기"
              >
                <span className="dot-b" />
                {result.b.device.name}
              </button>
            </h1>

            {/* Verdict Readout Strip */}
            <div className="verdict-strip">
              <div className="verdict-col">
                <div className="verdict-col-head win">체감 업그레이드 TOP</div>
                <ul>
                  {result.verdict.upgrades.length > 0 ? (
                    result.verdict.upgrades.slice(0, 3).map((u, i) => (
                      <li key={i} className="telemetry-num">
                        {u}
                      </li>
                    ))
                  ) : (
                    <li>정량 기준 일방적 우세 축 없음</li>
                  )}
                </ul>
              </div>
              <div className="verdict-col">
                <div className="verdict-col-head hold">유지 · 보류 근거</div>
                <ul>
                  {result.verdict.holdReasons.slice(0, 3).map((h, i) => (
                    <li key={i} className="telemetry-num">
                      {h}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {result.powerTcoNote && (
              <div className="tco-capsule" data-testid="power-tco-note">
                <div className="tco-capsule-top">
                  <span className="code-tag code-tag-win">KEPCO TCO</span>
                  <span className="telemetry-num tco-delta">
                    월 요금차(B-A): {result.powerTcoNote.monthlyCostDeltaKrw > 0 ? "+" : ""}
                    {result.powerTcoNote.monthlyCostDeltaKrw.toLocaleString("ko-KR")}원
                  </span>
                  <a
                    href={result.powerTcoNote.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="src-link"
                  >
                    [{result.powerTcoNote.sourceName}]
                  </a>
                </div>
                <div className="tco-capsule-sub telemetry-num">
                  A {result.powerTcoNote.monthlyKwhA}kWh · B {result.powerTcoNote.monthlyKwhB}kWh — {result.powerTcoNote.text}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <h1 className="insp-title">{result.device.name}</h1>
            {chipsetText && <div className="insp-chipset">{chipsetText}</div>}
            {priceBands.length > 0 && (
              <div className="insp-price-row telemetry-num">
                {priceBands.slice(0, 2).map((p, i) => (
                  <span key={`${p.label}-${i}`} className="price-chip">
                    <span className="price-chip-lbl">{p.label}</span>
                    <span>{p.text}</span>
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {/* Cosmos GPU Sliding Capsule Tab Bar */}
      <div className="insp-tabs-wrap">
        <div
          className="insp-tabs"
          role="tablist"
          aria-label="텔레메트리 상세 탭"
          style={{ ["--tab-idx" as string]: Math.max(0, tabIndex) }}
        >
          <span className="insp-tab-capsule" aria-hidden="true" />
          {TABS.map((t) => {
            const count =
              t.id === "local" && localCheckpoints.length > 0 ? ` (${localCheckpoints.length})` : "";
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                className={`insp-tab-btn ${activeTab === t.id ? "active" : ""}`}
                onClick={() => onTabChange(t.id)}
                data-testid={`insp-tab-${t.id}`}
              >
                <span className="tab-num telemetry-num">{t.idx}</span>
                <span>
                  {t.label}
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Independent Scrollable Tab Content */}
      <div className="inspector-scroll" ref={scrollRef}>
        {/* ==================== TAB 01: 수치 해부 ==================== */}
        {activeTab === "metrics" && (
          <div className="insp-panel-stack" data-testid="inspector-metrics-tab">
            {/* Focused Axis Deep-Dive Card synced with 3D Cube */}
            {focusedAxisInfo && (
              <div
                ref={deepDiveRef}
                className={`focus-card ${pulseFocus ? "pulse" : ""}`}
                data-testid="focused-axis-card"
                data-focused-key={focusedAxisInfo.key}
              >
                <div className="focus-card-head">
                  <div className="focus-card-title-group">
                    <span className="code-tag code-tag-signal">
                      {focusedAxisTag ? `${focusedAxisTag}-AXIS` : "FOCUS"} · {focusedAxisInfo.code}
                    </span>
                    <h2 className="focus-card-title">{focusedAxisInfo.title}</h2>
                  </div>
                  {focusedAxisInfo.primary.sourceUrl && (
                    <a
                      href={focusedAxisInfo.primary.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="src-link"
                    >
                      [{focusedAxisInfo.primary.sourceName ?? "출처"}]
                    </a>
                  )}
                </div>

                {focusedAxisInfo.mode === "single" ? (
                  <>
                    <div className="focus-kpi-row">
                      <div className="focus-kpi-val telemetry-num">
                        {focusedAxisInfo.primary.displayValue}
                      </div>
                      <span className={`kind-tag kind-${focusedAxisInfo.primary.dataKind}`}>
                        {DATA_KIND_LABEL[focusedAxisInfo.primary.dataKind]}
                      </span>
                    </div>

                    {focusedAxisInfo.primary.lifeTip && (
                      <p className="focus-tip">{focusedAxisInfo.primary.lifeTip}</p>
                    )}

                    {focusedAxisInfo.related.length > 1 && (
                      <div className="focus-subgrid">
                        {focusedAxisInfo.related.map((sub) => (
                          <div
                            key={sub.key}
                            className={`focus-subitem ${sub.key === focusedAxisInfo.key ? "active" : ""}`}
                          >
                            <span className="fsi-lbl">{sub.label}</span>
                            <strong className="fsi-val telemetry-num">{sub.displayValue}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="focus-compare-kpis telemetry-num">
                      <div className="fck-col">
                        <span className="fck-lbl">
                          <span className="dot-a" /> A 기준
                        </span>
                        <strong>{focusedAxisInfo.primary.displayA}</strong>
                      </div>
                      <div className="fck-delta">
                        {focusedAxisInfo.primary.deltaBadge && (
                          <span
                            className={`delta-pill ${
                              focusedAxisInfo.primary.winner === "B"
                                ? "win-b"
                                : focusedAxisInfo.primary.winner === "A"
                                ? "win-a"
                                : "neutral"
                            }`}
                          >
                            {focusedAxisInfo.primary.deltaBadge}
                          </span>
                        )}
                        {focusedAxisInfo.primary.ratioBadge && (
                          <span className="ratio-tag">{focusedAxisInfo.primary.ratioBadge}</span>
                        )}
                      </div>
                      <div className="fck-col right">
                        <span className="fck-lbl">
                          <span className="dot-b" /> B 비교
                        </span>
                        <strong>{focusedAxisInfo.primary.displayB}</strong>
                      </div>
                    </div>

                    {focusedAxisInfo.primary.lifeTip && (
                      <p className="focus-tip">{focusedAxisInfo.primary.lifeTip}</p>
                    )}

                    {focusedAxisInfo.related.length > 1 && (
                      <div className="focus-subgrid">
                        {focusedAxisInfo.related.map((sub) => (
                          <div
                            key={sub.key}
                            className={`focus-subitem ${sub.key === focusedAxisInfo.key ? "active" : ""}`}
                          >
                            <span className="fsi-lbl">{sub.label}</span>
                            <strong className="fsi-val telemetry-num">
                              {sub.displayA} → {sub.displayB}
                              {sub.deltaBadge ? ` (${sub.deltaBadge})` : ""}
                            </strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Complete Benchmark & Physical Gauges */}
            {!isCompare ? (
              singleBars.length > 0 ? (
                <div className="gauge-list">
                  {singleBars.map((item) => {
                    const fillPct = pctWidth(item.value, item.scaleMax);
                    const isFocused = focusedAxisInfo?.key === item.key;
                    return (
                      <div
                        key={item.key}
                        className={`gauge-row ${isFocused ? "focused" : ""}`}
                        onClick={() => onFocusMetric(item.key)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") onFocusMetric(item.key);
                        }}
                      >
                        <div className="gauge-top">
                          <div className="gauge-lbl-wrap">
                            <span className="gauge-lbl">{item.label}</span>
                            <span className={`kind-tag kind-${item.dataKind}`}>
                              {DATA_KIND_LABEL[item.dataKind]}
                            </span>
                          </div>
                          <span className="gauge-val telemetry-num">{item.displayValue}</span>
                        </div>

                        <div className="gauge-track">
                          <div
                            className={`gauge-fill ${isFocused ? "signal" : ""}`}
                            style={{ width: `${fillPct}%` }}
                          />
                          {item.markers.map((m) => {
                            const left = Math.min(96, Math.max(4, (m.value / item.scaleMax) * 100));
                            return (
                              <span
                                key={m.label}
                                className="gauge-marker"
                                style={{ left: `${left}%` }}
                                title={`${m.label}: ${m.value.toLocaleString("ko-KR")}`}
                              />
                            );
                          })}
                        </div>

                        {item.markers.length > 0 && (
                          <div className="gauge-markers-legend telemetry-num">
                            {item.markers.map((m) => (
                              <span key={m.label}>
                                {m.label} {m.value.toLocaleString("ko-KR")}
                              </span>
                            ))}
                          </div>
                        )}

                        {(item.lifeTip || item.sourceName) && (
                          <div className="gauge-foot">
                            <span className="gauge-tip">{item.lifeTip ?? ""}</span>
                            {item.sourceUrl && (
                              <a
                                href={item.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="src-link"
                                onClick={(e) => e.stopPropagation()}
                              >
                                [{item.sourceName ?? "출처"}]
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="empty-note">
                  확인된 정량 벤치마크·물리 실측 수치가 없습니다. 풀스펙 시트 또는 영상 탭을 확인해 주세요.
                </div>
              )
            ) : (
              <div className="gauge-list">
                {compareBars.map((item) => {
                  const pctA = pctWidth(item.valueA, item.scaleMax);
                  const pctB = pctWidth(item.valueB, item.scaleMax);
                  const isFocused = focusedAxisInfo?.key === item.key;
                  return (
                    <div
                      key={item.key}
                      className={`gauge-row ${isFocused ? "focused" : ""}`}
                      onClick={() => onFocusMetric(item.key)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") onFocusMetric(item.key);
                      }}
                    >
                      <div className="gauge-top">
                        <div className="gauge-lbl-wrap">
                          <span className="gauge-lbl">{item.label}</span>
                          <span className={`kind-tag kind-${item.dataKind}`}>
                            {DATA_KIND_LABEL[item.dataKind]}
                          </span>
                        </div>
                        <div className="gauge-delta-wrap telemetry-num">
                          {item.deltaBadge && (
                            <span
                              className={`delta-pill ${
                                item.winner === "B"
                                  ? "win-b"
                                  : item.winner === "A"
                                  ? "win-a"
                                  : "neutral"
                              }`}
                            >
                              {item.deltaBadge}
                            </span>
                          )}
                          {item.ratioBadge && <span className="ratio-tag">{item.ratioBadge}</span>}
                        </div>
                      </div>

                      <div className="dual-bars">
                        <div className="dual-bar-line">
                          <span className="dual-tag">A</span>
                          <div className="gauge-track">
                            <div className="gauge-fill bar-a" style={{ width: `${pctA}%` }} />
                          </div>
                          <span className="dual-val telemetry-num">{item.displayA}</span>
                        </div>
                        <div className="dual-bar-line">
                          <span className="dual-tag tag-b">B</span>
                          <div className="gauge-track">
                            <div
                              className={`gauge-fill ${item.winner === "B" ? "bar-b-win" : "bar-b"}`}
                              style={{ width: `${pctB}%` }}
                            />
                          </div>
                          <span className="dual-val telemetry-num">{item.displayB}</span>
                        </div>
                      </div>

                      {(item.lifeTip || item.sourceName) && (
                        <div className="gauge-foot">
                          <span className="gauge-tip">{item.lifeTip ?? ""}</span>
                          {item.sourceUrl && (
                            <a
                              href={item.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="src-link"
                              onClick={(e) => e.stopPropagation()}
                            >
                              [{item.sourceName ?? "출처"}]
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 02: 풀스펙 시트 ==================== */}
        {activeTab === "specs" && (
          <div className="insp-panel-stack" data-testid="spec-sheet">
            {!isCompare ? (
              result.specGroups.map((group) => (
                <div key={group.group} className="spec-block">
                  <div className="spec-block-head">{group.group}</div>
                  <div className="spec-rows">
                    {group.items.map((item) => (
                      <div key={item.key} className="spec-row">
                        <div className="spec-row-top">
                          <span className="sr-lbl">{item.label}</span>
                          <span className={`kind-tag kind-${item.dataKind}`}>
                            {DATA_KIND_LABEL[item.dataKind]}
                          </span>
                        </div>
                        <div className="sr-val telemetry-num">
                          {item.value !== null ? item.value : <span className="unmeasured">미계측</span>}
                        </div>
                        {(item.lifeTip || item.sourceUrl) && (
                          <div className="sr-foot">
                            <span className="sr-tip">{item.lifeTip ?? ""}</span>
                            {item.sourceUrl && (
                              <a
                                href={item.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="src-link"
                              >
                                [{item.sourceName ?? "출처"}]
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            ) : (
              <div className="spec-block" data-testid="compare-spec-sheet">
                <div className="spec-block-head">전체 항목 1:1 델타 제원표 (B 기준 증감)</div>
                <div className="spec-rows">
                  {result.comparisonRows.map((row) => (
                    <div key={row.key} className="spec-row">
                      <div className="spec-row-top">
                        <span className="sr-lbl">{row.label}</span>
                        <div className="gauge-delta-wrap telemetry-num">
                          {row.deltaText && (
                            <span
                              className={`delta-pill ${
                                row.winner === "B"
                                  ? "win-b"
                                  : row.winner === "A"
                                  ? "win-a"
                                  : "neutral"
                              }`}
                            >
                              {row.deltaText}
                            </span>
                          )}
                          {row.ratioText && row.ratioText !== "1.00×" && (
                            <span className="ratio-tag">{row.ratioText}</span>
                          )}
                        </div>
                      </div>
                      <div className="compare-spec-ab telemetry-num">
                        <div>
                          <span className="ab-tag">A</span>
                          <span>{row.valueA ?? <em className="unmeasured">{missingText}</em>}</span>
                        </div>
                        <div>
                          <span className="ab-tag ab-b">B</span>
                          <span>{row.valueB ?? <em className="unmeasured">{missingText}</em>}</span>
                        </div>
                      </div>
                      {(row.lifeTip || row.sourceUrl) && (
                        <div className="sr-foot">
                          <span className="sr-tip">{row.lifeTip ?? ""}</span>
                          {row.sourceUrl && (
                            <a
                              href={row.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="src-link"
                            >
                              [{row.sourceName ?? "출처"}]
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 03: 로컬 · 체크 ==================== */}
        {activeTab === "local" && (
          <div className="insp-panel-stack" data-testid="local-checkpoints">
            <div className="local-region-banner">
              <span className="code-tag code-tag-accent">{REGION_LABEL[regionSku]}</span>
              <span className="lrb-text">
                {regionSku === "cn_import"
                  ? "중국 직구 기준: 순정롬 Widevine L1 · 반글화 · 220V 어댑터 · 국내 AS 제약 우선 점검"
                  : regionSku === "global"
                  ? "해외 직구 기준: 관부가세($150/$200) · 프리볼트(100-240V) · 월드워런티 점검"
                  : "국내 정발 기준: 한국 관공서·HWP·보안모듈·국내 공식 AS 및 중고 시세 점검"}
              </span>
            </div>

            {isCompare && result.verdict.localWarnings.length > 0 && (
              <div className="cp-block">
                <div className="spec-block-head">비교 조합 로컬 주의사항</div>
                {result.verdict.localWarnings.map((w, i) => (
                  <div key={i} className="cp-item">
                    <span className="cp-sev sev-warn">WARN</span>
                    <div className="cp-body">
                      <div className="cp-detail">{w}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {localCheckpoints.length > 0 ? (
              <div className="cp-block">
                {localCheckpoints.map(({ owner, cp }, idx) => (
                  <div key={`${cp.title}-${idx}`} className="cp-item">
                    <span className={`cp-sev sev-${cp.severity}`}>
                      {cp.severity === "critical" ? "CRIT" : cp.severity === "warn" ? "WARN" : "INFO"}
                    </span>
                    <div className="cp-body">
                      {owner && <div className="cp-owner">{owner}</div>}
                      <div className="cp-title">{cp.title}</div>
                      <div className="cp-detail">{cp.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-note">
                현재 선택된 유통 기준({REGION_LABEL[regionSku]})에서 특이 로컬 제약 항목이 보고되지 않았습니다.
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 04: 영상 · 시세 ==================== */}
        {activeTab === "media" && (
          <div className="insp-panel-stack" data-testid="media-market-tab">
            <VideoPanel
              embedded
              mode={result.mode}
              nameA={isCompare ? result.a.device.name : result.device.name}
              nameB={isCompare ? result.b.device.name : null}
              category={isCompare ? result.b.device.category : result.device.category}
            />

            <div className="market-block" data-testid="market-links">
              <div className="spec-block-head">맞춤 신품 · 중고 · 커뮤니티 시세 직결</div>
              {!isCompare ? (
                <div className="market-grid">
                  {result.marketLinks.map((m) => (
                    <a
                      key={`${m.platform}-${m.url}`}
                      href={m.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="market-chip"
                    >
                      <span>{m.platform}</span>
                      <span className="market-kind">{MARKET_KIND_LABEL[m.kind]}</span>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="market-compare-groups">
                  <div>
                    <div className="micro-index" style={{ marginBottom: 6 }}>
                      A · {result.a.device.name}
                    </div>
                    <div className="market-grid">
                      {result.marketLinks.a.map((m) => (
                        <a
                          key={`a-${m.platform}-${m.url}`}
                          href={m.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="market-chip"
                        >
                          <span>{m.platform}</span>
                          <span className="market-kind">{MARKET_KIND_LABEL[m.kind]}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <div className="micro-index" style={{ marginBottom: 6 }}>
                      B · {result.b.device.name}
                    </div>
                    <div className="market-grid">
                      {result.marketLinks.b.map((m) => (
                        <a
                          key={`b-${m.platform}-${m.url}`}
                          href={m.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="market-chip"
                        >
                          <span>{m.platform}</span>
                          <span className="market-kind">{MARKET_KIND_LABEL[m.kind]}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
