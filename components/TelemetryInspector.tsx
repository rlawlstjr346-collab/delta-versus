"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  extractBenchmarkMetrics,
  extractCompareBarMetrics,
  type BenchmarkBarItem,
  type CompareBarItem,
} from "@/lib/benchmarks/metrics";
import { AXIS_METRICS, makeShortDeviceLabel } from "@/lib/constellation";
import type {
  AnalyzeResult,
  Checkpoint,
  DataKind,
  MarketLink,
  RegionSku,
} from "@/lib/types";
import { VideoPanel } from "./VideoPanel";

export type InspectorTab = "metrics" | "specs_local" | "media";

interface TelemetryInspectorProps {
  result: AnalyzeResult;
  regionSku: RegionSku;
  activeTab: InspectorTab;
  focusedMetricKey: string | null;
  focusedAxisTag: "X" | "Y" | "Z" | null;
  onTabChange: (tab: InspectorTab) => void;
  onRegionChange: (region: RegionSku) => void;
  onFocusMetric: (metricKey: string) => void;
  onOpenSingle: (deviceName: string) => void;
}

const TABS: Array<{ id: InspectorTab; label: string }> = [
  { id: "metrics", label: "핵심 수치" },
  { id: "specs_local", label: "상세 스펙 · 호환" },
  { id: "media", label: "실사용 영상 · 시세" },
];

const REGIONS: Array<{ id: RegionSku; label: string }> = [
  { id: "kr_official", label: "국내 정발" },
  { id: "cn_import", label: "중국 직구" },
  { id: "global", label: "해외 직구" },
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

function getChipsetText(result: AnalyzeResult): string | null {
  const groups = result.mode === "single" ? result.specGroups : result.b.specGroups;
  for (const g of groups) {
    for (const item of g.items) {
      if (item.key === "chipset" && item.value) return item.value;
    }
  }
  return null;
}

function ratioScale(val: number | null, max: number): number {
  if (val === null || !Number.isFinite(val) || max <= 0) return 0;
  return Math.max(0.02, Math.min(1, val / max));
}

interface HeroDeltaTile {
  key: string;
  label: string;
  headline: string;
  sub: string;
  tone: "win" | "warn" | "neutral";
}

function shortTileLabel(key: string, fallback: string): string {
  const map: Record<string, string> = {
    cinebench_r23_multi: "멀티코어",
    geekbench6_multi: "멀티코어",
    cinebench_r23_single: "싱글 반응성",
    geekbench6_single: "싱글 반응성",
    geekbench6_gpu: "GPU 연산",
    threemark_wle: "그래픽 3DMark",
    threemark_timespy: "그래픽 TimeSpy",
    brightness_nits: "화면 밝기",
    battery_hours: "배터리",
    weight_g: "무게",
    ram_gb: "메모리 RAM",
    storage_gb: "스토리지",
    mic_count: "마이크 어레이",
    sensor_area_mm2: "센서 면적",
  };
  return map[key] ?? fallback.replace(/\s*\([^)]*\)/g, "").slice(0, 12);
}

