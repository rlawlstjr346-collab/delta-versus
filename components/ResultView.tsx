"use client";

import { useEffect, useMemo, useState } from "react";
import { extractBenchmarkMetrics, extractCompareBarMetrics } from "@/lib/benchmarks/metrics";
import { isChinaDomestic } from "@/lib/category";
import { compareDevices } from "@/lib/compare";
import { makeShortDeviceLabel } from "@/lib/constellation";
import {
  applySkuToProfile,
  buildOptionMarketLinks,
  getVariantConfig,
  type DeviceVariantConfig,
  type SkuOption,
} from "@/lib/variants";
import type {
  AnalyzeResult,
  Checkpoint,
  DataKind,
  DeviceProfile,
  MarketLink,
  RegionSku,
  SpecItem,
} from "@/lib/types";
import { DeviceSearchInput } from "./DeviceSearchInput";
import { RichGlossaryText, TermTooltip } from "./TermTooltip";
import { WhiteBenchmarkCube } from "./WhiteBenchmarkCube";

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
  new: "최저가",
  resale: "리셀",
  used: "중고",
  community: "장터",
  global: "직구",
};

function findSpec(profile: DeviceProfile | null, key: string): SpecItem | null {
  if (!profile) return null;
  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (item.key === key) return item;
    }
  }
  return null;
}

function findFirstSpec(profile: DeviceProfile | null, keys: string[]): SpecItem | null {
  for (const k of keys) {
    const found = findSpec(profile, k);
    if (found && (found.rawNumber !== null || (found.value && found.value !== "확인 불가"))) {
      return found;
    }
  }
  return null;
}

function fmtScore(item: SpecItem | null): string {
  if (!item) return "—";
  if (item.rawNumber !== null && Number.isFinite(item.rawNumber)) {
    const n =
      Math.abs(item.rawNumber) >= 100
        ? Math.round(item.rawNumber).toLocaleString("ko-KR")
        : Number.isInteger(item.rawNumber)
        ? String(item.rawNumber)
        : item.rawNumber.toFixed(1).replace(/\.0$/, "");
    return item.unit === "pts" ? `${n}점` : `${n}${item.unit ? ` ${item.unit}` : ""}`;
  }
  return item.value ? item.value.replace(/\s*\([^)]*\)/g, "").slice(0, 28) : "—";
}

function fmtWeight(item: SpecItem | null): string {
  if (!item || item.rawNumber === null) return item?.value ?? "—";
  const g = item.rawNumber;
  if (g >= 1000) {
    return `${(g / 1000).toFixed(2).replace(/\.?0+$/, "")} kg`;
  }
  return `${Math.round(g)} g`;
}

function fmtStorage(gb: number): string {
  if (gb >= 1000) {
    const tb = gb % 1024 === 0 ? gb / 1024 : gb / 1000;
    return `${tb.toFixed(1).replace(/\.0$/, "")}TB`;
  }
  return `${Math.round(gb)}GB`;
}

function fmtHours(item: SpecItem | null): string {
  if (!item || item.rawNumber === null) return item?.value ?? "—";
  const h = Number.isInteger(item.rawNumber)
    ? String(item.rawNumber)
    : item.rawNumber.toFixed(1).replace(/\.0$/, "");
  return `${h}시간`;
}

function formatRatioBadge(
  valA: number | null,
  valB: number | null,
  higherIsBetter = true
): { winner: "A" | "B" | null; badge: string | null } {
  if (valA === null || valB === null || valA <= 0 || valB <= 0) {
    return { winner: null, badge: null };
  }
  const hi = Math.max(valA, valB);
  const lo = Math.min(valA, valB);
  const ratio = hi / lo;
  if (ratio < 1.05) return { winner: null, badge: "동급" };
  const winner: "A" | "B" = higherIsBetter ? (valB > valA ? "B" : "A") : valB < valA ? "B" : "A";
  const label = `${ratio.toFixed(ratio >= 2 ? 1 : 2).replace(/\.00?$/, "")}×`;
  return { winner, badge: label };
}

interface SlimOptionColumnProps {
  slotTone: "a" | "b" | "single";
  deviceName: string;
  config: DeviceVariantConfig | null;
  selectedSkuId: string | null;
  fallbackGenerations?: Array<{ label: string; query: string }>;
  fallbackPriceBands: Array<{ label: string; text: string }>;
  onSelectModelTrim: (query: string) => void;
  onSelectSku: (skuId: string) => void;
}

