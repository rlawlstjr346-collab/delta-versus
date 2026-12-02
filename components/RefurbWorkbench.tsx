"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildCatalogSuggestions,
  HOME_EXAMPLE_QUERIES,
  inspectQueryIdentity,
} from "@/lib/catalog";
import {
  compileSelection,
  formatStorageCompact,
  hasLegacyContamination,
  type CompiledSelectionView,
} from "@/lib/compiler";
import { compareNumericMetric, type NumericDiffResult } from "@/lib/diff";
import type {
  ParametricSelection,
  QuantMeta,
  ResolveResult,
  SuggestItem,
  UniversalDeviceSpec,
  UniversalHeroMetric,
  UniversalQuantBar,
  UniversalSpecGroup,
} from "@/lib/types";
import { SPEC_SCHEMA_VERSION } from "@/lib/types";
import {
  buildUniversalDanawaUrl,
  buildUniversalKreamUrl,
  inferMetricFocus3D,
} from "@/lib/universal";
import { SpecStage3D, type StageFocusSpec } from "./SpecStage3D";

interface RefurbWorkbenchProps {
  initialEmbed?: boolean;
}

const HOME_COMPARE_LINKS: Array<{ label: string; a: string; b: string }> = [
  {
    label: "MacBook Pro M2 vs Air 15 M4",
    a: "Apple MacBook Pro 13 (M2, 2022)",
    b: "Apple MacBook Air 15 (M4, 2025)",
  },
  {
    label: "MacBook Pro 14 M4 vs ThinkPad P16v",
    a: "Apple MacBook Pro 14 (M4, 2024)",
    b: "Lenovo ThinkPad P16v Gen 2",
  },
  {
    label: "iPhone 16 Pro vs Galaxy S25 Ultra",
    a: "Apple iPhone 16 Pro",
    b: "Samsung Galaxy S25 Ultra",
  },
];

type KreamTabKey = "price" | "spec" | "space3d" | "inspect";

function compareQuant(qA?: QuantMeta | null, qB?: QuantMeta | null): NumericDiffResult | null {
  if (!qA || !qB) return null;
  if (qA.numericValue === null || qB.numericValue === null) return null;
  const uA = (qA.unit || "").toLowerCase();
  const uB = (qB.unit || "").toLowerCase();
  if (uA !== uB && !(uA === "pts" && uB === "") && !(uA === "" && uB === "pts")) {
    return null;
  }
  return compareNumericMetric(qA.numericValue, qB.numericValue, {
    higherIsBetter: qA.higherIsBetter,
    unit: qA.unit === "pts" ? "" : qA.unit,
    suffix: qA.suffix,
    tolerance: qA.tolerance,
  });
}

function compareQuantBars(bA?: UniversalQuantBar | null, bB?: UniversalQuantBar | null): NumericDiffResult | null {
  if (!bA || !bB) return null;
  if (bA.slotKey !== bB.slotKey) return null;
  const valA = bA.barValue ?? bA.numericValue;
  const valB = bB.barValue ?? bB.numericValue;
  if (bA.unit.toLowerCase() !== bB.unit.toLowerCase()) return null;
  return compareNumericMetric(valA, valB, {
    higherIsBetter: bA.higherIsBetter,
    unit: bA.unit === "pts" ? "" : bA.unit,
  });
}

function sideToneClass(side: "a" | "b", diff: NumericDiffResult | null): string {
  if (!diff) return "";
  const state = side === "a" ? diff.aState : diff.bState;
  if (state === "winner") return "is-winner";
  if (state === "loser") return "is-loser";
  return "is-tie";
}

function barToneClass(side: "a" | "b", diff: NumericDiffResult | null): string {
  if (!diff) return "is-winner";
  const state = side === "a" ? diff.aState : diff.bState;
  if (state === "winner") return "is-winner";
  if (state === "loser") return "is-loser";
  return "is-tie";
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
  variant?: "hero" | "compact" | "nav";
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
  const [activeIdx, setActiveIdx] = useState(-1);
  const [remoteItems, setRemoteItems] = useState<SuggestItem[]>([]);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setIsSuggesting(false);
      return;
    }
    const trimmed = value.trim();
    const controller = new AbortController();
    setIsSuggesting(trimmed.length > 0);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/suggest?q=${encodeURIComponent(trimmed)}&limit=7`, {
          signal: controller.signal,
        });
        if (!res.ok) return;
        const data = (await res.json()) as { items?: SuggestItem[] };
        if (Array.isArray(data.items)) {
          setRemoteItems(data.items);
        }
      } catch {
        // Ignore abort / offline
      } finally {
        if (!controller.signal.aborted) {
          setIsSuggesting(false);
        }
      }
    }, trimmed ? 140 : 40);

    return () => {
      clearTimeout(timer);
      controller.abort();
      setIsSuggesting(false);
    };
  }, [value, open]);

  const options = remoteItems;

  useEffect(() => {
    setActiveIdx(-1);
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

  const fieldClass =
    variant === "hero" ? "is-hero" : variant === "nav" ? "is-nav" : "is-compact";

  return (
    <div ref={wrapRef} className={`ac-field ${fieldClass}`}>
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
            setActiveIdx((idx) => Math.max(-1, idx - 1));
          } else if (e.key === "Enter") {
            e.preventDefault();
            setOpen(false);
            const trimmed = value.trim();
            if (!trimmed) {
              if (onSubmitEnter) onSubmitEnter("");
              return;
            }
            const targetQuery =
              activeIdx >= 0 && options[activeIdx] ? options[activeIdx].query : trimmed;
            if (onSubmitEnter) onSubmitEnter(targetQuery);
            else onSelect(targetQuery);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {isSuggesting && (
        <span className="ac-input-spinner" aria-hidden="true" data-testid="suggest-spinner" />
      )}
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
      {open && (options.length > 0 || value.trim().length > 0) && (
        <ul className="ac-dropdown" role="listbox">
          {options.map((opt, idx) => (
            <li key={`${opt.query}-${idx}`} role="option" aria-selected={idx === activeIdx}>
              <button
                type="button"
                className={`ac-dropdown-item ${idx === activeIdx ? "is-focused" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setOpen(false);
                  onSelect(opt.query);
                }}
              >
                <span className="ac-dd-name">{opt.label}</span>
                <span className="ac-dd-meta tabular">{opt.subtitle}</span>
              </button>
            </li>
          ))}
          {value.trim().length > 0 && (
            <li role="option" aria-selected={activeIdx === -1}>
              <button
                type="button"
                className="ac-dropdown-item is-direct"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setOpen(false);
                  const q = value.trim();
                  if (onSubmitEnter) onSubmitEnter(q);
                  else onSelect(q);
                }}
              >
                <span className="ac-dd-name">&ldquo;{value.trim()}&rdquo; 전체 테크 통합 검색</span>
                <span className="ac-dd-meta">Enter ↵</span>
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

interface ParametricConfiguratorProps {
  compiled: CompiledSelectionView;
  side: "a" | "b";
  compact?: boolean;
  onChange: (next: ParametricSelection) => void;
}

