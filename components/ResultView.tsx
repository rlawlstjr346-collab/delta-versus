"use client";

import { useEffect, useMemo, useState } from "react";
import { detectSiliconEntries } from "@/lib/benchmarks/siliconDb";
import { isChinaDomestic } from "@/lib/category";
import { compareDevices } from "@/lib/compare";
import { makeShortDeviceLabel } from "@/lib/constellation";
import { isVerifiedAppleSiliconProfile } from "@/lib/entityGate";
import { createPinnedMarketDevice, type PinnedMarketDevice } from "@/lib/pinnedDevice";
import {
  buildRefurbishedGuide,
  partitionCompareAccordionSpecs,
  partitionSingleAccordionSpecs,
  type RefurbishedGuide,
} from "@/lib/refurbished";
import { buildMemoryDiagnostic } from "@/lib/specPinning";
import {
  applyUniversalSelectionToProfile,
  buildUniversalMarketLinks,
  buildUniversalVariantConfig,
  formatCompactPriceLine,
  type SkuOption,
  type UniversalCpuOption,
  type UniversalGpuOption,
  type UniversalVariantConfig,
} from "@/lib/variants";
import type {
  AnalyzeResult,
  CategoryKey,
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
  pinnedDevice?: PinnedMarketDevice | null;
  embedMode?: boolean;
  onPinDevice?: (device: PinnedMarketDevice) => void;
  onUnpinDevice?: () => void;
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

const WH_CAPABLE_CATS = new Set<CategoryKey>(["laptop", "umpc", "tablet", "desktop_pc", "mini_pc"]);

function findSpec(profile: DeviceProfile | null, key: string): SpecItem | null {
  if (!profile) return null;
  for (const g of profile.specGroups) {
    for (const item of g.items) {
      if (item.key === key) return item;
    }
  }
  return null;
}

function hasValidNumeric(item: SpecItem | null): boolean {
  return Boolean(item && item.rawNumber !== null && Number.isFinite(item.rawNumber));
}

function hasValidSpec(item: SpecItem | null): boolean {
  if (!item) return false;
  if (item.rawNumber !== null && Number.isFinite(item.rawNumber)) return true;
  return Boolean(item.value && item.value.trim() !== "" && item.value !== "확인 불가");
}

function findFirstValidSpec(profile: DeviceProfile | null, keys: string[]): SpecItem | null {
  for (const k of keys) {
    const found = findSpec(profile, k);
    if (hasValidSpec(found)) return found;
  }
  return null;
}

function pickAlignedMetricKey(
  profileA: DeviceProfile,
  profileB: DeviceProfile | null,
  keys: string[]
): string | null {
  if (profileB) {
    for (const k of keys) {
      if (hasValidNumeric(findSpec(profileA, k)) && hasValidNumeric(findSpec(profileB, k))) {
        return k;
      }
    }
  }
  for (const k of keys) {
    if (hasValidNumeric(findSpec(profileA, k)) || hasValidNumeric(findSpec(profileB, k))) {
      return k;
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
  return `약 ${h}시간`;
}

function formatBatteryCapacity(
  batWh: SpecItem | null,
  batMah: SpecItem | null,
  category: CategoryKey
): string | null {
  if (batWh && batWh.rawNumber !== null && Number.isFinite(batWh.rawNumber)) {
    const v = Number.isInteger(batWh.rawNumber)
      ? String(batWh.rawNumber)
      : batWh.rawNumber.toFixed(1).replace(/\.0$/, "");
    return `${v} Wh`;
  }
  if (batMah && batMah.rawNumber !== null && Number.isFinite(batMah.rawNumber)) {
    const isWhUnit = Boolean(batMah.unit && /^wh$/i.test(batMah.unit));
    const isWhText = Boolean(batMah.value && /\bwh\b/i.test(batMah.value));
    const sub500WhGuard = batMah.rawNumber < 500 && WH_CAPABLE_CATS.has(category);
    if (isWhUnit || isWhText || sub500WhGuard) {
      const v = Number.isInteger(batMah.rawNumber)
        ? String(batMah.rawNumber)
        : batMah.rawNumber.toFixed(1).replace(/\.0$/, "");
      return `${v} Wh`;
    }
    return `${Math.round(batMah.rawNumber).toLocaleString("ko-KR")} mAh`;
  }
  return null;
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

function resolveGpuDisplay(profile: DeviceProfile | null): { title: string; sub: string } | null {
  if (!profile) return null;
  const gpuItem = findSpec(profile, "gpu");
  const chipItem = findSpec(profile, "chipset");
  const vramItem = findSpec(profile, "vram_gb");

  if (gpuItem?.value) {
    const { gpu } = detectSiliconEntries(gpuItem.value);
    const title = gpuItem.value.replace(/\s*\([^)]*\)/g, "").trim();
    const vramPart = vramItem?.rawNumber
      ? `전용 VRAM ${vramItem.rawNumber}GB`
      : gpu?.vramGb
      ? `전용 VRAM ${gpu.vramGb}GB`
      : /내장|igpu|arc\s*(?:내장|graphics|140v)|radeon\s*(?:780m|890m|680m)/i.test(gpuItem.value)
      ? "시스템 메모리 공유 (내장 그래픽)"
      : gpuItem.lifeTip ?? "그래픽 프로세서 탑재";
    return { title, sub: vramPart };
  }

  if (chipItem?.value) {
    const { cpuOrSoc, gpu } = detectSiliconEntries(chipItem.value);
    if (gpu) {
      return {
        title: gpu.name,
        sub: gpu.vramGb ? `전용 VRAM ${gpu.vramGb}GB · ${gpu.arch}` : gpu.arch,
      };
    }
    if (cpuOrSoc) {
      if (cpuOrSoc.kind === "apple_soc" && isVerifiedAppleSiliconProfile(profile)) {
        const gpuCores = cpuOrSoc.cores?.match(/(\d+(?:~\d+)?코어\s*GPU)/i)?.[1];
        return {
          title: `${cpuOrSoc.name} 통합 GPU${gpuCores ? ` (${gpuCores})` : ""}`,
          sub: "통합 메모리 공유 (Unified Memory)",
        };
      }
      if (/arc/i.test(cpuOrSoc.arch)) {
        return {
          title: "Intel Arc 내장 그래픽",
          sub: `${cpuOrSoc.arch} · 시스템 메모리 공유`,
        };
      }
      if (/radeon\s*\d+m/i.test(cpuOrSoc.arch)) {
        const m = cpuOrSoc.arch.match(/Radeon\s*\d+M/i)?.[0] ?? "AMD Radeon 내장 그래픽";
        return {
          title: `AMD ${m} 내장 그래픽`,
          sub: `${cpuOrSoc.arch} · 시스템 메모리 공유`,
        };
      }
      const mobGpu = cpuOrSoc.arch.match(/(Adreno\s*\d+|Mali-[A-Za-z0-9]+|Immortalis-[A-Za-z0-9]+|RDNA\s*[\d.]+)/i)?.[0];
      if (mobGpu) {
        return {
          title: `${mobGpu} 내장 그래픽`,
          sub: `${cpuOrSoc.name} 통합 GPU · 시스템 메모리 공유`,
        };
      }
    }
  }

  return null;
}

function buildConfirmedSpecSummary(
  profile: DeviceProfile,
  activeCpu: UniversalCpuOption | null,
  activeGpu: UniversalGpuOption | null,
  activeSku: SkuOption | null
): string {
  const chipItem = findSpec(profile, "chipset");
  const ramItem = findSpec(profile, "ram_gb");
  const gpuResolved = resolveGpuDisplay(profile);

  const cpuPart = activeCpu
    ? activeCpu.label
    : chipItem?.value
    ? chipItem.value.replace(/\s*\([^)]*\)/g, "").replace(/^Intel\s+Core\s+/i, "").trim().slice(0, 34)
    : null;

  const gpuPart = activeGpu
    ? activeGpu.label
    : gpuResolved
    ? gpuResolved.title
        .replace(/^NVIDIA\s+(?:GeForce\s+)?/i, "")
        .replace(/\s*Generation\s*/gi, " ")
        .replace(/\s*Laptop\s*GPU/gi, "")
        .trim()
        .slice(0, 28)
    : null;

  const ramNum = activeSku?.ramGb ?? ramItem?.rawNumber ?? null;
  const ramStd = profile.device.optionCatalog?.ramStandard;
  const ramPart = ramNum ? `${ramNum}GB${ramStd ? ` ${ramStd}` : " RAM"}` : null;

  const showGpu =
    gpuPart &&
    (!cpuPart || !gpuPart.toLowerCase().includes(cpuPart.toLowerCase()));

  return [cpuPart, showGpu ? gpuPart : null, ramPart].filter(Boolean).join(" · ");
}

interface RefurbishedColumnProps {
  guide: RefurbishedGuide;
  slotTag: "single" | "a" | "b";
  compact?: boolean;
}

function RefurbishedColumn({ guide, slotTag, compact = false }: RefurbishedColumnProps) {
  return (
    <div className={`ac-refurb-block ${compact ? "is-compact" : ""}`} data-testid={`refurb-col-${slotTag}`}>
      {/* 1. Grade Price Bands (S / A / B) + New Price Savings */}
      <div className="ac-refurb-panel">
        <div className="ac-refurb-subhead">
          <span className="ac-row-label">등급별 예상 시세</span>
          <span className="ac-src-text tabular">신품 기준 약 {guide.baseNewManwon.toLocaleString("ko-KR")}만원</span>
        </div>

        <div className="ac-refurb-grades">
          {guide.grades.map((g) => (
            <div key={g.grade} className="ac-refurb-grade-row" data-testid={`refurb-grade-${slotTag}-${g.grade}`}>
              <div className="ac-refurb-grade-meta">
                <span className="ac-grade-tag">{g.grade}</span>
                <span className="ac-grade-sub">{g.subtitle}</span>
              </div>
              <div className="ac-refurb-grade-bar" aria-hidden="true">
                <div className="ac-bar-track">
                  <div
                    className={`ac-bar-fill ${g.grade === "S급" ? "fill-ink" : g.grade === "A급" ? "fill-b" : "fill-a"}`}
                    style={{ transform: `scaleX(${g.barPct / 100})` }}
                  />
                </div>
              </div>
              <div className="ac-refurb-grade-price tabular">
                <strong>{g.priceText}</strong>
                <span className="ac-discount-pill">{g.discountLabel}</span>
              </div>
            </div>
          ))}
        </div>

        {guide.tradeIn && (
          <div className="ac-refurb-tradein tabular" data-testid={`refurb-tradein-${slotTag}`}>
            <div className="ac-tradein-top">
              <span className="ac-tradein-label">{guide.tradeIn.myDeviceName} 처분 시 예상 기변 추가금</span>
              <strong className="ac-tradein-val">{guide.tradeIn.deltaText}</strong>
            </div>
            <div className="ac-sub-line">{guide.tradeIn.detailText}</div>
          </div>
        )}
      </div>

      {/* 2. Domain Inspection Checkpoints (3~4 Factual Rows) */}
      <div className="ac-refurb-panel">
        <div className="ac-refurb-subhead">
          <span className="ac-row-label">리퍼 · 중고 검수 기준</span>
        </div>
        <div className="ac-refurb-checks">
          {guide.checkpoints.map((cp) => (
            <div key={cp.id} className="ac-refurb-check-row">
              <div className="ac-check-top">
                <span className="ac-check-label">{cp.label}</span>
                <span className={`ac-check-val tone-${cp.tone}`}>{cp.value}</span>
              </div>
              <div className="ac-sub-line">{cp.note}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface UniversalOptionColumnProps {
  slotTone: "a" | "b" | "single";
  profile: DeviceProfile;
  config: UniversalVariantConfig;
  selectedCpuId: string | null;
  selectedGpuId: string | null;
  selectedSkuId: string | null;
  isHeadingPrimary?: boolean;
  embedMode?: boolean;
  isPinned?: boolean;
  onTogglePin?: (summaryLine: string) => void;
  onSelectModelTrim: (query: string) => void;
  onSelectCpu: (cpuId: string) => void;
  onSelectGpu: (gpuId: string) => void;
  onSelectSku: (skuId: string) => void;
}

function UniversalOptionColumn({
  slotTone,
  profile,
  config,
  selectedCpuId,
  selectedGpuId,
  selectedSkuId,
  isHeadingPrimary = false,
  embedMode = false,
  isPinned = false,
  onTogglePin,
  onSelectModelTrim,
  onSelectCpu,
  onSelectGpu,
  onSelectSku,
}: UniversalOptionColumnProps) {
  const deviceName = profile.device.name;
  const activeCpu = config.cpuOptions.find((o) => o.id === selectedCpuId) ?? config.cpuOptions[0] ?? null;
  const activeGpu = config.gpuOptions.find((o) => o.id === selectedGpuId) ?? config.gpuOptions[0] ?? null;
  const activeSku = config.skuOptions.find((o) => o.id === selectedSkuId) ?? config.skuOptions[0] ?? null;

  const summaryLine = buildConfirmedSpecSummary(profile, activeCpu, activeGpu, activeSku);
  const pin = profile.device.specPin;
  const pinStillMatches = Boolean(
    pin &&
      (pin.ramGb === undefined || !activeSku?.ramGb || activeSku.ramGb === pin.ramGb) &&
      (pin.storageGb === undefined || !activeSku?.storageGb || activeSku.storageGb === pin.storageGb)
  );
  const pinLabel = pinStillMatches && pin
    ? [
        pin.ramGb ? `${pin.ramGb}GB` : null,
        pin.storageGb ? fmtStorage(pin.storageGb) : null,
        pin.gpuHint ? pin.gpuHint.replace(/NVIDIA\s+|GeForce\s+|Generation\s+|Laptop\s+GPU/gi, "").trim() : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  const hasTrims = config.modelTrims.length > 1;
  const hasCpus = config.cpuOptions.length > 1;
  const hasGpus = config.gpuOptions.length > 1;
  const hasSkus = config.skuOptions.length > 0;

  const priceLine =
    activeSku && !activeSku.priceNew.includes("시세 확인")
      ? `${activeSku.priceNew} · ${activeSku.priceUsed}`
      : formatCompactPriceLine(profile.device.priceBands);

  const HeadingTag = isHeadingPrimary ? "h1" : "h2";

  return (
    <div className="ac-opt-col" data-testid={`variant-bar-${slotTone}`}>
      <div className="ac-device-heading">
        <div className="ac-device-title-row">
          <HeadingTag className="ac-device-title" data-testid={`device-title-${slotTone}`}>
            {deviceName}
          </HeadingTag>
          {pinLabel && (
            <span className="ac-pin-badge tabular" data-testid={`spec-pin-badge-${slotTone}`}>
              {pinLabel} 고정
            </span>
          )}
          {!embedMode && onTogglePin && (
            <button
              type="button"
              className={`ac-pin-toggle ${isPinned ? "is-pinned" : ""}`}
              onClick={() => onTogglePin(summaryLine)}
              aria-pressed={isPinned}
              data-testid={`pin-device-btn-${slotTone}`}
            >
              {isPinned ? "✓ 내 기준 기기 · 해제" : "내 기기로 고정"}
            </button>
          )}
        </div>
        {summaryLine && (
          <p className="ac-device-spec-summary tabular" data-testid={`device-summary-${slotTone}`}>
            {summaryLine}
          </p>
        )}
      </div>

      {hasTrims && (
        <div className="ac-opt-row">
          <span className="ac-opt-kicker">모델</span>
          <div className="ac-pill-group" role="group" aria-label="모델 등급 선택">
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
        </div>
      )}

      {hasCpus && (
        <div className="ac-opt-row">
          <span className="ac-opt-kicker">CPU</span>
          <div className="ac-pill-group" role="group" aria-label="CPU 선택">
            {config.cpuOptions.map((opt) => {
              const isSelected = activeCpu?.id === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`ac-pill tabular ${isSelected ? "is-active" : ""}`}
                  onClick={() => onSelectCpu(opt.id)}
                  data-testid={`cpu-pill-${slotTone}-${opt.id}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {hasGpus && (
        <div className="ac-opt-row">
          <span className="ac-opt-kicker">GPU</span>
          <div className="ac-pill-group" role="group" aria-label="GPU 선택">
            {config.gpuOptions.map((opt) => {
              const isSelected = activeGpu?.id === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`ac-pill tabular ${isSelected ? "is-active" : ""}`}
                  onClick={() => onSelectGpu(opt.id)}
                  data-testid={`gpu-pill-${slotTone}-${opt.id}`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {hasSkus && (
        <div className="ac-opt-row">
          <span className="ac-opt-kicker">{config.isSeeded ? "용량" : "RAM"}</span>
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
        </div>
      )}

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
  pinnedDevice = null,
  embedMode = false,
  onPinDevice,
  onUnpinDevice,
  onRegionChange,
  onSelectSingle,
  onCompareWith,
  onSwapCompare,
}: ResultViewProps) {
  const [specsOpen, setSpecsOpen] = useState(false);

  const isCompare = result.mode === "compare";
  const rawProfileA = isCompare ? result.a : result;
  const rawProfileB = isCompare ? result.b : null;
  const baseNameA = rawProfileA.device.name;
  const baseNameB = rawProfileB ? rawProfileB.device.name : null;

  const [draftA, setDraftA] = useState(baseNameA);
  const [draftB, setDraftB] = useState(baseNameB ?? "");

  useEffect(() => {
    setDraftA(baseNameA);
  }, [baseNameA]);

  useEffect(() => {
    setDraftB(baseNameB ?? "");
  }, [baseNameB]);

  const variantA = useMemo(() => buildUniversalVariantConfig(rawProfileA), [rawProfileA]);
  const variantB = useMemo(
    () => (rawProfileB ? buildUniversalVariantConfig(rawProfileB) : null),
    [rawProfileB]
  );

  const [cpuIdA, setCpuIdA] = useState<string | null>(variantA.defaultCpuId);
  const [gpuIdA, setGpuIdA] = useState<string | null>(variantA.defaultGpuId);
  const [skuIdA, setSkuIdA] = useState<string | null>(variantA.defaultSkuId);

  const [cpuIdB, setCpuIdB] = useState<string | null>(variantB?.defaultCpuId ?? null);
  const [gpuIdB, setGpuIdB] = useState<string | null>(variantB?.defaultGpuId ?? null);
  const [skuIdB, setSkuIdB] = useState<string | null>(variantB?.defaultSkuId ?? null);

  useEffect(() => {
    setCpuIdA(variantA.defaultCpuId);
    setGpuIdA(variantA.defaultGpuId);
    setSkuIdA(variantA.defaultSkuId);
  }, [baseNameA, variantA]);

  useEffect(() => {
    setCpuIdB(variantB?.defaultCpuId ?? null);
    setGpuIdB(variantB?.defaultGpuId ?? null);
    setSkuIdB(variantB?.defaultSkuId ?? null);
  }, [baseNameB, variantB]);

  const activeCpuA = useMemo(
    () => variantA.cpuOptions.find((o) => o.id === cpuIdA) ?? variantA.cpuOptions[0] ?? null,
    [variantA, cpuIdA]
  );
  const activeGpuA = useMemo(
    () => variantA.gpuOptions.find((o) => o.id === gpuIdA) ?? variantA.gpuOptions[0] ?? null,
    [variantA, gpuIdA]
  );
  const activeSkuA = useMemo(
    () => variantA.skuOptions.find((o) => o.id === skuIdA) ?? variantA.skuOptions[0] ?? null,
    [variantA, skuIdA]
  );

  const activeCpuB = useMemo(
    () => variantB?.cpuOptions.find((o) => o.id === cpuIdB) ?? variantB?.cpuOptions[0] ?? null,
    [variantB, cpuIdB]
  );
  const activeGpuB = useMemo(
    () => variantB?.gpuOptions.find((o) => o.id === gpuIdB) ?? variantB?.gpuOptions[0] ?? null,
    [variantB, gpuIdB]
  );
  const activeSkuB = useMemo(
    () => variantB?.skuOptions.find((o) => o.id === skuIdB) ?? variantB?.skuOptions[0] ?? null,
    [variantB, skuIdB]
  );

  // Zero-network client-side recomputation (0ms) on CPU / GPU / RAM option switch
  const effectiveResult = useMemo<AnalyzeResult>(() => {
    const selA = { cpu: activeCpuA, gpu: activeGpuA, sku: activeSkuA };
    const selB = { cpu: activeCpuB, gpu: activeGpuB, sku: activeSkuB };

    if (result.mode === "single") {
      if (result.meta.pipeline[0] === "unresolved") return result;
      if (!selA.cpu && !selA.gpu && !selA.sku) return result;
      const nextProfile = applyUniversalSelectionToProfile(result, selA);
      const nextMarkets = buildUniversalMarketLinks(
        result.marketLinks,
        result.device.name,
        result.device.category,
        regionSku,
        selA,
        nextProfile
      );
      return {
        ...result,
        ...nextProfile,
        marketLinks: nextMarkets,
      };
    }

    const nextA =
      result.meta.pipeline[0] !== "unresolved" && (selA.cpu || selA.gpu || selA.sku)
        ? applyUniversalSelectionToProfile(result.a, selA)
        : result.a;
    const nextB =
      result.meta.pipeline[1] !== "unresolved" && (selB.cpu || selB.gpu || selB.sku)
        ? applyUniversalSelectionToProfile(result.b, selB)
        : result.b;
    const recomputed = compareDevices(nextA, nextB, regionSku);
    return {
      ...result,
      a: nextA,
      b: nextB,
      verdict: recomputed.verdict,
      comparisonRows: recomputed.comparisonRows,
      powerTcoNote: recomputed.powerTcoNote,
      marketLinks: {
        a:
          result.meta.pipeline[0] === "unresolved"
            ? []
            : buildUniversalMarketLinks(
                result.marketLinks.a,
                nextA.device.name,
                nextA.device.category,
                regionSku,
                selA,
                nextA
              ),
        b:
          result.meta.pipeline[1] === "unresolved"
            ? []
            : buildUniversalMarketLinks(
                result.marketLinks.b,
                nextB.device.name,
                nextB.device.category,
                regionSku,
                selB,
                nextB
              ),
      },
    };
  }, [result, activeCpuA, activeGpuA, activeSkuA, activeCpuB, activeGpuB, activeSkuB, regionSku]);

  const profileA = effectiveResult.mode === "compare" ? effectiveResult.a : effectiveResult;
  const profileB = effectiveResult.mode === "compare" ? effectiveResult.b : null;

  const isUnresolvedA =
    effectiveResult.meta.pipeline[0] === "unresolved" ||
    Boolean(profileA.resolution && profileA.resolution.status !== "verified_released");
  const isUnresolvedB = Boolean(
    profileB &&
      (effectiveResult.meta.pipeline[1] === "unresolved" ||
        (profileB.resolution && profileB.resolution.status !== "verified_released"))
  );
  const hasAnyUnresolved = isUnresolvedA || isUnresolvedB;

  const shortA = makeShortDeviceLabel(profileA.device.name);
  const shortB = profileB ? makeShortDeviceLabel(profileB.device.name) : null;

  // 1. Core Benchmark Rows (100% aligned with 3D Cube 3 axes)
  const benchmarkRows = useMemo<BenchmarkRowSpec[]>(() => {
    const rows: BenchmarkRowSpec[] = [];
    const cat = profileA.device.category;

    const singleKey = pickAlignedMetricKey(profileA, profileB, [
      "geekbench6_single",
      "cinebench_r23_single",
    ]);
    if (singleKey) {
      const isCb = singleKey === "cinebench_r23_single";
      rows.push({
        id: "single",
        label: isCb ? "싱글코어 (Cinebench R23)" : "싱글코어 (Geekbench 6)",
        tooltipTerm: isCb ? "Cinebench" : "Geekbench",
        itemA: findSpec(profileA, singleKey),
        itemB: findSpec(profileB, singleKey),
        unitLabel: "pts",
      });
    }

    const multiCandidates =
      cat === "phone" || cat === "tablet"
        ? ["geekbench6_multi", "cinebench_r23_multi", "cinebench_2024_multi"]
        : ["cinebench_r23_multi", "geekbench6_multi", "cinebench_2024_multi"];
    const multiKey = pickAlignedMetricKey(profileA, profileB, multiCandidates);
    if (multiKey) {
      const label =
        multiKey === "cinebench_r23_multi"
          ? "멀티코어 (Cinebench R23)"
          : multiKey === "cinebench_2024_multi"
          ? "멀티코어 (Cinebench 2024)"
          : "멀티코어 (Geekbench 6)";
      rows.push({
        id: "multi",
        label,
        tooltipTerm: multiKey.startsWith("cinebench") ? "Cinebench" : "Geekbench",
        itemA: findSpec(profileA, multiKey),
        itemB: findSpec(profileB, multiKey),
        unitLabel: "pts",
      });
    }

    const gpuCandidates =
      cat === "phone" || cat === "tablet"
        ? ["geekbench6_gpu", "threemark_wle", "threemark_timespy"]
        : ["threemark_timespy", "geekbench6_gpu", "threemark_wle"];
    const gpuKey = pickAlignedMetricKey(profileA, profileB, gpuCandidates);
    if (gpuKey) {
      const label =
        gpuKey === "threemark_timespy"
          ? "그래픽 (3DMark Time Spy)"
          : gpuKey === "threemark_wle"
          ? "그래픽 (3DMark Wild Life)"
          : "그래픽 (Geekbench GPU)";
      rows.push({
        id: "graphics",
        label,
        tooltipTerm: gpuKey.startsWith("threemark") ? "3DMark" : "Geekbench",
        itemA: findSpec(profileA, gpuKey),
        itemB: findSpec(profileB, gpuKey),
        unitLabel: "pts",
      });
    }

    return rows;
  }, [profileA, profileB]);

  // 2. Chip & Memory specs
  const chipA = findSpec(profileA, "chipset");
  const chipB = findSpec(profileB, "chipset");
  const gpuDispA = useMemo(() => resolveGpuDisplay(profileA), [profileA]);
  const gpuDispB = useMemo(() => resolveGpuDisplay(profileB), [profileB]);
  const ramA = findFirstValidSpec(profileA, ["ram_gb", "vram_gb"]);
  const ramB = findFirstValidSpec(profileB, ["ram_gb", "vram_gb"]);
  const bwA = findSpec(profileA, "mem_bandwidth_gbs");
  const bwB = findSpec(profileB, "mem_bandwidth_gbs");
  const storageA = findSpec(profileA, "storage_gb");
  const storageB = findSpec(profileB, "storage_gb");

  const effectiveRamGbA =
    ramA?.key === "ram_gb" ? ramA.rawNumber : activeSkuA?.ramGb ?? profileA.device.specPin?.ramGb ?? null;
  const effectiveRamGbB =
    ramB?.key === "ram_gb" ? ramB.rawNumber : activeSkuB?.ramGb ?? profileB?.device.specPin?.ramGb ?? null;

  const memDiagA = useMemo(
    () => buildMemoryDiagnostic(profileA, effectiveRamGbA, gpuDispA?.title ?? null),
    [profileA, effectiveRamGbA, gpuDispA]
  );
  const memDiagB = useMemo(
    () => (profileB ? buildMemoryDiagnostic(profileB, effectiveRamGbB, gpuDispB?.title ?? null) : null),
    [profileB, effectiveRamGbB, gpuDispB]
  );

  // 3. Display specs
  const dispSizeA = findSpec(profileA, "display_size");
  const dispSizeB = findSpec(profileB, "display_size");
  const hzA = findSpec(profileA, "refresh_hz");
  const hzB = findSpec(profileB, "refresh_hz");
  const nitsA = findSpec(profileA, "brightness_nits");
  const nitsB = findSpec(profileB, "brightness_nits");
  const pwmA = findSpec(profileA, "display_pwm_hz");
  const pwmB = findSpec(profileB, "display_pwm_hz");
  const hasDisplaySection = Boolean(
    hasValidSpec(dispSizeA) || hasValidSpec(dispSizeB) || hasValidSpec(hzA) || hasValidSpec(hzB) || hasValidSpec(nitsA) || hasValidSpec(nitsB)
  );

  // 4. Battery / Portability / Power specs
  const batHoursA = findSpec(profileA, "battery_hours");
  const batHoursB = findSpec(profileB, "battery_hours");
  const batWhA = findSpec(profileA, "battery_wh");
  const batWhB = findSpec(profileB, "battery_wh");
  const batMahA = findSpec(profileA, "battery_mah");
  const batMahB = findSpec(profileB, "battery_mah");
  const batCapA = formatBatteryCapacity(batWhA, batMahA, profileA.device.category);
  const batCapB = profileB ? formatBatteryCapacity(batWhB, batMahB, profileB.device.category) : null;
  const chargeA = findSpec(profileA, "charging_w");
  const chargeB = findSpec(profileB, "charging_w");
  const weightA = findSpec(profileA, "weight_g");
  const weightB = findSpec(profileB, "weight_g");
  const powerA = findSpec(profileA, "power_load_w");
  const powerB = findSpec(profileB, "power_load_w");
  const hasBatteryRow = Boolean(hasValidSpec(batHoursA) || hasValidSpec(batHoursB) || batCapA || batCapB);
  const hasMobilitySection = Boolean(
    hasBatteryRow || hasValidSpec(weightA) || hasValidSpec(weightB) || hasValidSpec(powerA) || hasValidSpec(powerB)
  );

  // 5. Refurbished & Used Market Guide (live-recomputed on CPU/GPU/RAM switch + zero-error pinned trade-in delta)
  const refurbA = useMemo(() => buildRefurbishedGuide(profileA, pinnedDevice), [profileA, pinnedDevice]);
  const refurbB = useMemo(
    () => (profileB ? buildRefurbishedGuide(profileB, pinnedDevice) : null),
    [profileB, pinnedDevice]
  );

  const isPinnedA = Boolean(
    pinnedDevice && pinnedDevice.name.toLowerCase() === profileA.device.name.toLowerCase()
  );
  const isPinnedB = Boolean(
    pinnedDevice && profileB && pinnedDevice.name.toLowerCase() === profileB.device.name.toLowerCase()
  );

  function handleTogglePin(targetProfile: DeviceProfile, targetRefurb: RefurbishedGuide, currentlyPinned: boolean, summaryLine: string) {
    if (currentlyPinned) {
      onUnpinDevice?.();
      return;
    }
    const pinned = createPinnedMarketDevice(targetProfile, targetRefurb, summaryLine);
    onPinDevice?.(pinned);
  }

  // 6. Strictly Disjoint Accordion Tables (ZERO duplicate spec keys between Table 1 and Table 2)
  const singlePartition = useMemo(
    () => (effectiveResult.mode === "single" ? partitionSingleAccordionSpecs(effectiveResult) : null),
    [effectiveResult]
  );
  const comparePartition = useMemo(
    () =>
      effectiveResult.mode === "compare"
        ? partitionCompareAccordionSpecs(effectiveResult.a, effectiveResult.b, effectiveResult.comparisonRows)
        : null,
    [effectiveResult]
  );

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

  const activeMarketBadgeA = [
    activeSkuA?.label,
    activeGpuA && !activeGpuA.isIntegrated ? activeGpuA.label : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const activeMarketBadgeB = [
    activeSkuB?.label,
    activeGpuB && !activeGpuB.isIntegrated ? activeGpuB.label : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={`ac-result-root ${embedMode ? "is-embed" : ""}`}
      data-testid={isCompare ? "compare-result" : "single-result"}
    >
      {/* ====================================================================
          1. TOP IN-FLOW DEVICE SELECTOR BAR (Hidden in /embed PDP widget mode)
         ==================================================================== */}
      {!embedMode && (
        <div className="ac-selector-bar" data-testid="sticky-compare-header">
          <div className={`site-wrap ac-selector-inner ${isCompare ? "is-compare" : ""}`}>
            <div className="ac-selector-slot">
              <DeviceSearchInput
                variant="sticky"
                dotTone="a"
                value={draftA}
                onChange={setDraftA}
                onSelectOption={(opt) => handleCommitA(opt.name)}
                onSubmitEnter={() => handleCommitA(draftA)}
                placeholder="기준 기기 검색 (예: ThinkPad P16v Gen 2 16GB)"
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

            <div className="ac-selector-slot">
              <DeviceSearchInput
                variant="sticky"
                dotTone={isCompare ? "b" : "none"}
                value={draftB}
                onChange={setDraftB}
                onSelectOption={(opt) => handleCommitB(opt.name)}
                onSubmitEnter={() => handleCommitB(draftB)}
                placeholder="+ 비교 기기 추가 (예: 맥북프로 M4 16GB)"
                label="비교할 기기"
                testId="sticky-input-b"
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Single-Sheet Container */}
      <div className="site-wrap ac-sheet-wrap">
        {hasAnyUnresolved ? (
          <section className="ac-unresolved-section" aria-label="정식 출시 기기 미확인 안내" data-testid="unresolved-notice">
            {([
              isUnresolvedA ? { slot: "A" as const, profile: profileA } : null,
              isUnresolvedB && profileB ? { slot: "B" as const, profile: profileB } : null,
            ].filter(Boolean) as Array<{ slot: "A" | "B"; profile: DeviceProfile }>).map(({ slot, profile }) => {
              const resInfo = profile.resolution;
              const rawLabel = resInfo?.rawQuery || profile.device.name;
              const isContradictory = resInfo?.status === "nonexistent_or_contradictory";
              const reasonText =
                resInfo?.reason ||
                "아직 출시되지 않은 세대이거나 모델명 오타일 수 있습니다.";
              const allSuggestions = resInfo?.suggestions ?? [];
              const primarySuggestions = allSuggestions.filter((s) => s.kind !== "homonym_other_brand");
              const homonymSuggestions = allSuggestions.filter((s) => s.kind === "homonym_other_brand");

              const handlePickSuggestion = (targetName: string) => {
                if (isCompare && profileB) {
                  if (slot === "A") onCompareWith(targetName, profileB.device.name);
                  else onCompareWith(profileA.device.name, targetName);
                } else {
                  onSelectSingle(targetName);
                }
              };

              return (
                <div key={slot} className="ac-unresolved-block" data-testid={`unresolved-block-${slot.toLowerCase()}`}>
                  <span className="ac-unresolved-kicker">
                    {isContradictory ? "브랜드 · 칩셋 조합 미확인" : "정식 출시 기기 미확인"}
                  </span>
                  <h1 className="ac-unresolved-title" data-testid="unresolved-heading">
                    &lsquo;{rawLabel}&rsquo;에 해당하는 정식 출시 기기를 찾을 수 없습니다.
                  </h1>
                  <p className="ac-unresolved-reason" data-testid="unresolved-reason">
                    {reasonText}
                  </p>
                  <p className="ac-unresolved-sub">
                    아직 출시되지 않은 세대이거나 모델명 오타·비호환 칩셋 조합일 수 있습니다. 확인되지 않은 추정 수치나 타사 기기 스펙은 표시하지 않습니다.
                  </p>

                  {primarySuggestions.length > 0 && (
                    <div className="ac-unresolved-group" data-testid="unresolved-primary-suggestions">
                      <h2 className="ac-unresolved-group-title">현재 비교 가능한 정식 출시 모델 바로가기</h2>
                      <div className="ac-pill-group">
                        {primarySuggestions.map((item) => (
                          <button
                            key={item.name}
                            type="button"
                            className="ac-pill ac-unresolved-pill"
                            onClick={() => handlePickSuggestion(item.name)}
                            data-testid="unresolved-suggestion-pill"
                          >
                            {item.label ?? item.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {homonymSuggestions.length > 0 && (
                    <div className="ac-unresolved-group" data-testid="unresolved-homonym-suggestions">
                      <h2 className="ac-unresolved-group-title">동명 타사 기기를 찾으셨나요?</h2>
                      <div className="ac-pill-group">
                        {homonymSuggestions.map((item) => (
                          <button
                            key={item.name}
                            type="button"
                            className="ac-pill ac-unresolved-pill-muted"
                            onClick={() => handlePickSuggestion(item.name)}
                            data-testid="unresolved-homonym-pill"
                            title={item.reason}
                          >
                            {item.label ?? item.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        ) : (
        <>
        {/* ====================================================================
            2. FORMAL DEVICE TITLE + CONFIRMED SPEC SUMMARY + UNIVERSAL SKU PILLS
           ==================================================================== */}
        <section className="ac-options-strip" aria-label="기기 요약 및 세부 옵션">
          <div className={isCompare ? "ac-col-2" : embedMode ? "ac-single-col" : "ac-single-top-grid"}>
            <UniversalOptionColumn
              slotTone={isCompare ? "a" : "single"}
              profile={profileA}
              config={variantA}
              selectedCpuId={cpuIdA}
              selectedGpuId={gpuIdA}
              selectedSkuId={skuIdA}
              isHeadingPrimary
              embedMode={embedMode}
              isPinned={isPinnedA}
              onTogglePin={
                onPinDevice
                  ? (summary) => handleTogglePin(profileA, refurbA, isPinnedA, summary)
                  : undefined
              }
              onSelectModelTrim={(q) => {
                if (profileB) onCompareWith(q, profileB.device.name);
                else onSelectSingle(q);
              }}
              onSelectCpu={setCpuIdA}
              onSelectGpu={setGpuIdA}
              onSelectSku={setSkuIdA}
            />

            {isCompare && profileB && variantB && refurbB ? (
              <UniversalOptionColumn
                slotTone="b"
                profile={profileB}
                config={variantB}
                selectedCpuId={cpuIdB}
                selectedGpuId={gpuIdB}
                selectedSkuId={skuIdB}
                embedMode={embedMode}
                isPinned={isPinnedB}
                onTogglePin={
                  onPinDevice
                    ? (summary) => handleTogglePin(profileB, refurbB, isPinnedB, summary)
                    : undefined
                }
                onSelectModelTrim={(q) => onCompareWith(profileA.device.name, q)}
                onSelectCpu={setCpuIdB}
                onSelectGpu={setGpuIdB}
                onSelectSku={setSkuIdB}
              />
            ) : !embedMode && effectiveResult.mode === "single" && effectiveResult.suggestedRivals.length > 0 ? (
              <div className="ac-opt-col ac-single-rival-col" data-testid="single-quick-compare">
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
              </div>
            ) : null}
          </div>
        </section>

        {/* ====================================================================
            3. FULL-WIDTH WHITE 3D MULTI-BENCHMARK STAGE (Viewport-Gated rAF)
           ==================================================================== */}
        <WhiteBenchmarkCube
          result={effectiveResult}
          effectiveProfileA={profileA}
          effectiveProfileB={profileB}
          onCompareWithPeer={(peerName) => onCompareWith(profileA.device.name, peerName)}
          onSelectPeerSingle={onSelectSingle}
        />

        {/* ====================================================================
            4. CORE METRICS SHEET (Full-Width Dense in Single | 2-Col in Compare)
           ==================================================================== */}

        {/* Section A: 벤치마크 점수 */}
        {benchmarkRows.length > 0 && (
          <section className="ac-section" aria-label="벤치마크 점수" data-testid="sheet-benchmarks">
            <h2 className="ac-section-title">벤치마크 점수</h2>

            {isCompare ? (
              <div className="ac-rows">
                {benchmarkRows.map((row) => {
                  const rawA = row.itemA?.rawNumber ?? null;
                  const rawB = row.itemB?.rawNumber ?? null;
                  const maxVal = Math.max(rawA ?? 0, rawB ?? 0, 1);
                  const pctA = rawA ? Math.max(0.06, rawA / maxVal) : 0;
                  const pctB = rawB ? Math.max(0.06, rawB / maxVal) : 0;
                  const ratio = formatRatioBadge(rawA, rawB, true);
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
                            <a href={srcUrl} target="_blank" rel="noopener noreferrer" className="ac-src-link">
                              {srcName} ↗
                            </a>
                          ) : (
                            <span className="ac-src-text">{srcName}</span>
                          ))}
                      </div>

                      <div className="ac-col-2">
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
                              <div className="ac-bar-fill fill-a" style={{ transform: `scaleX(${pctA})` }} />
                            </div>
                          )}
                        </div>

                        <div className="ac-cell">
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
                              <div className="ac-bar-fill fill-b" style={{ transform: `scaleX(${pctB})` }} />
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Single Mode: Full-Width 3-Column Dense Hairline Grid (ZERO blank right half) */
              <div className="ac-single-grid-3" data-testid="single-bench-grid">
                {benchmarkRows.map((row) => {
                  const srcUrl = row.itemA?.sourceUrl ?? null;
                  const srcName = row.itemA?.sourceName ?? null;
                  return (
                    <div key={row.id} className="ac-single-metric-cell" data-testid={`bench-row-${row.id}`}>
                      <div className="ac-row-head">
                        <span className="ac-row-label">
                          <TermTooltip term={row.tooltipTerm}>{row.label}</TermTooltip>
                        </span>
                      </div>
                      <div className="ac-big-num tabular">{fmtScore(row.itemA)}</div>
                      {row.itemA?.rawNumber !== null && (
                        <div className="ac-bar-track" aria-hidden="true">
                          <div className="ac-bar-fill fill-ink" style={{ transform: "scaleX(1)" }} />
                        </div>
                      )}
                      {srcName &&
                        (srcUrl ? (
                          <a href={srcUrl} target="_blank" rel="noopener noreferrer" className="ac-src-link">
                            {srcName} ↗
                          </a>
                        ) : (
                          <span className="ac-src-text">{srcName}</span>
                        ))}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Section B: 칩 · 메모리 (Guaranteed 3 Rows: CPU / GPU / RAM + Expandability) */}
        {(chipA || chipB || gpuDispA || gpuDispB || ramA || ramB || effectiveRamGbA || effectiveRamGbB) && (
          <section className="ac-section" aria-label="칩 · 메모리" data-testid="sheet-silicon">
            <h2 className="ac-section-title">칩 · 메모리</h2>

            <div className="ac-rows">
              {/* Row 1: 프로세서 · 코어 구성 */}
              <div className="ac-row" data-testid="silicon-row-cpu">
                <div className="ac-row-head">
                  <span className="ac-row-label">프로세서 · 코어 구성</span>
                </div>
                <div className={isCompare ? "ac-col-2" : "ac-single-col"}>
                  <div className="ac-cell">
                    <div className="ac-val-strong">
                      {chipA?.value ? <RichGlossaryText text={chipA.value} maxTooltips={2} /> : "—"}
                    </div>
                    {chipA?.lifeTip && <div className="ac-sub-line">{chipA.lifeTip}</div>}
                  </div>
                  {isCompare && (
                    <div className="ac-cell">
                      <div className="ac-val-strong">
                        {chipB?.value ? <RichGlossaryText text={chipB.value} maxTooltips={2} /> : "—"}
                      </div>
                      {chipB?.lifeTip && <div className="ac-sub-line">{chipB.lifeTip}</div>}
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2: 그래픽 (GPU · VRAM) */}
              <div className="ac-row" data-testid="silicon-row-gpu">
                <div className="ac-row-head">
                  <span className="ac-row-label">
                    그래픽 (GPU · <TermTooltip term="VRAM">VRAM</TermTooltip>)
                  </span>
                </div>
                <div className={isCompare ? "ac-col-2" : "ac-single-col"}>
                  <div className="ac-cell">
                    <div className="ac-val-strong">{gpuDispA ? gpuDispA.title : "—"}</div>
                    {gpuDispA?.sub && <div className="ac-sub-line tabular">{gpuDispA.sub}</div>}
                  </div>
                  {isCompare && (
                    <div className="ac-cell">
                      <div className="ac-val-strong">{gpuDispB ? gpuDispB.title : "—"}</div>
                      {gpuDispB?.sub && <div className="ac-sub-line tabular">{gpuDispB.sub}</div>}
                    </div>
                  )}
                </div>
              </div>

              {/* Row 3: 메모리 (RAM) · 확장성 */}
              <div className="ac-row" data-testid="silicon-row-ram">
                <div className="ac-row-head">
                  <span className="ac-row-label">
                    {ramA?.key === "vram_gb" && !effectiveRamGbA
                      ? "그래픽 메모리 (VRAM) · 대역폭"
                      : "메모리 (RAM) · 확장성"}
                  </span>
                </div>
                <div className={isCompare ? "ac-col-2" : "ac-single-col"}>
                  <div className="ac-cell">
                    <div className="ac-big-num tabular" data-testid="ram-callout-a">
                      {effectiveRamGbA
                        ? `${effectiveRamGbA} GB`
                        : ramA?.rawNumber
                        ? `${ramA.rawNumber} GB`
                        : ramA?.value ?? "—"}
                    </div>
                    <div className="ac-sub-line tabular" data-testid="ram-diag-a">
                      {effectiveRamGbA
                        ? [
                            memDiagA.fullLine,
                            bwA?.rawNumber ? `대역폭 ${bwA.rawNumber} GB/s` : null,
                            storageA?.rawNumber ? `저장장치 ${fmtStorage(storageA.rawNumber)}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")
                        : [
                            bwA?.rawNumber ? `대역폭 ${bwA.rawNumber} GB/s` : null,
                            storageA?.rawNumber ? `저장장치 ${fmtStorage(storageA.rawNumber)}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "공식 제원 기준"}
                    </div>
                  </div>
                  {isCompare && (
                    <div className="ac-cell">
                      <div className="ac-big-num tabular" data-testid="ram-callout-b">
                        {effectiveRamGbB
                          ? `${effectiveRamGbB} GB`
                          : ramB?.rawNumber
                          ? `${ramB.rawNumber} GB`
                          : ramB?.value ?? "—"}
                      </div>
                      <div className="ac-sub-line tabular" data-testid="ram-diag-b">
                        {effectiveRamGbB && memDiagB
                          ? [
                              memDiagB.fullLine,
                              bwB?.rawNumber ? `대역폭 ${bwB.rawNumber} GB/s` : null,
                              storageB?.rawNumber ? `저장장치 ${fmtStorage(storageB.rawNumber)}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ")
                          : [
                              bwB?.rawNumber ? `대역폭 ${bwB.rawNumber} GB/s` : null,
                              storageB?.rawNumber ? `저장장치 ${fmtStorage(storageB.rawNumber)}` : null,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "공식 제원 기준"}
                      </div>
                    </div>
                  )}
                </div>
              </div>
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
                <div className={isCompare ? "ac-col-2" : "ac-single-col"}>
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

                  {isCompare && (
                    <div className="ac-cell">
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
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Section D: 배터리 · 휴대성 (or 소비 전력 for Desktop Parts) */}
        {hasMobilitySection && (
          <section className="ac-section" aria-label="배터리 및 휴대성" data-testid="sheet-mobility">
            <h2 className="ac-section-title">
              {hasBatteryRow || hasValidSpec(weightA) || hasValidSpec(weightB) ? "배터리 · 휴대성" : "전력 · 효율"}
            </h2>

            {isCompare ? (
              <div className="ac-rows">
                {hasBatteryRow && (
                  <div className="ac-row" data-testid="mobility-row-battery">
                    <div className="ac-row-head">
                      <span className="ac-row-label">배터리 용량 · 충전</span>
                    </div>
                    <div className="ac-col-2">
                      <div className="ac-cell">
                        <div className="ac-stat-line">
                          <span className="ac-big-num tabular" data-testid="battery-main-a">
                            {hasValidSpec(batHoursA) ? fmtHours(batHoursA) : batCapA ?? "—"}
                          </span>
                          {batHoursA?.rawNumber &&
                            batHoursB?.rawNumber &&
                            batHoursA.rawNumber - batHoursB.rawNumber >= 0.5 && (
                              <span className="ac-ratio-badge is-win-a tabular">
                                +{(batHoursA.rawNumber - batHoursB.rawNumber).toFixed(1).replace(/\.0$/, "")}시간
                              </span>
                            )}
                        </div>
                        <div className="ac-sub-line tabular" data-testid="battery-sub-a">
                          {[
                            hasValidSpec(batHoursA) ? batCapA : null,
                            chargeA?.rawNumber ? `최대 ${chargeA.rawNumber}W 충전` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || (hasValidSpec(batHoursA) ? "실사용 측정 기준" : "제조사 표기 배터리 용량")}
                        </div>
                      </div>

                      <div className="ac-cell">
                        <div className="ac-stat-line">
                          <span className="ac-big-num tabular" data-testid="battery-main-b">
                            {hasValidSpec(batHoursB) ? fmtHours(batHoursB) : batCapB ?? "—"}
                          </span>
                          {batHoursA?.rawNumber &&
                            batHoursB?.rawNumber &&
                            batHoursB.rawNumber - batHoursA.rawNumber >= 0.5 && (
                              <span className="ac-ratio-badge is-win-b tabular">
                                +{(batHoursB.rawNumber - batHoursA.rawNumber).toFixed(1).replace(/\.0$/, "")}시간
                              </span>
                            )}
                        </div>
                        <div className="ac-sub-line tabular" data-testid="battery-sub-b">
                          {[
                            hasValidSpec(batHoursB) ? batCapB : null,
                            chargeB?.rawNumber ? `최대 ${chargeB.rawNumber}W 충전` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || (hasValidSpec(batHoursB) ? "실사용 측정 기준" : "제조사 표기 배터리 용량")}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {(hasValidSpec(weightA) || hasValidSpec(weightB)) && (
                  <div className="ac-row">
                    <div className="ac-row-head">
                      <span className="ac-row-label">무게</span>
                    </div>
                    <div className="ac-col-2">
                      <div className="ac-cell">
                        <div className="ac-stat-line">
                          <span className="ac-big-num tabular">{fmtWeight(weightA)}</span>
                          {weightA?.rawNumber &&
                            weightB?.rawNumber &&
                            weightB.rawNumber - weightA.rawNumber >= 15 && (
                              <span className="ac-ratio-badge is-win-a tabular">
                                {Math.round(weightB.rawNumber - weightA.rawNumber)}g 가벼움
                              </span>
                            )}
                        </div>
                      </div>
                      <div className="ac-cell">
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
                      </div>
                    </div>
                  </div>
                )}

                {!hasBatteryRow && (hasValidSpec(powerA) || hasValidSpec(powerB)) && (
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
                        <span className="ac-big-num tabular">
                          {powerB?.rawNumber ? `${Math.round(powerB.rawNumber)} W` : powerB?.value ?? "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Single Mode: Balanced 2-Column Metric Row (Battery + Weight side-by-side, ZERO blank dashes) */
              <div className="ac-single-grid-2">
                {hasBatteryRow && (
                  <div className="ac-single-metric-cell" data-testid="mobility-row-battery">
                    <div className="ac-row-head">
                      <span className="ac-row-label">배터리 용량 · 충전</span>
                    </div>
                    <div className="ac-big-num tabular" data-testid="battery-main-a">
                      {hasValidSpec(batHoursA) ? fmtHours(batHoursA) : batCapA ?? "—"}
                    </div>
                    <div className="ac-sub-line tabular" data-testid="battery-sub-a">
                      {[
                        hasValidSpec(batHoursA) ? batCapA : null,
                        chargeA?.rawNumber ? `최대 ${chargeA.rawNumber}W 충전` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ") || (hasValidSpec(batHoursA) ? "실사용 측정 기준" : "제조사 표기 배터리 용량")}
                    </div>
                  </div>
                )}

                {hasValidSpec(weightA) && (
                  <div className="ac-single-metric-cell">
                    <div className="ac-row-head">
                      <span className="ac-row-label">무게</span>
                    </div>
                    <div className="ac-big-num tabular">{fmtWeight(weightA)}</div>
                    <div className="ac-sub-line">본체 기준 무게</div>
                  </div>
                )}

                {!hasBatteryRow && hasValidSpec(powerA) && (
                  <div className="ac-single-metric-cell">
                    <div className="ac-row-head">
                      <span className="ac-row-label">
                        <TermTooltip term="TDP">소비 전력 (부하 실측)</TermTooltip>
                      </span>
                    </div>
                    <div className="ac-big-num tabular">
                      {powerA?.rawNumber ? `${Math.round(powerA.rawNumber)} W` : powerA?.value ?? "—"}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* Section E: 리퍼 · 중고 구매 기준 (Live-Recalculated Grade Prices, Checkpoints, Trade-in Delta) */}
        <section className="ac-section" aria-label="리퍼 및 중고 구매 기준" data-testid="sheet-refurbished">
          <h2 className="ac-section-title">리퍼 · 중고 구매 기준</h2>

          {isCompare && refurbB ? (
            <div className="ac-col-2 ac-refurb-compare">
              <RefurbishedColumn guide={refurbA} slotTag="a" compact />
              <RefurbishedColumn guide={refurbB} slotTag="b" compact />
            </div>
          ) : (
            <RefurbishedColumn guide={refurbA} slotTag="single" />
          )}
        </section>

        {/* Section F: 시세 · 매물 확인 (Hidden in /embed PDP widget mode) */}
        {!embedMode && (
          <section className="ac-section" aria-label="시세 및 매물 확인" data-testid="market-links-section">
            <h2 className="ac-section-title">시세 · 매물 확인</h2>

            <div className={isCompare ? "ac-col-2 ac-market-grid" : "ac-single-col ac-market-grid"}>
              <div className="ac-market-col">
                <div className="ac-market-head">
                  <span className="ac-market-name">{shortA}</span>
                  {activeMarketBadgeA && <span className="ac-market-opt tabular">{activeMarketBadgeA}</span>}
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

              {isCompare && profileB && (
                <div className="ac-market-col">
                  <div className="ac-market-head">
                    <span className="ac-market-name">{shortB}</span>
                    {activeMarketBadgeB && <span className="ac-market-opt tabular">{activeMarketBadgeB}</span>}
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
                </div>
              )}
            </div>
          </section>
        )}

        {/* ====================================================================
            5. BOTTOM SINGLE TOGGLE: [전체 세부 제원 펼쳐보기 +] (ZERO DUPLICATION)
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
              {showRegionSwitch && !embedMode && (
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

              {/* Table 1: 전체 벤치마크 원시 측정표 (Pure Compute/Graphics Benchmarks ONLY) */}
              {(effectiveResult.mode === "compare"
                ? (comparePartition?.benchmarkRows.length ?? 0) > 0
                : (singlePartition?.benchmarkRows.length ?? 0) > 0) && (
                <div className="ac-table-block" data-testid="accordion-benchmarks-table">
                  <h3 className="ac-sub-heading">전체 벤치마크 원시 측정표</h3>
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
                        {effectiveResult.mode === "compare" && comparePartition
                          ? comparePartition.benchmarkRows.map((bar) => (
                              <tr key={bar.key} data-spec-key={bar.key}>
                                <td className="ac-td-label">
                                  <RichGlossaryText text={bar.label.replace(/\s*\(APL\s*100%\)/gi, "")} maxTooltips={1} />
                                </td>
                                <td>{bar.displayA}</td>
                                <td className={bar.winner === "B" ? "ac-td-win" : ""}>{bar.displayB}</td>
                                <td className="ac-td-delta">{bar.deltaBadge ?? "—"}</td>
                              </tr>
                            ))
                          : singlePartition?.benchmarkRows.map((bar) => (
                              <tr key={bar.key} data-spec-key={bar.key}>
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

              {/* Table 2: 물리 확장 · 연결 세부 제원표 (Strictly Disjoint — ZERO Benchmark Overlap) */}
              <div className="ac-table-block" data-testid="accordion-hardware-table">
                <h3 className="ac-sub-heading">물리 확장 · 연결 세부 제원표</h3>
                {effectiveResult.mode === "compare" && comparePartition ? (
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
                        {comparePartition.hardwareRows.map((row) => (
                          <tr key={row.key} data-spec-key={row.key}>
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
                    {singlePartition?.hardwareGroups.map((group) => (
                      <div key={group.group} className="ac-spec-group">
                        <h4 className="ac-spec-group-title">{group.group}</h4>
                        <dl className="ac-spec-dl">
                          {group.items.map((item) => (
                            <div key={item.key} className="ac-spec-dl-row" data-spec-key={item.key}>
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
        </>
        )}
      </div>
    </div>
  );
}
