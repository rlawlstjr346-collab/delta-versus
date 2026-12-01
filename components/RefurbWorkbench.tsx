"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildCatalogSuggestions,
  buildInspectionPoints,
  buildKreamSearchUrl,
  getCatalogDeviceBySlug,
  inspectQueryIdentity,
  matchCatalogDevice,
  searchCatalogAutocomplete,
} from "@/lib/catalog";
import { computeRatioBadge } from "@/lib/space3d";
import type { DeviceSpec, DeviceTrim, ResolveResult } from "@/lib/types";
import { SpecStage3D } from "./SpecStage3D";

interface RefurbWorkbenchProps {
  initialEmbed?: boolean;
}

const DEFAULT_EMBED_A = getCatalogDeviceBySlug("macbook-air-13-m1")!;
const DEFAULT_EMBED_B = getCatalogDeviceBySlug("macbook-pro-14-m4")!;

const HOME_PRESETS: Array<{ label: string; a: string; b: string }> = [
  {
    label: "MacBook Air M1 vs MacBook Pro 14 M4",
    a: "Apple MacBook Air 13 (M1, 2020)",
    b: "Apple MacBook Pro 14 (M4, 2024)",
  },
  {
    label: "ThinkPad T480 vs ThinkPad T14 Gen 5",
    a: "Lenovo ThinkPad T480",
    b: "Lenovo ThinkPad T14 Gen 5",
  },
  {
    label: "ThinkPad P14s Gen 5 vs ThinkPad P16v Gen 2",
    a: "Lenovo ThinkPad P14s Gen 5 (Intel)",
    b: "Lenovo ThinkPad P16v Gen 2",
  },
  {
    label: "iPhone 13 Pro vs iPhone 16 Pro",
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

function calibratedGpuScore(trim: DeviceTrim, other: DeviceTrim | null): number {
  if (other && trim.benchmarks.gpuMetricKind === "metal" && other.benchmarks.gpuMetricKind === "timespy") {
    return Math.round(trim.benchmarks.gpu3dMarkOrMetal / 4.8);
  }
  return trim.benchmarks.gpu3dMarkOrMetal;
}

interface AutocompleteInputProps {
  value: string;
  placeholder: string;
  ariaLabel: string;
  testId: string;
  autoFocus?: boolean;
  compact?: boolean;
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
  compact = false,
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
    <div ref={wrapRef} className={`ac-field ${compact ? "is-compact" : ""}`}>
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

  // Home & drawer search inputs
  const [homeInputA, setHomeInputA] = useState("");
  const [homeInputB, setHomeInputB] = useState("");
  const [showReselect, setShowReselect] = useState(false);

  // Inline column device switcher states
  const [editingSlot, setEditingSlot] = useState<"A" | "B" | null>(null);
  const [slotInput, setSlotInput] = useState("");
  const [addBInput, setAddBInput] = useState("");

  // Resolved states
  const [stateA, setStateA] = useState<ResolveResult | null>(
    initialEmbed
      ? { status: "found", source: "catalog", device: DEFAULT_EMBED_A, pinnedTrimId: DEFAULT_EMBED_A.trims[0].id }
      : null
  );
  const [stateB, setStateB] = useState<ResolveResult | null>(
    initialEmbed
      ? { status: "found", source: "catalog", device: DEFAULT_EMBED_B, pinnedTrimId: DEFAULT_EMBED_B.trims[0].id }
      : null
  );
  const [trimIdA, setTrimIdA] = useState<string>(initialEmbed ? DEFAULT_EMBED_A.trims[0].id : "");
  const [trimIdB, setTrimIdB] = useState<string>(initialEmbed ? DEFAULT_EMBED_B.trims[0].id : "");
  const [loading, setLoading] = useState(false);

  // Frosted 52px sticky bar visibility (activates once main header scrolls past viewport top)
  const [stickyVisible, setStickyVisible] = useState(false);
  const headerSentinelRef = useRef<HTMLDivElement | null>(null);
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

  // IntersectionObserver for 52px frosted-glass sticky bar
  useEffect(() => {
    if (viewMode !== "sheet" || typeof IntersectionObserver === "undefined") {
      setStickyVisible(false);
      return;
    }
    const target = headerSentinelRef.current;
    if (!target) return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setStickyVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0);
      },
      { threshold: 0 }
    );
    io.observe(target);
    return () => io.disconnect();
  }, [viewMode, stateA, stateB]);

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
    setShowReselect(false);
    setEditingSlot(null);
    setStickyVisible(false);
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
      setShowReselect(false);
      setEditingSlot(null);
      setAddBInput("");
      if (!opts.skipPush) syncUrl(finalA, finalB, false);

      // 0ms instant catalog hit
      const hitA = matchCatalogDevice(finalA);
      const hitB = finalB ? matchCatalogDevice(finalB) : null;
      if (hitA && (!finalB || hitB)) {
        setStateA({ status: "found", source: "catalog", device: hitA.device, pinnedTrimId: hitA.pinnedTrimId });
        setTrimIdA(hitA.pinnedTrimId);
        setHomeInputA(hitA.device.canonicalName);

        if (hitB) {
          setStateB({ status: "found", source: "catalog", device: hitB.device, pinnedTrimId: hitB.pinnedTrimId });
          setTrimIdB(hitB.pinnedTrimId);
          setHomeInputB(hitB.device.canonicalName);
        } else {
          setStateB(null);
          setTrimIdB("");
          setHomeInputB("");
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
          setHomeInputA(resA.device.canonicalName);
        }
        setStateB(resB);
        if (resB && resB.status === "found") {
          setTrimIdB(resB.pinnedTrimId);
          setHomeInputB(resB.device.canonicalName);
        } else if (!resB) {
          setTrimIdB("");
          setHomeInputB("");
        }
      } finally {
        setLoading(false);
      }
    },
    [resolveSingle, syncUrl]
  );

  // Sync URL query params on mount & browser back/forward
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

  // Benchmark ratios & bar widths
  const singleRatio = useMemo(() => {
    if (!trimA || !trimB || trimA.benchmarks.gb6Single <= 0 || trimB.benchmarks.gb6Single <= 0) return null;
    return computeRatioBadge(trimA.benchmarks.gb6Single, trimB.benchmarks.gb6Single, true);
  }, [trimA, trimB]);

  const multiRatio = useMemo(() => {
    if (!trimA || !trimB) return null;
    if (trimA.benchmarks.multiMetricKind !== trimB.benchmarks.multiMetricKind) return null;
    return computeRatioBadge(trimA.benchmarks.cbR23MultiOrGb6Multi, trimB.benchmarks.cbR23MultiOrGb6Multi, true);
  }, [trimA, trimB]);

  const gpuRatio = useMemo(() => {
    if (!trimA || !trimB) return null;
    const aCal = calibratedGpuScore(trimA, trimB);
    const bCal = calibratedGpuScore(trimB, trimA);
    return computeRatioBadge(aCal, bCal, true);
  }, [trimA, trimB]);

  const benchMax = useMemo(() => {
    if (!trimA) return { single: 1, multi: 1, gpu: 1 };
    const sA = trimA.benchmarks.gb6Single;
    const sB = trimB?.benchmarks.gb6Single ?? 0;
    const mA = trimA.benchmarks.cbR23MultiOrGb6Multi;
    const mB = trimB?.benchmarks.cbR23MultiOrGb6Multi ?? 0;
    const gA = calibratedGpuScore(trimA, trimB);
    const gB = trimB ? calibratedGpuScore(trimB, trimA) : 0;
    return {
      single: Math.max(sA, sB, 1),
      multi: Math.max(mA, mB, 1),
      gpu: Math.max(gA, gB, 1),
    };
  }, [trimA, trimB]);

  const allSources = useMemo(() => {
    const set = new Set<string>();
    deviceA?.sources.forEach((s) => set.add(s));
    deviceB?.sources.forEach((s) => set.add(s));
    return Array.from(set).join(" · ");
  }, [deviceA, deviceB]);

  // ============================================================================
  // VIEW 1: PURE APPLE x GEM.APP CENTERED SEARCH HOME (`/`)
  // ============================================================================
  if (viewMode === "home" && !embedMode) {
    return (
      <div ref={shellRef} className="ac-home-shell" data-testid="ac-home-screen">
        <div className="ac-home-wrap">
          <div className="ac-home-wordmark" data-testid="ac-wordmark">
            DELTA<span className="ac-wordmark-dot">.</span>
          </div>

          <h1 className="ac-home-title">리퍼비시 기기, 스펙으로 정확히 비교하기.</h1>
          <p className="ac-home-sub">
            모델명만 입력하면 실측 벤치마크·3D 체급·핵심 검수 포인트를 나란히 대조합니다.
          </p>

          <form
            className="ac-home-form"
            onSubmit={(e) => {
              e.preventDefault();
              void runLookup(homeInputA, homeInputB);
            }}
          >
            <div className="ac-home-inputs">
              <DeviceAutocompleteInput
                value={homeInputA}
                placeholder="기기 A 검색 (예: 맥북 에어 M1)"
                ariaLabel="기기 A 검색"
                testId="home-input-a"
                onChange={setHomeInputA}
                onSelect={(val) => setHomeInputA(val)}
                onSubmitEnter={(val) => {
                  const nextA = val || homeInputA;
                  setHomeInputA(nextA);
                  void runLookup(nextA, homeInputB);
                }}
              />
              <span className="ac-home-vs" aria-hidden="true">
                vs
              </span>
              <DeviceAutocompleteInput
                value={homeInputB}
                placeholder="기기 B 검색 (예: 맥북 프로 M4)"
                ariaLabel="기기 B 검색"
                testId="home-input-b"
                onChange={setHomeInputB}
                onSelect={(val) => setHomeInputB(val)}
                onSubmitEnter={(val) => {
                  const nextB = val || homeInputB;
                  setHomeInputB(nextB);
                  void runLookup(homeInputA, nextB);
                }}
              />
              <button type="submit" className="ac-home-submit" data-testid="home-compare-btn">
                비교하기
              </button>
            </div>
          </form>

          <nav className="ac-home-presets" aria-label="추천 기기 비교">
            {HOME_PRESETS.map((p) => (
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
  // VIEW 2: APPLE COMPARE 980px SINGLE VERTICAL SHEET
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
              onClick={() => setShowReselect((prev) => !prev)}
              data-testid="ac-reselect-toggle"
            >
              {showReselect ? "닫기" : "기기 다시 선택"}
            </button>
          </div>
          {loading && <div className="ac-loading-line" role="progressbar" aria-label="기기 정보 조회 중" />}
        </header>
      )}

      {/* Optional Inline Reselect Drawer */}
      {!embedMode && showReselect && (
        <div className="ac-reselect-drawer">
          <form
            className="ac-container ac-reselect-form"
            onSubmit={(e) => {
              e.preventDefault();
              void runLookup(homeInputA, homeInputB);
            }}
          >
            <DeviceAutocompleteInput
              value={homeInputA}
              placeholder="기기 A 모델명"
              ariaLabel="기기 A 다시 선택"
              testId="reselect-input-a"
              compact
              onChange={setHomeInputA}
              onSelect={(val) => setHomeInputA(val)}
            />
            <span className="ac-home-vs" aria-hidden="true">
              vs
            </span>
            <DeviceAutocompleteInput
              value={homeInputB}
              placeholder="기기 B 모델명 (선택)"
              ariaLabel="기기 B 다시 선택"
              testId="reselect-input-b"
              compact
              onChange={setHomeInputB}
              onSelect={(val) => setHomeInputB(val)}
            />
            <button type="submit" className="ac-home-submit is-compact">
              비교하기
            </button>
          </form>
        </div>
      )}

      {/* 2. SCROLLED 52px FROSTED-GLASS STICKY COMPARE BAR */}
      {!hasNotFound && deviceA && trimA && (
        <div
          className={`ac-sticky-bar ${stickyVisible ? "is-visible" : ""}`}
          style={{
            WebkitBackdropFilter: "saturate(180%) blur(20px)",
            backdropFilter: "saturate(180%) blur(20px)",
          }}
          aria-hidden={!stickyVisible}
          data-testid="ac-sticky-bar"
        >
          <div className="ac-container">
            <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
              <div className="ac-sticky-col">
                <span className="ac-sticky-title">{deviceA.shortName}</span>
                <span className="ac-sticky-trim tabular">{trimA.label}</span>
              </div>
              {isCompare && deviceB && trimB && (
                <div className="ac-sticky-col">
                  <span className="ac-sticky-title">
                    <i className="ac-dot-inline is-b" aria-hidden="true" />
                    {deviceB.shortName}
                  </span>
                  <span className="ac-sticky-trim tabular">{trimB.label}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. MAIN 980px VERTICAL SHEET */}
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
                            else void runLookup(deviceA ? deviceA.canonicalName : homeInputA, s.canonicalName);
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
                {/* A. TOP 2-COLUMN DEVICE HEADER & SINGLE <select> TRIM DROPDOWN */}
                <div ref={headerSentinelRef} className="ac-header-block" data-testid="ac-device-header">
                  <div className="ac-grid is-2col">
                    {/* Column A */}
                    <div className="ac-head-col">
                      <div className="ac-head-meta">
                        <span className="ac-head-tag">
                          <i className="ac-dot-inline is-a" aria-hidden="true" />
                          기준 기기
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
                            compact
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

                    {/* Column B (Compare Device OR Clean Add-Compare Input) */}
                    {isCompare && deviceB && trimB ? (
                      <div className="ac-head-col">
                        <div className="ac-head-meta">
                          <span className="ac-head-tag is-b">
                            <i className="ac-dot-inline is-b" aria-hidden="true" />
                            비교 기기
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
                                className="ac-inline-muted"
                                onClick={() => void runLookup(deviceA.canonicalName, "")}
                              >
                                해제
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
                              compact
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
                    ) : (
                      <div className="ac-head-col is-add-slot">
                        <div className="ac-head-meta">
                          <span className="ac-head-tag">비교 기기 추가</span>
                        </div>
                        <p className="ac-add-prompt">나란히 대조할 기기를 선택하세요</p>
                        <DeviceAutocompleteInput
                          value={addBInput}
                          placeholder="+ 비교할 기기 선택 (예: 맥북 프로 M4)"
                          ariaLabel="비교할 기기 선택"
                          testId="add-compare-input"
                          compact
                          onChange={setAddBInput}
                          onSelect={(q) => void runLookup(deviceA.canonicalName, q)}
                          onSubmitEnter={(q) => {
                            if (q) void runLookup(deviceA.canonicalName, q);
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* B. INLINE APPLE GALLERY #F5F5F7 3D SPATIAL STAGE */}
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

                {/* C. SUMMARY — APPLE BIG CALLOUT SECTION (`요약`) */}
                <section className="ac-section" aria-labelledby="sec-summary" data-testid="sec-summary">
                  <h2 id="sec-summary" className="ac-section-title">
                    요약
                  </h2>

                  {/* 1. Multi-Core Compute */}
                  <div className={`ac-callout-row ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                    <div className="ac-callout-cell">
                      <div className="ac-big-num tabular">
                        <span>{fmtNum(trimA.benchmarks.cbR23MultiOrGb6Multi)}</span>
                        {isCompare && multiRatio && multiRatio.winner === "primary" && (
                          <span className="ac-win-mult">{multiRatio.label}</span>
                        )}
                      </div>
                      <p className="ac-callout-sub">{fmtMultiMetricCaption(deviceA, trimA)}</p>
                    </div>
                    {isCompare && deviceB && trimB && (
                      <div className="ac-callout-cell">
                        <div className="ac-big-num tabular">
                          <span>{fmtNum(trimB.benchmarks.cbR23MultiOrGb6Multi)}</span>
                          {multiRatio && multiRatio.winner === "secondary" && (
                            <span className="ac-win-mult">{multiRatio.label}</span>
                          )}
                        </div>
                        <p className="ac-callout-sub">{fmtMultiMetricCaption(deviceB, trimB)}</p>
                      </div>
                    )}
                  </div>

                  {/* 2. Display Peak Brightness (or GPU Time Spy) */}
                  {brightA && (
                    <div className={`ac-callout-row ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-callout-cell">
                        <div className="ac-big-num tabular">{brightA.value}</div>
                        <p className="ac-callout-sub">
                          {brightA.label} · {brightA.sub}
                        </p>
                      </div>
                      {isCompare && brightB && (
                        <div className="ac-callout-cell">
                          <div className="ac-big-num tabular">{brightB.value}</div>
                          <p className="ac-callout-sub">
                            {brightB.label} · {brightB.sub}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 3. Weight (or GPU TDP) */}
                  {weightA && (
                    <div className={`ac-callout-row ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-callout-cell">
                        <div className="ac-big-num tabular">{weightA.value}</div>
                        <p className="ac-callout-sub">
                          {weightA.label} · {weightA.sub}
                        </p>
                      </div>
                      {isCompare && weightB && (
                        <div className="ac-callout-cell">
                          <div className="ac-big-num tabular">{weightB.value}</div>
                          <p className="ac-callout-sub">
                            {weightB.label} · {weightB.sub}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 4. Battery Rated Capacity (or GPU VRAM) */}
                  {batA && (
                    <div className={`ac-callout-row ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-callout-cell">
                        <div className="ac-big-num tabular">{batA.value}</div>
                        <p className="ac-callout-sub">
                          {batA.label} · {batA.sub}
                        </p>
                      </div>
                      {isCompare && batB && (
                        <div className="ac-callout-cell">
                          <div className="ac-big-num tabular">{batB.value}</div>
                          <p className="ac-callout-sub">
                            {batB.label} · {batB.sub}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* D. BENCHMARKS SECTION (`벤치마크`) */}
                <section className="ac-section" aria-labelledby="sec-bench" data-testid="sec-bench">
                  <h2 id="sec-bench" className="ac-section-title">
                    벤치마크
                  </h2>

                  {/* Single-Core (skipped for discrete GPUs where gb6Single is 0) */}
                  {trimA.benchmarks.gb6Single > 0 && (
                    <div className="ac-spec-group">
                      <h3 className="ac-row-label">싱글코어 (Geekbench 6)</h3>
                      <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                        <div className="ac-bench-col">
                          <div className="ac-bench-head tabular">
                            <span className="ac-bench-score">{fmtNum(trimA.benchmarks.gb6Single)}</span>
                            {isCompare && singleRatio && singleRatio.winner === "primary" && (
                              <span className="ac-win-tag">{singleRatio.label}</span>
                            )}
                          </div>
                          <div className="ac-bar-track">
                            <div
                              className="ac-bar-fill is-a"
                              style={{ width: `${Math.max(8, Math.round((trimA.benchmarks.gb6Single / benchMax.single) * 100))}%` }}
                            />
                          </div>
                          <span className="ac-bench-src">{deviceA.sources[0] ?? "Geekbench 6 DB"}</span>
                        </div>

                        {isCompare && deviceB && trimB && trimB.benchmarks.gb6Single > 0 && (
                          <div className="ac-bench-col">
                            <div className="ac-bench-head tabular">
                              <span className="ac-bench-score">{fmtNum(trimB.benchmarks.gb6Single)}</span>
                              {singleRatio && singleRatio.winner === "secondary" && (
                                <span className="ac-win-tag is-b">{singleRatio.label}</span>
                              )}
                            </div>
                            <div className="ac-bar-track">
                              <div
                                className="ac-bar-fill is-b"
                                style={{ width: `${Math.max(8, Math.round((trimB.benchmarks.gb6Single / benchMax.single) * 100))}%` }}
                              />
                            </div>
                            <span className="ac-bench-src">{deviceB.sources[0] ?? "Geekbench 6 DB"}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Multi-Core */}
                  <div className="ac-spec-group">
                    <h3 className="ac-row-label">{fmtMultiMetricCaption(deviceA, trimA)}</h3>
                    <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-bench-col">
                        <div className="ac-bench-head tabular">
                          <span className="ac-bench-score">{fmtNum(trimA.benchmarks.cbR23MultiOrGb6Multi)}</span>
                          {isCompare && multiRatio && multiRatio.winner === "primary" && (
                            <span className="ac-win-tag">{multiRatio.label}</span>
                          )}
                        </div>
                        <div className="ac-bar-track">
                          <div
                            className="ac-bar-fill is-a"
                            style={{ width: `${Math.max(8, Math.round((trimA.benchmarks.cbR23MultiOrGb6Multi / benchMax.multi) * 100))}%` }}
                          />
                        </div>
                        <span className="ac-bench-src">{fmtMultiMetricCaption(deviceA, trimA)}</span>
                      </div>

                      {isCompare && deviceB && trimB && (
                        <div className="ac-bench-col">
                          <div className="ac-bench-head tabular">
                            <span className="ac-bench-score">{fmtNum(trimB.benchmarks.cbR23MultiOrGb6Multi)}</span>
                            {multiRatio && multiRatio.winner === "secondary" && (
                              <span className="ac-win-tag is-b">{multiRatio.label}</span>
                            )}
                          </div>
                          <div className="ac-bar-track">
                            <div
                              className="ac-bar-fill is-b"
                              style={{ width: `${Math.max(8, Math.round((trimB.benchmarks.cbR23MultiOrGb6Multi / benchMax.multi) * 100))}%` }}
                            />
                          </div>
                          <span className="ac-bench-src">{fmtMultiMetricCaption(deviceB, trimB)}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* GPU */}
                  <div className="ac-spec-group">
                    <h3 className="ac-row-label">그래픽 (Metal / 3DMark Time Spy)</h3>
                    <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-bench-col">
                        <div className="ac-bench-head tabular">
                          <span className="ac-bench-score">{fmtNum(trimA.benchmarks.gpu3dMarkOrMetal)}</span>
                          {isCompare && gpuRatio && gpuRatio.winner === "primary" && (
                            <span className="ac-win-tag">{gpuRatio.label}</span>
                          )}
                        </div>
                        <div className="ac-bar-track">
                          <div
                            className="ac-bar-fill is-a"
                            style={{ width: `${Math.max(8, Math.round((calibratedGpuScore(trimA, trimB) / benchMax.gpu) * 100))}%` }}
                          />
                        </div>
                        <span className="ac-bench-src">{fmtGpuMetricCaption(trimA)}</span>
                      </div>

                      {isCompare && deviceB && trimB && (
                        <div className="ac-bench-col">
                          <div className="ac-bench-head tabular">
                            <span className="ac-bench-score">{fmtNum(trimB.benchmarks.gpu3dMarkOrMetal)}</span>
                            {gpuRatio && gpuRatio.winner === "secondary" && (
                              <span className="ac-win-tag is-b">{gpuRatio.label}</span>
                            )}
                          </div>
                          <div className="ac-bar-track">
                            <div
                              className="ac-bar-fill is-b"
                              style={{ width: `${Math.max(8, Math.round((calibratedGpuScore(trimB, trimA) / benchMax.gpu) * 100))}%` }}
                            />
                          </div>
                          <span className="ac-bench-src">{fmtGpuMetricCaption(trimB)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                {/* E. CHIP & MEMORY (`칩 및 메모리`) */}
                <section className="ac-section" aria-labelledby="sec-chip">
                  <h2 id="sec-chip" className="ac-section-title">
                    칩 및 메모리
                  </h2>

                  <div className="ac-spec-group">
                    <h3 className="ac-row-label">프로세서</h3>
                    <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-spec-val">{trimA.cpu}</div>
                      {isCompare && trimB && <div className="ac-spec-val">{trimB.cpu}</div>}
                    </div>
                  </div>

                  <div className="ac-spec-group">
                    <h3 className="ac-row-label">그래픽</h3>
                    <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-spec-val">{trimA.gpu}</div>
                      {isCompare && trimB && <div className="ac-spec-val">{trimB.gpu}</div>}
                    </div>
                  </div>

                  {ramA && (
                    <div className="ac-spec-group">
                      <h3 className="ac-row-label">메모리 및 확장성</h3>
                      <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                        <div className="ac-spec-val">
                          <div className="tabular">{ramA.main}</div>
                          <p className="ac-spec-sub">{ramA.sub}</p>
                        </div>
                        {isCompare && ramB && (
                          <div className="ac-spec-val">
                            <div className="tabular">{ramB.main}</div>
                            <p className="ac-spec-sub">{ramB.sub}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </section>

                {/* F. DISPLAY (`디스플레이`) */}
                <section className="ac-section" aria-labelledby="sec-display">
                  <h2 id="sec-display" className="ac-section-title">
                    디스플레이
                  </h2>

                  <div className="ac-spec-group">
                    <h3 className="ac-row-label">화면 크기 및 해상도</h3>
                    <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-spec-val tabular">
                        {deviceA.display.sizeInch
                          ? `${deviceA.display.sizeInch.toFixed(1)}형 · ${deviceA.display.resolution ?? ""}`
                          : "외장 모니터 연결 (내장 디스플레이 없음)"}
                      </div>
                      {isCompare && deviceB && (
                        <div className="ac-spec-val tabular">
                          {deviceB.display.sizeInch
                            ? `${deviceB.display.sizeInch.toFixed(1)}형 · ${deviceB.display.resolution ?? ""}`
                            : "외장 모니터 연결 (내장 디스플레이 없음)"}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="ac-spec-group">
                    <h3 className="ac-row-label">패널 및 주사율</h3>
                    <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-spec-val tabular">
                        {deviceA.display.panelType
                          ? `${deviceA.display.panelType}${deviceA.display.refreshHz ? ` · ${deviceA.display.refreshHz}Hz` : ""}`
                          : "외장 디스플레이 규격에 따름"}
                      </div>
                      {isCompare && deviceB && (
                        <div className="ac-spec-val tabular">
                          {deviceB.display.panelType
                            ? `${deviceB.display.panelType}${deviceB.display.refreshHz ? ` · ${deviceB.display.refreshHz}Hz` : ""}`
                            : "외장 디스플레이 규격에 따름"}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="ac-spec-group">
                    <h3 className="ac-row-label">최대 밝기</h3>
                    <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-spec-val tabular">
                        {deviceA.display.brightnessNits ? `${fmtNum(deviceA.display.brightnessNits)} nits` : "외장 모니터 출력"}
                      </div>
                      {isCompare && deviceB && (
                        <div className="ac-spec-val tabular">
                          {deviceB.display.brightnessNits ? `${fmtNum(deviceB.display.brightnessNits)} nits` : "외장 모니터 출력"}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                {/* G. BATTERY & POWER (`배터리 및 충전`) */}
                <section className="ac-section" aria-labelledby="sec-battery">
                  <h2 id="sec-battery" className="ac-section-title">
                    배터리 및 충전
                  </h2>

                  {batA && (
                    <div className="ac-spec-group">
                      <h3 className="ac-row-label">{batA.label}</h3>
                      <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                        <div className="ac-spec-val tabular">{batA.value}</div>
                        {isCompare && batB && <div className="ac-spec-val tabular">{batB.value}</div>}
                      </div>
                    </div>
                  )}

                  <div className="ac-spec-group">
                    <h3 className="ac-row-label">충전 규격 및 포트</h3>
                    <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-spec-val">{deviceA.battery.chargingSpec}</div>
                      {isCompare && deviceB && <div className="ac-spec-val">{deviceB.battery.chargingSpec}</div>}
                    </div>
                  </div>

                  <div className="ac-spec-group">
                    <h3 className="ac-row-label">본체 무게</h3>
                    <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div className="ac-spec-val tabular">{fmtWeight(deviceA.weightGrams)}</div>
                      {isCompare && deviceB && <div className="ac-spec-val tabular">{fmtWeight(deviceB.weightGrams)}</div>}
                    </div>
                  </div>
                </section>

                {/* H. REFURBISHED INSPECTION CHECKPOINTS (`리퍼비시 검수 포인트`) */}
                <section className="ac-section" aria-labelledby="sec-inspect" data-testid="refurb-inspection">
                  <h2 id="sec-inspect" className="ac-section-title">
                    리퍼비시 검수 포인트
                  </h2>

                  {[0, 1, 2].map((idx) => {
                    const ptA = inspectionA[idx];
                    const ptB = inspectionB[idx];
                    if (!ptA) return null;
                    const rowHeading =
                      idx === 0 ? "패널 검수" : idx === 1 ? "메모리 · 스토리지 구성" : "배터리 사이클 · 단자";
                    return (
                      <div key={rowHeading} className="ac-spec-group" data-testid={`inspect-row-${idx}`}>
                        <h3 className="ac-row-label">{rowHeading}</h3>
                        <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                          <div className="ac-spec-val">
                            <div className="ac-inspect-title">{ptA.value}</div>
                            <p className="ac-spec-sub">{ptA.detail}</p>
                          </div>
                          {isCompare && ptB && (
                            <div className="ac-spec-val">
                              <div className="ac-inspect-title">{ptB.value}</div>
                              <p className="ac-spec-sub">{ptB.detail}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </section>

                {/* I. FOOTNOTE & UNDERSTATED KREAM LINKS (hidden in /embed) */}
                {!embedMode && (
                  <footer className="ac-footer" data-testid="ac-footer">
                    <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                      <div>
                        <a
                          href={buildKreamSearchUrl(deviceA)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ac-kream-link"
                          data-testid="kream-link-a"
                        >
                          KREAM에서 {deviceA.shortName} 실매물 보기 <span aria-hidden="true">›</span>
                        </a>
                      </div>
                      {isCompare && deviceB && (
                        <div>
                          <a
                            href={buildKreamSearchUrl(deviceB)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ac-kream-link"
                            data-testid="kream-link-b"
                          >
                            KREAM에서 {deviceB.shortName} 실매물 보기 <span aria-hidden="true">›</span>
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
