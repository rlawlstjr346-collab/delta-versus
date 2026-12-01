"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildCatalogSuggestions,
  buildDanawaSearchUrl,
  buildInspectionPoints,
  buildKreamSearchUrl,
  getCatalogDeviceBySlug,
  getCategoryBenchmarkCeilings,
  getSuggestedCompareRivals,
  inspectQueryIdentity,
  matchCatalogDevice,
  searchCatalogAutocomplete,
} from "@/lib/catalog";
import {
  compareNumericMetric,
  extractBandwidthGbps,
  extractChargingWatts,
  type NumericDiffResult,
} from "@/lib/diff";
import type { DeviceSpec, DeviceTrim, ResolveResult } from "@/lib/types";
import { SpecStage3D } from "./SpecStage3D";

interface RefurbWorkbenchProps {
  initialEmbed?: boolean;
}

const DEFAULT_EMBED_A = getCatalogDeviceBySlug("macbook-pro-14-m4")!;

const HOME_SOLO_PILLS: Array<{ label: string; q: string }> = [
  { label: "MacBook Pro 14 M4", q: "Apple MacBook Pro 14 (M4, 2024)" },
  { label: "Galaxy S25 Ultra", q: "Samsung Galaxy S25 Ultra" },
  { label: "ThinkPad P16v Gen 2", q: "Lenovo ThinkPad P16v Gen 2" },
  { label: "GeForce RTX 5080", q: "NVIDIA GeForce RTX 5080" },
];

const HOME_COMPARE_LINKS: Array<{ label: string; a: string; b: string }> = [
  {
    label: "MacBook Pro M2 Pro vs M4",
    a: "Apple MacBook Pro 14 (M2 Pro, 2023)",
    b: "Apple MacBook Pro 14 (M4, 2024)",
  },
  {
    label: "MacBook Air M1 vs M4",
    a: "Apple MacBook Air 13 (M1, 2020)",
    b: "Apple MacBook Air 13 (M4, 2025)",
  },
  {
    label: "iPhone 13 Pro vs 16 Pro",
    a: "Apple iPhone 13 Pro",
    b: "Apple iPhone 16 Pro",
  },
];

function fmtNum(n: number): string {
  return Math.round(n).toLocaleString("ko-KR");
}

function fmtWeight(g: number): string {
  return g >= 1000 ? `${(g / 1000).toFixed(2).replace(/\.?0+$/, "")} kg` : `${Math.round(g)} g`;
}

function fmtStorage(gb: number | null): string {
  if (!gb) return "";
  return gb >= 1024 ? `${(gb / 1024).toFixed(1).replace(/\.0$/, "")}TB` : `${gb}GB`;
}

function fmtRamExpand(device: DeviceSpec, trim: DeviceTrim): { main: string; sub: string } {
  const { slotType, standard, maxRamGb } = device.ramSpec;
  const storageSuffix = trim.storageGb ? ` · SSD ${fmtStorage(trim.storageGb)}` : "";
  if (slotType === "sodimm_2slot") {
    return {
      main: `${trim.ramGb}GB ${standard}${storageSuffix}`,
      sub: `SODIMM 2슬롯 — 최대 ${maxRamGb}GB 자가 증설 가능`,
    };
  }
  if (slotType === "sodimm_1slot") {
    return {
      main: `${trim.ramGb}GB ${standard}${storageSuffix}`,
      sub: `SODIMM 1슬롯 — 최대 ${maxRamGb}GB 자가 증설 가능`,
    };
  }
  if (slotType === "vram_dedicated") {
    return {
      main: `${trim.ramGb}GB 전용 VRAM`,
      sub: `${standard} · 보드 고정`,
    };
  }
  if (slotType === "soldered_unified") {
    return {
      main: `${trim.ramGb}GB ${standard}${storageSuffix}`,
      sub: "온보드 통합 메모리 — 출고 후 증설 불가",
    };
  }
  return {
    main: `${trim.ramGb}GB ${standard}${storageSuffix}`,
    sub: "온보드 고정 메모리 — 출고 후 증설 불가",
  };
}

function fmtBatteryHeadline(device: DeviceSpec, trim: DeviceTrim): { value: string; sub: string; label: string } {
  if (device.category === "gpu") {
    return {
      label: "전용 VRAM 용량",
      value: `${trim.ramGb} GB`,
      sub: `${device.ramSpec.standard} 그래픽 메모리`,
    };
  }
  const b = device.battery;
  if (!b.capacityWhOrMah) {
    return {
      label: "전원 및 충전",
      value: "AC 전원",
      sub: b.chargingSpec,
    };
  }
  const unit = b.unit === "mAh" ? "mAh" : b.unit === "W" ? "W" : "Wh";
  const numStr = b.unit === "mAh" ? fmtNum(b.capacityWhOrMah) : String(b.capacityWhOrMah);
  return {
    label: "배터리 정격 용량",
    value: `${numStr} ${unit}`,
    sub: b.chargingSpec,
  };
}

function fmtWeightOrTdpHeadline(device: DeviceSpec): { value: string; sub: string; label: string } {
  if (device.category === "gpu") {
    const w = device.battery.capacityWhOrMah;
    return {
      label: "정격 소비전력 (TDP)",
      value: w ? `${w} W` : "—",
      sub: device.battery.chargingSpec,
    };
  }
  return {
    label: "무게",
    value: fmtWeight(device.weightGrams),
    sub: device.category === "phone" || device.category === "tablet" ? "본체 실측 무게" : "본체 기준 무게",
  };
}

function fmtBrightnessOrGpuHeadline(
  device: DeviceSpec,
  trim: DeviceTrim
): { value: string; sub: string; label: string } {
  if (device.category === "gpu") {
    return {
      label: "그래픽 (3DMark Time Spy)",
      value: fmtNum(trim.benchmarks.gpu3dMarkOrMetal),
      sub: "3DMark Time Spy Graphics 기준",
    };
  }
  const d = device.display;
  if (!d.sizeInch || !d.panelType) {
    return {
      label: "디스플레이 출력",
      value: "외장 출력",
      sub: "본체 내장 화면 없음 · 외장 모니터 연결",
    };
  }
  const subParts = [
    `${d.sizeInch.toFixed(1)}형 ${d.panelType}`,
    d.refreshHz ? `${d.refreshHz}Hz` : null,
  ].filter(Boolean);
  return {
    label: "최대 화면 밝기",
    value: d.brightnessNits ? `${fmtNum(d.brightnessNits)} nits` : `${d.sizeInch.toFixed(1)}형`,
    sub: subParts.join(" · "),
  };
}

function fmtMultiMetricCaption(device: DeviceSpec, trim: DeviceTrim): string {
  if (device.category === "gpu") return "Geekbench 6 OpenCL 연산";
  return trim.benchmarks.multiMetricKind === "cb_r23_multi"
    ? "Cinebench R23 멀티코어"
    : "Geekbench 6 멀티코어";
}

function fmtGpuMetricCaption(trim: DeviceTrim): string {
  return trim.benchmarks.gpuMetricKind === "metal"
    ? "Geekbench 6 Metal 그래픽"
    : "3DMark Time Spy 그래픽";
}

function calibratedGpuForCategory(trim: DeviceTrim, category: DeviceSpec["category"]): number {
  if ((category === "mac" || category === "laptop") && trim.benchmarks.gpuMetricKind === "metal") {
    return Math.round(trim.benchmarks.gpu3dMarkOrMetal / 4.8);
  }
  return trim.benchmarks.gpu3dMarkOrMetal;
}

function fmtPanelGamutLine(device: DeviceSpec): string {
  const d = device.display;
  if (!d.panelType) return "외장 디스플레이 규격에 따름";
  const parts = [d.panelType, d.refreshHz ? `${d.refreshHz}Hz` : null];
  if (d.panelType === "Mini-LED") {
    parts.push("P3 광색역 · 10억 색상");
  } else if (d.panelType === "OLED") {
    parts.push("DCI-P3 100% 광색역");
  } else if (device.brand === "Apple") {
    parts.push("P3 광색역 · True Tone");
  } else if (/p14s|p16v|x1-carbon|gram|zenbook|zephyrus/i.test(device.slug)) {
    parts.push("sRGB 100% (상위 옵션 DCI-P3)");
  } else {
    parts.push("sRGB 표준 색역 (패널 옵션별 상이)");
  }
  return parts.filter(Boolean).join(" · ");
}

