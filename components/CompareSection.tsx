"use client";

import type { CompareResult, DataKind } from "@/lib/types";
import { AuxiliaryPanel } from "./AuxiliaryPanel";
import { CompareBenchmarkBoard } from "./BenchmarkBoard";

interface CompareSectionProps {
  result: CompareResult;
  onSwap: () => void;
  onOpenSingle: (deviceName: string) => void;
  onForceRefresh: () => void;
  loading: boolean;
}

const DATA_KIND_LABEL: Record<DataKind, string> = {
  measured: "실측",
  claimed: "표기",
  fact: "제원",
};

export function CompareSection({
  result,
  onSwap,
  onOpenSingle,
  onForceRefresh,
  loading,
}: CompareSectionProps) {
  const { a, b, verdict, comparisonRows, powerTcoNote, marketLinks, meta } = result;
  const crossCategory = a.device.category !== b.device.category;
  const missingText = crossCategory ? "해당 없음" : "미계측";

  return (
    <>
      {/* 1. 1:1 헤더 + 수치 기반 기변 판독 요약 */}
      <section className="panel" data-testid="compare-result">
        <div className="section-head">
          <div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
              <span className="badge badge-fact">
                1:1 수치 계측 대결{crossCategory ? " (이종 폼팩터)" : ""}
              </span>
              <span className="badge badge-meta">
                수집: {meta.pipeline.join(" / ")}
                {meta.cached ? " · v2 캐시" : ""}
              </span>
            </div>
            <h1 className="device-title">
              {a.device.name} <span style={{ color: "var(--ink-muted)", fontWeight: 500 }}>vs</span> {b.device.name}
            </h1>
            <p className="device-sub">{verdict.summary}</p>
          </div>

          <div className="toolbar-actions">
            <button type="button" className="btn btn-sm" onClick={onSwap} disabled={loading}>
              ⇄ 스왑
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onOpenSingle(a.device.name)}>
              A 단독 상세
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onOpenSingle(b.device.name)}>
              B 단독 상세
            </button>
            <button type="button" className="btn btn-sm" onClick={onForceRefresh} disabled={loading}>
              재조회
            </button>
          </div>
        </div>

        <div className="verdict-grid">
          <div className="verdict-box">
            <h4>{b.device.name} 핵심 체감 향상 수치</h4>
            {verdict.upgrades.length > 0 ? (
              <ul>
                {verdict.upgrades.map((u, i) => (
                  <li key={i} className="tabular">
                    {u}
                  </li>
                ))}
              </ul>
            ) : (
              <div style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>
                정량 수치 기준 뚜렷한 일방적 우세 축 없음
              </div>
            )}
          </div>

          <div className="verdict-box">
            <h4>{a.device.name} 유지 / 보류 · 퇴보 근거</h4>
            <ul>
              {verdict.holdReasons.map((h, i) => (
                <li key={i} className="tabular">
                  {h}
                </li>
              ))}
            </ul>
          </div>

          {verdict.localWarnings.length > 0 && (
            <div className="verdict-box" style={{ background: "var(--warn-bg)", borderColor: "var(--warn-border)" }}>
              <h4 style={{ color: "var(--warn-fg)" }}>직구 · 한국 로컬 호환성 주의</h4>
              <ul style={{ color: "var(--warn-fg)" }}>
                {verdict.localWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {powerTcoNote && (
          <div className="tco-box" style={{ marginTop: 14 }} data-testid="power-tco-note">
            <div style={{ fontSize: "0.84rem", fontWeight: 750, color: "var(--accent)", marginBottom: 4 }}>
              한전 주택용 누진세 월 전기요금 TCO 비교
            </div>
            <div style={{ fontSize: "0.9rem", fontWeight: 650 }}>{powerTcoNote.text}</div>
            <div className="tco-metrics tabular">
              <span>A 월 소비전력: {powerTcoNote.monthlyKwhA} kWh</span>
              <span>B 월 소비전력: {powerTcoNote.monthlyKwhB} kWh</span>
              <span>
                월 요금 차(B-A): {powerTcoNote.monthlyCostDeltaKrw > 0 ? "+" : ""}
                {powerTcoNote.monthlyCostDeltaKrw.toLocaleString("ko-KR")}원
              </span>
            </div>
            <ul style={{ margin: "4px 0 6px", paddingLeft: 18, fontSize: "0.78rem", color: "var(--ink-secondary)" }}>
              {powerTcoNote.assumptions.map((as, idx) => (
                <li key={idx}>{as}</li>
              ))}
            </ul>
            <a href={powerTcoNote.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: "0.78rem" }}>
              기준 출처: {powerTcoNote.sourceName}
            </a>
          </div>
        )}
      </section>

      {/* 2. [핵심 1순위] 1:1 벤치마크 · 실측 계측 막대 대결 보드 */}
      <CompareBenchmarkBoard a={a} b={b} />

      {/* 3. [핵심 2순위] 전체 하드웨어 항목별 델타 상세 제원표 */}
      <section className="panel" data-testid="compare-spec-sheet">
        <h2 className="section-title">전체 하드웨어 상세 제원 델타표 (B 기준 증감)</h2>
        <div className="table-wrap">
          <table className="spec-table">
            <thead>
              <tr>
                <th style={{ width: "17%" }}>항목</th>
                <th style={{ width: "21%" }}>A · {a.device.name}</th>
                <th style={{ width: "21%" }}>B · {b.device.name}</th>
                <th style={{ width: "15%" }}>증감 (Δ)</th>
                <th style={{ width: "8%" }}>구분</th>
                <th style={{ width: "18%" }}>체감 노트 / 출처</th>
              </tr>
            </thead>
            <tbody>
              {comparisonRows.map((row) => (
                <tr key={row.key}>
                  <td className="spec-label">{row.label}</td>
                  <td className="spec-value tabular">
                    {row.valueA !== null ? row.valueA : <span className="unmeasured">{missingText}</span>}
                  </td>
                  <td className="spec-value tabular">
                    {row.valueB !== null ? row.valueB : <span className="unmeasured">{missingText}</span>}
                  </td>
                  <td className="delta-cell tabular">
                    {row.deltaText ? (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
                        <span
                          className={
                            row.winner === "B"
                              ? "delta-b"
                              : row.winner === "A"
                              ? "delta-a"
                              : "delta-neutral"
                          }
                        >
                          {row.deltaText}
                        </span>
                        {row.ratioText && row.ratioText !== "1.00×" && (
                          <span className="ratio-pill">{row.ratioText}</span>
                        )}
                      </div>
                    ) : (
                      <span className="delta-neutral">—</span>
                    )}
                  </td>
                  <td>
                    <span className={`badge badge-${row.dataKind}`}>{DATA_KIND_LABEL[row.dataKind]}</span>
                  </td>
                  <td className="life-tip">
                    {row.lifeTip && <div>{row.lifeTip}</div>}
                    {row.sourceUrl && (
                      <a href={row.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: "0.76rem" }}>
                        [{row.sourceName ?? "출처"}]
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. [하단 보조 탭] 실사용 유튜브 영상 & 시세 확인 */}
      <AuxiliaryPanel
        mode="compare"
        nameA={a.device.name}
        nameB={b.device.name}
        category={b.device.category}
        marketLinks={marketLinks}
      />
    </>
  );
}