function compactTileNum(val: number, unit: string, fallback: string): string {
  if (unit === "pts" && val >= 10000) return `${(val / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  if (unit === "pts" && val >= 1000) return `${(val / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return fallback.replace(/\s*\([^)]*\)/, "");
}

function buildCompareDeltaTiles(bars: CompareBarItem[]): HeroDeltaTile[] {
  const priorityOrder = [
    "cinebench_r23_multi",
    "geekbench6_multi",
    "geekbench6_gpu",
    "threemark_timespy",
    "threemark_wle",
    "ram_gb",
    "storage_gb",
    "mic_count",
    "sensor_area_mm2",
    "brightness_nits",
    "battery_hours",
    "weight_g",
  ];

  const byKey = new Map(bars.map((b) => [b.key, b]));
  const picked: CompareBarItem[] = [];
  const usedGroups = new Set<string>();

  const pickByKey = (k: string) => {
    const item = byKey.get(k);
    if (!item || item.valueA === null || item.valueB === null) return;
    const grp =
      k === "cinebench_r23_multi" || k === "geekbench6_multi"
        ? "multi"
        : k === "geekbench6_gpu" || k === "threemark_wle" || k === "threemark_timespy"
        ? "gpu"
        : k;
    if (usedGroups.has(grp)) return;
    usedGroups.add(grp);
    picked.push(item);
  };

  // Pick top 2 compute/domain strengths + 1 physical contrast (weight/battery/brightness)
  for (const k of priorityOrder) {
    if (picked.length >= 2) break;
    if (k === "weight_g") continue;
    pickByKey(k);
  }
  // Always try to include weight_g (or battery_hours) as the 3rd tangible physical contrast tile
  pickByKey("weight_g");
  if (picked.length < 3) pickByKey("battery_hours");
  if (picked.length < 3) pickByKey("brightness_nits");
  if (picked.length < 3) {
    for (const b of bars) {
      if (picked.length >= 3) break;
      if (b.valueA !== null && b.valueB !== null && !picked.some((p) => p.key === b.key)) {
        picked.push(b);
      }
    }
  }

  return picked.slice(0, 3).map((item) => {
    const a = item.valueA!;
    const b = item.valueB!;
    const label = shortTileLabel(item.key, item.label);

    if (item.key === "weight_g") {
      const diff = b - a;
      const absG = Math.abs(diff);
      const diffText =
        absG >= 1000
          ? `${diff > 0 ? "+" : "-"}${(absG / 1000).toFixed(2).replace(/\.?0+$/, "")}kg`
          : `${diff > 0 ? "+" : "-"}${Math.round(absG)}g`;
      if (Math.abs(diff) < 1) {
        return {
          key: item.key,
          label,
          headline: "동일",
          sub: item.displayB,
          tone: "neutral",
        };
      }
      if (diff < 0) {
        const factor = a / b;
        return {
          key: item.key,
          label,
          headline: factor >= 1.35 ? `${factor.toFixed(1).replace(/\.0$/, "")}× 경량` : `${diffText} ↓`,
          sub: `${diffText.replace("-", "")} 더 가벼움`,
          tone: "win",
        };
      }
      return {
        key: item.key,
        label,
        headline: diffText,
        sub: `${(b / a).toFixed(1).replace(/\.0$/, "")}× 무거움`,
        tone: "warn",
      };
    }

    const ratio = a > 0 && b > 0 ? b / a : null;
    const diff = b - a;
    if (Math.abs(diff) < 1e-6) {
      return {
        key: item.key,
        label,
        headline: "동일",
        sub: item.displayB,
        tone: "neutral",
      };
    }

    const arrow = diff > 0 ? "↑" : "↓";
    let headline = item.deltaBadge ?? `${arrow}`;
    if (ratio !== null && item.direction === "higher") {
      if (ratio >= 1.2) {
        headline = `${ratio.toFixed(2)}× ↑`;
      } else if (ratio <= 0.85) {
        headline = `${ratio.toFixed(2)}× ↓`;
      } else if (item.deltaBadge) {
        headline = `${item.deltaBadge} ${arrow}`;
      }
    }

    const subA = compactTileNum(a, item.unit, item.displayA);
    const subB = compactTileNum(b, item.unit, item.displayB);

    return {
      key: item.key,
      label,
      headline,
      sub: `${subA} → ${subB}`,
      tone: item.winner === "B" ? "win" : item.winner === "A" ? "warn" : "neutral",
    };
  });
}

function buildSingleKeyTiles(bars: BenchmarkBarItem[]): HeroDeltaTile[] {
  const priorityOrder = [
    "cinebench_r23_multi",
    "geekbench6_multi",
    "geekbench6_gpu",
    "ram_gb",
    "storage_gb",
    "mic_count",
    "sensor_area_mm2",
    "brightness_nits",
    "battery_hours",
    "weight_g",
  ];
  const byKey = new Map(bars.map((b) => [b.key, b]));
  const picked: BenchmarkBarItem[] = [];
  const used = new Set<string>();

  for (const k of priorityOrder) {
    if (picked.length >= 3) break;
    const item = byKey.get(k);
    if (!item) continue;
    const grp = k === "cinebench_r23_multi" || k === "geekbench6_multi" ? "multi" : k;
    if (used.has(grp)) continue;
    used.add(grp);
    picked.push(item);
  }
  for (const b of bars) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.key === b.key)) picked.push(b);
  }

  return picked.slice(0, 3).map((item) => ({
    key: item.key,
    label: shortTileLabel(item.key, item.label),
    headline: item.displayValue.replace(/\s*\([^)]*\)/, ""),
    sub: DATA_KIND_LABEL[item.dataKind],
    tone: "neutral",
  }));
}