function SelectChevronSvg() {
  return (
    <svg className="ac-select-chevron" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M2.5 4.25L6 7.75L9.5 4.25"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ParametricConfigurator({ compiled, side, compact = false, onChange }: ParametricConfiguratorProps) {
  const { selection, available } = compiled;
  const hasSubModels = available.subModels.length >= 2;
  const hasProcs = available.processors.length >= 1;
  const hasGpus = available.gpus.length >= 1;
  const hasRams = available.ramOptionsGb.length >= 1;
  const hasStorages = available.storageOptionsGb.length >= 1;
  const hasPanels = available.panelOptions.length >= 2;
  const hasExtras = available.extraAxes.length >= 1;

  const hasAnyMatrix = hasProcs || hasGpus || hasRams || hasStorages || hasPanels || hasExtras;
  if (!hasSubModels && !hasAnyMatrix) return null;

  const update = (patch: Partial<ParametricSelection>) => {
    onChange({ ...selection, ...patch });
  };

  return (
    <div
      className={`ac-config-panel ${compact ? "is-compact" : ""}`}
      data-testid={`config-panel-${side}`}
    >
      {/* Tier 1: Physical Submodel Segmented Switcher */}
      {hasSubModels && (
        <div
          className="ac-submodel-seg"
          role="tablist"
          aria-label="세부 모델 폼팩터 선택"
          data-testid={`submodel-bar-${side}`}
        >
          {available.subModels.map((sm) => {
            const active = sm.id === selection.subModelId;
            return (
              <button
                key={sm.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`ac-submodel-btn ${active ? "is-active" : ""}`}
                onClick={() =>
                  onChange({
                    subModelId: sm.id,
                    processorId: undefined,
                    gpuId: undefined,
                    ramGb: selection.ramGb,
                    storageGb: selection.storageGb,
                    panelId: undefined,
                  })
                }
                data-testid={`submodel-tab-${side}-${sm.id}`}
              >
                {sm.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Tier 2: Multi-Dimensional Inline Spec Selectors */}
      {hasAnyMatrix && (
        <div className={`ac-config-grid ${compact ? "is-compact" : ""}`} data-testid={`config-grid-${side}`}>
          {hasProcs && (
            <label className="ac-config-item">
              <span className="ac-config-label">칩셋</span>
              <span className="ac-config-select-box">
                <select
                  className="ac-select ac-config-select tabular"
                  value={selection.processorId ?? ""}
                  onChange={(e) =>
                    update({
                      processorId: e.target.value,
                      gpuId: undefined,
                    })
                  }
                  disabled={available.processors.length <= 1}
                  data-testid={`cfg-processor-${side}`}
                >
                  {available.processors.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <SelectChevronSvg />
              </span>
            </label>
          )}

          {hasGpus && (
            <label className="ac-config-item">
              <span className="ac-config-label">그래픽</span>
              <span className="ac-config-select-box">
                <select
                  className="ac-select ac-config-select tabular"
                  value={selection.gpuId ?? ""}
                  onChange={(e) => update({ gpuId: e.target.value })}
                  disabled={available.gpus.length <= 1}
                  data-testid={`cfg-gpu-${side}`}
                >
                  {available.gpus.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>
                <SelectChevronSvg />
              </span>
            </label>
          )}

          {hasRams && (
            <label className="ac-config-item">
              <span className="ac-config-label">메모리</span>
              <span className="ac-config-select-box">
                <select
                  className="ac-select ac-config-select tabular"
                  value={selection.ramGb ?? ""}
                  onChange={(e) => update({ ramGb: Number(e.target.value) })}
                  disabled={available.ramOptionsGb.length <= 1}
                  data-testid={`cfg-ram-${side}`}
                >
                  {available.ramOptionsGb.map((gb) => (
                    <option key={gb} value={gb}>
                      {gb}GB
                    </option>
                  ))}
                </select>
                <SelectChevronSvg />
              </span>
            </label>
          )}

          {hasStorages && (
            <label className="ac-config-item">
              <span className="ac-config-label">저장공간</span>
              <span className="ac-config-select-box">
                <select
                  className="ac-select ac-config-select tabular"
                  value={selection.storageGb ?? ""}
                  onChange={(e) => update({ storageGb: Number(e.target.value) })}
                  disabled={available.storageOptionsGb.length <= 1}
                  data-testid={`cfg-storage-${side}`}
                >
                  {available.storageOptionsGb.map((gb) => (
                    <option key={gb} value={gb}>
                      {formatStorageCompact(gb)}
                    </option>
                  ))}
                </select>
                <SelectChevronSvg />
              </span>
            </label>
          )}

          {hasPanels && (
            <label className="ac-config-item">
              <span className="ac-config-label">패널</span>
              <span className="ac-config-select-box">
                <select
                  className="ac-select ac-config-select tabular"
                  value={selection.panelId ?? ""}
                  onChange={(e) => update({ panelId: e.target.value })}
                  data-testid={`cfg-panel-${side}`}
                >
                  {available.panelOptions.map((pn) => (
                    <option key={pn.id} value={pn.id}>
                      {pn.label}
                    </option>
                  ))}
                </select>
                <SelectChevronSvg />
              </span>
            </label>
          )}

          {available.extraAxes.map((ax) => (
            <label key={ax.id} className="ac-config-item">
              <span className="ac-config-label">{ax.label}</span>
              <span className="ac-config-select-box">
                <select
                  className="ac-select ac-config-select tabular"
                  value={selection.extraSelections?.[ax.id] ?? ax.options[0]?.id ?? ""}
                  onChange={(e) =>
                    update({
                      extraSelections: {
                        ...(selection.extraSelections ?? {}),
                        [ax.id]: e.target.value,
                      },
                    })
                  }
                  data-testid={`cfg-extra-${side}-${ax.id}`}
                >
                  {ax.options.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <SelectChevronSvg />
              </span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export function RefurbWorkbench({ initialEmbed = false }: RefurbWorkbenchProps) {
  const [embedMode, setEmbedMode] = useState(initialEmbed);
  const [viewMode, setViewMode] = useState<"home" | "sheet">(initialEmbed ? "sheet" : "home");
  const [kreamPreview, setKreamPreview] = useState(false);
  const [kreamTab, setKreamTab] = useState<KreamTabKey>("space3d");

  // Search inputs
  const [homeQuery, setHomeQuery] = useState("");
  const [navSearchInput, setNavSearchInput] = useState("");
  const [showComparePicker, setShowComparePicker] = useState(false);
  const [compareAddInput, setCompareAddInput] = useState("");
  const [editingSlot, setEditingSlot] = useState<"A" | "B" | null>(null);
  const [slotInput, setSlotInput] = useState("");

  // Resolved states (100% open-world search, zero hardcoded seeds)
  const [stateA, setStateA] = useState<ResolveResult | null>(null);
  const [stateB, setStateB] = useState<ResolveResult | null>(null);
  const [queryA, setQueryA] = useState<string>("");
  const [queryB, setQueryB] = useState<string>("");
  const [trimIdA, setTrimIdA] = useState<string>("");
  const [trimIdB, setTrimIdB] = useState<string>("");
  const [selectionA, setSelectionA] = useState<ParametricSelection | null>(null);
  const [selectionB, setSelectionB] = useState<ParametricSelection | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMode, setLoadingMode] = useState<"solo" | "compare">("solo");
  const [loadingStep, setLoadingStep] = useState<0 | 1 | 2>(0);
  const [loadingQueryLabel, setLoadingQueryLabel] = useState("");
  const [stageFocus, setStageFocus] = useState<StageFocusSpec | null>(null);
  const [showStickyCompare, setShowStickyCompare] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const compareHeaderRef = useRef<HTMLDivElement | null>(null);

  // Advance live analysis stage indicator while `/api/v1/spec` is fetching
  useEffect(() => {
    if (!loading) {
      setLoadingStep(0);
      return;
    }
    setLoadingStep(0);
    const t1 = setTimeout(() => setLoadingStep(1), 650);
    const t2 = setTimeout(() => setLoadingStep(2), 1900);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [loading, loadingQueryLabel]);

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
    setQueryA("");
    setQueryB("");
    setTrimIdA("");
    setTrimIdB("");
    setSelectionA(null);
    setSelectionB(null);
    setShowComparePicker(false);
    setEditingSlot(null);
    setKreamPreview(false);
    setStageFocus(null);
    setShowStickyCompare(false);
    setNavSearchInput("");
    syncUrl("", "", false);
  }, [syncUrl]);

  const resolveSingle = useCallback(
    async (rawQuery: string, forceRefresh = false): Promise<ResolveResult> => {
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

      const fetchSpecOnce = async (bypass: boolean) => {
        const qs = `q=${encodeURIComponent(clean)}&sv=${SPEC_SCHEMA_VERSION}${bypass ? "&refresh=1" : ""}`;
        const res = await fetch(`/api/v1/spec?${qs}`, {
          method: "GET",
          cache: bypass ? "no-store" : "default",
          headers: { Accept: "application/json" },
        });
        if (!res.ok) return null;
        return (await res.json()) as {
          status?: string;
          source?: "catalog" | "d1" | "gemini" | "workers-ai";
          unverifiedFallback?: boolean;
          device?: ResolveResult extends { status: "found" } ? ResolveResult["device"] : never;
          universal?: UniversalDeviceSpec;
          pinnedTrimId?: string;
          query?: string;
          reason?: string;
          suggestions?: ReturnType<typeof buildCatalogSuggestions>;
        };
      };

      let json = await fetchSpecOnce(forceRefresh);
      if (!json) {
        return {
          status: "not_found",
          query: clean,
          reason: "기기 정보를 조회하지 못했습니다. 아래 대표 기기로 조회해 보세요.",
          suggestions: buildCatalogSuggestions(clean),
        };
      }

      // If any legacy pre-V10 contamination sneaks past an edge proxy, force a fresh V10 resolve once
      if (!forceRefresh && json.status === "found" && hasLegacyContamination(json.universal)) {
        const retried = await fetchSpecOnce(true);
        if (retried) json = retried;
      }

      if (json.status === "found" && json.universal && json.device) {
        return {
          status: "found",
          source: json.source ?? "gemini",
          unverifiedFallback: Boolean(json.unverifiedFallback),
          device: json.device,
          universal: json.universal,
          pinnedTrimId: json.pinnedTrimId ?? json.universal.trims[0]?.id ?? "standard",
        };
      }

      return {
        status: "not_found",
        query: json.query ?? clean,
        reason: json.reason ?? "정식 출시 기기를 확인하지 못했습니다.",
        suggestions: json.suggestions ?? buildCatalogSuggestions(clean),
      };
    },
    []
  );

  const runLookup = useCallback(
    async (rawA: string, rawB: string, opts: { skipPush?: boolean; forceRefresh?: boolean } = {}) => {
      const qA = rawA.trim();
      const qB = rawB.trim();
      if (!qA && !qB) return;

      const finalA = qA || qB;
      const finalB = qA ? qB : "";
      const forceRefresh = Boolean(opts.forceRefresh);

      setViewMode("sheet");
      setShowComparePicker(false);
      setEditingSlot(null);
      setCompareAddInput("");
      setNavSearchInput("");
      setStageFocus(null);
      setQueryA(finalA);
      setQueryB(finalB);
      if (!opts.skipPush) syncUrl(finalA, finalB, false);

      const isCompareAdd = Boolean(finalB && stateA?.status === "found" && !forceRefresh);
      setLoadingMode(isCompareAdd ? "compare" : "solo");
      setLoadingQueryLabel(isCompareAdd ? finalB : finalB ? `${finalA} vs ${finalB}` : finalA);
      if (!isCompareAdd) {
        setStateA(null);
        setStateB(null);
      }
      setLoading(true);
      try {
        const [resA, resB] = await Promise.all([
          resolveSingle(finalA, forceRefresh),
          finalB
            ? (async () => {
                if (!isCompareAdd) await new Promise((r) => setTimeout(r, 450));
                return resolveSingle(finalB, forceRefresh);
              })()
            : Promise.resolve(null),
        ]);
        setStateA(resA);
        if (resA.status === "found") {
          setTrimIdA(resA.pinnedTrimId);
          setSelectionA(
            resA.universal.defaultSelection ??
              (resA.universal.subModels?.[0] ? { subModelId: resA.universal.subModels[0].id } : null)
          );
        }
        setStateB(resB);
        if (resB && resB.status === "found") {
          setTrimIdB(resB.pinnedTrimId);
          setSelectionB(
            resB.universal.defaultSelection ??
              (resB.universal.subModels?.[0] ? { subModelId: resB.universal.subModels[0].id } : null)
          );
        } else if (!resB) {
          setTrimIdB("");
          setSelectionB(null);
        }
      } finally {
        setLoading(false);
        setLoadingQueryLabel("");
      }
    },
    [resolveSingle, syncUrl, stateA]
  );

  // Read URL params (`?q=`, `?a=&b=`, `?embed=1`, `?kream=1`, `?refresh=1`) on mount & popstate
  useEffect(() => {
    const readUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const isEmbed = initialEmbed || params.get("embed") === "1" || params.get("embed") === "true";
      if (isEmbed) setEmbedMode(true);
      if (params.get("kream") === "1") setKreamPreview(true);
      const refresh = params.get("refresh") === "1" || params.get("refresh") === "true";

      const a = (params.get("a") ?? "").trim();
      const b = (params.get("b") ?? "").trim();
      const q = (params.get("q") ?? "").trim();

      if (a && b) {
        void runLookup(a, b, { skipPush: true, forceRefresh: refresh });
      } else if (q || a) {
        void runLookup(q || a, "", { skipPush: true, forceRefresh: refresh });
      } else if (isEmbed) {
        void runLookup("Apple MacBook Pro 14 (M4, 2024)", "", { skipPush: true });
      } else {
        setViewMode("home");
      }
    };
    readUrl();
    window.addEventListener("popstate", readUrl);
    return () => window.removeEventListener("popstate", readUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEmbed]);

  const rawUniversalA = stateA && stateA.status === "found" ? stateA.universal : null;
  const rawUniversalB = stateB && stateB.status === "found" ? stateB.universal : null;

  const compiledA = useMemo(
    () => (rawUniversalA ? compileSelection(rawUniversalA, selectionA) : null),
    [rawUniversalA, selectionA]
  );
  const compiledB = useMemo(
    () => (rawUniversalB ? compileSelection(rawUniversalB, selectionB) : null),
    [rawUniversalB, selectionB]
  );

  const universalA = compiledA?.spec ?? rawUniversalA;
  const universalB = compiledB?.spec ?? rawUniversalB;

  const viewA = useMemo(
    () =>
      universalA
        ? {
            trim: {
              id: universalA.trims[0]?.id ?? trimIdA ?? "selected",
              label: compiledA?.trimSummaryLabel ?? universalA.trims[0]?.label ?? "기본 구성",
            },
            heroMetrics: universalA.heroMetrics,
            quantBars: universalA.quantBars,
            specGroups: universalA.specGroups,
            space3d: universalA.space3d,
          }
        : null,
    [universalA, compiledA, trimIdA]
  );
  const viewB = useMemo(
    () =>
      universalB
        ? {
            trim: {
              id: universalB.trims[0]?.id ?? trimIdB ?? "selected",
              label: compiledB?.trimSummaryLabel ?? universalB.trims[0]?.label ?? "기본 구성",
            },
            heroMetrics: universalB.heroMetrics,
            quantBars: universalB.quantBars,
            specGroups: universalB.specGroups,
            space3d: universalB.space3d,
          }
        : null,
    [universalB, compiledB, trimIdB]
  );

  const isCompare = Boolean(universalA && universalB && viewA && viewB);
  const hasNotFound =
    (stateA !== null && stateA.status === "not_found") ||
    (stateB !== null && stateB.status === "not_found");

  // Show sticky compare bar ONLY AFTER main compare device header has completely scrolled above viewport!
  useEffect(() => {
    if (!isCompare || typeof window === "undefined") {
      setShowStickyCompare(false);
      return;
    }
    const headerEl = compareHeaderRef.current;
    if (!headerEl || typeof IntersectionObserver === "undefined") {
      setShowStickyCompare(false);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setShowStickyCompare(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
      },
      { threshold: 0 }
    );
    io.observe(headerEl);
    return () => io.disconnect();
  }, [isCompare, universalA, universalB, kreamPreview]);

  // Suggested compare chips from relatedModels (100% open-world, zero hardcoded catalog!)
  const rivalChips = useMemo<Array<{ label: string; query: string }>>(() => {
    if (!universalA) return [];
    return universalA.relatedModels.slice(0, 4).map((m) => ({ label: m, query: m }));
  }, [universalA]);

  const allSources = useMemo(() => {
    const set = new Set<string>();
    universalA?.sources.forEach((s) => set.add(s));
    universalB?.sources.forEach((s) => set.add(s));
    return Array.from(set).join(" · ");
  }, [universalA, universalB]);

  // Strict slotKey-aligned 1:1 Hero Metrics pairing
  const pairedHeroMetrics = useMemo<
    Array<{ mA: UniversalHeroMetric | null; mB: UniversalHeroMetric | null; diff: NumericDiffResult | null }>
  >(() => {
    if (!viewA) return [];
    if (!isCompare || !viewB) {
      return viewA.heroMetrics.slice(0, 4).map((m) => ({ mA: m, mB: null, diff: null }));
    }
    const mapB = new Map(viewB.heroMetrics.map((m) => [m.slotKey, m]));
    const usedB = new Set<string>();
    return [0, 1, 2, 3]
      .map((idx) => {
        const mA = viewA.heroMetrics[idx] ?? null;
        let mB: UniversalHeroMetric | null = null;
        if (mA && mapB.has(mA.slotKey)) {
          mB = mapB.get(mA.slotKey)!;
          usedB.add(mB.slotKey);
        } else {
          const fallbackB = viewB.heroMetrics[idx] ?? null;
          if (fallbackB && !usedB.has(fallbackB.slotKey)) {
            mB = fallbackB;
            usedB.add(fallbackB.slotKey);
          }
        }
        const sameSlot = Boolean(mA && mB && mA.slotKey === mB.slotKey);
        const diff = sameSlot ? compareQuant(mA?.quant, mB?.quant) : null;
        return { mA, mB, diff };
      })
      .filter((p) => p.mA || p.mB);
  }, [viewA, viewB, isCompare]);

  // Strict slotKey-aligned 1:1 Quant Bars pairing
  const pairedQuantBars = useMemo<
    Array<{ bA: UniversalQuantBar | null; bB: UniversalQuantBar | null; diff: NumericDiffResult | null }>
  >(() => {
    if (!viewA) return [];
    if (!isCompare || !viewB) {
      return viewA.quantBars.map((b) => ({ bA: b, bB: null, diff: null }));
    }
    const mapB = new Map(viewB.quantBars.map((b) => [b.slotKey, b]));
    const usedB = new Set<string>();
    const len = Math.max(viewA.quantBars.length, viewB.quantBars.length);
    return Array.from({ length: len })
      .map((_, idx) => {
        const bA = viewA.quantBars[idx] ?? null;
        let bB: UniversalQuantBar | null = null;
        if (bA && mapB.has(bA.slotKey)) {
          bB = mapB.get(bA.slotKey)!;
          usedB.add(bB.slotKey);
        } else {
          const fallbackB = viewB.quantBars[idx] ?? null;
          if (fallbackB && !usedB.has(fallbackB.slotKey)) {
            bB = fallbackB;
            usedB.add(fallbackB.slotKey);
          }
        }
        const diff = compareQuantBars(bA, bB);
        return { bA, bB, diff };
      })
      .filter((p) => p.bA || p.bB);
  }, [viewA, viewB, isCompare]);

  const pairedSpecGroups = useMemo<
    Array<{ title: string; groupA: UniversalSpecGroup | null; groupB: UniversalSpecGroup | null }>
  >(() => {
    if (!viewA) return [];
    if (!isCompare || !viewB) {
      return viewA.specGroups.map((g) => ({ title: g.title, groupA: g, groupB: null }));
    }
    const maxLen = Math.max(viewA.specGroups.length, viewB.specGroups.length);
    const out: Array<{ title: string; groupA: UniversalSpecGroup | null; groupB: UniversalSpecGroup | null }> = [];
    for (let i = 0; i < maxLen; i++) {
      const gA = viewA.specGroups[i] ?? null;
      const gB = viewB.specGroups[i] ?? null;
      const title = gA?.title ?? gB?.title ?? "배터리 및 연결";
      out.push({ title, groupA: gA, groupB: gB });
    }
    return out;
  }, [viewA, viewB, isCompare]);

  const handleKreamTabClick = (tab: KreamTabKey) => {
    setKreamTab(tab);
    const targetId =
      tab === "space3d"
        ? "sec-stage-anchor"
        : tab === "spec"
        ? "sec-bench"
        : tab === "inspect"
        ? "sec-inspect"
        : "sec-kream-price";
    const el = document.getElementById(targetId);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const scrollStageIntoViewIfNeeded = useCallback(() => {
    const el = document.getElementById("sec-stage-anchor");
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.top < 72 || rect.bottom > window.innerHeight - 20) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, []);

  const handleToggleHeroFocus = useCallback(
    (mA: UniversalHeroMetric, mB?: UniversalHeroMetric | null) => {
      if (!universalA) return;
      const focusKey = `hero:${mA.slotKey}`;
      if (stageFocus?.metricId === focusKey) {
        setStageFocus(null);
        return;
      }
      const ref = mA.focus3d ?? inferMetricFocus3D(mA.slotKey, mA.quant.unit, universalA.space3d);
      const useDyn =
        Boolean(ref.dynamicY) &&
        mA.quant.numericValue !== null &&
        mA.quant.numericValue > 0;
      setStageFocus({
        metricId: focusKey,
        label: mA.label,
        mode: useDyn ? "performance" : ref.mode,
        axisIndex: useDyn ? 1 : ref.axisIndex,
        dynamicY: useDyn
          ? {
              label: mA.label,
              unit: mA.quant.unit,
              higherIsBetter: mA.quant.higherIsBetter,
              primaryValue: mA.quant.numericValue!,
              secondaryValue: mB?.quant.numericValue ?? null,
            }
          : null,
      });
    },
    [universalA, stageFocus]
  );

  const handleToggleBarFocus = useCallback(
    (bA: UniversalQuantBar, bB?: UniversalQuantBar | null) => {
      if (!universalA) return;
      const focusKey = `bar:${bA.slotKey}`;
      if (stageFocus?.metricId === focusKey) {
        setStageFocus(null);
        return;
      }
      const ref = bA.focus3d ?? inferMetricFocus3D(bA.slotKey, bA.unit, universalA.space3d);
      const useDyn = Boolean(ref.dynamicY) && bA.numericValue > 0;
      setStageFocus({
        metricId: focusKey,
        label: bA.label,
        mode: useDyn ? "performance" : ref.mode,
        axisIndex: useDyn ? 1 : ref.axisIndex,
        dynamicY: useDyn
          ? {
              label: bA.label,
              unit: bA.unit,
              higherIsBetter: bA.higherIsBetter,
              primaryValue: bA.numericValue,
              secondaryValue: bB?.numericValue ?? null,
            }
          : null,
      });
      scrollStageIntoViewIfNeeded();
    },
    [universalA, stageFocus, scrollStageIntoViewIfNeeded]
  );

  // ============================================================================
  // VIEW 1: GENERAL TECH UNIVERSAL SEARCH HOME (`/`)
  // ============================================================================
  if (viewMode === "home" && !embedMode) {
    return (
      <div ref={shellRef} className="ac-home-shell" data-testid="ac-home-screen">
        {loading && (
          <div className="ac-top-progress" role="progressbar" aria-label="스펙 검색 진행 중" data-testid="top-progress-bar" />
        )}
        <div className="ac-home-wrap">
          <div className="ac-home-wordmark" data-testid="ac-wordmark">
            DELTA<span className="ac-wordmark-dot">.</span>
          </div>

          <h1 className="ac-home-title" data-testid="ac-home-title">
            테크 기기 성능, 실측 데이터로 정확히 읽다.
          </h1>
          <p className="ac-home-sub">
            노트북 · 스마트폰 · 카메라 · 오디오 · 모니터 · GPU까지 — 모델명 하나로 공인 실측 스펙과 3D 체급을 한눈에 확인하세요.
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
                placeholder="노트북, 스마트폰, 카메라, 오디오, GPU 등 모든 테크 기기 검색"
                ariaLabel="전체 테크 기기 통합 검색"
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

          <div className="ac-home-pills" aria-label="카테고리별 대표 기기 바로보기">
            {HOME_EXAMPLE_QUERIES.map((item) => (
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
  // VIEW 2: COMPACT ONE-GLANCE 980px SPEC SHEET + OPTIONAL KREAM EMBED FRAME
  // ============================================================================
  const ANALYSIS_STEPS = [
    "① 정식 모델 · 세대 식별",
    "② 실측 벤치마크 · 제원 수집",
    "③ 동급 3D 체급 공간 배치",
  ] as const;

  const renderSpecSheetBody = () => (
    <>
      {loading && (loadingMode === "solo" || !universalA) ? (
        <section className="ac-loading-stage" data-testid="ac-loading-panel" aria-live="polite">
          <div className="ac-analysis-head">
            <div className="ac-analysis-status">
              <span className="ac-analysis-spinner" aria-hidden="true" />
              <h1 className="ac-analysis-title" data-testid="loading-headline">
                &ldquo;{loadingQueryLabel}&rdquo;의 공식 제원과 실측 데이터를 검색하고 있습니다...
              </h1>
            </div>
            <ol className="ac-analysis-steps" aria-label="실시간 스펙 분석 진행 단계">
              {ANALYSIS_STEPS.map((stepText, idx) => {
                const stateClass =
                  idx < loadingStep ? "is-done" : idx === loadingStep ? "is-active" : "is-pending";
                return (
                  <li key={stepText} className={`ac-analysis-step ${stateClass}`} data-testid={`loading-step-${idx}`}>
                    <span className="ac-step-indicator" aria-hidden="true">
                      {idx < loadingStep ? "✓" : idx === loadingStep ? "●" : "○"}
                    </span>
                    <span>{stepText}</span>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="ac-skel-stage" />
          <div className="ac-skel-kpis">
            <div className="ac-skel-box" />
            <div className="ac-skel-box" />
            <div className="ac-skel-box" />
            <div className="ac-skel-box" />
          </div>
          <div className="ac-skel-bars">
            <div className="ac-skel-bar-card" />
            <div className="ac-skel-bar-card" />
            <div className="ac-skel-bar-card" />
          </div>
        </section>
      ) : hasNotFound ? (
        <section className="ac-notfound" data-testid="not-found-panel">
          {(
            [
              stateA && stateA.status === "not_found" ? { slot: "A" as const, data: stateA } : null,
              stateB && stateB.status === "not_found" ? { slot: "B" as const, data: stateB } : null,
            ].filter(Boolean) as Array<{ slot: "A" | "B"; data: Extract<ResolveResult, { status: "not_found" }> }>
          ).map(({ slot, data }) => (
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
                      if (slot === "A") void runLookup(s.canonicalName, universalB ? universalB.canonicalName : "");
                      else void runLookup(universalA ? universalA.canonicalName : "", s.canonicalName);
                    }}
                  >
                    {s.canonicalName} <span aria-hidden="true">›</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>
      ) : (
        universalA &&
        viewA && (
          <>
            {/* ============================================================
                A. DEVICE HEADER + [실시간 재검색 ↻] + RELATED CHIPS + TRIM SELECT
               ============================================================ */}
            {!isCompare ? (
              <div className="ac-solo-header" data-testid="ac-solo-header">
                <div className="ac-solo-header-main">
                  <div className="ac-solo-title-col">
                    <div className="ac-head-meta">
                      <span className="ac-head-tag">
                        {universalA.categoryLabel} · {universalA.brand} · {universalA.releaseYear}년 출시
                      </span>
                      {!embedMode && (
                        <button
                          type="button"
                          className="ac-refresh-btn"
                          onClick={() => void runLookup(queryA || universalA.canonicalName, "", { forceRefresh: true })}
                          data-testid="refresh-spec-btn"
                          title="캐시 우회 실시간 재검색"
                        >
                          실시간 재검색 ↻
                        </button>
                      )}
                    </div>
                    <h1 className="ac-device-title is-solo" data-testid="device-title-primary">
                      {universalA.canonicalName}
                    </h1>

                    {universalA.relatedModels.length > 0 && (
                      <div className="ac-related-row" aria-label="세대 및 파생 모델 전환" data-testid="related-models-row">
                        <span className="ac-related-label">다른 세대 · 파생</span>
                        {universalA.relatedModels.map((rel) => (
                          <button
                            key={rel}
                            type="button"
                            className="ac-related-chip"
                            data-testid="related-model-chip"
                            onClick={() => void runLookup(rel, "")}
                          >
                            {rel}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="ac-solo-controls">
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

                {/* V4.0 2-Tier Parametric Submodel + Option Matrix Configurator */}
                {compiledA && (
                  <ParametricConfigurator
                    compiled={compiledA}
                    side="a"
                    onChange={(next) => setSelectionA(next)}
                  />
                )}

                {showComparePicker && (
                  <div className="ac-compare-picker" data-testid="compare-picker-panel">
                    <div className="ac-picker-input-row">
                      <DeviceAutocompleteInput
                        value={compareAddInput}
                        placeholder="비교할 기기 모델명 검색 (모든 테크 카테고리 지원)..."
                        ariaLabel="비교 기기 추가 검색"
                        testId="compare-picker-input"
                        autoFocus
                        onChange={setCompareAddInput}
                        onSelect={(q) => void runLookup(universalA.canonicalName, q)}
                        onSubmitEnter={(q) => {
                          if (q) void runLookup(universalA.canonicalName, q);
                        }}
                      />
                    </div>
                    {rivalChips.length > 0 && (
                      <div className="ac-picker-rivals">
                        <span className="ac-picker-label">세대 · 파생 빠른 비교</span>
                        <div className="ac-picker-chips">
                          {rivalChips.map((rival) => (
                            <button
                              key={rival.query}
                              type="button"
                              className="ac-solo-pill is-sm"
                              onClick={() => void runLookup(universalA.canonicalName, rival.query)}
                            >
                              vs {rival.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div ref={compareHeaderRef} className="ac-header-block" data-testid="ac-device-header">
                <div className="ac-grid is-2col">
                  {/* Column A */}
                  <div className="ac-head-col">
                    <div className="ac-head-meta">
                      <span className="ac-head-tag">
                        기기 A · {universalA.categoryLabel}
                      </span>
                      {!embedMode && (
                        <div className="ac-head-actions">
                          <button
                            type="button"
                            className="ac-refresh-btn"
                            onClick={() =>
                              void runLookup(
                                queryA || universalA.canonicalName,
                                queryB || universalB?.canonicalName || "",
                                { forceRefresh: true }
                              )
                            }
                            data-testid="refresh-spec-btn"
                          >
                            실시간 재검색 ↻
                          </button>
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
                        </div>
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
                          onSelect={(q) => void runLookup(q, universalB ? universalB.canonicalName : "")}
                          onSubmitEnter={(q) => {
                            if (q) void runLookup(q, universalB ? universalB.canonicalName : "");
                          }}
                        />
                      </div>
                    ) : (
                      <h1 className="ac-device-title" data-testid="device-title-primary">
                        {universalA.canonicalName}
                      </h1>
                    )}

                    {compiledA ? (
                      <ParametricConfigurator
                        compiled={compiledA}
                        side="a"
                        compact
                        onChange={(next) => setSelectionA(next)}
                      />
                    ) : (
                      <div className="ac-select-wrap">
                        <select
                          className="ac-select tabular"
                          aria-label={`${universalA.canonicalName} 사양 선택`}
                          value={viewA.trim.id}
                          onChange={(e) => setTrimIdA(e.target.value)}
                          data-testid="select-trim-a"
                        >
                          {universalA.trims.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                        <SelectChevronSvg />
                      </div>
                    )}
                  </div>

                  {/* Column B */}
                  {universalB && viewB && (
                    <div className="ac-head-col">
                      <div className="ac-head-meta">
                        <span className="ac-head-tag">
                          기기 B · {universalB.categoryLabel}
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
                              onClick={() => void runLookup(universalA.canonicalName, "")}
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
                            onSelect={(q) => void runLookup(universalA.canonicalName, q)}
                            onSubmitEnter={(q) => {
                              if (q) void runLookup(universalA.canonicalName, q);
                            }}
                          />
                        </div>
                      ) : (
                        <h2 className="ac-device-title" data-testid="device-title-secondary">
                          {universalB.canonicalName}
                        </h2>
                      )}

                      {compiledB ? (
                        <ParametricConfigurator
                          compiled={compiledB}
                          side="b"
                          compact
                          onChange={(next) => setSelectionB(next)}
                        />
                      ) : (
                        <div className="ac-select-wrap">
                          <select
                            className="ac-select tabular"
                            aria-label={`${universalB.canonicalName} 사양 선택`}
                            value={viewB.trim.id}
                            onChange={(e) => setTrimIdB(e.target.value)}
                            data-testid="select-trim-b"
                          >
                            {universalB.trims.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                          <SelectChevronSvg />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Inline Live Compare Analysis Banner */}
            {loading && loadingMode === "compare" && (
              <div className="ac-compare-loading-banner" data-testid="ac-compare-loading-banner" aria-live="polite">
                <div className="ac-analysis-status">
                  <span className="ac-analysis-spinner" aria-hidden="true" />
                  <span className="ac-compare-loading-text">
                    &ldquo;{loadingQueryLabel}&rdquo;의 공식 제원과 실측 데이터를 검색하고 있습니다...
                  </span>
                </div>
                <ol className="ac-analysis-steps is-inline">
                  {ANALYSIS_STEPS.map((stepText, idx) => {
                    const stateClass =
                      idx < loadingStep ? "is-done" : idx === loadingStep ? "is-active" : "is-pending";
                    return (
                      <li key={stepText} className={`ac-analysis-step ${stateClass}`}>
                        <span className="ac-step-indicator" aria-hidden="true">
                          {idx < loadingStep ? "✓" : idx === loadingStep ? "●" : "○"}
                        </span>
                        <span>{stepText}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            {/* ============================================================
                B. PURE 1-OR-2 DEVICE 3D STAGE (#F5F5F7, ZERO PEER CLUTTER)
               ============================================================ */}
            <div id="sec-stage-anchor" className="ac-stage-band">
              <SpecStage3D
                primary={universalA}
                primaryTrimId={viewA.trim.id}
                secondary={universalB}
                secondaryTrimId={viewB?.trim.id ?? null}
                focus={stageFocus}
                onClearFocus={() => setStageFocus(null)}
              />
            </div>

            {/* ============================================================
                C. ONE-GLANCE 4-COL BIG CALLOUT BAR — WINNER BLUE / LOSER GRAY + PURE %
               ============================================================ */}
            <section className="ac-section ac-section-summary" aria-labelledby="sec-summary" data-testid="sec-summary">
              <div className="ac-section-head-row">
                <h2 id="sec-summary" className="ac-section-title">
                  핵심 지표 요약
                </h2>
                <span className="ac-section-hint">지표 클릭 시 해당 축으로 3D 그래프 포커스</span>
              </div>

              {!isCompare ? (
                <div className="ac-solo-kpi-grid" data-testid="solo-kpi-4col">
                  {pairedHeroMetrics.map(({ mA }, idx) => {
                    if (!mA) return null;
                    const isActive = stageFocus?.metricId === `hero:${mA.slotKey}`;
                    return (
                      <button
                        key={mA.slotKey}
                        type="button"
                        className={`ac-callout-cell is-interactive ${isActive ? "is-focused" : ""}`}
                        onClick={() => handleToggleHeroFocus(mA, null)}
                        aria-pressed={isActive}
                        data-testid={`hero-metric-card-${idx}`}
                        data-active={isActive ? "true" : "false"}
                      >
                        <div className="ac-callout-kicker-row">
                          <span className="ac-callout-kicker">{mA.label}</span>
                          {isActive && <span className="ac-3d-badge">3D 기준</span>}
                        </div>
                        <div className="ac-big-num is-compact-solo tabular">{mA.displayValue}</div>
                        <p className="ac-callout-sub">{mA.subLabel}</p>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="ac-compare-callout-stack">
                  {pairedHeroMetrics.map(({ mA, mB, diff }, idx) => {
                    const isActive = Boolean(mA && stageFocus?.metricId === `hero:${mA.slotKey}`);
                    return (
                      <div
                        key={mA?.slotKey ?? mB?.slotKey ?? idx}
                        role="button"
                        tabIndex={0}
                        className={`ac-callout-row ac-grid is-2col is-interactive ${isActive ? "is-focused" : ""}`}
                        onClick={() => mA && handleToggleHeroFocus(mA, mB)}
                        onKeyDown={(e) => {
                          if ((e.key === "Enter" || e.key === " ") && mA) {
                            e.preventDefault();
                            handleToggleHeroFocus(mA, mB);
                          }
                        }}
                        aria-pressed={isActive}
                        data-testid={`hero-metric-card-${idx}`}
                        data-active={isActive ? "true" : "false"}
                      >
                        <div className="ac-callout-cell">
                          {mA && (
                            <>
                              <div className={`ac-big-num tabular ${sideToneClass("a", diff)}`}>
                                <span>{mA.displayValue}</span>
                                {renderDeltaBadge("a", diff)}
                                {isActive && <span className="ac-3d-badge">3D 기준</span>}
                              </div>
                              <p className="ac-callout-sub">
                                {mA.label} · {mA.subLabel}
                              </p>
                            </>
                          )}
                        </div>
                        <div className="ac-callout-cell">
                          {mB && (
                            <>
                              <div className={`ac-big-num tabular ${sideToneClass("b", diff)}`}>
                                <span>{mB.displayValue}</span>
                                {renderDeltaBadge("b", diff)}
                              </div>
                              <p className="ac-callout-sub">
                                {mB.label} · {mB.subLabel}
                              </p>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* ============================================================
                D. QUANTITATIVE GAUGE BARS — WINNER BLUE / LOSER GRAY + PURE %
               ============================================================ */}
            <section className="ac-section" aria-labelledby="sec-bench" data-testid="sec-bench">
              <div className="ac-section-head-row">
                <h2 id="sec-bench" className="ac-section-title">
                  정량 체급 · 벤치마크
                </h2>
                <span className="ac-section-hint">항목 클릭 시 3D 축 연동</span>
              </div>

              {!isCompare ? (
                <div className="ac-solo-bench-grid">
                  {pairedQuantBars.map(({ bA }, idx) => {
                    if (!bA) return null;
                    const val = bA.barValue ?? bA.numericValue;
                    const pct = Math.min(100, Math.max(8, Math.round((val / Math.max(bA.ceiling, val, 1)) * 100)));
                    const isActive = stageFocus?.metricId === `bar:${bA.slotKey}`;
                    return (
                      <button
                        key={bA.slotKey}
                        type="button"
                        className={`ac-bench-col is-interactive ${isActive ? "is-focused" : ""}`}
                        onClick={() => handleToggleBarFocus(bA, null)}
                        aria-pressed={isActive}
                        data-testid={`quant-bar-card-${idx}`}
                        data-active={isActive ? "true" : "false"}
                      >
                        <div className="ac-callout-kicker-row">
                          <h3 className="ac-row-label">{bA.label}</h3>
                          {isActive && <span className="ac-3d-badge">3D 기준</span>}
                        </div>
                        <div className="ac-bench-head tabular">
                          <span className="ac-bench-score is-winner">{bA.displayValue}</span>
                        </div>
                        <div className="ac-bar-track">
                          <div className="ac-bar-fill is-winner" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="ac-bench-src">{bA.source}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="ac-section-stack">
                  {pairedQuantBars.map(({ bA, bB, diff }, idx) => {
                    const sharedCeiling = Math.max(
                      bA?.ceiling ?? 1,
                      bB?.ceiling ?? 1,
                      bA?.barValue ?? bA?.numericValue ?? 1,
                      bB?.barValue ?? bB?.numericValue ?? 1
                    );
                    const pctA = bA
                      ? Math.min(100, Math.max(8, Math.round(((bA.barValue ?? bA.numericValue) / sharedCeiling) * 100)))
                      : 0;
                    const pctB = bB
                      ? Math.min(100, Math.max(8, Math.round(((bB.barValue ?? bB.numericValue) / sharedCeiling) * 100)))
                      : 0;
                    const rowLabel = bA?.label ?? bB?.label ?? "";
                    const isActive = Boolean(bA && stageFocus?.metricId === `bar:${bA.slotKey}`);

                    return (
                      <div
                        key={bA?.slotKey ?? bB?.slotKey ?? idx}
                        role="button"
                        tabIndex={0}
                        className={`ac-spec-group is-interactive ${isActive ? "is-focused" : ""}`}
                        onClick={() => bA && handleToggleBarFocus(bA, bB)}
                        onKeyDown={(e) => {
                          if ((e.key === "Enter" || e.key === " ") && bA) {
                            e.preventDefault();
                            handleToggleBarFocus(bA, bB);
                          }
                        }}
                        aria-pressed={isActive}
                        data-testid={`quant-bar-card-${idx}`}
                        data-active={isActive ? "true" : "false"}
                      >
                        <div className="ac-callout-kicker-row">
                          <h3 className="ac-row-label">{rowLabel}</h3>
                          {isActive && <span className="ac-3d-badge">3D 기준</span>}
                        </div>
                        <div className="ac-grid is-2col">
                          <div className="ac-bench-col">
                            {bA && (
                              <>
                                <div className="ac-bench-head tabular">
                                  <span className={`ac-bench-score ${sideToneClass("a", diff)}`}>
                                    {bA.displayValue}
                                  </span>
                                  {renderDeltaBadge("a", diff)}
                                </div>
                                <div className="ac-bar-track">
                                  <div className={`ac-bar-fill ${barToneClass("a", diff)}`} style={{ width: `${pctA}%` }} />
                                </div>
                                <span className="ac-bench-src">{bA.source}</span>
                              </>
                            )}
                          </div>
                          <div className="ac-bench-col">
                            {bB && (
                              <>
                                <div className="ac-bench-head tabular">
                                  <span className={`ac-bench-score ${sideToneClass("b", diff)}`}>
                                    {bB.displayValue}
                                  </span>
                                  {renderDeltaBadge("b", diff)}
                                </div>
                                <div className="ac-bar-track">
                                  <div className={`ac-bar-fill ${barToneClass("b", diff)}`} style={{ width: `${pctB}%` }} />
                                </div>
                                <span className="ac-bench-src">{bB.source}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* ============================================================
                E. DOMAIN-FIXED SPEC GROUPS (ZERO BLANK CELLS)
               ============================================================ */}
            {pairedSpecGroups.map(({ title, groupA, groupB }, gIdx) => (
              <section key={`${title}-${gIdx}`} className="ac-section" aria-labelledby={`sec-spec-${gIdx}`}>
                <h2 id={`sec-spec-${gIdx}`} className="ac-section-title">
                  {title}
                </h2>

                {!isCompare && groupA ? (
                  <dl className="ac-solo-dl">
                    {groupA.rows.map((row) => (
                      <div key={row.key} className="ac-solo-row">
                        <dt className="ac-solo-dt">{row.label}</dt>
                        <dd className="ac-solo-dd">
                          <div className="tabular">{row.value}</div>
                          {row.sub && <p className="ac-spec-sub">{row.sub}</p>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <div className="ac-section-stack">
                    {Array.from({
                      length: Math.max(groupA?.rows.length ?? 0, groupB?.rows.length ?? 0),
                    }).map((_, rIdx) => {
                      const rA = groupA?.rows[rIdx] ?? null;
                      const rB = groupB?.rows[rIdx] ?? null;
                      if (!rA && !rB) return null;
                      const diff = compareQuant(rA?.quant, rB?.quant);
                      const rowHeading = rA?.label ?? rB?.label ?? "";

                      return (
                        <div key={`${gIdx}-${rIdx}`} className="ac-spec-group">
                          <h3 className="ac-row-label">{rowHeading}</h3>
                          <div className="ac-grid is-2col">
                            <div className="ac-spec-val">
                              {rA && (
                                <>
                                  <div className={`tabular ${diff ? sideToneClass("a", diff) : ""}`}>{rA.value}</div>
                                  <div className="ac-delta-strip">{renderDeltaBadge("a", diff)}</div>
                                  {rA.sub && <p className="ac-spec-sub">{rA.sub}</p>}
                                </>
                              )}
                            </div>
                            <div className="ac-spec-val">
                              {rB && (
                                <>
                                  <div className={`tabular ${diff ? sideToneClass("b", diff) : ""}`}>{rB.value}</div>
                                  <div className="ac-delta-strip">{renderDeltaBadge("b", diff)}</div>
                                  {rB.sub && <p className="ac-spec-sub">{rB.sub}</p>}
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ))}

            {/* ============================================================
                F. HARDWARE & REFURB INSPECTION CHECKPOINTS (3 ITEMS)
               ============================================================ */}
            <section className="ac-section" aria-labelledby="sec-inspect" data-testid="refurb-inspection">
              <h2 id="sec-inspect" className="ac-section-title">
                하드웨어 · 중고 체크포인트
              </h2>

              {!isCompare ? (
                <dl className="ac-solo-dl">
                  {universalA.checkPoints.slice(0, 3).map((pt, idx) => (
                    <div key={pt.id} className="ac-solo-row" data-testid={`inspect-row-${idx}`}>
                      <dt className="ac-solo-dt">{pt.label}</dt>
                      <dd className="ac-solo-dd">
                        <div className="ac-inspect-title">{pt.value}</div>
                        <p className="ac-spec-sub">{pt.detail}</p>
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <div className="ac-section-stack">
                  {[0, 1, 2].map((idx) => {
                    const ptA = universalA.checkPoints[idx];
                    const ptB = universalB?.checkPoints[idx];
                    if (!ptA && !ptB) return null;
                    const label = ptA?.label ?? ptB?.label ?? "";
                    return (
                      <div key={idx} className="ac-spec-group" data-testid={`inspect-row-${idx}`}>
                        <h3 className="ac-row-label">{label}</h3>
                        <div className="ac-grid is-2col">
                          <div className="ac-spec-val">
                            {ptA && (
                              <>
                                <div className="ac-inspect-title">{ptA.value}</div>
                                <p className="ac-spec-sub">{ptA.detail}</p>
                              </>
                            )}
                          </div>
                          <div className="ac-spec-val">
                            {ptB && (
                              <>
                                <div className="ac-inspect-title">{ptB.value}</div>
                                <p className="ac-spec-sub">{ptB.detail}</p>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* ============================================================
                G. FOOTER LINKS (DANAWA + KREAM, HIDDEN IN /embed)
               ============================================================ */}
            {!embedMode && (
              <footer className="ac-footer" data-testid="ac-footer">
                <div className={`ac-grid ${isCompare ? "is-2col" : "is-1col"}`}>
                  <div className="ac-ext-links">
                    <a
                      href={buildUniversalDanawaUrl(universalA)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ac-kream-link"
                      data-testid="danawa-link-a"
                    >
                      다나와 최저가 · 상세정보 <span aria-hidden="true">›</span>
                    </a>
                    <a
                      href={buildUniversalKreamUrl(universalA)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ac-kream-link"
                      data-testid="kream-link-a"
                    >
                      KREAM 시세 보기 <span aria-hidden="true">›</span>
                    </a>
                  </div>
                  {isCompare && universalB && (
                    <div className="ac-ext-links">
                      <a
                        href={buildUniversalDanawaUrl(universalB)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ac-kream-link"
                        data-testid="danawa-link-b"
                      >
                        다나와 최저가 · 상세정보 <span aria-hidden="true">›</span>
                      </a>
                      <a
                        href={buildUniversalKreamUrl(universalB)}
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
    </>
  );

  return (
    <div
      ref={shellRef}
      className={`ac-sheet-shell ${embedMode ? "is-embed" : ""} ${kreamPreview && !embedMode ? "is-kream-preview" : ""}`}
      data-embed={embedMode ? "true" : "false"}
      data-kream-preview={kreamPreview && !embedMode ? "true" : "false"}
      data-mode={isCompare ? "compare" : "solo"}
      data-testid="ac-compare-sheet"
    >
      {/* VIEWPORT-TOP 2px APPLE BLUE PROGRESS BAR */}
      {loading && (
        <div className="ac-top-progress" role="progressbar" aria-label="스펙 검색 진행 중" data-testid="top-progress-bar" />
      )}

      {/* 1. ALWAYS-READY TOP NAV WITH INTEGRATED SEARCH + [KREAM 탑재 뷰] SWITCH */}
      {!embedMode && (
        <header className="ac-topnav" data-testid="ac-topnav">
          <div className="ac-container ac-topnav-inner">
            <button type="button" className="ac-wordmark-btn" onClick={goHome} data-testid="ac-logo-home">
              DELTA<span className="ac-wordmark-dot">.</span>
            </button>

            <form
              className="ac-nav-search-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (navSearchInput.trim()) void runLookup(navSearchInput, "");
              }}
            >
              <DeviceAutocompleteInput
                value={navSearchInput}
                placeholder="다른 테크 기기 바로 검색 (카메라, 노트북, 오디오, GPU...)"
                ariaLabel="상단 통합 검색"
                testId="top-search-input"
                variant="nav"
                onChange={setNavSearchInput}
                onSelect={(val) => void runLookup(val, "")}
                onSubmitEnter={(val) => {
                  if (val) void runLookup(val, "");
                }}
              />
            </form>

            <button
              type="button"
              role="switch"
              aria-checked={kreamPreview}
              className={`ac-kream-switch ${kreamPreview ? "is-on" : ""}`}
              onClick={() => {
                setKreamPreview((prev) => !prev);
                setKreamTab("space3d");
              }}
              data-testid="kream-preview-toggle"
            >
              <span className="ac-kream-switch-track" aria-hidden="true">
                <span className="ac-kream-switch-knob" />
              </span>
              <span className="ac-kream-switch-label">KREAM 탑재 뷰</span>
            </button>
          </div>
        </header>
      )}

      {/* 1b. ZERO-FLOW STICKY COMPARE BAR — ONLY VISIBLE AFTER MAIN COMPARE HEADER SCROLLS OUT OF VIEW */}
      {isCompare && universalA && universalB && viewA && viewB && !kreamPreview && (
        <div className={`ac-sticky-anchor ${showStickyCompare ? "is-visible" : ""}`} aria-hidden={!showStickyCompare}>
          <div
            className="ac-sticky-bar"
            style={{
              WebkitBackdropFilter: "saturate(180%) blur(16px)",
              backdropFilter: "saturate(180%) blur(16px)",
            }}
            data-testid="ac-sticky-bar"
          >
            <div className="ac-container">
              <div className="ac-grid is-2col">
                <div className="ac-sticky-col">
                  <span className="ac-sticky-title">{universalA.shortName}</span>
                  <span className="ac-sticky-trim tabular">{viewA.trim.label}</span>
                </div>
                <div className="ac-sticky-col">
                  <span className="ac-sticky-title">{universalB.shortName}</span>
                  <span className="ac-sticky-trim tabular">{viewB.trim.label}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. MAIN SHEET — EITHER DIRECT APPLE SHEET OR KREAM DETAIL TAB EMBED PREVIEW */}
      {kreamPreview && !embedMode && universalA ? (
        <main className="kr-preview-shell" data-testid="kream-preview-frame">
          <div className="kr-preview-wrap">
            <div className="kr-chrome-bar">
              <div className="kr-chrome-left">
                <span className="kr-logo">KREAM</span>
                <span className="kr-crumb">
                  테크 <span aria-hidden="true">›</span> {universalA.categoryLabel}
                </span>
              </div>
              <div className="kr-chrome-right">
                <span className="kr-badge">DELTA. 스펙 · 3D 체급 모듈 탑재</span>
                <button
                  type="button"
                  className="kr-exit-btn"
                  onClick={() => setKreamPreview(false)}
                >
                  기본 뷰로 복귀
                </button>
              </div>
            </div>

            <div id="sec-kream-price" className="kr-product-head">
              <div className="kr-product-meta">
                <span className="kr-brand-link">{universalA.brand}</span>
                <span className="kr-cat-pill">{universalA.categoryLabel}</span>
                <span className="kr-verify-tag">정품 · 리퍼비시 검수 기준 연동</span>
              </div>
              <div className="kr-product-row">
                <div className="kr-product-titles">
                  <div className="kr-product-name">
                    {isCompare && universalB
                      ? `${universalA.canonicalName} vs ${universalB.canonicalName}`
                      : universalA.canonicalName}
                  </div>
                  <div className="kr-product-sub">
                    {viewA?.trim.label} · {universalA.releaseYear}년 정식 출시
                  </div>
                </div>
                <a
                  href={buildUniversalKreamUrl(universalA)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="kr-cta-btn"
                >
                  KREAM 실시간 시세 확인 ›
                </a>
              </div>
            </div>

            <div className="kr-tab-bar" role="tablist" aria-label="KREAM 상품 상세 탭">
              {(
                [
                  { key: "price", label: "체결 시세" },
                  { key: "spec", label: "실측 스펙" },
                  { key: "space3d", label: "3D 체급" },
                  { key: "inspect", label: "검수 기준" },
                ] as Array<{ key: KreamTabKey; label: string }>
              ).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={kreamTab === t.key}
                  className={`kr-tab-btn ${kreamTab === t.key ? "is-active" : ""}`}
                  onClick={() => handleKreamTabClick(t.key)}
                  data-testid={`kream-tab-${t.key}`}
                >
                  {t.label}
                  {t.key === "space3d" && <span className="kr-tab-dot" aria-hidden="true" />}
                </button>
              ))}
            </div>

            <div className="kr-embed-surface">
              <div className="kr-embed-inner">{renderSpecSheetBody()}</div>
              <div className="kr-embed-codebar tabular">
                <span className="kr-embed-codebar-label">Drop-in Embed Route</span>
                <code>
                  /embed?{isCompare && universalB
                    ? `a=${encodeURIComponent(universalA.canonicalName)}&b=${encodeURIComponent(universalB.canonicalName)}`
                    : `q=${encodeURIComponent(universalA.canonicalName)}`}
                </code>
              </div>
            </div>
          </div>
        </main>
      ) : (
        <main className="ac-main">
          <div className="ac-container">{renderSpecSheetBody()}</div>
        </main>
      )}
    </div>
  );
}
