"use client";

import { useMemo } from "react";
import { extractSummaryTiles } from "@/lib/benchmarks/metrics";
import type { DataKind, SingleResult } from "@/lib/types";
import { AuxiliaryPanel } from "./AuxiliaryPanel";
import { SingleBenchmarkBoard } from "./BenchmarkBoard";

interface SpecSectionProps {
  result: SingleResult;
  onSelectDevice: (deviceName: string) => void;
  onCompareRival: (rivalName: string) => void;
  onForceRefresh: () => void;
  loading: boolean;
}

const DATA_KIND_LABEL: Record<DataKind, string> = {
  measured: "실측",
  claimed: "제조사 제원",
  fact: "제원",
};

export function SpecSection({
  result,
  onSelectDevice,
  onCompareRival,
  onForceRefresh,
  loading,
}: SpecSectionProps) {
  const { device, specGroups, checkpoints, suggestedRivals, marketLinks, meta } = result;
  const summaryTiles = useMemo(() => extractSummaryTiles(result), [result]);

  return (
    <>
      {/* 1. 기기 헤더 + 세대 전환 + 핵심 스펙 요약 타일 + 1클릭 비교 바 */}
      <section className="panel" data-testid="single-result">
        <div className="section-head">
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
              <span className="badge badge-fact">{device.categoryLabel}</span>
              {device.brand && <span className="badge badge-meta">{device.brand}</span>}
              {device.releaseDate && <span className="badge badge-meta tabular">출시 {device.releaseDate}</span>}
              <span className="badge badge-meta">
                수집: {meta.pipeline.join(", ")}
                {meta.model ? ` (${meta.model})` : ""}
                {meta.cached ? " · v2 캐시" : ""}
              </span>
            </div>
            <h1 className="device-title">{device.name}</h1>
            {device.oneLiner && <p className="device-sub">{device.oneLiner}</p>}
          </div>

          <button type="button" className="btn btn-sm" onClick={onForceRefresh} disabled={loading}>
            최신 재조회
          </button>
        </div>

        {/* 세대 전환 알약 (해당 제품군일 때) */}
        {device.generations && device.generations.length > 1 && (
          <div className="gen-bar" data-testid="generation-switcher">
            <span className="sample-label">세대 전환</span>
            <div className="gen-pills">
              {device.generations.map((gen) => {
                const isCurrent = gen.query.toLowerCase() === device.name.toLowerCase();
                return (
                  <span key={gen.query} className={`gen-group ${isCurrent ? "active" : ""}`}>
                    <button
                      type="button"
                      className={`gen-pill ${isCurrent ? "active" : ""}`}
                      onClick={() => !isCurrent && onSelectDevice(gen.query)}
                      disabled={loading || isCurrent}
                    >
                      {gen.label}
                    </button>
                    {!isCurrent && (
                      <button
                        type="button"
                        className="gen-vs-btn"
                        onClick={() => onCompareRival(gen.query)}
                        title={`${device.name} vs ${gen.label} 바로 비교`}
                        disabled={loading}
                      >
                        vs
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {device.priceBands.length > 0 && (
          <div className="price-grid">
            {device.priceBands.map((p, idx) => (
              <div key={`${p.label}-${idx}`} className="price-item tabular">
                <span className="badge badge-fact">{p.label}</span>
                <span>{p.text}</span>
                {p.sourceUrl && p.sourceName && (
                  <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: "0.76rem" }}>
                    [{p.sourceName}]
                  </a>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 상단 4~6칸 핵심 물리 스펙 요약 타일 */}
        {summaryTiles.length > 0 && (
          <div className="summary-tile-grid" data-testid="summary-tiles">
            {summaryTiles.map((tile) => (
              <div key={tile.label} className="summary-tile">
                <div className="summary-tile-label">{tile.label}</div>
                <div className="summary-tile-val tabular">{tile.value}</div>
              </div>
            ))}
          </div>
        )}

        {suggestedRivals.length > 0 && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
            <div className="sample-label" style={{ marginBottom: 8 }}>
              1클릭 비교 대결 (현재 기기 A석 고정 → 즉시 1:1 막대그래프 비교)
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {suggestedRivals.map((rival) => (
                <button
                  key={rival.name}
                  type="button"
                  className="chip chip-rival"
                  onClick={() => onCompareRival(rival.name)}
                  title={rival.reason}
                  data-testid={`rival-btn-${rival.name}`}
                >
                  <span>vs {rival.name}</span>
                  <span style={{ opacity: 0.78, fontSize: "0.74rem" }}>({rival.relation})</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. [핵심 1순위] 벤치마크 & 실측 계측 막대그래프 보드 */}
      <SingleBenchmarkBoard profile={result} />

      {/* 3. [핵심 2순위] 전체 하드웨어 상세 제원표 */}
      <section className="panel" data-testid="spec-sheet">
        <h2 className="section-title">전체 하드웨어 상세 제원표 (Spec Sheet)</h2>
        <div className="spec-sheet-groups">
          {specGroups.map((group) => (
            <div key={group.group} className="spec-group-block">
              <h3 className="spec-group-heading">{group.group}</h3>
              <div className="table-wrap">
                <table className="spec-table">
                  <thead>
                    <tr>
                      <th style={{ width: "20%" }}>항목</th>
                      <th style={{ width: "28%" }}>스펙 · 계측값</th>
                      <th style={{ width: "10%" }}>구분</th>
                      <th style={{ width: "30%" }}>실사용 체감 / 계측 노트</th>
                      <th style={{ width: "12%" }}>출처</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.items.map((item) => (
                      <tr key={item.key}>
                        <td className="spec-label">{item.label}</td>
                        <td className="spec-value tabular">
                          {item.value !== null ? item.value : <span className="unmeasured">미계측</span>}
                        </td>
                        <td>
                          <span className={`badge badge-${item.dataKind}`}>{DATA_KIND_LABEL[item.dataKind]}</span>
                        </td>
                        <td className="life-tip">{item.lifeTip ?? "—"}</td>
                        <td style={{ fontSize: "0.79rem" }}>
                          {item.sourceUrl ? (
                            <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer">
                              {item.sourceName ?? "출처"}
                            </a>
                          ) : (
                            <span style={{ color: "var(--ink-muted)" }}>{item.sourceName ?? "—"}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 4. 한국 로컬 호환성 · 구매 체크포인트 */}
      {checkpoints.length > 0 && (
        <section className="panel" data-testid="local-checkpoints">
          <h2 className="section-title">한국 로컬 호환성 · 구매 체크포인트</h2>
          <div className="cp-list">
            {checkpoints.map((cp, idx) => (
              <div key={`${cp.title}-${idx}`} className={`cp-card ${cp.severity}`}>
                <div className="cp-title">{cp.title}</div>
                <div className="cp-detail">{cp.detail}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. [하단 보조 탭] 실사용 유튜브 영상 & 시세 확인 */}
      <AuxiliaryPanel
        mode="single"
        nameA={device.name}
        category={device.category}
        marketLinks={marketLinks}
      />
    </>
  );
}
