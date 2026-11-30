"use client";

import { useMemo, useState } from "react";
import { extractBenchmarkMetrics, extractCompareBarMetrics } from "@/lib/benchmarks/metrics";
import { isChinaDomestic } from "@/lib/category";
import { makeShortDeviceLabel } from "@/lib/constellation";
import {
  buildBigNumberCards,
  buildExperienceItems,
  buildPlainConclusion,
} from "@/lib/plainExperience";
import type {
  AnalyzeResult,
  Checkpoint,
  DataKind,
  MarketLink,
  RegionSku,
} from "@/lib/types";
import { RichGlossaryText, TermTooltip } from "./TermTooltip";
import { VideoPanel } from "./VideoPanel";

interface ResultViewProps {
  result: AnalyzeResult;
  regionSku: RegionSku;
  onRegionChange: (region: RegionSku) => void;
  onSelectSingle: (deviceName: string) => void;
  onCompareWith: (deviceA: string, deviceB: string) => void;
  onSwapCompare: () => void;
}

const DATA_KIND_LABEL: Record<DataKind, string> = {
  measured: "실측",
  claimed: "제조사 표기",
  fact: "공식 제원",
};

const MARKET_KIND_LABEL: Record<MarketLink["kind"], string> = {
  new: "최저가·신품",
  resale: "리셀 시세",
  used: "중고 시세",
  community: "장터·커뮤니티",
  global: "해외·직구",
};

function getChipsetSummary(result: AnalyzeResult): string | null {
  const groups = result.mode === "single" ? result.specGroups : result.b.specGroups;
  for (const g of groups) {
    for (const item of g.items) {
      if (item.key === "chipset" && item.value) return item.value;
    }
  }
  return null;
}

