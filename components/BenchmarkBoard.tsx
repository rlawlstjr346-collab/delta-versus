"use client";

import { useMemo } from "react";
import {
  extractBenchmarkMetrics,
  extractCompareBarMetrics,
  type BenchmarkBarItem,
  type CompareBarItem,
} from "@/lib/benchmarks/metrics";
import type { DataKind, DeviceProfile } from "@/lib/types";

const DATA_KIND_LABEL: Record<DataKind, string> = {
  measured: "실측",
  claimed: "표기",
  fact: "제원",
};

function groupBySection<T extends { section: string; sectionLabel: string }>(
  items: T[]
): Array<{ section: string; sectionLabel: string; items: T[] }> {
  const map = new Map<string, { section: string; sectionLabel: string; items: T[] }>();
  for (const item of items) {
    const existing = map.get(item.section);
    if (existing) {
      existing.items.push(item);
    } else {
      map.set(item.section, { section: item.section, sectionLabel: item.sectionLabel, items: [item] });
    }
  }
  return [...map.values()];
}

function pctWidth(val: number, scaleMax: number): number {
  if (scaleMax <= 0) return 0;
  if (val <= 0) return 2;
  return Math.min(100, Math.max(4, Math.round((val / scaleMax) * 1000) / 10));
}

export function SingleBenchmarkBoard({ profile }: { profile: DeviceProfile }) {
  const bars = useMemo(() => extractBenchmarkMetrics(profile), [profile]);
  const sections = useMemo(() => groupBySection<BenchmarkBarItem>(bars), [bars]);

  if (bars.length === 0) return null;

  return (
    <section className="panel bench-panel" data-testid="benchmark-board-single">
      <div className="bench-header">
        <div>
          <h2 className="section-title" style={{ marginBottom: 2 }}>
            벤치마크 · 실측 물리 계측 보드
          </h2>
          <p className="bench-subtitle">
            체급 기준선(입문 · 현역 · 플래그십) 대비 현재 기기의 실측 수치 위치입니다. 근거 없는 종합 점수는 산출하지 않습니다.
          </p>
        </div>
        <div className="bench-legend">
          <span className="legend-item">
            <span className="legend-swatch swatch-primary" />
            현재 기기 실측/제원
          </span>
          <span className="legend-item">
            <span className="legend-tick-sample" />
            체급 기준선
          </span>
        </div>
      </div>

      <div className="bench-sections">
        {sections.map((sec) => (
          <div key={sec.section} className="bench-section-block">
            <div className="bench-section-head">{sec.sectionLabel}</div>
            <div className="bench-list">
              {sec.items.map((item) => {
                const width = pctWidth(item.value, item.scaleMax);
                return (
                  <div key={item.key} className="bench-row" data-testid={`bench-row-${item.key}`}>
                    <div className="bench-row-top">
                      <div className="bench-label-wrap">
                        <span className="bench-label">{item.label}</span>
                        <span className={`badge badge-${item.dataKind}`}>{DATA_KIND_LABEL[item.dataKind]}</span>
                        {item.direction === "lower" && (
                          <span className="dir-tag">낮을수록 우세</span>
                        )}
                      </div>
                      <div className="bench-val-wrap tabular">
                        <strong className="bench-val">{item.displayValue}</strong>
                        {item.sourceName && (
                          item.sourceUrl ? (
                            <a
                              href={item.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="bench-source"
                            >
                              [{item.sourceName}]
                            </a>
                          ) : (
                            <span className="bench-source">[{item.sourceName}]</span>
                          )
                        )}
                      </div>
                    </div>

                    <div className="bar-track-wrap">
                      <div className="bar-track">
                        <div
                          className={`bar-fill ${item.direction === "lower" ? "bar-fill-lower" : "bar-fill-primary"}`}
                          style={{ width: `${width}%` }}
                        />
                        {item.markers.map((m) => {
                          const left = pctWidth(m.value, item.scaleMax);
                          if (left < 3 || left > 97) return null;
                          return (
                            <span
                              key={m.label}
                              className="bar-marker-line"
                              style={{ left: `${left}%` }}
                              title={`${m.label}: ${m.value.toLocaleString("ko-KR")} ${item.unit}`}
                            />
                          );
                        })}
                      </div>
                      {item.markers.length > 0 && (
                        <div className="bar-markers-caption tabular">
                          {item.markers.map((m) => {
                            const left = pctWidth(m.value, item.scaleMax);
                            return (
                              <span key={m.label} className="bar-marker-pill" style={{ left: `${Math.min(92, Math.max(8, left))}%` }}>
                                {m.label} {m.value >= 1000 ? `${(m.value / 1000).toFixed(1).replace(/\.0$/, "")}k` : m.value}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {item.lifeTip && <div className="bench-tip">{item.lifeTip}</div>}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function CompareBenchmarkBoard({ a, b }: { a: DeviceProfile; b: DeviceProfile }) {
  const bars = useMemo(() => extractCompareBarMetrics(a, b), [a, b]);
  const sections = useMemo(() => groupBySection<CompareBarItem>(bars), [bars]);

  if (bars.length === 0) return null;

  return (
    <section className="panel bench-panel" data-testid="benchmark-board-compare">
      <div className="bench-header">
        <div>
          <h2 className="section-title" style={{ marginBottom: 2 }}>
            1:1 벤치마크 · 실측 계측 막대 대결
          </h2>
          <p className="bench-subtitle">
            동일 수치 지표를 위(A)·아래(B)로 맞대어 증감률과 방향성(높을수록 우세 vs 낮을수록 우세)을 판독합니다.
          </p>
        </div>
        <div className="bench-legend">
          <span className="legend-item">
            <span className="legend-swatch swatch-a" />
            A · {a.device.name}
          </span>
          <span className="legend-item">
            <span className="legend-swatch swatch-b" />
            B · {b.device.name}
          </span>
        </div>
      </div>

      <div className="bench-sections">
        {sections.map((sec) => (
          <div key={sec.section} className="bench-section-block">
            <div className="bench-section-head">{sec.sectionLabel}</div>
            <div className="bench-list">
              {sec.items.map((item) => {
                const widthA = item.valueA !== null ? pctWidth(item.valueA, item.scaleMax) : 0;
                const widthB = item.valueB !== null ? pctWidth(item.valueB, item.scaleMax) : 0;

                return (
                  <div key={item.key} className="bench-row compare-bench-row" data-testid={`compare-bar-${item.key}`}>
                    <div className="bench-row-top">
                      <div className="bench-label-wrap">
                        <span className="bench-label">{item.label}</span>
                        <span className={`badge badge-${item.dataKind}`}>{DATA_KIND_LABEL[item.dataKind]}</span>
                        <span className="dir-tag">
                          {item.direction === "lower" ? "낮을수록 우세" : item.direction === "higher" ? "높을수록 우세" : "규격 참고"}
                        </span>
                      </div>

                      <div className="bench-delta-group tabular">
                        {item.deltaBadge && (
                          <span
                            className={
                              item.winner === "B"
                                ? "delta-b"
                                : item.winner === "A"
                                ? "delta-a"
                                : "delta-neutral-pill"
                            }
                          >
                            {item.deltaBadge}
                          </span>
                        )}
                        {item.ratioBadge && (
                          <span className="ratio-pill">{item.ratioBadge}</span>
                        )}
                      </div>
                    </div>

                    <div className="dual-bars">
                      <div className="dual-bar-line">
                        <span className={`dual-tag ${item.winner === "A" ? "dual-tag-win-a" : ""}`}>A</span>
                        <div className="bar-track bar-track-compact">
                          {item.valueA !== null && (
                            <div
                              className={`bar-fill ${item.winner === "A" ? "bar-fill-win-a" : "bar-fill-a"}`}
                              style={{ width: `${widthA}%` }}
                            />
                          )}
                        </div>
                        <span className={`dual-val tabular ${item.winner === "A" ? "dual-val-win" : ""}`}>
                          {item.displayA}
                        </span>
                      </div>

                      <div className="dual-bar-line">
                        <span className={`dual-tag ${item.winner === "B" ? "dual-tag-win-b" : ""}`}>B</span>
                        <div className="bar-track bar-track-compact">
                          {item.valueB !== null && (
                            <div
                              className={`bar-fill ${item.winner === "B" ? "bar-fill-win-b" : "bar-fill-b"}`}
                              style={{ width: `${widthB}%` }}
                            />
                          )}
                        </div>
                        <span className={`dual-val tabular ${item.winner === "B" ? "dual-val-win" : ""}`}>
                          {item.displayB}
                        </span>
                      </div>
                    </div>

                    {(item.lifeTip || item.sourceName) && (
                      <div className="bench-foot-row">
                        <span className="bench-tip">{item.lifeTip ?? ""}</span>
                        {item.sourceName && (
                          item.sourceUrl ? (
                            <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="bench-source">
                              [{item.sourceName}]
                            </a>
                          ) : (
                            <span className="bench-source">[{item.sourceName}]</span>
                          )
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