function fmtPortsSummary(device: DeviceSpec): string {
  if (device.portsSummary) return device.portsSummary;
  const slug = device.slug;
  if (device.category === "gpu") {
    return /rtx-50/i.test(slug)
      ? "PCIe 5.0 ×16 · DisplayPort 2.1b × 3 · HDMI 2.1b"
      : "PCIe 4.0 ×16 · DisplayPort 1.4a × 3 · HDMI 2.1a";
  }
  if (device.category === "phone") {
    if (/iphone-1[234]/i.test(slug)) return "Lightning 단자 · MagSafe 무선 충전 · 5G";
    if (/iphone-1[56]-pro/i.test(slug)) return "USB-C (USB 3 최대 10Gb/s) · MagSafe · Wi-Fi 6E/7";
    if (/iphone-1[56]/i.test(slug)) return "USB-C (USB 2) · MagSafe · 5G";
    return "USB-C (USB 3.2 Gen 1) · DeX 출력 · 5G / Wi-Fi 6E~7";
  }
  if (device.category === "tablet") {
    if (/ipad-pro/i.test(slug)) return "Thunderbolt / USB 4 · 스마트 커넥터 · Wi-Fi 6E";
    if (/ipad/i.test(slug)) return "USB-C (최대 10Gb/s) · 자석 펜슬 부착";
    return "USB-C (DisplayPort 출력) · microSD 슬롯 · POGO 핀";
  }
  if (device.category === "umpc") {
    if (/ally-x|legion-go|claw/i.test(slug)) return "USB4 / Thunderbolt 4 × 2 · microSD · 3.5mm 오디오";
    return "USB-C (DP Alt Mode) · microSD 슬롯 · 3.5mm 오디오";
  }
  return "Thunderbolt 4 / USB4 × 2 · USB-A · HDMI 2.1 · 3.5mm 오디오";
}

function barToneClass(side: "a" | "b", diff: NumericDiffResult | null): string {
  if (!diff) return "is-winner";
  if (diff.isTie) return "is-tie";
  const won = side === "a" ? diff.aBetter : diff.bBetter;
  return won ? "is-winner" : "is-loser";
}

function renderDeltaBadge(side: "a" | "b", diff: NumericDiffResult | null) {
  if (!diff) return null;
  if (diff.isTie) {
    return <span className="ac-tie-badge">{diff.tieLabel}</span>;
  }
  const won = side === "a" ? diff.aBetter : diff.bBetter;
  if (!won || !diff.winnerBadge) return null;
  return (
    <span className="ac-win-delta tabular" data-testid={`delta-win-${side}`}>
      {diff.winnerBadge}
    </span>
  );
}

interface AutocompleteInputProps {
  value: string;
  placeholder: string;
  ariaLabel: string;
  testId: string;
  autoFocus?: boolean;
  variant?: "hero" | "compact";
  onChange: (val: string) => void;
  onSelect: (query: string) => void;
  onSubmitEnter?: (query: string) => void;
}