export function TelemetryInspector({
  result,
  regionSku,
  activeTab,
  focusedMetricKey,
  focusedAxisTag,
  onTabChange,
  onRegionChange,
  onFocusMetric,
  onOpenSingle,
}: TelemetryInspectorProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [pulseFocus, setPulseFocus] = useState(false);

  useEffect(() => {
    if (!focusedMetricKey || activeTab !== "metrics") return;
    setPulseFocus(true);
    const t = window.setTimeout(() => setPulseFocus(false), 600);
    if (scrollRef.current) {
      scrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
    return () => window.clearTimeout(t);
  }, [focusedMetricKey, focusedAxisTag, activeTab]);

  const tabIndex = Math.max(
    0,
    TABS.findIndex((t) => t.id === activeTab)
  );

  const isCompare = result.mode === "compare";
  const singleBars = useMemo(
    () => (result.mode === "single" ? extractBenchmarkMetrics(result) : []),
    [result]
  );
  const compareBars = useMemo(
    () => (result.mode === "compare" ? extractCompareBarMetrics(result.a, result.b) : []),
    [result]
  );

  const heroTiles = useMemo(
    () => (isCompare ? buildCompareDeltaTiles(compareBars) : buildSingleKeyTiles(singleBars)),
    [isCompare, compareBars, singleBars]
  );

  const focusedAxisInfo = useMemo(() => {
    const key = focusedMetricKey;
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
      primary,
      related: matched,
    };
  }, [result.mode, focusedMetricKey, singleBars, compareBars]);

  const localCheckpoints: Array<{ owner?: string; cp: Checkpoint }> = useMemo(() => {
    if (result.mode === "single") {
      return result.checkpoints.map((cp) => ({ cp }));
    }
    return [
      ...result.a.checkpoints.map((cp) => ({ owner: `A · ${makeShortDeviceLabel(result.a.device.name)}`, cp })),
      ...result.b.checkpoints.map((cp) => ({ owner: `B · ${makeShortDeviceLabel(result.b.device.name)}`, cp })),
    ];
  }, [result]);

  const hasImportAlert = useMemo(() => {
    const names = isCompare ? `${result.a.device.name} ${result.b.device.name}` : result.device.name;
    return regionSku !== "kr_official" || /xiaoxin|legion y700|샤오신/i.test(names);
  }, [isCompare, result, regionSku]);

  const chipsetText = getChipsetText(result);
  const priceBands = isCompare ? [] : result.device.priceBands;
  const crossCategory = isCompare && result.a.device.category !== result.b.device.category;
  const missingText = crossCategory ? "해당 없음" : "미계측";

  return (
    <aside
      className="inspector-bezel"
      data-testid={isCompare ? "compare-result" : "single-result"}
    >
      {/* Clean Identity & 3-Tile Key Delta Header */}
      <div className="insp-header">
        <div className="insp-top-meta">
          <span className="insp-cat-label telemetry-num">
            {isCompare
              ? `${result.a.device.categoryLabel} vs ${result.b.device.categoryLabel}`
              : `${result.device.categoryLabel}${result.device.releaseDate ? ` · ${result.device.releaseDate}` : ""}`}
          </span>

          {hasImportAlert && (
            <button
              type="button"
              className="import-ctx-pill"
              onClick={() => onTabChange("specs_local")}
            >
              {regionSku === "cn_import" ? "중국 직구 체크" : regionSku === "global" ? "해외 직구 체크" : "직구 호환 체크"}
            </button>
          )}
        </div>

        {isCompare ? (
          <h1 className="insp-title insp-title-compare">
            <button
              type="button"
              className="compare-link-a"
              onClick={() => onOpenSingle(result.a.device.name)}
              title="기기 A 단독 보기"
            >
              <span className="dot-a" />
              {makeShortDeviceLabel(result.a.device.name)}
            </button>
            <span className="vs-sep">vs</span>
            <button
              type="button"
              className="compare-link-b"
              onClick={() => onOpenSingle(result.b.device.name)}
              title="기기 B 단독 보기"
            >
              <span className="dot-b" />
              {makeShortDeviceLabel(result.b.device.name)}
            </button>
          </h1>
        ) : (
          <>
            <h1 className="insp-title">{result.device.name}</h1>
            {chipsetText && <div className="insp-chipset">{chipsetText}</div>}
            {priceBands.length > 0 && (
              <div className="insp-price-line telemetry-num">
                {priceBands[0].label} {priceBands[0].text}
              </div>
            )}
          </>
        )}

        {/* 3-Column Rounded Key Delta Tiles (border-radius: 12px) */}
        {heroTiles.length > 0 && (
          <div className="delta-tile-grid" data-testid="delta-summary-tiles">
            {heroTiles.map((tile) => (
              <button
                key={tile.key}
                type="button"
                className={`delta-tile tone-${tile.tone}`}
                onClick={() => {
                  onFocusMetric(tile.key);
                  onTabChange("metrics");
                }}
              >
                <span className="dt-label">{tile.label}</span>
                <strong className="dt-headline telemetry-num">{tile.headline}</strong>
                <span className="dt-sub telemetry-num">{tile.sub}</span>
              </button>
            ))}
          </div>
        )}

        {/* KEPCO Progressive Electricity TCO Pill (Desktop/Mini PC comparisons only) */}
        {isCompare && result.powerTcoNote && (
          <div className="tco-capsule" data-testid="power-tco-note">
            <div className="tco-capsule-top">
              <span className="tco-tag">KEPCO 누진세 TCO</span>
              <span className="telemetry-num tco-delta">
                월 {result.powerTcoNote.monthlyCostDeltaKrw > 0 ? "+" : ""}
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
              A {result.powerTcoNote.monthlyKwhA}kWh · B {result.powerTcoNote.monthlyKwhB}kWh
            </div>
          </div>
        )}
      </div>

      {/* 3-Tab Sliding Pill Switcher (border-radius: 9999px) */}
      <div className="insp-tabs-wrap">
        <div
          className="insp-pill-tabs"
          role="tablist"
          aria-label="상세 정보 탭"
          style={{ ["--tab-idx" as string]: tabIndex }}
        >
          <span className="insp-pill-thumb" aria-hidden="true" />
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className={`insp-pill-btn ${activeTab === t.id ? "active" : ""}`}
              onClick={() => onTabChange(t.id)}
              data-testid={`insp-tab-${t.id}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Independent Scrollable Content Area */}
      <div className="inspector-scroll" ref={scrollRef}>
        {/* ==================== TAB 1: 핵심 수치 ==================== */}
        {activeTab === "metrics" && (
          <div className="insp-stack" data-testid="inspector-metrics-tab">
            {/* On-demand Focused Axis Deep-Dive Card (shown when user clicks an axis/tile/row) */}
            {focusedAxisInfo && (
              <div
                className={`focus-card ${pulseFocus ? "pulse" : ""}`}
                data-testid="focused-axis-card"
                data-focused-key={focusedAxisInfo.key}
              >
                <div className="focus-card-head">
                  <div className="focus-card-title-group">
                    {focusedAxisTag && <span className="focus-axis-pill">{focusedAxisTag}축</span>}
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
                    <div className="focus-kpi-val telemetry-num">
                      {focusedAxisInfo.primary.displayValue}
                    </div>
                    {focusedAxisInfo.primary.lifeTip && (
                      <p className="focus-tip">{focusedAxisInfo.primary.lifeTip}</p>
                    )}
                  </>
                ) : (
                  <>
                    <div className="focus-compare-kpis telemetry-num">
                      <div>
                        <span className="fck-lbl">
                          <span className="dot-a" /> A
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
                      </div>
                      <div className="right">
                        <span className="fck-lbl">
                          <span className="dot-b" /> B
                        </span>
                        <strong>{focusedAxisInfo.primary.displayB}</strong>
                      </div>
                    </div>
                    {focusedAxisInfo.primary.lifeTip && (
                      <p className="focus-tip">{focusedAxisInfo.primary.lifeTip}</p>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Breathable Hairline Gauge List (Zero Box-in-Box Clutter) */}
            {!isCompare ? (
              singleBars.length > 0 ? (
                <div className="gauge-stream">
                  {singleBars.map((item) => {
                    const scaleX = ratioScale(item.value, item.scaleMax);
                    const isFocused = focusedAxisInfo?.key === item.key;
                    return (
                      <div
                        key={item.key}
                        className={`gauge-item ${isFocused ? "focused" : ""}`}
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
                            <span className={`kind-dot kind-${item.dataKind}`}>
                              {DATA_KIND_LABEL[item.dataKind]}
                            </span>
                          </div>
                          <span className="gauge-val telemetry-num">{item.displayValue}</span>
                        </div>

                        <div className="gauge-track">
                          <div
                            className={`gauge-fill ${isFocused ? "signal" : ""}`}
                            style={{ transform: `scaleX(${scaleX})` }}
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

                        {(item.lifeTip || item.sourceUrl) && (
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
                  확인된 정량 벤치마크 수치가 없습니다. 상세 스펙 · 호환 탭을 확인해 주세요.
                </div>
              )
            ) : (
              <div className="gauge-stream">
                {compareBars.map((item) => {
                  const scaleA = ratioScale(item.valueA, item.scaleMax);
                  const scaleB = ratioScale(item.valueB, item.scaleMax);
                  const isFocused = focusedAxisInfo?.key === item.key;
                  return (
                    <div
                      key={item.key}
                      className={`gauge-item ${isFocused ? "focused" : ""}`}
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
                            <div className="gauge-fill bar-a" style={{ transform: `scaleX(${scaleA})` }} />
                          </div>
                          <span className="dual-val telemetry-num">{item.displayA}</span>
                        </div>
                        <div className="dual-bar-line">
                          <span className="dual-tag tag-b">B</span>
                          <div className="gauge-track">
                            <div className="gauge-fill bar-b" style={{ transform: `scaleX(${scaleB})` }} />
                          </div>
                          <span className="dual-val telemetry-num">{item.displayB}</span>
                        </div>
                      </div>

                      {(item.lifeTip || item.sourceUrl) && (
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

        {/* ==================== TAB 2: 상세 스펙 · 호환 ==================== */}
        {activeTab === "specs_local" && (
          <div className="insp-stack" data-testid="spec-sheet">
            {/* Contextual Distribution / Region Switch (Progressive Disclosure) */}
            <div className="region-ctx-bar" data-testid="local-checkpoints">
              <span className="rcb-label">유통 · 호환 기준</span>
              <div className="region-pill-group" role="group" aria-label="유통 기준 선택">
                {REGIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={`region-pill-btn ${regionSku === r.id ? "active" : ""}`}
                    onClick={() => onRegionChange(r.id)}
                    data-testid={`region-${r.id}`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Korean Local Compatibility Checkpoints */}
            {localCheckpoints.length > 0 && (
              <div className="cp-section">
                <div className="sub-section-title">한국 로컬 호환성 · 구매 체크포인트</div>
                <div className="cp-stream">
                  {localCheckpoints.map(({ owner, cp }, idx) => (
                    <div key={`${cp.title}-${idx}`} className="cp-row">
                      <span className={`cp-sev sev-${cp.severity}`}>
                        {cp.severity === "critical" ? "주의" : cp.severity === "warn" ? "체크" : "참고"}
                      </span>
                      <div className="cp-body">
                        {owner && <div className="cp-owner">{owner}</div>}
                        <div className="cp-title">{cp.title}</div>
                        <div className="cp-detail">{cp.detail}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Clean Full Spec Sheet */}
            {!isCompare ? (
              result.specGroups.map((group) => (
                <div key={group.group} className="spec-section">
                  <div className="sub-section-title">{group.group}</div>
                  <div className="spec-stream">
                    {group.items.map((item) => (
                      <div key={item.key} className="spec-row">
                        <div className="spec-row-top">
                          <span className="sr-lbl">{item.label}</span>
                          <span className={`kind-dot kind-${item.dataKind}`}>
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
              <div className="spec-section" data-testid="compare-spec-sheet">
                <div className="sub-section-title">전체 항목 1:1 상세 제원</div>
                <div className="spec-stream">
                  {result.comparisonRows.map((row) => (
                    <div key={row.key} className="spec-row">
                      <div className="spec-row-top">
                        <span className="sr-lbl">{row.label}</span>
                        {row.deltaText && (
                          <span
                            className={`delta-pill telemetry-num ${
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
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: 실사용 영상 · 시세 ==================== */}
        {activeTab === "media" && (
          <div className="insp-stack" data-testid="media-market-tab">
            <VideoPanel
              embedded
              mode={result.mode}
              nameA={isCompare ? result.a.device.name : result.device.name}
              nameB={isCompare ? result.b.device.name : null}
              category={isCompare ? result.b.device.category : result.device.category}
            />

            <div className="market-section" data-testid="market-links">
              <div className="sub-section-title">신품 · 중고 · 커뮤니티 시세 직결</div>
              {!isCompare ? (
                <div className="market-grid">
                  {result.marketLinks.map((m) => (
                    <a
                      key={`${m.platform}-${m.url}`}
                      href={m.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="market-pill"
                    >
                      <span>{m.platform}</span>
                      <span className="market-kind">{MARKET_KIND_LABEL[m.kind]}</span>
                    </a>
                  ))}
                </div>
              ) : (
                <div className="market-compare-groups">
                  <div>
                    <div className="market-owner">A · {makeShortDeviceLabel(result.a.device.name)}</div>
                    <div className="market-grid">
                      {result.marketLinks.a.map((m) => (
                        <a
                          key={`a-${m.platform}-${m.url}`}
                          href={m.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="market-pill"
                        >
                          <span>{m.platform}</span>
                          <span className="market-kind">{MARKET_KIND_LABEL[m.kind]}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <div className="market-owner">B · {makeShortDeviceLabel(result.b.device.name)}</div>
                    <div className="market-grid">
                      {result.marketLinks.b.map((m) => (
                        <a
                          key={`b-${m.platform}-${m.url}`}
                          href={m.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="market-pill"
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