function SlimOptionColumn({
  slotTone,
  deviceName,
  config,
  selectedSkuId,
  fallbackGenerations = [],
  fallbackPriceBands,
  onSelectModelTrim,
  onSelectSku,
}: SlimOptionColumnProps) {
  const activeSku: SkuOption | null =
    config?.skuOptions.find((o) => o.id === selectedSkuId) ?? config?.skuOptions[0] ?? null;

  const hasTrims = Boolean(config && config.modelTrims.length > 1);
  const hasSkus = Boolean(config && config.skuOptions.length > 0);
  const hasFallbackGen = !hasTrims && fallbackGenerations.length > 1;
  const priceLine = activeSku
    ? `${activeSku.priceNew} · ${activeSku.priceUsed}`
    : fallbackPriceBands.length > 0
    ? fallbackPriceBands
        .slice(0, 2)
        .map((pb) => `${pb.label} ${pb.text}`)
        .join(" · ")
    : null;

  if (!hasTrims && !hasSkus && !hasFallbackGen && !priceLine) {
    return <div className="ac-opt-col is-empty" />;
  }

  return (
    <div className="ac-opt-col" data-testid={`variant-bar-${slotTone}`}>
      {/* Tier 1: Model / Chip Trim Slim Pills */}
      {hasTrims && config && (
        <div className="ac-pill-group" role="group" aria-label="칩 및 모델 등급 선택">
          {config.modelTrims.map((trim) => {
            const isCurrent = trim.query.toLowerCase() === deviceName.toLowerCase();
            return (
              <button
                key={trim.query}
                type="button"
                className={`ac-pill ${isCurrent ? "is-active" : ""}`}
                onClick={() => {
                  if (!isCurrent) onSelectModelTrim(trim.query);
                }}
                data-testid={`trim-pill-${trim.label}`}
              >
                {trim.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Fallback Generation Pills */}
      {hasFallbackGen && (
        <div className="ac-pill-group" role="group" aria-label="세대 전환">
          {fallbackGenerations.map((gen) => {
            const isCurrent = gen.query.toLowerCase() === deviceName.toLowerCase();
            return (
              <button
                key={gen.query}
                type="button"
                className={`ac-pill ${isCurrent ? "is-active" : ""}`}
                onClick={() => {
                  if (!isCurrent) onSelectModelTrim(gen.query);
                }}
              >
                {gen.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Tier 2: RAM / Storage SKU Slim Pills */}
      {hasSkus && config && (
        <div className="ac-pill-group" role="group" aria-label="RAM 및 용량 옵션 선택">
          {config.skuOptions.map((opt) => {
            const isSelected = activeSku?.id === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                className={`ac-pill tabular ${isSelected ? "is-active" : ""}`}
                onClick={() => onSelectSku(opt.id)}
                data-testid={`sku-pill-${slotTone}-${opt.id}`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {/* 1-Line Estimated Price ONLY */}
      {priceLine && (
        <div className="ac-price-line tabular" data-testid={`sku-summary-${slotTone}`}>
          {priceLine}
        </div>
      )}
    </div>
  );
}

interface BenchmarkRowSpec {
  id: string;
  label: string;
  tooltipTerm: string;
  itemA: SpecItem | null;
  itemB: SpecItem | null;
  unitLabel: string;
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
  const baseNameA = isCompare ? result.a.device.name : result.device.name;
  const baseNameB = isCompare ? result.b.device.name : null;

  // Sticky inline selector drafts synced with active devices
  const [draftA, setDraftA] = useState(baseNameA);
  const [draftB, setDraftB] = useState(baseNameB ?? "");

  useEffect(() => {
    setDraftA(baseNameA);
  }, [baseNameA]);

  useEffect(() => {
    setDraftB(baseNameB ?? "");
  }, [baseNameB]);

  const variantA = useMemo(() => getVariantConfig(baseNameA), [baseNameA]);
  const variantB = useMemo(() => (baseNameB ? getVariantConfig(baseNameB) : null), [baseNameB]);

  const [skuIdA, setSkuIdA] = useState<string | null>(variantA?.skuOptions[0]?.id ?? null);
  const [skuIdB, setSkuIdB] = useState<string | null>(variantB?.skuOptions[0]?.id ?? null);

  useEffect(() => {
    setSkuIdA(variantA?.skuOptions[0]?.id ?? null);
  }, [baseNameA, variantA]);

  useEffect(() => {
    setSkuIdB(variantB?.skuOptions[0]?.id ?? null);
  }, [baseNameB, variantB]);

  const activeSkuA = useMemo(
    () => variantA?.skuOptions.find((o) => o.id === skuIdA) ?? variantA?.skuOptions[0] ?? null,
    [variantA, skuIdA]
  );
  const activeSkuB = useMemo(
    () => variantB?.skuOptions.find((o) => o.id === skuIdB) ?? variantB?.skuOptions[0] ?? null,
    [variantB, skuIdB]
  );

  // Live effective result reflecting chosen RAM/storage options
  const effectiveResult = useMemo<AnalyzeResult>(() => {
    if (result.mode === "single") {
      if (!activeSkuA) return result;
      const nextProfile = applySkuToProfile(result, activeSkuA);
      const nextMarkets = buildOptionMarketLinks(
        result.marketLinks,
        result.device.name,
        result.device.category,
        regionSku,
        activeSkuA
      );
      return {
        ...result,
        ...nextProfile,
        marketLinks: nextMarkets,
      };
    }

    if (!activeSkuA && !activeSkuB) return result;
    const nextA = applySkuToProfile(result.a, activeSkuA);
    const nextB = applySkuToProfile(result.b, activeSkuB);
    const recomputed = compareDevices(nextA, nextB, regionSku);
    return {
      ...result,
      a: nextA,
      b: nextB,
      verdict: recomputed.verdict,
      comparisonRows: recomputed.comparisonRows,
      powerTcoNote: recomputed.powerTcoNote,
      marketLinks: {
        a: buildOptionMarketLinks(
          result.marketLinks.a,
          result.a.device.name,
          result.a.device.category,
          regionSku,
          activeSkuA
        ),
        b: buildOptionMarketLinks(
          result.marketLinks.b,
          result.b.device.name,
          result.b.device.category,
          regionSku,
          activeSkuB
        ),
      },
    };
  }, [result, activeSkuA, activeSkuB, regionSku]);

  const profileA = effectiveResult.mode === "compare" ? effectiveResult.a : effectiveResult;
  const profileB = effectiveResult.mode === "compare" ? effectiveResult.b : null;

  const shortA = makeShortDeviceLabel(profileA.device.name);
  const shortB = profileB ? makeShortDeviceLabel(profileB.device.name) : null;

  // 1. Core Benchmark Rows (Single / Multi / Graphics)
  const benchmarkRows = useMemo<BenchmarkRowSpec[]>(() => {
    const rows: BenchmarkRowSpec[] = [];

    const singleA = findFirstSpec(profileA, ["geekbench6_single", "cinebench_r23_single"]);
    const singleB = findFirstSpec(profileB, ["geekbench6_single", "cinebench_r23_single"]);
    if (singleA || singleB) {
      const isCb = (singleA?.key ?? singleB?.key) === "cinebench_r23_single";
      rows.push({
        id: "single",
        label: isCb ? "싱글코어 (Cinebench R23)" : "싱글코어 (Geekbench 6)",
        tooltipTerm: isCb ? "Cinebench" : "Geekbench",
        itemA: singleA,
        itemB: singleB,
        unitLabel: "pts",
      });
    }

    const multiKeys =
      findSpec(profileA, "cinebench_r23_multi") || findSpec(profileB, "cinebench_r23_multi")
        ? ["cinebench_r23_multi", "geekbench6_multi", "cinebench_2024_multi"]
        : ["geekbench6_multi", "cinebench_r23_multi", "cinebench_2024_multi"];
    const multiA = findFirstSpec(profileA, multiKeys);
    const multiB = findFirstSpec(profileB, multiKeys);
    if (multiA || multiB) {
      const k = multiA?.key ?? multiB?.key ?? "cinebench_r23_multi";
      const label =
        k === "cinebench_r23_multi"
          ? "멀티코어 (Cinebench R23)"
          : k === "cinebench_2024_multi"
          ? "멀티코어 (Cinebench 2024)"
          : "멀티코어 (Geekbench 6)";
      rows.push({
        id: "multi",
        label,
        tooltipTerm: k.startsWith("cinebench") ? "Cinebench" : "Geekbench",
        itemA: multiA,
        itemB: multiB,
        unitLabel: "pts",
      });
    }

    const gpuKeys =
      findSpec(profileA, "threemark_timespy") || findSpec(profileB, "threemark_timespy")
        ? ["threemark_timespy", "threemark_wle", "geekbench6_gpu"]
        : findSpec(profileA, "threemark_wle") || findSpec(profileB, "threemark_wle")
        ? ["threemark_wle", "threemark_timespy", "geekbench6_gpu"]
        : ["geekbench6_gpu", "threemark_timespy", "threemark_wle"];
    const gpuA = findFirstSpec(profileA, gpuKeys);
    const gpuB = findFirstSpec(profileB, gpuKeys);
    if (gpuA || gpuB) {
      const k = gpuA?.key ?? gpuB?.key ?? "threemark_timespy";
      const label =
        k === "threemark_timespy"
          ? "그래픽 (3DMark Time Spy)"
          : k === "threemark_wle"
          ? "그래픽 (3DMark Wild Life)"
          : "그래픽 (Geekbench GPU)";
      rows.push({
        id: "graphics",
        label,
        tooltipTerm: k.startsWith("threemark") ? "3DMark" : "Geekbench",
        itemA: gpuA,
        itemB: gpuB,
        unitLabel: "pts",
      });
    }

    return rows;
  }, [profileA, profileB]);

  // 2. Chip & Memory specs
  const chipA = findSpec(profileA, "chipset");
  const chipB = findSpec(profileB, "chipset");
  const ramA = findFirstSpec(profileA, ["ram_gb", "vram_gb"]);
  const ramB = findFirstSpec(profileB, ["ram_gb", "vram_gb"]);
  const bwA = findSpec(profileA, "mem_bandwidth_gbs");
  const bwB = findSpec(profileB, "mem_bandwidth_gbs");
  const storageA = findSpec(profileA, "storage_gb");
  const storageB = findSpec(profileB, "storage_gb");

  // 3. Display specs
  const dispSizeA = findSpec(profileA, "display_size");
  const dispSizeB = findSpec(profileB, "display_size");
  const hzA = findSpec(profileA, "refresh_hz");
  const hzB = findSpec(profileB, "refresh_hz");
  const nitsA = findSpec(profileA, "brightness_nits");
  const nitsB = findSpec(profileB, "brightness_nits");
  const pwmA = findSpec(profileA, "display_pwm_hz");
  const pwmB = findSpec(profileB, "display_pwm_hz");
  const hasDisplaySection = Boolean(dispSizeA || dispSizeB || hzA || hzB || nitsA || nitsB);

  // 4. Battery / Portability / Power specs
  const batHoursA = findSpec(profileA, "battery_hours");
  const batHoursB = findSpec(profileB, "battery_hours");
  const batMahA = findSpec(profileA, "battery_mah");
  const batMahB = findSpec(profileB, "battery_mah");
  const chargeA = findSpec(profileA, "charging_w");
  const chargeB = findSpec(profileB, "charging_w");
  const weightA = findSpec(profileA, "weight_g");
  const weightB = findSpec(profileB, "weight_g");
  const powerA = findSpec(profileA, "power_load_w");
  const powerB = findSpec(profileB, "power_load_w");
  const hasMobilitySection = Boolean(
    batHoursA || batHoursB || batMahA || batMahB || weightA || weightB || powerA || powerB
  );

  // Raw tables for collapsible bottom full-spec drawer
  const rawSingleBars = useMemo(
    () => (effectiveResult.mode === "single" ? extractBenchmarkMetrics(effectiveResult) : []),
    [effectiveResult]
  );
  const rawCompareBars = useMemo(
    () =>
      effectiveResult.mode === "compare"
        ? extractCompareBarMetrics(effectiveResult.a, effectiveResult.b)
        : [],
    [effectiveResult]
  );

  // Factual notes (Widevine / CN ROM / Power TCO) tucked cleanly inside the bottom details drawer
  const factualNotes = useMemo<Array<{ owner?: string; cp: Checkpoint }>>(() => {
    const filterByRegion = (list: Checkpoint[]) =>
      list.filter((cp) => !cp.regions || cp.regions.includes(regionSku));

    if (effectiveResult.mode === "single") {
      return filterByRegion(effectiveResult.checkpoints).map((cp) => ({ cp }));
    }
    return [
      ...filterByRegion(effectiveResult.a.checkpoints).map((cp) => ({ owner: shortA, cp })),
      ...filterByRegion(effectiveResult.b.checkpoints).map((cp) => ({
        owner: shortB ?? effectiveResult.b.device.name,
        cp,
      })),
    ];
  }, [effectiveResult, regionSku, shortA, shortB]);

  const showRegionSwitch = useMemo(() => {
    if (regionSku !== "kr_official") return true;
    if (effectiveResult.mode === "single") {
      return (
        isChinaDomestic(effectiveResult.device.name) ||
        effectiveResult.checkpoints.some((c) => Boolean(c.regions && c.regions.length > 0))
      );
    }
    return (
      isChinaDomestic(effectiveResult.a.device.name) ||
      isChinaDomestic(effectiveResult.b.device.name) ||
      effectiveResult.a.checkpoints.some((c) => Boolean(c.regions && c.regions.length > 0)) ||
      effectiveResult.b.checkpoints.some((c) => Boolean(c.regions && c.regions.length > 0))
    );
  }, [effectiveResult, regionSku]);

  const marketsA = effectiveResult.mode === "compare" ? effectiveResult.marketLinks.a : effectiveResult.marketLinks;
  const marketsB = effectiveResult.mode === "compare" ? effectiveResult.marketLinks.b : [];

  function handleCommitA(name: string) {
    const clean = name.trim();
    if (!clean) return;
    if (profileB) {
      onCompareWith(clean, profileB.device.name);
    } else {
      onSelectSingle(clean);
    }
  }

  function handleCommitB(name: string) {
    const clean = name.trim();
    if (!clean) return;
    onCompareWith(profileA.device.name, clean);
  }

  return (
    <div
      className="ac-result-root"
      data-testid={isCompare ? "compare-result" : "single-result"}
    >
      {/* ====================================================================
          1. STICKY 2-COLUMN APPLE COMPARE HEADER (#FFFFFF + 1px #E5E5EA)
         ==================================================================== */}
      <div className="ac-sticky-bar" data-testid="sticky-compare-header">
        <div className={`site-wrap ac-sticky-inner ${isCompare ? "is-compare" : ""}`}>
          <div className="ac-sticky-slot">
            <DeviceSearchInput
              variant="sticky"
              dotTone="a"
              value={draftA}
              onChange={setDraftA}
              onSelectOption={(opt) => handleCommitA(opt.name)}
              onSubmitEnter={() => handleCommitA(draftA)}
              placeholder="기준 기기 선택"
              label="기준 기기"
              testId="sticky-input-a"
            />
          </div>

          {isCompare && (
            <button
              type="button"
              className="ac-swap-btn"
              onClick={onSwapCompare}
              aria-label="두 기기 자리 바꾸기"
              title="두 기기 자리 바꾸기"
              data-testid="result-swap-btn"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4" />
              </svg>
            </button>
          )}

          <div className="ac-sticky-slot">
            <DeviceSearchInput
              variant="sticky"
              dotTone={isCompare ? "b" : "none"}
              value={draftB}
              onChange={setDraftB}
              onSelectOption={(opt) => handleCommitB(opt.name)}
              onSubmitEnter={() => handleCommitB(draftB)}
              placeholder="+ 비교 기기 선택"
              label="비교할 기기"
              testId="sticky-input-b"
            />
          </div>
        </div>
      </div>

      {/* Main Single-Sheet Container */}
      <div className="site-wrap ac-sheet-wrap">
        {/* ====================================================================
            2. KREAM SLIM OPTION PILLS (Chip Trim + RAM/Storage + 1-Line Price)
           ==================================================================== */}
        <section className="ac-options-strip" aria-label="세부 모델 및 용량 옵션">
          <div className="ac-col-2">
            <SlimOptionColumn
              slotTone={isCompare ? "a" : "single"}
              deviceName={baseNameA}
              config={variantA}
              selectedSkuId={skuIdA}
              fallbackGenerations={profileA.device.generations ?? []}
              fallbackPriceBands={profileA.device.priceBands}
              onSelectModelTrim={(q) => {
                if (profileB) onCompareWith(q, profileB.device.name);
                else onSelectSingle(q);
              }}
              onSelectSku={setSkuIdA}
            />

            {isCompare && profileB ? (
              <SlimOptionColumn
                slotTone="b"
                deviceName={baseNameB ?? ""}
                config={variantB}
                selectedSkuId={skuIdB}
                fallbackGenerations={profileB.device.generations ?? []}
                fallbackPriceBands={profileB.device.priceBands}
                onSelectModelTrim={(q) => onCompareWith(profileA.device.name, q)}
                onSelectSku={setSkuIdB}
              />
            ) : (
              <div className="ac-opt-col ac-single-rival-col" data-testid="single-quick-compare">
                {effectiveResult.mode === "single" && effectiveResult.suggestedRivals.length > 0 && (
                  <>
                    <span className="ac-rival-kicker">바로 비교</span>
                    <div className="ac-pill-group">
                      {effectiveResult.suggestedRivals.slice(0, 4).map((rival) => (
                        <button
                          key={rival.name}
                          type="button"
                          className="ac-pill"
                          onClick={() => onCompareWith(profileA.device.name, rival.name)}
                        >
                          vs {makeShortDeviceLabel(rival.name)}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </section>

        {/* ====================================================================
            3. FULL-WIDTH WHITE 3D MULTI-BENCHMARK STAGE (No Outer Card Border)
           ==================================================================== */}
        <WhiteBenchmarkCube
          result={effectiveResult}
          effectiveProfileA={profileA}
          effectiveProfileB={profileB}
          onCompareWithPeer={(peerName) => onCompareWith(profileA.device.name, peerName)}
          onSelectPeerSingle={onSelectSingle}
        />

        {/* ====================================================================
            4. APPLE COMPARE 2-COLUMN SYMMETRICAL SHEET (1px #E5E5EA Rules ONLY)
           ==================================================================== */}

        {/* Section A: 벤치마크 점수 */}
        {benchmarkRows.length > 0 && (
          <section className="ac-section" aria-label="벤치마크 점수" data-testid="sheet-benchmarks">
            <h2 className="ac-section-title">벤치마크 점수</h2>

            <div className="ac-rows">
              {benchmarkRows.map((row) => {
                const rawA = row.itemA?.rawNumber ?? null;
                const rawB = row.itemB?.rawNumber ?? null;
                const maxVal = Math.max(rawA ?? 0, rawB ?? 0, 1);
                const pctA = rawA ? Math.max(0.06, rawA / maxVal) : 0;
                const pctB = rawB ? Math.max(0.06, rawB / maxVal) : 0;
                const ratio = isCompare ? formatRatioBadge(rawA, rawB, true) : { winner: null, badge: null };
                const srcUrl = row.itemB?.sourceUrl ?? row.itemA?.sourceUrl ?? null;
                const srcName = row.itemB?.sourceName ?? row.itemA?.sourceName ?? null;

                return (
                  <div key={row.id} className="ac-row" data-testid={`bench-row-${row.id}`}>
                    <div className="ac-row-head">
                      <span className="ac-row-label">
                        <TermTooltip term={row.tooltipTerm}>{row.label}</TermTooltip>
                      </span>
                      {srcName &&
                        (srcUrl ? (
                          <a
                            href={srcUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ac-src-link"
                          >
                            {srcName} ↗
                          </a>
                        ) : (
                          <span className="ac-src-text">{srcName}</span>
                        ))}
                    </div>

                    <div className="ac-col-2">
                      {/* Left: Device A */}
                      <div className="ac-cell">
                        <div className="ac-stat-line">
                          <span className={`ac-big-num tabular ${ratio.winner === "A" ? "is-win" : ""}`}>
                            {fmtScore(row.itemA)}
                          </span>
                          {ratio.winner === "A" && ratio.badge && (
                            <span className="ac-ratio-badge is-win-a tabular">{ratio.badge}</span>
                          )}
                        </div>
                        {rawA !== null && (
                          <div className="ac-bar-track" aria-hidden="true">
                            <div
                              className={`ac-bar-fill ${isCompare ? "fill-a" : "fill-ink"}`}
                              style={{ transform: `scaleX(${isCompare ? pctA : 1})` }}
                            />
                          </div>
                        )}
                      </div>

                      {/* Right: Device B */}
                      <div className="ac-cell">
                        {isCompare ? (
                          <>
                            <div className="ac-stat-line">
                              <span className={`ac-big-num tabular ${ratio.winner === "B" ? "is-win-b" : ""}`}>
                                {fmtScore(row.itemB)}
                              </span>
                              {ratio.winner === "B" && ratio.badge && (
                                <span className="ac-ratio-badge is-win-b tabular">{ratio.badge}</span>
                              )}
                              {ratio.winner === null && ratio.badge && (
                                <span className="ac-ratio-badge is-tie tabular">{ratio.badge}</span>
                              )}
                            </div>
                            {rawB !== null && (
                              <div className="ac-bar-track" aria-hidden="true">
                                <div
                                  className="ac-bar-fill fill-b"
                                  style={{ transform: `scaleX(${pctB})` }}
                                />
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="ac-empty-dash">—</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Section B: 칩 · 메모리 */}
        {(chipA || chipB || ramA || ramB) && (
          <section className="ac-section" aria-label="칩 · 메모리" data-testid="sheet-silicon">
            <h2 className="ac-section-title">칩 · 메모리</h2>

            <div className="ac-rows">
              {(chipA || chipB) && (
                <div className="ac-row">
                  <div className="ac-row-head">
                    <span className="ac-row-label">프로세서 · 코어 구성</span>
                  </div>
                  <div className="ac-col-2">
                    <div className="ac-cell">
                      <div className="ac-val-strong">
                        {chipA?.value ? <RichGlossaryText text={chipA.value} maxTooltips={2} /> : "—"}
                      </div>
                    </div>
                    <div className="ac-cell">
                      {isCompare ? (
                        <div className="ac-val-strong">
                          {chipB?.value ? <RichGlossaryText text={chipB.value} maxTooltips={2} /> : "—"}
                        </div>
                      ) : (
                        <span className="ac-empty-dash">—</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {(ramA || ramB || bwA || bwB) && (
                <div className="ac-row">
                  <div className="ac-row-head">
                    <span className="ac-row-label">
                      {ramA?.key === "vram_gb" || ramB?.key === "vram_gb"
                        ? "그래픽 메모리 (VRAM) · 대역폭"
                        : "메모리 용량 · 대역폭"}
                    </span>
                  </div>
                  <div className="ac-col-2">
                    <div className="ac-cell">
                      <div className="ac-big-num tabular">
                        {ramA?.rawNumber ? `${ramA.rawNumber} GB` : ramA?.value ?? "—"}
                      </div>
                      <div className="ac-sub-line tabular">
                        {[
                          bwA?.rawNumber ? `대역폭 ${bwA.rawNumber} GB/s` : null,
                          storageA?.rawNumber ? `저장장치 ${fmtStorage(storageA.rawNumber)}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "공식 제원 기준"}
                      </div>
                    </div>
                    <div className="ac-cell">
                      {isCompare ? (
                        <>
                          <div className="ac-big-num tabular">
                            {ramB?.rawNumber ? `${ramB.rawNumber} GB` : ramB?.value ?? "—"}
                          </div>
                          <div className="ac-sub-line tabular">
                            {[
                              bwB?.rawNumber ? `대역폭 ${bwB.rawNumber} GB/s` : null,
                              storageB?.rawNumber ? `저장장치 ${fmtStorage(storageB.rawNumber)}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "공식 제원 기준"}
                          </div>
                        </>
                      ) : (
                        <span className="ac-empty-dash">—</span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Section C: 디스플레이 */}
        {hasDisplaySection && (
          <section className="ac-section" aria-label="디스플레이" data-testid="sheet-display">
            <h2 className="ac-section-title">디스플레이</h2>

            <div className="ac-rows">
              <div className="ac-row">
                <div className="ac-row-head">
                  <span className="ac-row-label">
                    화면 크기 · <TermTooltip term="Hz">주사율(Hz)</TermTooltip> ·{" "}
                    <TermTooltip term="nits">실측 최대 밝기(nits)</TermTooltip>
                  </span>
                </div>
                <div className="ac-col-2">
                  <div className="ac-cell">
                    <div className="ac-stat-line">
                      <span className="ac-big-num tabular">
                        {nitsA?.rawNumber
                          ? `${Math.round(nitsA.rawNumber).toLocaleString("ko-KR")} nits`
                          : hzA?.rawNumber
                          ? `${hzA.rawNumber} Hz`
                          : dispSizeA?.value ?? "—"}
                      </span>
                      {isCompare &&
                        nitsA?.rawNumber &&
                        nitsB?.rawNumber &&
                        nitsA.rawNumber - nitsB.rawNumber >= 30 && (
                          <span className="ac-ratio-badge is-win-a tabular">
                            +{Math.round(nitsA.rawNumber - nitsB.rawNumber)} nits
                          </span>
                        )}
                    </div>
                    <div className="ac-sub-line tabular">
                      {[
                        dispSizeA?.value?.replace(/\s*\([^)]*\)/g, ""),
                        hzA?.rawNumber ? `${hzA.rawNumber}Hz` : null,
                        pwmA?.value ? pwmA.value.replace(/\s*\([^)]*\)/g, "") : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  </div>

                  <div className="ac-cell">
                    {isCompare ? (
                      <>
                        <div className="ac-stat-line">
                          <span className="ac-big-num tabular">
                            {nitsB?.rawNumber
                              ? `${Math.round(nitsB.rawNumber).toLocaleString("ko-KR")} nits`
                              : hzB?.rawNumber
                              ? `${hzB.rawNumber} Hz`
                              : dispSizeB?.value ?? "—"}
                          </span>
                          {nitsA?.rawNumber &&
                            nitsB?.rawNumber &&
                            nitsB.rawNumber - nitsA.rawNumber >= 30 && (
                              <span className="ac-ratio-badge is-win-b tabular">
                                +{Math.round(nitsB.rawNumber - nitsA.rawNumber)} nits
                              </span>
                            )}
                        </div>
                        <div className="ac-sub-line tabular">
                          {[
                            dispSizeB?.value?.replace(/\s*\([^)]*\)/g, ""),
                            hzB?.rawNumber ? `${hzB.rawNumber}Hz` : null,
                            pwmB?.value ? pwmB.value.replace(/\s*\([^)]*\)/g, "") : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </>
                    ) : (
                      <span className="ac-empty-dash">—</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Section D: 배터리 · 휴대성 (or 소비 전력 for Desktop Parts) */}
        {hasMobilitySection && (
          <section className="ac-section" aria-label="배터리 및 휴대성" data-testid="sheet-mobility">
            <h2 className="ac-section-title">
              {batHoursA || batHoursB || weightA || weightB ? "배터리 · 휴대성" : "전력 · 효율"}
            </h2>

            <div className="ac-rows">
              {(batHoursA || batHoursB || batMahA || batMahB) && (
                <div className="ac-row">
                  <div className="ac-row-head">
                    <span className="ac-row-label">배터리 사용시간 · 충전</span>
                  </div>
                  <div className="ac-col-2">
                    <div className="ac-cell">
                      <div className="ac-stat-line">
                        <span className="ac-big-num tabular">
                          {batHoursA
                            ? fmtHours(batHoursA)
                            : batMahA?.rawNumber
                            ? `${Math.round(batMahA.rawNumber).toLocaleString("ko-KR")} mAh`
                            : "—"}
                        </span>
                        {isCompare &&
                          batHoursA?.rawNumber &&
                          batHoursB?.rawNumber &&
                          batHoursA.rawNumber - batHoursB.rawNumber >= 0.5 && (
                            <span className="ac-ratio-badge is-win-a tabular">
                              +{(batHoursA.rawNumber - batHoursB.rawNumber).toFixed(1).replace(/\.0$/, "")}시간
                            </span>
                          )}
                      </div>
                      <div className="ac-sub-line tabular">
                        {[
                          batMahA?.rawNumber ? `${Math.round(batMahA.rawNumber).toLocaleString("ko-KR")} mAh` : null,
                          chargeA?.rawNumber ? `최대 ${chargeA.rawNumber}W 충전` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "실사용 측정 기준"}
                      </div>
                    </div>

                    <div className="ac-cell">
                      {isCompare ? (
                        <>
                          <div className="ac-stat-line">
                            <span className="ac-big-num tabular">
                              {batHoursB
                                ? fmtHours(batHoursB)
                                : batMahB?.rawNumber
                                ? `${Math.round(batMahB.rawNumber).toLocaleString("ko-KR")} mAh`
                                : "—"}
                            </span>
                            {batHoursA?.rawNumber &&
                              batHoursB?.rawNumber &&
                              batHoursB.rawNumber - batHoursA.rawNumber >= 0.5 && (
                                <span className="ac-ratio-badge is-win-b tabular">
                                  +{(batHoursB.rawNumber - batHoursA.rawNumber).toFixed(1).replace(/\.0$/, "")}시간
                                </span>
                              )}
                          </div>
                          <div className="ac-sub-line tabular">
                            {[
                              batMahB?.rawNumber ? `${Math.round(batMahB.rawNumber).toLocaleString("ko-KR")} mAh` : null,
                              chargeB?.rawNumber ? `최대 ${chargeB.rawNumber}W 충전` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "실사용 측정 기준"}
                          </div>
                        </>
                      ) : (
                        <span className="ac-empty-dash">—</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {(weightA || weightB) && (
                <div className="ac-row">
                  <div className="ac-row-head">
                    <span className="ac-row-label">무게</span>
                  </div>
                  <div className="ac-col-2">
                    <div className="ac-cell">
                      <div className="ac-stat-line">
                        <span className="ac-big-num tabular">{fmtWeight(weightA)}</span>
                        {isCompare &&
                          weightA?.rawNumber &&
                          weightB?.rawNumber &&
                          weightB.rawNumber - weightA.rawNumber >= 15 && (
                            <span className="ac-ratio-badge is-win-a tabular">
                              {Math.round(weightB.rawNumber - weightA.rawNumber)}g 가벼움
                            </span>
                          )}
                      </div>
                    </div>
                    <div className="ac-cell">
                      {isCompare ? (
                        <div className="ac-stat-line">
                          <span className="ac-big-num tabular">{fmtWeight(weightB)}</span>
                          {weightA?.rawNumber &&
                            weightB?.rawNumber &&
                            weightA.rawNumber - weightB.rawNumber >= 15 && (
                              <span className="ac-ratio-badge is-win-b tabular">
                                {Math.round(weightA.rawNumber - weightB.rawNumber)}g 가벼움
                              </span>
                            )}
                        </div>
                      ) : (
                        <span className="ac-empty-dash">—</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {!batHoursA && !batHoursB && (powerA || powerB) && (
                <div className="ac-row">
                  <div className="ac-row-head">
                    <span className="ac-row-label">
                      <TermTooltip term="TDP">소비 전력 (부하 실측)</TermTooltip>
                    </span>
                  </div>
                  <div className="ac-col-2">
                    <div className="ac-cell">
                      <span className="ac-big-num tabular">
                        {powerA?.rawNumber ? `${Math.round(powerA.rawNumber)} W` : powerA?.value ?? "—"}
                      </span>
                    </div>
                    <div className="ac-cell">
                      {isCompare ? (
                        <span className="ac-big-num tabular">
                          {powerB?.rawNumber ? `${Math.round(powerB.rawNumber)} W` : powerB?.value ?? "—"}
                        </span>
                      ) : (
                        <span className="ac-empty-dash">—</span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Section E: 시세 · 매물 확인 */}
        <section className="ac-section" aria-label="시세 및 매물 확인" data-testid="market-links-section">
          <h2 className="ac-section-title">시세 · 매물 확인</h2>

          <div className="ac-col-2 ac-market-grid">
            <div className="ac-market-col">
              <div className="ac-market-head">
                <span className="ac-market-name">{shortA}</span>
                {activeSkuA && <span className="ac-market-opt tabular">{activeSkuA.label}</span>}
              </div>
              <div className="ac-pill-group">
                {marketsA.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ac-market-pill"
                  >
                    <span>{link.platform}</span>
                    <span className="ac-mp-kind">{MARKET_KIND_LABEL[link.kind] ?? link.kind}</span>
                  </a>
                ))}
              </div>
            </div>

            <div className="ac-market-col">
              {isCompare && profileB ? (
                <>
                  <div className="ac-market-head">
                    <span className="ac-market-name">{shortB}</span>
                    {activeSkuB && <span className="ac-market-opt tabular">{activeSkuB.label}</span>}
                  </div>
                  <div className="ac-pill-group">
                    {marketsB.map((link) => (
                      <a
                        key={link.url}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ac-market-pill"
                      >
                        <span>{link.platform}</span>
                        <span className="ac-mp-kind">{MARKET_KIND_LABEL[link.kind] ?? link.kind}</span>
                      </a>
                    ))}
                  </div>
                </>
              ) : (
                <span className="ac-empty-dash">—</span>
              )}
            </div>
          </div>
        </section>

        {/* ====================================================================
            5. BOTTOM SINGLE TOGGLE: [전체 세부 제원 펼쳐보기 +]
           ==================================================================== */}
        <section className="ac-details-section" data-testid="full-specs-accordion">
          <button
            type="button"
            className="ac-details-toggle"
            aria-expanded={specsOpen}
            onClick={() => setSpecsOpen((v) => !v)}
            data-testid="toggle-full-specs"
          >
            <span>{specsOpen ? "전체 세부 제원 접기" : "전체 세부 제원 펼쳐보기"}</span>
            <span className="ac-toggle-sign" aria-hidden="true">
              {specsOpen ? "−" : "+"}
            </span>
          </button>

          {specsOpen && (
            <div className="ac-details-body" data-testid="full-specs-body">
              {showRegionSwitch && (
                <div className="ac-region-bar" data-testid="region-switch">
                  <span className="ac-region-label">유통 기준</span>
                  <div className="ac-pill-group">
                    <button
                      type="button"
                      className={`ac-pill ${regionSku === "kr_official" ? "is-active" : ""}`}
                      onClick={() => onRegionChange("kr_official")}
                      data-testid="region-kr_official"
                    >
                      국내 정발
                    </button>
                    <button
                      type="button"
                      className={`ac-pill ${regionSku === "cn_import" ? "is-active" : ""}`}
                      onClick={() => onRegionChange("cn_import")}
                      data-testid="region-cn_import"
                    >
                      중국 직구
                    </button>
                  </div>
                </div>
              )}

              {/* Compact 1-Line Factual Notes (Widevine / Power TCO) — Plain Hairline Rows */}
              {(factualNotes.length > 0 || (effectiveResult.mode === "compare" && effectiveResult.powerTcoNote)) && (
                <div className="ac-notes-block">
                  <h3 className="ac-sub-heading">유통 · 전력 참고 사항</h3>
                  <ul className="ac-notes-list">
                    {effectiveResult.mode === "compare" && effectiveResult.powerTcoNote && (
                      <li className="tabular">
                        <strong>월 예상 전기요금 차이</strong>{" "}
                        {effectiveResult.powerTcoNote.monthlyCostDeltaKrw > 0 ? "+" : ""}
                        {effectiveResult.powerTcoNote.monthlyCostDeltaKrw.toLocaleString("ko-KR")}원 —{" "}
                        {effectiveResult.powerTcoNote.text}
                      </li>
                    )}
                    {factualNotes.map(({ owner, cp }, idx) => (
                      <li key={`${cp.title}-${idx}`}>
                        <strong>
                          {owner ? `${owner} · ` : ""}
                          <RichGlossaryText text={cp.title} maxTooltips={1} />
                        </strong>{" "}
                        — <RichGlossaryText text={cp.detail} maxTooltips={2} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Full Raw Benchmarks Table */}
              {(effectiveResult.mode === "compare" ? rawCompareBars.length > 0 : rawSingleBars.length > 0) && (
                <div className="ac-table-block">
                  <h3 className="ac-sub-heading">전체 벤치마크 측정표</h3>
                  <div className="ac-table-scroll">
                    <table className="ac-table tabular">
                      <thead>
                        <tr>
                          <th>항목</th>
                          {effectiveResult.mode === "compare" ? (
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
                        {effectiveResult.mode === "compare"
                          ? rawCompareBars.map((bar) => (
                              <tr key={bar.key}>
                                <td className="ac-td-label">
                                  <RichGlossaryText text={bar.label.replace(/\s*\(APL\s*100%\)/gi, "")} maxTooltips={1} />
                                </td>
                                <td>{bar.displayA}</td>
                                <td className={bar.winner === "B" ? "ac-td-win" : ""}>{bar.displayB}</td>
                                <td className="ac-td-delta">{bar.deltaBadge ?? "—"}</td>
                              </tr>
                            ))
                          : rawSingleBars.map((bar) => (
                              <tr key={bar.key}>
                                <td className="ac-td-label">
                                  <RichGlossaryText text={bar.label.replace(/\s*\(APL\s*100%\)/gi, "")} maxTooltips={1} />
                                </td>
                                <td className="ac-td-win">{bar.displayValue}</td>
                                <td>{DATA_KIND_LABEL[bar.dataKind]}</td>
                              </tr>
                            ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Full Hardware Spec Sheet (Ports, Wireless, Dimensions, etc.) */}
              <div className="ac-table-block">
                <h3 className="ac-sub-heading">전체 세부 제원</h3>
                {effectiveResult.mode === "compare" ? (
                  <div className="ac-table-scroll">
                    <table className="ac-table tabular">
                      <thead>
                        <tr>
                          <th>항목</th>
                          <th>{shortA}</th>
                          <th>{shortB}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {effectiveResult.comparisonRows.map((row) => (
                          <tr key={row.key}>
                            <td className="ac-td-label">
                              <RichGlossaryText text={row.label} maxTooltips={1} />
                            </td>
                            <td className={row.winner === "A" ? "ac-td-win" : ""}>
                              {row.valueA ? <RichGlossaryText text={row.valueA} maxTooltips={1} /> : "—"}
                            </td>
                            <td className={row.winner === "B" ? "ac-td-win" : ""}>
                              {row.valueB ? <RichGlossaryText text={row.valueB} maxTooltips={1} /> : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="ac-spec-groups">
                    {effectiveResult.specGroups.map((group) => (
                      <div key={group.group} className="ac-spec-group">
                        <h4 className="ac-spec-group-title">{group.group}</h4>
                        <dl className="ac-spec-dl">
                          {group.items.map((item) => (
                            <div key={item.key} className="ac-spec-dl-row">
                              <dt>
                                <RichGlossaryText text={item.label} maxTooltips={1} />
                              </dt>
                              <dd className="tabular">
                                {item.value ? <RichGlossaryText text={item.value} maxTooltips={1} /> : "—"}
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
      </div>
    </div>
  );
}