function DeviceAutocompleteInput({
  value,
  placeholder,
  ariaLabel,
  testId,
  autoFocus = false,
  variant = "compact",
  onChange,
  onSelect,
  onSubmitEnter,
}: AutocompleteInputProps) {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const options = useMemo(() => searchCatalogAutocomplete(value, 7), [value]);

  useEffect(() => {
    setActiveIdx(0);
  }, [value]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  return (
    <div ref={wrapRef} className={`ac-field ${variant === "hero" ? "is-hero" : "is-compact"}`}>
      <input
        type="text"
        className="ac-field-input"
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        data-testid={testId}
        autoFocus={autoFocus}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActiveIdx((idx) => Math.min(options.length - 1, idx + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIdx((idx) => Math.max(0, idx - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            setOpen(false);
            const trimmed = value.trim();
            if (!trimmed) {
              if (onSubmitEnter) onSubmitEnter("");
              return;
            }
            const exactCat = matchCatalogDevice(trimmed);
            const targetQuery =
              exactCat || options.length === 0 || inspectQueryIdentity(trimmed).contradictory
                ? trimmed
                : options[activeIdx]?.canonicalName ?? trimmed;
            if (onSubmitEnter) onSubmitEnter(targetQuery);
            else onSelect(targetQuery);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {value && (
        <button
          type="button"
          className="ac-field-clear"
          aria-label="입력 지우기"
          onClick={() => {
            onChange("");
            setOpen(false);
          }}
        >
          ×
        </button>
      )}
      {open && options.length > 0 && (
        <ul className="ac-dropdown" role="listbox">
          {options.map((opt, idx) => (
            <li key={opt.slug} role="option" aria-selected={idx === activeIdx}>
              <button
                type="button"
                className={`ac-dropdown-item ${idx === activeIdx ? "is-focused" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setOpen(false);
                  onSelect(opt.canonicalName);
                }}
              >
                <span className="ac-dd-name">{opt.canonicalName}</span>
                <span className="ac-dd-meta tabular">
                  {opt.releaseYear} · {opt.trims[0]?.cpu.replace(/\s*\([^)]*\)/g, "")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function RefurbWorkbench({ initialEmbed = false }: RefurbWorkbenchProps) {
  const [embedMode, setEmbedMode] = useState(initialEmbed);
  const [viewMode, setViewMode] = useState<"home" | "sheet">(initialEmbed ? "sheet" : "home");

  // Home single search input
  const [homeQuery, setHomeQuery] = useState("");

  // Sheet search / compare add states
  const [showComparePicker, setShowComparePicker] = useState(false);
  const [compareAddInput, setCompareAddInput] = useState("");
  const [editingSlot, setEditingSlot] = useState<"A" | "B" | null>(null);
  const [slotInput, setSlotInput] = useState("");
  const [showTopSearch, setShowTopSearch] = useState(false);
  const [topSearchInput, setTopSearchInput] = useState("");

  // Resolved states (Solo by default when only `?q=` is given — ZERO forced auto-pairing!)
  const [stateA, setStateA] = useState<ResolveResult | null>(
    initialEmbed
      ? { status: "found", source: "catalog", device: DEFAULT_EMBED_A, pinnedTrimId: DEFAULT_EMBED_A.trims[0].id }
      : null
  );
  const [stateB, setStateB] = useState<ResolveResult | null>(null);
  const [trimIdA, setTrimIdA] = useState<string>(initialEmbed ? DEFAULT_EMBED_A.trims[0].id : "");
  const [trimIdB, setTrimIdB] = useState<string>("");
  const [loading, setLoading] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);

  // Embed iframe dynamic height sync (`DELTA_EMBED_HEIGHT`)
  useEffect(() => {
    if (!embedMode || typeof window === "undefined") return;
    const el = shellRef.current ?? document.body;
    const postHeight = () => {
      const h = Math.ceil(el.scrollHeight || document.documentElement.scrollHeight);
      if (h > 0 && window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "DELTA_EMBED_HEIGHT", height: h }, "*");
      }
    };
    postHeight();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(postHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [embedMode, stateA, stateB, trimIdA, trimIdB, loading]);

  const syncUrl = useCallback((qA: string, qB: string, replace = false) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.delete("q");
    url.searchParams.delete("a");
    url.searchParams.delete("b");
    if (qA && qB) {
      url.searchParams.set("a", qA);
      url.searchParams.set("b", qB);
    } else if (qA) {
      url.searchParams.set("q", qA);
    }
    if (replace) window.history.replaceState({}, "", url.toString());
    else window.history.pushState({}, "", url.toString());
  }, []);

  const goHome = useCallback(() => {
    setViewMode("home");
    setStateA(null);
    setStateB(null);
    setTrimIdA("");
    setTrimIdB("");
    setShowComparePicker(false);
    setShowTopSearch(false);
    setEditingSlot(null);
    syncUrl("", "", false);
  }, [syncUrl]);

  const resolveSingle = useCallback(async (rawQuery: string): Promise<ResolveResult> => {
    const clean = rawQuery.trim();
    const guard = inspectQueryIdentity(clean);
    if (guard.contradictory) {
      return {
        status: "not_found",
        query: clean,
        reason: guard.reason ?? "입력한 기기의 정식 출시 정보를 찾을 수 없습니다.",
        suggestions: buildCatalogSuggestions(clean),
      };
    }

    const localHit = matchCatalogDevice(clean);
    if (localHit) {
      return {
        status: "found",
        source: "catalog",
        device: localHit.device,
        pinnedTrimId: localHit.pinnedTrimId,
      };
    }

    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: clean }),
    });
    if (!res.ok) {
      return {
        status: "not_found",
        query: clean,
        reason: "기기 정보를 조회하지 못했습니다. 아래 정식 모델로 조회해 보세요.",
        suggestions: buildCatalogSuggestions(clean),
      };
    }
    const json = (await res.json()) as { a?: ResolveResult };
    return (
      json.a ?? {
        status: "not_found",
        query: clean,
        reason: "정식 출시 기기를 확인하지 못했습니다.",
        suggestions: buildCatalogSuggestions(clean),
      }
    );
  }, []);

  const runLookup = useCallback(
    async (rawA: string, rawB: string, opts: { skipPush?: boolean } = {}) => {
      const qA = rawA.trim();
      const qB = rawB.trim();
      if (!qA && !qB) return;

      const finalA = qA || qB;
      const finalB = qA ? qB : "";

      setViewMode("sheet");
      setShowComparePicker(false);
      setShowTopSearch(false);
      setEditingSlot(null);
      setCompareAddInput("");
      if (!opts.skipPush) syncUrl(finalA, finalB, false);

      // 0ms instant catalog hit — NEVER auto-pairs a second device when `finalB` is empty!
      const hitA = matchCatalogDevice(finalA);
      const hitB = finalB ? matchCatalogDevice(finalB) : null;
      if (hitA && (!finalB || hitB)) {
        setStateA({ status: "found", source: "catalog", device: hitA.device, pinnedTrimId: hitA.pinnedTrimId });
        setTrimIdA(hitA.pinnedTrimId);

        if (hitB) {
          setStateB({ status: "found", source: "catalog", device: hitB.device, pinnedTrimId: hitB.pinnedTrimId });
          setTrimIdB(hitB.pinnedTrimId);
        } else {
          setStateB(null);
          setTrimIdB("");
        }
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const [resA, resB] = await Promise.all([
          resolveSingle(finalA),
          finalB ? resolveSingle(finalB) : Promise.resolve(null),
        ]);
        setStateA(resA);
        if (resA.status === "found") {
          setTrimIdA(resA.pinnedTrimId);
        }
        setStateB(resB);
        if (resB && resB.status === "found") {
          setTrimIdB(resB.pinnedTrimId);
        } else if (!resB) {
          setTrimIdB("");
        }
      } finally {
        setLoading(false);
      }
    },
    [resolveSingle, syncUrl]
  );

  // Read URL params (`?q=`, `?a=&b=`, `?embed=1`) on mount & popstate
  useEffect(() => {
    const readUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const isEmbed = initialEmbed || params.get("embed") === "1" || params.get("embed") === "true";
      if (isEmbed) setEmbedMode(true);

      const a = (params.get("a") ?? "").trim();
      const b = (params.get("b") ?? "").trim();
      const q = (params.get("q") ?? "").trim();

      if (a && b) {
        void runLookup(a, b, { skipPush: true });
      } else if (q || a) {
        void runLookup(q || a, "", { skipPush: true });
      } else if (isEmbed) {
        setViewMode("sheet");
      } else {
        setViewMode("home");
      }
    };
    readUrl();
    window.addEventListener("popstate", readUrl);
    return () => window.removeEventListener("popstate", readUrl);
  }, [initialEmbed, runLookup]);

  const deviceA = stateA && stateA.status === "found" ? stateA.device : null;
  const deviceB = stateB && stateB.status === "found" ? stateB.device : null;
  const trimA = useMemo(
    () => (deviceA ? deviceA.trims.find((t) => t.id === trimIdA) ?? deviceA.trims[0] : null),
    [deviceA, trimIdA]
  );
  const trimB = useMemo(
    () => (deviceB ? deviceB.trims.find((t) => t.id === trimIdB) ?? deviceB.trims[0] : null),
    [deviceB, trimIdB]
  );

  const isCompare = Boolean(deviceA && deviceB && trimA && trimB);
  const hasNotFound =
    (stateA !== null && stateA.status === "not_found") ||
    (stateB !== null && stateB.status === "not_found");

  const inspectionA = useMemo(() => (deviceA && trimA ? buildInspectionPoints(deviceA, trimA) : []), [deviceA, trimA]);
  const inspectionB = useMemo(() => (deviceB && trimB ? buildInspectionPoints(deviceB, trimB) : []), [deviceB, trimB]);
  const rivalSuggestions = useMemo(
    () => (deviceA ? getSuggestedCompareRivals(deviceA, 4) : []),
    [deviceA]
  );

  // Category benchmark ceilings for proportional gauge bars
  const benchCeilings = useMemo(() => {
    if (!deviceA || !trimA) return { single: 1, multi: 1, gpu: 1 };
    const catCeil = getCategoryBenchmarkCeilings(deviceA.category);
    const sA = trimA.benchmarks.gb6Single;
    const sB = trimB?.benchmarks.gb6Single ?? 0;
    const mA = trimA.benchmarks.cbR23MultiOrGb6Multi;
    const mB = trimB?.benchmarks.cbR23MultiOrGb6Multi ?? 0;
    const gA = calibratedGpuForCategory(trimA, deviceA.category);
    const gB = deviceB && trimB ? calibratedGpuForCategory(trimB, deviceB.category) : 0;
    return {
      single: Math.max(catCeil.single, sA, sB, 1),
      multi: Math.max(catCeil.multi, mA, mB, 1),
      gpu: Math.max(catCeil.gpuCalibrated, gA, gB, 1),
    };
  }, [deviceA, deviceB, trimA, trimB]);

  // Comprehensive Quantitative Diffs (Strict Winner-Only Blue Law via lib/diff.ts)
  const diffs = useMemo(() => {
    if (!isCompare || !deviceA || !deviceB || !trimA || !trimB) return null;

    const single = compareNumericMetric(trimA.benchmarks.gb6Single, trimB.benchmarks.gb6Single, {
      higherIsBetter: true,
    });

    const multiSameKind = trimA.benchmarks.multiMetricKind === trimB.benchmarks.multiMetricKind;
    const multi = multiSameKind
      ? compareNumericMetric(trimA.benchmarks.cbR23MultiOrGb6Multi, trimB.benchmarks.cbR23MultiOrGb6Multi, {
          higherIsBetter: true,
        })
      : null;

    const gpuSameKind = trimA.benchmarks.gpuMetricKind === trimB.benchmarks.gpuMetricKind;
    const gpu = gpuSameKind
      ? compareNumericMetric(trimA.benchmarks.gpu3dMarkOrMetal, trimB.benchmarks.gpu3dMarkOrMetal, {
          higherIsBetter: true,
        })
      : compareNumericMetric(
          calibratedGpuForCategory(trimA, deviceA.category),
          calibratedGpuForCategory(trimB, deviceB.category),
          { higherIsBetter: true }
        );

    const brightness =
      deviceA.category === "gpu" && deviceB.category === "gpu"
        ? gpu
        : compareNumericMetric(deviceA.display.brightnessNits, deviceB.display.brightnessNits, {
            higherIsBetter: true,
            unit: "nits",
            spaceBeforeUnit: true,
          });

    // Weight & GPU TDP: LOWER IS BETTER (reverse winner!)
    const weightOrTdp =
      deviceA.category === "gpu" && deviceB.category === "gpu"
        ? compareNumericMetric(deviceA.battery.capacityWhOrMah, deviceB.battery.capacityWhOrMah, {
            higherIsBetter: false,
            unit: "W",
            suffix: "저전력",
          })
        : compareNumericMetric(deviceA.weightGrams, deviceB.weightGrams, {
            higherIsBetter: false,
            unit: "g",
            suffix: "가벼움",
          });

    // Battery capacity (Wh/mAh) or GPU VRAM (GB): HIGHER IS BETTER
    const batteryOrVram =
      deviceA.category === "gpu" && deviceB.category === "gpu"
        ? compareNumericMetric(trimA.ramGb, trimB.ramGb, {
            higherIsBetter: true,
            unit: "GB",
            suffix: "용량",
            useMultiplierOnExactMultiple: true,
          })
        : deviceA.battery.unit === deviceB.battery.unit
        ? compareNumericMetric(deviceA.battery.capacityWhOrMah, deviceB.battery.capacityWhOrMah, {
            higherIsBetter: true,
            unit: deviceA.battery.unit,
            spaceBeforeUnit: true,
          })
        : null;

    const ram = compareNumericMetric(trimA.ramGb, trimB.ramGb, {
      higherIsBetter: true,
      unit: "GB",
      suffix: "용량",
      useMultiplierOnExactMultiple: true,
    });

    const storage = compareNumericMetric(trimA.storageGb, trimB.storageGb, {
      higherIsBetter: true,
      unit: "GB",
      suffix: "용량",
      useMultiplierOnExactMultiple: true,
    });

    const bandwidth = compareNumericMetric(
      extractBandwidthGbps(deviceA.ramSpec.standard),
      extractBandwidthGbps(deviceB.ramSpec.standard),
      { higherIsBetter: true, unit: "GB/s" }
    );

    const screenSize = compareNumericMetric(deviceA.display.sizeInch, deviceB.display.sizeInch, {
      higherIsBetter: true,
      unit: "형",
      tolerance: 0.05,
    });

    const refreshHz = compareNumericMetric(deviceA.display.refreshHz, deviceB.display.refreshHz, {
      higherIsBetter: true,
      unit: "Hz",
      suffix: "주사율",
      useMultiplierOnExactMultiple: true,
    });

    const chargingW = compareNumericMetric(
      extractChargingWatts(deviceA.battery.chargingSpec),
      extractChargingWatts(deviceB.battery.chargingSpec),
      { higherIsBetter: true, unit: "W" }
    );

    return {
      single,
      multi,
      gpu,
      brightness,
      weightOrTdp,
      batteryOrVram,
      ram,
      storage,
      bandwidth,
      screenSize,
      refreshHz,
      chargingW,
    };
  }, [isCompare, deviceA, deviceB, trimA, trimB]);

  const allSources = useMemo(() => {
    const set = new Set<string>();
    deviceA?.sources.forEach((s) => set.add(s));
    deviceB?.sources.forEach((s) => set.add(s));
    return Array.from(set).join(" · ");
  }, [deviceA, deviceB]);

  // ============================================================================
  // VIEW 1: GENERAL TECH SINGLE-SEARCH HOME LAUNCHER (`/`)
  // ============================================================================
  if (viewMode === "home" && !embedMode) {
    return (
      <div ref={shellRef} className="ac-home-shell" data-testid="ac-home-screen">
        <div className="ac-home-wrap">
          <div className="ac-home-wordmark" data-testid="ac-wordmark">
            DELTA<span className="ac-wordmark-dot">.</span>
          </div>

          <h1 className="ac-home-title" data-testid="ac-home-title">
            테크 기기 성능, 실측 데이터로 정확히 읽다.
          </h1>
          <p className="ac-home-sub">
            모델명 하나로 공인 벤치마크 · 3D 체급 포지션 · 세부 하드웨어 제원을 한눈에 확인하고 원하는 기기와 1:1로 대조하세요.
          </p>

          <form
            className="ac-home-single-form"
            onSubmit={(e) => {
              e.preventDefault();
              void runLookup(homeQuery, "");
            }}
          >
            <div className="ac-home-single-bar">
              <DeviceAutocompleteInput
                value={homeQuery}
                placeholder="기기 모델명 검색 (예: MacBook Pro 14 M4, RTX 5080, ThinkPad T14, 아이폰 16 Pro)"
                ariaLabel="테크 기기 모델명 검색"
                testId="home-search-input"
                variant="hero"
                onChange={setHomeQuery}
                onSelect={(val) => {
                  setHomeQuery(val);
                  void runLookup(val, "");
                }}
                onSubmitEnter={(val) => {
                  const target = val || homeQuery;
                  setHomeQuery(target);
                  void runLookup(target, "");
                }}
              />
              <button type="submit" className="ac-home-submit is-hero" data-testid="home-submit-btn">
                스펙 보기
              </button>
            </div>
          </form>

          {/* Row 1: 4 Popular Solo Spec Pills */}
          <div className="ac-home-pills" aria-label="인기 기기 단독 스펙 바로가기">
            {HOME_SOLO_PILLS.map((item) => (
              <button
                key={item.label}
                type="button"
                className="ac-solo-pill"
                onClick={() => void runLookup(item.q, "")}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Row 2: Representative 1:1 Compare Text Links */}
          <nav className="ac-home-compare-links" aria-label="대표 1:1 비교 바로보기">
            <span className="ac-home-compare-kicker">대표 1:1 비교 바로보기:</span>
            {HOME_COMPARE_LINKS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="ac-text-link"
                onClick={() => void runLookup(p.a, p.b)}
              >
                {p.label} <span aria-hidden="true">›</span>
              </button>
            ))}
          </nav>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW 2: 980px DETAIL SPEC VIEW (SOLO `?q=` OR 1:1 COMPARE `?a=&b=`)
  // ============================================================================
  const ramA = deviceA && trimA ? fmtRamExpand(deviceA, trimA) : null;
  const ramB = deviceB && trimB ? fmtRamExpand(deviceB, trimB) : null;
  const brightA = deviceA && trimA ? fmtBrightnessOrGpuHeadline(deviceA, trimA) : null;
  const brightB = deviceB && trimB ? fmtBrightnessOrGpuHeadline(deviceB, trimB) : null;
  const weightA = deviceA ? fmtWeightOrTdpHeadline(deviceA) : null;
  const weightB = deviceB ? fmtWeightOrTdpHeadline(deviceB) : null;
  const batA = deviceA && trimA ? fmtBatteryHeadline(deviceA, trimA) : null;
  const batB = deviceB && trimB ? fmtBatteryHeadline(deviceB, trimB) : null;

  return (
    <div
      ref={shellRef}
      className={`ac-sheet-shell ${embedMode ? "is-embed" : ""}`}
      data-embed={embedMode ? "true" : "false"}
      data-mode={isCompare ? "compare" : "solo"}
      data-testid="ac-compare-sheet"
    >
      {/* 1. THIN TOP NAVIGATION (44px, hidden in /embed) */}
      {!embedMode && (
        <header className="ac-topnav" data-testid="ac-topnav">
          <div className="ac-container ac-topnav-inner">
            <button type="button" className="ac-wordmark-btn" onClick={goHome} data-testid="ac-logo-home">
              DELTA<span className="ac-wordmark-dot">.</span>
            </button>
            <button
              type="button"
              className="ac-topnav-action"
              onClick={() => {
                setShowTopSearch((prev) => !prev);
                setTopSearchInput("");
              }}
              data-testid="ac-reselect-toggle"
            >
              {showTopSearch ? "닫기" : "다른 기기 검색"}
            </button>
          </div>
          {loading && <div className="ac-loading-line" role="progressbar" aria-label="기기 정보 조회 중" />}
        </header>
      )}

      {/* Optional Top Quick Search Drawer */}
      {!embedMode && showTopSearch && (
        <div className="ac-reselect-drawer">
          <form
            className="ac-container ac-top-search-form"
            onSubmit={(e) => {
              e.preventDefault();
              void runLookup(topSearchInput, "");
            }}
          >
            <DeviceAutocompleteInput
              value={topSearchInput}
              placeholder="새 기기 모델명 입력 (단독 상세 스펙으로 이동)..."
              ariaLabel="새 기기 검색"
              testId="top-search-input"
              autoFocus
              onChange={setTopSearchInput}
              onSelect={(val) => void runLookup(val, "")}
              onSubmitEnter={(val) => {
                if (val) void runLookup(val, "");
              }}
            />
            <button type="submit" className="ac-home-submit is-compact">
              스펙 보기
            </button>
          </form>
        </div>
      )}

      {/* 2. MAIN 980px VERTICAL SHEET */}
      <main className="ac-main">
        <div className="ac-container">
          {hasNotFound ? (
            <section className="ac-notfound" data-testid="not-found-panel">
              {([
                stateA && stateA.status === "not_found" ? { slot: "A" as const, data: stateA } : null,
                stateB && stateB.status === "not_found" ? { slot: "B" as const, data: stateB } : null,
              ].filter(Boolean) as Array<{ slot: "A" | "B"; data: Extract<ResolveResult, { status: "not_found" }> }>).map(
                ({ slot, data }) => (
                  <div key={slot} className="ac-notfound-block">
                    <p className="ac-eyebrow">정식 출시 모델 미확인</p>
                    <h1 className="ac-notfound-title">
                      &lsquo;{data.query}&rsquo;의 정식 출시 정보를 찾을 수 없습니다.
                    </h1>
                    <p className="ac-notfound-reason">{data.reason}</p>
                    <div className="ac-notfound-links">
                      {data.suggestions.map((s) => (
                        <button
                          key={s.slug}
                          type="button"
                          className="ac-text-link"
                          data-testid="not-found-suggestion"
                          onClick={() => {
                            if (slot === "A") void runLookup(s.canonicalName, deviceB ? deviceB.canonicalName : "");
                            else void runLookup(deviceA ? deviceA.canonicalName : "", s.canonicalName);
                          }}
                        >
                          {s.canonicalName} <span aria-hidden="true">›</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )
              )}
            </section>
          ) : (
            deviceA &&
            trimA && (
              <>
                {/* ============================================================
                    A. DEVICE HEADER (SOLO FULL-WIDTH OR 2-COL COMPARE)
                   ============================================================ */}
                {!isCompare ? (
                  <div className="ac-solo-header" data-testid="ac-solo-header">
                    <div className="ac-solo-header-main">
                      <div className="ac-solo-title-col">
                        <div className="ac-head-meta">
                          <span className="ac-head-tag">
                            {deviceA.brand} · {deviceA.releaseYear}년 출시
                          </span>
                        </div>
                        <h1 className="ac-device-title is-solo" data-testid="device-title-primary">
                          {deviceA.canonicalName}
                        </h1>
                        <div className="ac-select-wrap">
                          <select
                            className="ac-select tabular"
                            aria-label={`${deviceA.canonicalName} 사양 선택`}
                            value={trimA.id}
                            onChange={(e) => setTrimIdA(e.target.value)}
                            data-testid="select-trim-a"
                          >
                            {deviceA.trims.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                          <svg className="ac-select-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                            <path d="M2.5 4.25L6 7.75L9.5 4.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </div>
                      </div>

                      <div className="ac-solo-actions">
                        <button
                          type="button"
                          className={`ac-add-compare-btn ${showComparePicker ? "is-open" : ""}`}
                          onClick={() => setShowComparePicker((prev) => !prev)}
                          data-testid="add-compare-btn"
                        >
                          {showComparePicker ? "닫기" : "+ 비교 기기 추가"}
                        </button>
                      </div>
                    </div>

                    {showComparePicker && (
                      <div className="ac-compare-picker" data-testid="compare-picker-panel">
                        <div className="ac-picker-input-row">
                          <DeviceAutocompleteInput
                            value={compareAddInput}
                            placeholder="비교할 기기 모델명 검색 (예: MacBook Pro M2 Pro, Galaxy S25 Ultra)..."
                            ariaLabel="비교 기기 추가 검색"
                            testId="compare-picker-input"
                            autoFocus
                            onChange={setCompareAddInput}
                            onSelect={(q) => void runLookup(deviceA.canonicalName, q)}
                            onSubmitEnter={(q) => {
                              if (q) void runLookup(deviceA.canonicalName, q);
                            }}
                          />
                        </div>
                        <div className="ac-picker-rivals">
                          <span className="ac-picker-label">추천 비교 기기</span>
                          <div className="ac-picker-chips">
                            {rivalSuggestions.map((rival) => (
                              <button
                                key={rival.slug}
                                type="button"
                                className="ac-solo-pill is-sm"
                                onClick={() => void runLookup(deviceA.canonicalName, rival.canonicalName)}
                              >
                                vs {rival.shortName}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="ac-header-block" data-testid="ac-device-header">
                    <div className="ac-grid is-2col">
                      {/* Column A */}
                      <div className="ac-head-col">
                        <div className="ac-head-meta">
                          <span className="ac-head-tag">
                            <i className="ac-dot-inline is-a" aria-hidden="true" />
                            기기 A
                          </span>
                          {!embedMode && (
                            <button
                              type="button"
                              className="ac-inline-link"
                              onClick={() => {
                                setEditingSlot(editingSlot === "A" ? null : "A");
                                setSlotInput("");
                              }}
                            >
                              {editingSlot === "A" ? "취소" : "기기 변경 ›"}
                            </button>
                          )}
                        </div>

                        {editingSlot === "A" ? (
                          <div className="ac-slot-editor">
                            <DeviceAutocompleteInput
                              value={slotInput}
                              placeholder="새 기기 A 입력..."
                              ariaLabel="기기 A 변경"
                              testId="edit-slot-a"
                              autoFocus
                              onChange={setSlotInput}
                              onSelect={(q) => void runLookup(q, deviceB ? deviceB.canonicalName : "")}
                              onSubmitEnter={(q) => {
                                if (q) void runLookup(q, deviceB ? deviceB.canonicalName : "");
                              }}
                            />
                          </div>
                        ) : (
                          <h1 className="ac-device-title" data-testid="device-title-primary">
                            {deviceA.canonicalName}
                          </h1>
                        )}

                        <div className="ac-select-wrap">
                          <select
                            className="ac-select tabular"
                            aria-label={`${deviceA.canonicalName} 사양 선택`}
                            value={trimA.id}
                            onChange={(e) => setTrimIdA(e.target.value)}
                            data-testid="select-trim-a"
                          >
                            {deviceA.trims.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                          <svg className="ac-select-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                            <path d="M2.5 4.25L6 7.75L9.5 4.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </div>
                      </div>

                      {/* Column B */}
                      {deviceB && trimB && (
                        <div className="ac-head-col">
                          <div className="ac-head-meta">
                            <span className="ac-head-tag is-b">
                              <i className="ac-dot-inline is-b" aria-hidden="true" />
                              기기 B
                            </span>
                            {!embedMode && (
                              <div className="ac-head-actions">
                                <button
                                  type="button"
                                  className="ac-inline-link"
                                  onClick={() => {
                                    setEditingSlot(editingSlot === "B" ? null : "B");
                                    setSlotInput("");
                                  }}
                                >
                                  {editingSlot === "B" ? "취소" : "기기 변경 ›"}
                                </button>
                                <button
                                  type="button"
                                  className="ac-close-compare-btn"
                                  onClick={() => void runLookup(deviceA.canonicalName, "")}
                                  data-testid="close-compare-btn"
                                >
                                  × 비교 닫기
                                </button>
                              </div>
                            )}
                          </div>

                          {editingSlot === "B" ? (
                            <div className="ac-slot-editor">
                              <DeviceAutocompleteInput
                                value={slotInput}
                                placeholder="새 비교 기기 입력..."
                                ariaLabel="비교 기기 변경"
                                testId="edit-slot-b"
                                autoFocus
                                onChange={setSlotInput}
                                onSelect={(q) => void runLookup(deviceA.canonicalName, q)}
                                onSubmitEnter={(q) => {
                                  if (q) void runLookup(deviceA.canonicalName, q);
                                }}
                              />
                            </div>
                          ) : (
                            <h2 className="ac-device-title" data-testid="device-title-secondary">
                              {deviceB.canonicalName}
                            </h2>
                          )}

                          <div className="ac-select-wrap">
                            <select
                              className="ac-select tabular"
                              aria-label={`${deviceB.canonicalName} 사양 선택`}
                              value={trimB.id}
                              onChange={(e) => setTrimIdB(e.target.value)}
                              data-testid="select-trim-b"
                            >
                              {deviceB.trims.map((t) => (
                                <option key={t.id} value={t.id}>
                                  {t.label}
                                </option>
                              ))}
                            </select>
                            <svg className="ac-select-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                              <path d="M2.5 4.25L6 7.75L9.5 4.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* B. INLINE APPLE GALLERY #F5F5F7 3D TURNTABLE STAGE */}
                <div className="ac-stage-band">
                  <SpecStage3D
                    primary={deviceA}
                    primaryTrimId={trimA.id}
                    secondary={deviceB}
                    secondaryTrimId={trimB?.id ?? null}
                    onSelectCompareSlug={(slug) => {
                      const peer = getCatalogDeviceBySlug(slug);
                      if (peer) void runLookup(deviceA.canonicalName, peer.canonicalName);
                    }}
                  />
                </div>

                {/* C. NATIVE IN-FLOW `position: sticky; top: 0` COMPARE BAR (ZERO OVERLAP ON `70 Wh`!) */}
                {isCompare && deviceB && trimB && (
                  <div
                    className="ac-sticky-bar"
                    style={{
                      WebkitBackdropFilter: "saturate(180%) blur(20px)",
                      backdropFilter: "saturate(180%) blur(20px)",
                    }}
                    data-testid="ac-sticky-bar"
                  >
                    <div className="ac-grid is-2col">
                      <div className="ac-sticky-col">
                        <span className="ac-sticky-title">{deviceA.shortName}</span>
                        <span className="ac-sticky-trim tabular">{trimA.label}</span>
                      </div>
                      <div className="ac-sticky-col">
                        <span className="ac-sticky-title">{deviceB.shortName}</span>
                        <span className="ac-sticky-trim tabular">{trimB.label}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* ============================================================
                    D. SUMMARY (`요약`) — 2x2 SOLO GRID OR 2-COL DIFF COMPARE
                   ============================================================ */}
                <section className="ac-section" aria-labelledby="sec-summary" data-testid="sec-summary">
                  <h2 id="sec-summary" className="ac-section-title">
                    요약
                  </h2>

                  {!isCompare ? (
                    <div className="ac-solo-kpi-grid">
                      <div className="ac-callout-cell">
                        <div className="ac-big-num tabular">{fmtNum(trimA.benchmarks.cbR23MultiOrGb6Multi)}</div>
                        <p className="ac-callout-sub">{fmtMultiMetricCaption(deviceA, trimA)}</p>
                      </div>
                      {brightA && (
                        <div className="ac-callout-cell">
                          <div className="ac-big-num tabular">{brightA.value}</div>
                          <p className="ac-callout-sub">
                            {brightA.label} · {brightA.sub}
                          </p>
                        </div>
                      )}
                      {weightA && (
                        <div className="ac-callout-cell">
                          <div className="ac-big-num tabular">{weightA.value}</div>
                          <p className="ac-callout-sub">
                            {weightA.label} · {weightA.sub}
                          </p>
                        </div>
                      )}
                      {batA && (
                        <div className="ac-callout-cell">
                          <div className="ac-big-num tabular">{batA.value}</div>
                          <p className="ac-callout-sub">
                            {batA.label} · {batA.sub}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    deviceB &&
                    trimB &&
                    diffs && (
                      <>
                        {/* 1. Multi-Core Compute */}
                        <div className="ac-callout-row ac-grid is-2col">
                          <div className="ac-callout-cell">
                            <div className={`ac-big-num tabular ${diffs.multi?.aBetter ? "is-winner" : ""}`}>
                              <span>{fmtNum(trimA.benchmarks.cbR23MultiOrGb6Multi)}</span>
                              {renderDeltaBadge("a", diffs.multi)}
                            </div>
                            <p className="ac-callout-sub">{fmtMultiMetricCaption(deviceA, trimA)}</p>
                          </div>
                          <div className="ac-callout-cell">
                            <div className={`ac-big-num tabular ${diffs.multi?.bBetter ? "is-winner" : ""}`}>
                              <span>{fmtNum(trimB.benchmarks.cbR23MultiOrGb6Multi)}</span>
                              {renderDeltaBadge("b", diffs.multi)}
                            </div>
                            <p className="ac-callout-sub">{fmtMultiMetricCaption(deviceB, trimB)}</p>
                          </div>
                        </div>

                        {/* 2. Display Peak Brightness (or GPU Time Spy) */}
                        {brightA && brightB && (
                          <div className="ac-callout-row ac-grid is-2col">
                            <div className="ac-callout-cell">
                              <div className={`ac-big-num tabular ${diffs.brightness.aBetter ? "is-winner" : ""}`}>
                                <span>{brightA.value}</span>
                                {renderDeltaBadge("a", diffs.brightness)}
                              </div>
                              <p className="ac-callout-sub">
                                {brightA.label} · {brightA.sub}
                              </p>
                            </div>
                            <div className="ac-callout-cell">
                              <div className={`ac-big-num tabular ${diffs.brightness.bBetter ? "is-winner" : ""}`}>
                                <span>{brightB.value}</span>
                                {renderDeltaBadge("b", diffs.brightness)}
                              </div>
                              <p className="ac-callout-sub">
                                {brightB.label} · {brightB.sub}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* 3. Weight (LOWER WINS!) or GPU TDP (LOWER WINS!) */}
                        {weightA && weightB && (
                          <div className="ac-callout-row ac-grid is-2col">
                            <div className="ac-callout-cell">
                              <div className={`ac-big-num tabular ${diffs.weightOrTdp.aBetter ? "is-winner" : ""}`}>
                                <span>{weightA.value}</span>
                                {renderDeltaBadge("a", diffs.weightOrTdp)}
                              </div>
                              <p className="ac-callout-sub">
                                {weightA.label} · {weightA.sub}
                              </p>
                            </div>
                            <div className="ac-callout-cell">
                              <div className={`ac-big-num tabular ${diffs.weightOrTdp.bBetter ? "is-winner" : ""}`}>
                                <span>{weightB.value}</span>
                                {renderDeltaBadge("b", diffs.weightOrTdp)}
                              </div>
                              <p className="ac-callout-sub">
                                {weightB.label} · {weightB.sub}
                              </p>
                            </div>
                          </div>
                        )}

                        {/* 4. Battery Rated Capacity (HIGHER WINS!) or GPU VRAM */}
                        {batA && batB && (
                          <div className="ac-callout-row ac-grid is-2col">
                            <div className="ac-callout-cell">
                              <div className={`ac-big-num tabular ${diffs.batteryOrVram?.aBetter ? "is-winner" : ""}`}>
                                <span>{batA.value}</span>
                                {renderDeltaBadge("a", diffs.batteryOrVram)}
                              </div>
                              <p className="ac-callout-sub">
                                {batA.label} · {batA.sub}
                              </p>
                            </div>
                            <div className="ac-callout-cell">
                              <div className={`ac-big-num tabular ${diffs.batteryOrVram?.bBetter ? "is-winner" : ""}`}>
                                <span>{batB.value}</span>
                                {renderDeltaBadge("b", diffs.batteryOrVram)}
                              </div>
                              <p className="ac-callout-sub">
                                {batB.label} · {batB.sub}
                              </p>
                            </div>
                          </div>
                        )}
                      </>
                    )
                  )}
                </section>

                {/* ============================================================
                    E. BENCHMARKS (`벤치마크`) — WINNER-ONLY BLUE GAUGES
                   ============================================================ */}
                <section className="ac-section" aria-labelledby="sec-bench" data-testid="sec-bench">
                  <h2 id="sec-bench" className="ac-section-title">
                    벤치마크
                  </h2>

                  {!isCompare ? (
                    <div className="ac-solo-bench-grid">
                      {trimA.benchmarks.gb6Single > 0 && (
                        <div className="ac-bench-col">
                          <h3 className="ac-row-label">싱글코어 (Geekbench 6)</h3>
                          <div className="ac-bench-head tabular">
                            <span className="ac-bench-score is-winner">{fmtNum(trimA.benchmarks.gb6Single)}</span>
                          </div>
                          <div className="ac-bar-track">
                            <div
                              className="ac-bar-fill is-winner"
                              style={{
                                width: `${Math.min(100, Math.max(6, Math.round((trimA.benchmarks.gb6Single / benchCeilings.single) * 100)))}%`,
                              }}
                            />
                          </div>
                          <span className="ac-bench-src">{deviceA.sources[0] ?? "Geekbench 6 DB"}</span>
                        </div>
                      )}

                      <div className="ac-bench-col">
                        <h3 className="ac-row-label">{fmtMultiMetricCaption(deviceA, trimA)}</h3>
                        <div className="ac-bench-head tabular">
                          <span className="ac-bench-score is-winner">{fmtNum(trimA.benchmarks.cbR23MultiOrGb6Multi)}</span>
                        </div>
                        <div className="ac-bar-track">
                          <div
                            className="ac-bar-fill is-winner"
                            style={{
                              width: `${Math.min(100, Math.max(6, Math.round((trimA.benchmarks.cbR23MultiOrGb6Multi / benchCeilings.multi) * 100)))}%`,
                            }}
                          />
                        </div>
                        <span className="ac-bench-src">{fmtMultiMetricCaption(deviceA, trimA)}</span>
                      </div>

                      <div className="ac-bench-col">
                        <h3 className="ac-row-label">{fmtGpuMetricCaption(trimA)}</h3>
                        <div className="ac-bench-head tabular">
                          <span className="ac-bench-score is-winner">{fmtNum(trimA.benchmarks.gpu3dMarkOrMetal)}</span>
                        </div>
                        <div className="ac-bar-track">
                          <div
                            className="ac-bar-fill is-winner"
                            style={{
                              width: `${Math.min(100, Math.max(6, Math.round((calibratedGpuForCategory(trimA, deviceA.category) / benchCeilings.gpu) * 100)))}%`,
                            }}
                          />
                        </div>
                        <span className="ac-bench-src">{fmtGpuMetricCaption(trimA)}</span>
                      </div>
                    </div>
                  ) : (
                    deviceB &&
                    trimB &&
                    diffs && (
                      <>
                        {/* Single-Core */}
                        {trimA.benchmarks.gb6Single > 0 && trimB.benchmarks.gb6Single > 0 && (
                          <div className="ac-spec-group">
                            <h3 className="ac-row-label">싱글코어 (Geekbench 6)</h3>
                            <div className="ac-grid is-2col">
                              <div className="ac-bench-col">
                                <div className="ac-bench-head tabular">
                                  <span className={`ac-bench-score ${diffs.single.aBetter ? "is-winner" : ""}`}>
                                    {fmtNum(trimA.benchmarks.gb6Single)}
                                  </span>
                                  {renderDeltaBadge("a", diffs.single)}
                                </div>
                                <div className="ac-bar-track">
                                  <div
                                    className={`ac-bar-fill ${barToneClass("a", diffs.single)}`}
                                    style={{
                                      width: `${Math.min(100, Math.max(6, Math.round((trimA.benchmarks.gb6Single / benchCeilings.single) * 100)))}%`,
                                    }}
                                  />
                                </div>
                                <span className="ac-bench-src">{deviceA.sources[0] ?? "Geekbench 6 DB"}</span>
                              </div>

                              <div className="ac-bench-col">
                                <div className="ac-bench-head tabular">
                                  <span className={`ac-bench-score ${diffs.single.bBetter ? "is-winner" : ""}`}>
                                    {fmtNum(trimB.benchmarks.gb6Single)}
                                  </span>
                                  {renderDeltaBadge("b", diffs.single)}
                                </div>
                                <div className="ac-bar-track">
                                  <div
                                    className={`ac-bar-fill ${barToneClass("b", diffs.single)}`}
                                    style={{
                                      width: `${Math.min(100, Math.max(6, Math.round((trimB.benchmarks.gb6Single / benchCeilings.single) * 100)))}%`,
                                    }}
                                  />
                                </div>
                                <span className="ac-bench-src">{deviceB.sources[0] ?? "Geekbench 6 DB"}</span>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Multi-Core */}
                        <div className="ac-spec-group">
                          <h3 className="ac-row-label">{fmtMultiMetricCaption(deviceA, trimA)}</h3>
                          <div className="ac-grid is-2col">
                            <div className="ac-bench-col">
                              <div className="ac-bench-head tabular">
                                <span className={`ac-bench-score ${diffs.multi?.aBetter ? "is-winner" : ""}`}>
                                  {fmtNum(trimA.benchmarks.cbR23MultiOrGb6Multi)}
                                </span>
                                {renderDeltaBadge("a", diffs.multi)}
                              </div>
                              <div className="ac-bar-track">
                                <div
                                  className={`ac-bar-fill ${barToneClass("a", diffs.multi)}`}
                                  style={{
                                    width: `${Math.min(100, Math.max(6, Math.round((trimA.benchmarks.cbR23MultiOrGb6Multi / benchCeilings.multi) * 100)))}%`,
                                  }}
                                />
                              </div>
                              <span className="ac-bench-src">{fmtMultiMetricCaption(deviceA, trimA)}</span>
                            </div>

                            <div className="ac-bench-col">
                              <div className="ac-bench-head tabular">
                                <span className={`ac-bench-score ${diffs.multi?.bBetter ? "is-winner" : ""}`}>
                                  {fmtNum(trimB.benchmarks.cbR23MultiOrGb6Multi)}
                                </span>
                                {renderDeltaBadge("b", diffs.multi)}
                              </div>
                              <div className="ac-bar-track">
                                <div
                                  className={`ac-bar-fill ${barToneClass("b", diffs.multi)}`}
                                  style={{
                                    width: `${Math.min(100, Math.max(6, Math.round((trimB.benchmarks.cbR23MultiOrGb6Multi / benchCeilings.multi) * 100)))}%`,
                                  }}
                                />
                              </div>
                              <span className="ac-bench-src">{fmtMultiMetricCaption(deviceB, trimB)}</span>
                            </div>
                          </div>
                        </div>

                        {/* GPU */}
                        <div className="ac-spec-group">
                          <h3 className="ac-row-label">그래픽 (Metal / 3DMark Time Spy)</h3>
                          <div className="ac-grid is-2col">
                            <div className="ac-bench-col">
                              <div className="ac-bench-head tabular">
                                <span className={`ac-bench-score ${diffs.gpu.aBetter ? "is-winner" : ""}`}>
                                  {fmtNum(trimA.benchmarks.gpu3dMarkOrMetal)}
                                </span>
                                {renderDeltaBadge("a", diffs.gpu)}
                              </div>
                              <div className="ac-bar-track">
                                <div
                                  className={`ac-bar-fill ${barToneClass("a", diffs.gpu)}`}
                                  style={{
                                    width: `${Math.min(100, Math.max(6, Math.round((calibratedGpuForCategory(trimA, deviceA.category) / benchCeilings.gpu) * 100)))}%`,
                                  }}
                                />
                              </div>
                              <span className="ac-bench-src">{fmtGpuMetricCaption(trimA)}</span>
                            </div>

                            <div className="ac-bench-col">
                              <div className="ac-bench-head tabular">
                                <span className={`ac-bench-score ${diffs.gpu.bBetter ? "is-winner" : ""}`}>
                                  {fmtNum(trimB.benchmarks.gpu3dMarkOrMetal)}
                                </span>
                                {renderDeltaBadge("b", diffs.gpu)}
                              </div>
                              <div className="ac-bar-track">
                                <div
                                  className={`ac-bar-fill ${barToneClass("b", diffs.gpu)}`}
                                  style={{
                                    width: `${Math.min(100, Math.max(6, Math.round((calibratedGpuForCategory(trimB, deviceB.category) / benchCeilings.gpu) * 100)))}%`,
                                  }}
                                />
                              </div>
                              <span className="ac-bench-src">{fmtGpuMetricCaption(trimB)}</span>
                            </div>
                          </div>
                        </div>
                      </>
                    )
                  )}
                </section>

                {/* ============================================================
                    F. CHIP & MEMORY (`칩 및 메모리`)
                   ============================================================ */}
                <section className="ac-section" aria-labelledby="sec-chip">
                  <h2 id="sec-chip" className="ac-section-title">
                    칩 및 메모리
                  </h2>

                  {!isCompare ? (
                    <dl className="ac-solo-dl">
                      <div className="ac-solo-row">
                        <dt className="ac-solo-dt">프로세서</dt>
                        <dd className="ac-solo-dd">{trimA.cpu}</dd>
                      </div>
                      <div className="ac-solo-row">
                        <dt className="ac-solo-dt">그래픽</dt>
                        <dd className="ac-solo-dd">{trimA.gpu}</dd>
                      </div>
                      {ramA && (
                        <div className="ac-solo-row">
                          <dt className="ac-solo-dt">메모리 및 확장성</dt>
                          <dd className="ac-solo-dd">
                            <div className="tabular">{ramA.main}</div>
                            <p className="ac-spec-sub">{ramA.sub}</p>
                          </dd>
                        </div>
                      )}
                    </dl>
                  ) : (
                    deviceB &&
                    trimB &&
                    diffs && (
                      <div className="ac-section-stack">
                        <div className="ac-spec-group">
                          <h3 className="ac-row-label">프로세서</h3>
                          <div className="ac-grid is-2col">
                            <div className="ac-spec-val">{trimA.cpu}</div>
                            <div className="ac-spec-val">{trimB.cpu}</div>
                          </div>
                        </div>

                        <div className="ac-spec-group">
                          <h3 className="ac-row-label">그래픽</h3>
                          <div className="ac-grid is-2col">
                            <div className="ac-spec-val">{trimA.gpu}</div>
                            <div className="ac-spec-val">{trimB.gpu}</div>
                          </div>
                        </div>

                        {ramA && ramB && (
                          <div className="ac-spec-group">
                            <h3 className="ac-row-label">메모리 및 확장성</h3>
                            <div className="ac-grid is-2col">
                              <div className="ac-spec-val">
                                <div className="ac-spec-line tabular">
                                  <span className={diffs.ram.aBetter || diffs.bandwidth.aBetter ? "is-winner-inline" : ""}>
                                    {ramA.main}
                                  </span>
                                </div>
                                <div className="ac-delta-strip">
                                  {renderDeltaBadge("a", diffs.ram)}
                                  {!diffs.bandwidth.isTie && diffs.bandwidth.aBetter && renderDeltaBadge("a", diffs.bandwidth)}
                                  {!diffs.storage.isTie && diffs.storage.aBetter && renderDeltaBadge("a", diffs.storage)}
                                </div>
                                <p className="ac-spec-sub">{ramA.sub}</p>
                              </div>
                              <div className="ac-spec-val">
                                <div className="ac-spec-line tabular">
                                  <span className={diffs.ram.bBetter || diffs.bandwidth.bBetter ? "is-winner-inline" : ""}>
                                    {ramB.main}
                                  </span>
                                </div>
                                <div className="ac-delta-strip">
                                  {renderDeltaBadge("b", diffs.ram)}
                                  {!diffs.bandwidth.isTie && diffs.bandwidth.bBetter && renderDeltaBadge("b", diffs.bandwidth)}
                                  {!diffs.storage.isTie && diffs.storage.bBetter && renderDeltaBadge("b", diffs.storage)}
                                </div>
                                <p className="ac-spec-sub">{ramB.sub}</p>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  )}
                </section>

                {/* ============================================================
                    G. DISPLAY (`디스플레이`)
                   ============================================================ */}
                <section className="ac-section" aria-labelledby="sec-display">
                  <h2 id="sec-display" className="ac-section-title">
                    디스플레이
                  </h2>

                  {!isCompare ? (
                    <dl className="ac-solo-dl">
                      <div className="ac-solo-row">
                        <dt className="ac-solo-dt">화면 크기 및 해상도</dt>
                        <dd className="ac-solo-dd tabular">
                          {deviceA.display.sizeInch
                            ? `${deviceA.display.sizeInch.toFixed(1)}형 · ${deviceA.display.resolution ?? ""}`
                            : "외장 모니터 연결 (내장 디스플레이 없음)"}
                        </dd>
                      </div>
                      <div className="ac-solo-row">
                        <dt className="ac-solo-dt">패널 · 주사율 · 색역</dt>
                        <dd className="ac-solo-dd tabular">{fmtPanelGamutLine(deviceA)}</dd>
                      </div>
                    </dl>
                  ) : (
                    deviceB &&
                    diffs && (
                      <div className="ac-section-stack">
                        <div className="ac-spec-group">
                          <h3 className="ac-row-label">화면 크기 및 해상도</h3>
                          <div className="ac-grid is-2col">
                            <div className="ac-spec-val tabular">
                              <div className={diffs.screenSize.aBetter ? "is-winner-inline" : ""}>
                                {deviceA.display.sizeInch
                                  ? `${deviceA.display.sizeInch.toFixed(1)}형 · ${deviceA.display.resolution ?? ""}`
                                  : "외장 모니터 연결 (내장 디스플레이 없음)"}
                              </div>
                              <div className="ac-delta-strip">{renderDeltaBadge("a", diffs.screenSize)}</div>
                            </div>
                            <div className="ac-spec-val tabular">
                              <div className={diffs.screenSize.bBetter ? "is-winner-inline" : ""}>
                                {deviceB.display.sizeInch
                                  ? `${deviceB.display.sizeInch.toFixed(1)}형 · ${deviceB.display.resolution ?? ""}`
                                  : "외장 모니터 연결 (내장 디스플레이 없음)"}
                              </div>
                              <div className="ac-delta-strip">{renderDeltaBadge("b", diffs.screenSize)}</div>
                            </div>
                          </div>
                        </div>

                        <div className="ac-spec-group">
                          <h3 className="ac-row-label">패널 · 주사율 · 색역</h3>
                          <div className="ac-grid is-2col">
                            <div className="ac-spec-val tabular">
                              <div className={diffs.refreshHz.aBetter ? "is-winner-inline" : ""}>
                                {fmtPanelGamutLine(deviceA)}
                              </div>
                              <div className="ac-delta-strip">{renderDeltaBadge("a", diffs.refreshHz)}</div>
                            </div>
                            <div className="ac-spec-val tabular">
                              <div className={diffs.refreshHz.bBetter ? "is-winner-inline" : ""}>
                                {fmtPanelGamutLine(deviceB)}
                              </div>
                              <div className="ac-delta-strip">{renderDeltaBadge("b", diffs.refreshHz)}</div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  )}
                </section>

                {/* ============================================================
                    H. BATTERY & CONNECTIVITY (`배터리 및 연결`)
                   ============================================================ */}
                <section className="ac-section" aria-labelledby="sec-battery">
                  <h2 id="sec-battery" className="ac-section-title">
                    배터리 및 연결
                  </h2>

                  {!isCompare ? (
                    <dl className="ac-solo-dl">
                      <div className="ac-solo-row">
                        <dt className="ac-solo-dt">충전 규격 및 어댑터</dt>
                        <dd className="ac-solo-dd">{deviceA.battery.chargingSpec}</dd>
                      </div>
                      <div className="ac-solo-row">
                        <dt className="ac-solo-dt">주요 포트 구성</dt>
                        <dd className="ac-solo-dd">{fmtPortsSummary(deviceA)}</dd>
                      </div>
                    </dl>
                  ) : (
                    deviceB &&
                    diffs && (
                      <div className="ac-section-stack">
                        <div className="ac-spec-group">
                          <h3 className="ac-row-label">충전 규격 및 어댑터</h3>
                          <div className="ac-grid is-2col">
                            <div className="ac-spec-val">
                              <div className={diffs.chargingW.aBetter ? "is-winner-inline" : ""}>
                                {deviceA.battery.chargingSpec}
                              </div>
                              <div className="ac-delta-strip">{renderDeltaBadge("a", diffs.chargingW)}</div>
                            </div>
                            <div className="ac-spec-val">
                              <div className={diffs.chargingW.bBetter ? "is-winner-inline" : ""}>
                                {deviceB.battery.chargingSpec}
                              </div>
                              <div className="ac-delta-strip">{renderDeltaBadge("b", diffs.chargingW)}</div>
                            </div>
                          </div>
                        </div>

                        <div className="ac-spec-group">
                          <h3 className="ac-row-label">주요 포트 구성</h3>
                          <div className="ac-grid is-2col">
                            <div className="ac-spec-val">{fmtPortsSummary(deviceA)}</div>
                            <div className="ac-spec-val">{fmtPortsSummary(deviceB)}</div>
                          </div>
                        </div>
                      </div>
                    )
                  )}
                </section>

                {/* ============================================================
                    I. HARDWARE & USED CHECKPOINTS (`하드웨어 · 중고 체크포인트`)
                   ============================================================ */}
                <section className="ac-section" aria-labelledby="sec-inspect" data-testid="refurb-inspection">
                  <h2 id="sec-inspect" className="ac-section-title">
                    하드웨어 · 중고 체크포인트
                  </h2>

                  {!isCompare ? (
                    <dl className="ac-solo-dl">
                      {[0, 1, 2].map((idx) => {
                        const ptA = inspectionA[idx];
                        if (!ptA) return null;
                        const rowHeading =
                          idx === 0 ? "패널 · 디스플레이" : idx === 1 ? "메모리 · 스토리지 구성" : "배터리 · 단자 점검";
                        return (
                          <div key={rowHeading} className="ac-solo-row" data-testid={`inspect-row-${idx}`}>
                            <dt className="ac-solo-dt">{rowHeading}</dt>
                            <dd className="ac-solo-dd">
                              <div className="ac-inspect-title">{ptA.value}</div>
                              <p className="ac-spec-sub">{ptA.detail}</p>
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  ) : (
                    <div className="ac-section-stack">
                      {[0, 1, 2].map((idx) => {
                        const ptA = inspectionA[idx];
                        const ptB = inspectionB[idx];
                        if (!ptA) return null;
                        const rowHeading =
                          idx === 0 ? "패널 · 디스플레이" : idx === 1 ? "메모리 · 스토리지 구성" : "배터리 · 단자 점검";
                        return (
                          <div key={rowHeading} className="ac-spec-group" data-testid={`inspect-row-${idx}`}>
                            <h3 className="ac-row-label">{rowHeading}</h3>
                            <div className="ac-grid is-2col">
                              <div className="ac-spec-val">
                                <div className="ac-inspect-title">{ptA.value}</div>
                                <p className="ac-spec-sub">{ptA.detail}</p>
                              </div>
                              {ptB && (
                                <div className="ac-spec-val">
                                  <div className="ac-inspect-title">{ptB.value}</div>
                                  <p className="ac-spec-sub">{ptB.detail}</p>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* ============================================================
                    J. GENERAL TECH FOOTER LINKS (DANAWA + KREAM, HIDDEN IN /embed)
                   ============================================================ */}
                {!embedMode && (
                  <footer className="ac-footer" data-testid="ac-footer">
                    <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-ext-links">
                        <a
                          href={buildDanawaSearchUrl(deviceA)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ac-kream-link"
                          data-testid="danawa-link-a"
                        >
                          다나와 최저가 · 상세정보 <span aria-hidden="true">›</span>
                        </a>
                        <a
                          href={buildKreamSearchUrl(deviceA)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ac-kream-link"
                          data-testid="kream-link-a"
                        >
                          KREAM 시세 보기 <span aria-hidden="true">›</span>
                        </a>
                      </div>
                      {isCompare && deviceB && (
                        <div className="ac-ext-links">
                          <a
                            href={buildDanawaSearchUrl(deviceB)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ac-kream-link"
                            data-testid="danawa-link-b"
                          >
                            다나와 최저가 · 상세정보 <span aria-hidden="true">›</span>
                          </a>
                          <a
                            href={buildKreamSearchUrl(deviceB)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ac-kream-link"
                            data-testid="kream-link-b"
                          >
                            KREAM 시세 보기 <span aria-hidden="true">›</span>
                          </a>
                        </div>
                      )}
                    </div>
                    <p className="ac-footnote">
                      공인 벤치마크 및 제조사 공식 제원 출처: {allSources}
                    </p>
                  </footer>
                )}
              </>
            )
          )}
        </div>
      </main>
    </div>
  );
}