export function ResultView({
  result,
  regionSku,
  onRegionChange,
  onSelectSingle,
  onCompareWith,
  onSwapCompare,
}: ResultViewProps) {
  const [specsOpen, setSpecsOpen] = useState(false);

  const isCompare = result.mode === "compare";
  const shortA = isCompare
    ? makeShortDeviceLabel(result.a.device.name)
    : makeShortDeviceLabel(result.device.name);
  const shortB = isCompare ? makeShortDeviceLabel(result.b.device.name) : null;

  const plainConclusion = useMemo(() => buildPlainConclusion(result), [result]);
  const bigCards = useMemo(() => buildBigNumberCards(result), [result]);
  const experienceItems = useMemo(() => buildExperienceItems(result), [result]);

  const rawSingleBars = useMemo(
    () => (result.mode === "single" ? extractBenchmarkMetrics(result) : []),
    [result]
  );
  const rawCompareBars = useMemo(
    () => (result.mode === "compare" ? extractCompareBarMetrics(result.a, result.b) : []),
    [result]
  );

  const generations = useMemo(() => {
    if (result.mode === "single") return result.device.generations ?? [];
    return result.b.device.generations ?? result.a.device.generations ?? [];
  }, [result]);

  const activeGenName = isCompare ? result.b.device.name : result.device.name;

  const checkpoints = useMemo<Array<{ owner?: string; cp: Checkpoint }>>(() => {
    const filterByRegion = (list: Checkpoint[]) =>
      list.filter((cp) => !cp.regions || cp.regions.includes(regionSku));

    if (result.mode === "single") {
      return filterByRegion(result.checkpoints).map((cp) => ({ cp }));
    }
    return [
      ...filterByRegion(result.a.checkpoints).map((cp) => ({ owner: shortA, cp })),
      ...filterByRegion(result.b.checkpoints).map((cp) => ({ owner: shortB ?? result.b.device.name, cp })),
    ];
  }, [result, regionSku, shortA, shortB]);

  const showRegionSwitch = useMemo(() => {
    if (regionSku !== "kr_official") return true;
    if (result.mode === "single") {
      return (
        isChinaDomestic(result.device.name) ||
        result.checkpoints.some((c) => Boolean(c.regions && c.regions.length > 0))
      );
    }
    return (
      isChinaDomestic(result.a.device.name) ||
      isChinaDomestic(result.b.device.name) ||
      result.a.checkpoints.some((c) => Boolean(c.regions && c.regions.length > 0)) ||
      result.b.checkpoints.some((c) => Boolean(c.regions && c.regions.length > 0))
    );
  }, [result, regionSku]);

  const hasPowerNote = isCompare && Boolean(result.powerTcoNote);
  const hasCheckpointCard = checkpoints.length > 0 || hasPowerNote || showRegionSwitch;
  const chipsetText = getChipsetSummary(result);

  return (
    <div
      className="rv-stack"
      data-testid={isCompare ? "compare-result" : "single-result"}
    >
      {/* ====================================================================
          TIER 1: 한눈에 보는 결론 & 빅 넘버 요약 카드 (Apple Bento Grid)
         ==================================================================== */}
      <section className="clarity-card rv-hero-card" aria-label="핵심 요약">
        <div className="rv-header-top">
          <div className="rv-meta-row">
            <span className="rv-cat-badge">
              {isCompare
                ? result.a.device.categoryLabel === result.b.device.categoryLabel
                  ? `${result.a.device.categoryLabel} 비교`
                  : `${result.a.device.categoryLabel} vs ${result.b.device.categoryLabel}`
                : result.device.categoryLabel}
            </span>
            {!isCompare && result.device.releaseDate && (
              <span className="rv-meta-text tabular">{result.device.releaseDate} 출시</span>
            )}
            {isCompare && (
              <span className="rv-meta-text tabular">
                {[result.a.device.releaseDate, result.b.device.releaseDate].filter(Boolean).join(" → ")}
              </span>
            )}
          </div>

          {isCompare && (
            <button
              type="button"
              className="btn-soft btn-xs"
              onClick={onSwapCompare}
              data-testid="result-swap-btn"
            >
              기준 기기 바꾸기 ⇄
            </button>
          )}
        </div>

        {/* Device Title(s) */}
        {isCompare ? (
          <div className="rv-compare-title-row">
            <button
              type="button"
              className="rv-device-link rv-device-a"
              onClick={() => onSelectSingle(result.a.device.name)}
              title={`${result.a.device.name} 단독 상세 보기`}
            >
              <span className="rv-slot-dot dot-a" aria-hidden="true" />
              <span className="rv-slot-name">{result.a.device.name}</span>
            </button>
            <span className="rv-vs-pill">VS</span>
            <button
              type="button"
              className="rv-device-link rv-device-b"
              onClick={() => onSelectSingle(result.b.device.name)}
              title={`${result.b.device.name} 단독 상세 보기`}
            >
              <span className="rv-slot-dot dot-b" aria-hidden="true" />
              <span className="rv-slot-name">{result.b.device.name}</span>
            </button>
          </div>
        ) : (
          <div className="rv-single-title-wrap">
            <h1 className="rv-single-title">{result.device.name}</h1>
            {chipsetText && (
              <p className="rv-chipset-line">
                <RichGlossaryText text={chipsetText} maxTooltips={2} />
              </p>
            )}
          </div>
        )}

        {/* Estimated New / Used Price Bands */}
        {!isCompare && result.device.priceBands.length > 0 && (
          <div className="rv-price-row">
            {result.device.priceBands.map((pb, idx) => (
              <div key={`${pb.label}-${idx}`} className="rv-price-pill tabular">
                <span className="rv-price-kind">{pb.label}</span>
                <span className="rv-price-val">{pb.text}</span>
              </div>
            ))}
          </div>
        )}

        {isCompare && (result.a.device.priceBands[0] || result.b.device.priceBands[0]) && (
          <div className="rv-price-compare-row tabular">
            {result.a.device.priceBands[0] && (
              <div className="rv-price-pill">
                <span className="rv-price-kind">{shortA} {result.a.device.priceBands[0].label}</span>
                <span className="rv-price-val">{result.a.device.priceBands[0].text}</span>
              </div>
            )}
            {result.b.device.priceBands[0] && (
              <div className="rv-price-pill">
                <span className="rv-price-kind">{shortB} {result.b.device.priceBands[0].label}</span>
                <span className="rv-price-val">{result.b.device.priceBands[0].text}</span>
              </div>
            )}
          </div>
        )}

        {/* Generation Quick Switch Pills */}
        {generations.length > 1 && (
          <div className="rv-gen-bar" role="group" aria-label="세대 빠른 전환">
            <span className="rv-gen-label">세대 전환</span>
            <div className="rv-gen-pills">
              {generations.map((gen) => {
                const isCurrent = gen.query.toLowerCase() === activeGenName.toLowerCase();
                return (
                  <button
                    key={gen.query}
                    type="button"
                    className={`rv-gen-pill ${isCurrent ? "is-active" : ""}`}
                    onClick={() => {
                      if (isCompare) {
                        onCompareWith(result.a.device.name, gen.query);
                      } else {
                        onSelectSingle(gen.query);
                      }
                    }}
                  >
                    {gen.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Single-mode 1-click quick compare chips (vs 전작 / vs 경쟁모델) */}
        {!isCompare && result.suggestedRivals.length > 0 && (
          <div className="rv-rival-bar" data-testid="single-quick-compare">
            <span className="rv-rival-label">이 기기와 바로 비교해보기</span>
            <div className="rv-rival-chips">
              {result.suggestedRivals.slice(0, 4).map((rival) => (
                <button
                  key={rival.name}
                  type="button"
                  className="rv-rival-chip"
                  onClick={() => onCompareWith(result.device.name, rival.name)}
                  title={rival.reason}
                >
                  <span className="rv-rival-rel">{rival.relation}</span>
                  <span>vs {makeShortDeviceLabel(rival.name)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Plain-Korean 1-Line Conclusion */}
        <div className="rv-conclusion-box" data-testid="plain-conclusion">
          <span className="rv-conclusion-kicker">한 줄 결론</span>
          <p className="rv-conclusion-text">
            <RichGlossaryText text={plainConclusion} maxTooltips={2} />
          </p>
        </div>

        {/* 3~4 Big Number Bento Cards */}
        {bigCards.length > 0 && (
          <div
            className={`rv-bento-grid cols-${Math.min(4, Math.max(2, bigCards.length))}`}
            data-testid="big-number-grid"
          >
            {bigCards.map((card) => (
              <div key={card.id} className={`rv-bento-tile tone-${card.tone}`}>
                <div className="rv-bento-label">
                  {card.tooltipTerm ? (
                    <TermTooltip term={card.tooltipTerm}>{card.label}</TermTooltip>
                  ) : (
                    card.label
                  )}
                </div>
                <div className="rv-bento-value tabular">{card.bigValue}</div>
                <div className="rv-bento-sub tabular">
                  <RichGlossaryText text={card.sub} maxTooltips={1} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ====================================================================
          TIER 2: 쉬운 말 항목별 체감 비교 보드 + 전문용어 호버 툴팁
         ==================================================================== */}
      {experienceItems.length > 0 && (
        <section className="clarity-card rv-exp-section" data-testid="experience-board">
          <div className="rv-section-head">
            <div>
              <h2 className="rv-section-title">
                {isCompare ? "항목별 실생활 체감 비교" : "항목별 성능 · 체감 수준"}
              </h2>
              <p className="rv-section-sub">
                점선이 그어진 용어에 마우스를 올리거나 눌러 보시면 쉬운 설명을 볼 수 있습니다.
              </p>
            </div>
            {isCompare && (
              <div className="rv-legend">
                <span className="rv-legend-item">
                  <span className="rv-slot-dot dot-a" />
                  {shortA}
                </span>
                <span className="rv-legend-item">
                  <span className="rv-slot-dot dot-b" />
                  {shortB}
                </span>
              </div>
            )}
          </div>

          <div className="rv-exp-grid">
            {experienceItems.map((item) => (
              <article key={item.id} className="rv-exp-card" data-testid={`exp-card-${item.id}`}>
                <div className="rv-exp-card-head">
                  <h3 className="rv-exp-title">
                    <RichGlossaryText text={item.title} maxTooltips={1} />
                  </h3>
                  <span className={`rv-delta-badge tone-${item.badgeTone} tabular`}>
                    {item.badgeText}
                  </span>
                </div>

                {isCompare ? (
                  <div className="rv-compare-bars">
                    <div className="rv-bar-row">
                      <span className="rv-bar-name">{shortA}</span>
                      <div className="rv-bar-track">
                        <div
                          className="rv-bar-fill fill-a"
                          style={{ transform: `scaleX(${Math.max(0.05, item.percentA / 100)})` }}
                        />
                      </div>
                      <span className="rv-bar-val tabular">{item.labelA}</span>
                    </div>
                    <div className="rv-bar-row">
                      <span className="rv-bar-name is-b">{shortB}</span>
                      <div className="rv-bar-track">
                        <div
                          className="rv-bar-fill fill-b"
                          style={{
                            transform: `scaleX(${Math.max(0.05, (item.percentB ?? 0) / 100)})`,
                          }}
                        />
                      </div>
                      <span className="rv-bar-val is-b tabular">{item.labelB}</span>
                    </div>
                  </div>
                ) : (
                  <div className="rv-single-bar-wrap">
                    <div className="rv-single-bar-top">
                      <span className="rv-single-bar-val tabular">{item.labelA}</span>
                    </div>
                    <div className="rv-bar-track rv-bar-track-lg">
                      <div
                        className="rv-bar-fill fill-b"
                        style={{ transform: `scaleX(${Math.max(0.06, item.percentA / 100)})` }}
                      />
                    </div>
                    {item.tierLabels && (
                      <div className="rv-tier-scale">
                        <span>{item.tierLabels[0]}</span>
                        <span>{item.tierLabels[1]}</span>
                        <span>{item.tierLabels[2]}</span>
                      </div>
                    )}
                  </div>
                )}

                <p className="rv-exp-tip">
                  <RichGlossaryText text={item.lifeTip} maxTooltips={2} />
                </p>

                <div className="rv-exp-evidence tabular">
                  <span>
                    <RichGlossaryText text={item.evidenceText} maxTooltips={2} />
                  </span>
                  {item.sourceUrl && (
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rv-src-link"
                    >
                      근거 보기 ↗
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* ====================================================================
          TIER 3: 구매 전 체크포인트 & 접이식 전체 상세 스펙
         ==================================================================== */}
      {hasCheckpointCard && (
        <section className="clarity-card rv-check-section" data-testid="checkpoints-section">
          <div className="rv-section-head">
            <div>
              <h2 className="rv-section-title">구매 전 꼭 확인할 점</h2>
              <p className="rv-section-sub">
                사용 환경과 유통 방식에 따라 미리 확인해 두면 좋은 사항을 모았습니다.
              </p>
            </div>

            {showRegionSwitch && (
              <div className="seg-switch" role="group" aria-label="유통 방식 선택" data-testid="region-switch">
                <button
                  type="button"
                  className={`seg-btn ${regionSku === "kr_official" ? "is-active" : ""}`}
                  onClick={() => onRegionChange("kr_official")}
                  data-testid="region-kr_official"
                >
                  국내 정발
                </button>
                <button
                  type="button"
                  className={`seg-btn ${regionSku === "cn_import" ? "is-active" : ""}`}
                  onClick={() => onRegionChange("cn_import")}
                  data-testid="region-cn_import"
                >
                  중국 직구
                </button>
              </div>
            )}
          </div>

          <div className="rv-check-list">
            {isCompare && result.powerTcoNote && (
              <div className="rv-check-item sev-info" data-testid="power-cost-card">
                <span className="rv-check-pill sev-info">전기요금</span>
                <div className="rv-check-body">
                  <div className="rv-check-title tabular">
                    월 예상 전기요금 차이{" "}
                    <strong>
                      {result.powerTcoNote.monthlyCostDeltaKrw > 0 ? "+" : ""}
                      {result.powerTcoNote.monthlyCostDeltaKrw.toLocaleString("ko-KR")}원
                    </strong>
                  </div>
                  <p className="rv-check-detail tabular">
                    {result.powerTcoNote.text}{" "}
                    <a
                      href={result.powerTcoNote.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rv-src-link"
                    >
                      요금표 기준 ↗
                    </a>
                  </p>
                </div>
              </div>
            )}

            {checkpoints.map(({ owner, cp }, idx) => (
              <div key={`${cp.title}-${idx}`} className={`rv-check-item sev-${cp.severity}`}>
                <span className={`rv-check-pill sev-${cp.severity}`}>
                  {cp.severity === "critical" ? "주의" : cp.severity === "warn" ? "확인" : "참고"}
                </span>
                <div className="rv-check-body">
                  <div className="rv-check-title">
                    {owner && <span className="rv-check-owner">{owner} · </span>}
                    <RichGlossaryText text={cp.title} maxTooltips={2} />
                  </div>
                  <p className="rv-check-detail">
                    <RichGlossaryText text={cp.detail} maxTooltips={3} />
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Collapsible Accordion: Full Raw Benchmarks + Complete Hardware Spec Sheet */}
      <section className="clarity-card rv-accordion-card" data-testid="full-specs-accordion">
        <button
          type="button"
          className="rv-accordion-trigger"
          aria-expanded={specsOpen}
          onClick={() => setSpecsOpen((v) => !v)}
          data-testid="toggle-full-specs"
        >
          <div className="rv-accordion-left">
            <span className="rv-accordion-title">전문 벤치마크 점수 · 전체 상세 제원 펼쳐보기</span>
            <span className="rv-accordion-meta tabular">
              {isCompare
                ? `정밀 측정 ${rawCompareBars.length}개 · 상세 항목 ${result.comparisonRows.length}개`
                : `정밀 측정 ${rawSingleBars.length}개 · 상세 그룹 ${result.specGroups.length}개`}
            </span>
          </div>
          <span className={`rv-accordion-chevron ${specsOpen ? "is-open" : ""}`} aria-hidden="true">
            ▾
          </span>
        </button>

        {specsOpen && (
          <div className="rv-accordion-body" data-testid="full-specs-body">
            {/* Raw Benchmarks Table */}
            {(isCompare ? rawCompareBars.length > 0 : rawSingleBars.length > 0) && (
              <div className="rv-raw-block">
                <h3 className="rv-sub-heading">전문 벤치마크 · 정밀 측정표</h3>
                <div className="rv-table-wrap">
                  <table className="rv-spec-table tabular">
                    <thead>
                      <tr>
                        <th>측정 항목</th>
                        {isCompare ? (
                          <>
                            <th>{shortA}</th>
                            <th>{shortB}</th>
                            <th>차이</th>
                          </>
                        ) : (
                          <>
                            <th>측정값</th>
                            <th>구분</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {isCompare
                        ? rawCompareBars.map((bar) => (
                            <tr key={bar.key}>
                              <td className="rv-td-label">
                                <RichGlossaryText text={bar.label.replace(/\s*\(APL\s*100%\)/gi, "")} maxTooltips={2} />
                              </td>
                              <td>{bar.displayA}</td>
                              <td className={bar.winner === "B" ? "rv-td-win" : ""}>{bar.displayB}</td>
                              <td className="rv-td-delta">{bar.deltaBadge ?? "—"}</td>
                            </tr>
                          ))
                        : rawSingleBars.map((bar) => (
                            <tr key={bar.key}>
                              <td className="rv-td-label">
                                <RichGlossaryText text={bar.label.replace(/\s*\(APL\s*100%\)/gi, "")} maxTooltips={2} />
                              </td>
                              <td className="rv-td-win">{bar.displayValue}</td>
                              <td>{DATA_KIND_LABEL[bar.dataKind]}</td>
                            </tr>
                          ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Full Hardware Spec Sheet */}
            <div className="rv-raw-block">
              <h3 className="rv-sub-heading">전체 상세 제원표</h3>
              {isCompare ? (
                <div className="rv-table-wrap">
                  <table className="rv-spec-table tabular">
                    <thead>
                      <tr>
                        <th>항목</th>
                        <th>{shortA}</th>
                        <th>{shortB}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.comparisonRows.map((row) => (
                        <tr key={row.key}>
                          <td className="rv-td-label">
                            <RichGlossaryText text={row.label} maxTooltips={2} />
                          </td>
                          <td className={row.winner === "A" ? "rv-td-win" : ""}>
                            {row.valueA ? <RichGlossaryText text={row.valueA} maxTooltips={2} /> : "—"}
                          </td>
                          <td className={row.winner === "B" ? "rv-td-win" : ""}>
                            {row.valueB ? <RichGlossaryText text={row.valueB} maxTooltips={2} /> : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rv-spec-groups">
                  {result.specGroups.map((group) => (
                    <div key={group.group} className="rv-spec-group">
                      <h4 className="rv-spec-group-title">{group.group}</h4>
                      <dl className="rv-spec-dl">
                        {group.items.map((item) => (
                          <div key={item.key} className="rv-spec-dl-row">
                            <dt>
                              <RichGlossaryText text={item.label} maxTooltips={2} />
                            </dt>
                            <dd className="tabular">
                              <div className="rv-spec-dd-val">
                                {item.value ? (
                                  <RichGlossaryText text={item.value} maxTooltips={2} />
                                ) : (
                                  "확인 불가"
                                )}
                              </div>
                              {item.lifeTip && (
                                <div className="rv-spec-dd-tip">
                                  <RichGlossaryText text={item.lifeTip} maxTooltips={2} />
                                </div>
                              )}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ====================================================================
          TIER 4: 신품·중고 시세 바로가기 & 실제 유튜브 비교 영상
         ==================================================================== */}
      <section className="clarity-card rv-market-section" data-testid="market-links-section">
        <div className="rv-section-head">
          <div>
            <h2 className="rv-section-title">신품 최저가 · 중고 시세 바로 확인</h2>
            <p className="rv-section-sub">
              기기 카테고리에 맞는 국내 주요 장터와 최저가 사이트로 바로 연결됩니다.
            </p>
          </div>
        </div>

        {isCompare ? (
          <div className="rv-market-split">
            <div className="rv-market-col">
              <div className="rv-market-col-head">
                <span className="rv-slot-dot dot-a" />
                <strong>{shortA}</strong>
                <span className="rv-market-col-sub">내 기기 중고 시세</span>
              </div>
              <div className="rv-market-pills">
                {result.marketLinks.a.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rv-market-pill"
                  >
                    <span className="rv-mp-name">{link.platform}</span>
                    <span className="rv-mp-kind">{MARKET_KIND_LABEL[link.kind] ?? link.kind}</span>
                  </a>
                ))}
              </div>
            </div>

            <div className="rv-market-col">
              <div className="rv-market-col-head">
                <span className="rv-slot-dot dot-b" />
                <strong>{shortB}</strong>
                <span className="rv-market-col-sub">새 기기 최저가 · 중고 시세</span>
              </div>
              <div className="rv-market-pills">
                {result.marketLinks.b.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rv-market-pill"
                  >
                    <span className="rv-mp-name">{link.platform}</span>
                    <span className="rv-mp-kind">{MARKET_KIND_LABEL[link.kind] ?? link.kind}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="rv-market-pills">
            {result.marketLinks.map((link) => (
              <a
                key={link.url}
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rv-market-pill"
              >
                <span className="rv-mp-name">{link.platform}</span>
                <span className="rv-mp-kind">{MARKET_KIND_LABEL[link.kind] ?? link.kind}</span>
              </a>
            ))}
          </div>
        )}
      </section>

      <section className="clarity-card rv-video-section">
        <VideoPanel
          mode={result.mode}
          nameA={isCompare ? result.a.device.name : result.device.name}
          nameB={isCompare ? result.b.device.name : null}
          category={isCompare ? result.b.device.category : result.device.category}
          embedded
        />
      </section>
    </div>
  );
}
