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
import type { DeviceSpec, DeviceTrim, PinnedDeviceSnapshot, ResolveResult } from "@/lib/types";
import { SpecStage3D } from "./SpecStage3D";

const PIN_STORAGE_KEY = "delta:v2:pinned-device";

interface RefurbWorkbenchProps {
  initialEmbed?: boolean;
}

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

function fmtRamExpand(device: DeviceSpec, trim: DeviceTrim): string {
  const { slotType, standard, maxRamGb } = device.ramSpec;
  const st = trim.storageGb ? ` · SSD ${fmtStorage(trim.storageGb)}` : "";
  if (slotType === "sodimm_2slot") {
    return `${trim.ramGb}GB ${standard} · SODIMM 2슬롯 증설 가능 (최대 ${maxRamGb}GB)${st}`;
  }
  if (slotType === "sodimm_1slot") {
    return `${trim.ramGb}GB ${standard} · SODIMM 1슬롯 증설 가능 (최대 ${maxRamGb}GB)${st}`;
  }
  if (slotType === "vram_dedicated") {
    return `${trim.ramGb}GB 전용 VRAM · ${standard}`;
  }
  if (slotType === "soldered_unified") {
    return `${trim.ramGb}GB ${standard} · 온보드 통합(증설 불가)${st}`;
  }
  return `${trim.ramGb}GB ${standard} · 온보드 고정(증설 불가)${st}`;
}

function fmtDisplayLine(device: DeviceSpec): string {
  const d = device.display;
  if (!d.sizeInch || !d.panelType) {
    return "외장 모니터 연결 (본체 디스플레이 없음)";
  }
  const parts = [
    `${d.sizeInch.toFixed(1)}" ${d.panelType}`,
    d.resolution,
    d.refreshHz ? `${d.refreshHz}Hz` : null,
    d.brightnessNits ? `${d.brightnessNits} nits` : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

function fmtBatteryLine(device: DeviceSpec): string {
  const b = device.battery;
  if (!b.capacityWhOrMah) return b.chargingSpec;
  const cap =
    b.unit === "mAh"
      ? `${b.capacityWhOrMah.toLocaleString("ko-KR")} mAh`
      : b.unit === "W"
      ? `최대 ${b.capacityWhOrMah}W`
      : `${b.capacityWhOrMah} Wh`;
  return `${cap} · ${b.chargingSpec}`;
}

function loadPinned(): PinnedDeviceSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PinnedDeviceSnapshot>;
    if (!parsed?.slug || !parsed?.canonicalName) return null;
    return parsed as PinnedDeviceSnapshot;
  } catch {
    return null;
  }
}

function savePinned(snap: PinnedDeviceSnapshot | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!snap) window.localStorage.removeItem(PIN_STORAGE_KEY);
    else window.localStorage.setItem(PIN_STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // Ignore storage errors
  }
}

interface SearchBoxProps {
  value: string;
  placeholder: string;
  dotTone: "primary" | "secondary";
  testId: string;
  onChange: (val: string) => void;
  onCommit: (query: string) => void;
  onClear?: () => void;
}

function CompactSearchBox({
  value,
  placeholder,
  dotTone,
  testId,
  onChange,
  onCommit,
  onClear,
}: SearchBoxProps) {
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
    <div ref={wrapRef} className="v2-search-box">
      <span className={`v2-input-dot ${dotTone === "secondary" ? "is-secondary" : ""}`} aria-hidden="true" />
      <input
        type="text"
        className="v2-search-input"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        data-testid={testId}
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
            if (!trimmed) return;
            // If user typed an explicit custom/unreleased query, pass raw text so resolver handles it honestly
            const exactCat = matchCatalogDevice(trimmed);
            if (exactCat || options.length === 0 || inspectQueryIdentity(trimmed).contradictory) {
              onCommit(trimmed);
            } else {
              const pick = options[activeIdx];
              onCommit(pick ? pick.canonicalName : trimmed);
            }
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {value && onClear && (
        <button
          type="button"
          className="v2-clear-btn"
          aria-label="입력 지우기"
          onClick={() => {
            onClear();
            setOpen(false);
          }}
        >
          ×
        </button>
      )}
      {open && options.length > 0 && (
        <ul className="v2-dropdown" role="listbox">
          {options.map((opt, idx) => (
            <li key={opt.slug} role="option" aria-selected={idx === activeIdx}>
              <button
                type="button"
                className={`v2-dropdown-item ${idx === activeIdx ? "is-focused" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setOpen(false);
                  onCommit(opt.canonicalName);
                }}
              >
                <span className="v2-dd-name">{opt.canonicalName}</span>
                <span className="v2-dd-meta tabular">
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

const DEFAULT_PRIMARY = getCatalogDeviceBySlug("macbook-air-13-m1")!;

export function RefurbWorkbench({ initialEmbed = false }: RefurbWorkbenchProps) {
  const [embedMode, setEmbedMode] = useState(initialEmbed);
  const [inputA, setInputA] = useState(DEFAULT_PRIMARY.canonicalName);
  const [inputB, setInputB] = useState("");

  const [stateA, setStateA] = useState<ResolveResult>({
    status: "found",
    source: "catalog",
    device: DEFAULT_PRIMARY,
    pinnedTrimId: DEFAULT_PRIMARY.trims[0].id,
  });
  const [stateB, setStateB] = useState<ResolveResult | null>(null);

  const [trimIdA, setTrimIdA] = useState<string>(DEFAULT_PRIMARY.trims[0].id);
  const [trimIdB, setTrimIdB] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [pinned, setPinned] = useState<PinnedDeviceSnapshot | null>(null);

  const shellRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPinned(loadPinned());
  }, []);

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

    // 0ms client-side static catalog hit (zero spinner, zero RTT!)
    const localHit = matchCatalogDevice(clean);
    if (localHit) {
      return {
        status: "found",
        source: "catalog",
        device: localHit.device,
        pinnedTrimId: localHit.pinnedTrimId,
      };
    }

    // Fallback to server API (D1 v4: cache -> single Gemini 2.5 Flash 4.5s hard timeout)
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputA: clean }),
    });
    if (!res.ok) {
      return {
        status: "not_found",
        query: clean,
        reason: "기기 정보를 조회하지 못했습니다. 아래 카탈로그 모델로 조회해 보세요.",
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
      if (!qA) return;

      setInputA(qA);
      setInputB(qB);
      if (!opts.skipPush) syncUrl(qA, qB, false);

      // Instant zero-loading path if both A and (optional) B resolve synchronously from local catalog
      const hitA = matchCatalogDevice(qA);
      const hitB = qB ? matchCatalogDevice(qB) : null;
      if (hitA && (!qB || hitB)) {
        setStateA({ status: "found", source: "catalog", device: hitA.device, pinnedTrimId: hitA.pinnedTrimId });
        setTrimIdA(hitA.pinnedTrimId);
        setInputA(hitA.device.canonicalName);

        if (hitB) {
          setStateB({ status: "found", source: "catalog", device: hitB.device, pinnedTrimId: hitB.pinnedTrimId });
          setTrimIdB(hitB.pinnedTrimId);
          setInputB(hitB.device.canonicalName);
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
          resolveSingle(qA),
          qB ? resolveSingle(qB) : Promise.resolve(null),
        ]);
        setStateA(resA);
        if (resA.status === "found") {
          setTrimIdA(resA.pinnedTrimId);
          setInputA(resA.device.canonicalName);
        }
        setStateB(resB);
        if (resB && resB.status === "found") {
          setTrimIdB(resB.pinnedTrimId);
          setInputB(resB.device.canonicalName);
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
      }
    };
    readUrl();
    window.addEventListener("popstate", readUrl);
    return () => window.removeEventListener("popstate", readUrl);
  }, [initialEmbed, runLookup]);

  const deviceA = stateA.status === "found" ? stateA.device : null;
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
  const inspectionA = useMemo(() => (deviceA && trimA ? buildInspectionPoints(deviceA, trimA) : []), [deviceA, trimA]);
  const inspectionB = useMemo(() => (deviceB && trimB ? buildInspectionPoints(deviceB, trimB) : []), [deviceB, trimB]);

  const isPinnedA = Boolean(pinned && deviceA && pinned.slug === deviceA.slug);

  function togglePinPrimary() {
    if (!deviceA || !trimA) return;
    if (isPinnedA) {
      savePinned(null);
      setPinned(null);
      return;
    }
    const snap: PinnedDeviceSnapshot = {
      slug: deviceA.slug,
      canonicalName: deviceA.canonicalName,
      shortName: deviceA.shortName,
      category: deviceA.category,
      trimId: trimA.id,
      trimLabel: trimA.label,
      pinnedAt: new Date().toISOString(),
    };
    savePinned(snap);
    setPinned(snap);
  }

  function handleSwap() {
    if (!deviceA || !deviceB) return;
    void runLookup(deviceB.canonicalName, deviceA.canonicalName);
  }

  // Delta calculation helpers for Compare Mode 6-row spec sheet
  const weightDeltaText = useMemo(() => {
    if (!deviceA || !deviceB) return null;
    const diff = Math.round(deviceB.weightGrams - deviceA.weightGrams);
    if (Math.abs(diff) < 10) return "동급";
    return `${diff > 0 ? "+" : ""}${diff.toLocaleString("ko-KR")}g`;
  }, [deviceA, deviceB]);

  const batteryDeltaText = useMemo(() => {
    if (!deviceA || !deviceB) return null;
    if (
      deviceA.battery.unit !== deviceB.battery.unit ||
      deviceA.battery.capacityWhOrMah === null ||
      deviceB.battery.capacityWhOrMah === null
    ) {
      return null;
    }
    const diff = Math.round((deviceB.battery.capacityWhOrMah - deviceA.battery.capacityWhOrMah) * 10) / 10;
    if (Math.abs(diff) < 1) return "동급";
    return `${diff > 0 ? "+" : ""}${diff.toLocaleString("ko-KR")}${deviceA.battery.unit}`;
  }, [deviceA, deviceB]);

  const nitsDeltaText = useMemo(() => {
    if (!deviceA || !deviceB) return null;
    if (deviceA.display.brightnessNits === null || deviceB.display.brightnessNits === null) return null;
    const diff = Math.round(deviceB.display.brightnessNits - deviceA.display.brightnessNits);
    if (Math.abs(diff) < 20) return null;
    return `${diff > 0 ? "+" : ""}${diff} nits`;
  }, [deviceA, deviceB]);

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
    const aVal =
      trimA.benchmarks.gpuMetricKind === "metal" && trimB.benchmarks.gpuMetricKind === "timespy"
        ? Math.round(trimA.benchmarks.gpu3dMarkOrMetal / 4.8)
        : trimA.benchmarks.gpu3dMarkOrMetal;
    const bVal =
      trimB.benchmarks.gpuMetricKind === "metal" && trimA.benchmarks.gpuMetricKind === "timespy"
        ? Math.round(trimB.benchmarks.gpu3dMarkOrMetal / 4.8)
        : trimB.benchmarks.gpu3dMarkOrMetal;
    return computeRatioBadge(aVal, bVal, true);
  }, [trimA, trimB]);

  const hasNotFound = stateA.status === "not_found" || (stateB !== null && stateB.status === "not_found");

  return (
    <div ref={shellRef} className={`v2-shell ${embedMode ? "is-embed" : ""}`} data-embed={embedMode ? "true" : "false"}>
      {/* ====================================================================
          1. FIXED TOP CONTROL BAR (NEVER UNMOUNTS DURING LOADING OR NOT_FOUND)
         ==================================================================== */}
      <header className="v2-topbar" data-testid="v2-topbar">
        <div className="v2-wrap v2-topbar-inner">
          {!embedMode && (
            <button
              type="button"
              className="v2-brand"
              data-testid="v2-brand"
              onClick={() => void runLookup(DEFAULT_PRIMARY.canonicalName, "")}
            >
              DELTA<span className="v2-brand-dot">.</span>
            </button>
          )}

          <div className="v2-controls">
            <CompactSearchBox
              value={inputA}
              placeholder="내 기기 입력 (예: 씽크패드 T480, 맥북 에어 M1)"
              dotTone="primary"
              testId="input-primary"
              onChange={setInputA}
              onCommit={(q) => void runLookup(q, deviceB ? deviceB.canonicalName : "")}
              onClear={() => setInputA("")}
            />

            <button
              type="button"
              className="v2-swap-btn"
              onClick={handleSwap}
              disabled={!isCompare}
              aria-label="두 기기 자리 바꾸기"
              title="두 기기 자리 바꾸기"
              data-testid="swap-btn"
            >
              ⇄
            </button>

            <CompactSearchBox
              value={inputB}
              placeholder="비교할 리퍼 기기 선택 (또는 3D 점 클릭)"
              dotTone="secondary"
              testId="input-secondary"
              onChange={setInputB}
              onCommit={(q) => void runLookup(deviceA ? deviceA.canonicalName : inputA, q)}
              onClear={() => {
                setInputB("");
                setStateB(null);
                setTrimIdB("");
                if (deviceA) syncUrl(deviceA.canonicalName, "");
              }}
            />
          </div>

          {!embedMode && pinned && (
            <div className="v2-pin-capsule" data-testid="pinned-capsule">
              <button
                type="button"
                className="v2-pin-cap-btn"
                onClick={() => {
                  if (deviceA && deviceA.slug !== pinned.slug) {
                    void runLookup(pinned.canonicalName, deviceA.canonicalName);
                  } else {
                    void runLookup(pinned.canonicalName, "");
                  }
                }}
              >
                <span className="v2-pin-dot" aria-hidden="true" />
                <span>내 기기: {pinned.shortName}</span>
                {deviceA && deviceA.slug !== pinned.slug && (
                  <strong className="v2-pin-cmp-tag">1:1 비교</strong>
                )}
              </button>
              <button
                type="button"
                className="v2-pin-x"
                aria-label="고정 해제"
                onClick={() => {
                  savePinned(null);
                  setPinned(null);
                }}
              >
                ×
              </button>
            </div>
          )}
        </div>

        {/* Loading hairline bar (non-blocking, topbar NEVER disappears) */}
        {loading && <div className="v2-loading-line" role="progressbar" aria-label="데이터 조회 중" />}
      </header>

      {/* ====================================================================
          2. SLIM TRIM PILLS & QUICK PRESET STRIP
         ==================================================================== */}
      {!hasNotFound && deviceA && trimA && (
        <div className="v2-trim-bar" data-testid="v2-trim-bar">
          <div className={`v2-wrap v2-trim-grid ${isCompare ? "is-compare" : ""}`}>
            <div className="v2-trim-col">
              <div className="v2-trim-head">
                <h1 className="v2-device-h1" data-testid="device-title-primary">
                  {deviceA.canonicalName}
                </h1>
                {!embedMode && (
                  <button
                    type="button"
                    className={`v2-pin-toggle ${isPinnedA ? "is-pinned" : ""}`}
                    onClick={togglePinPrimary}
                    data-testid="pin-primary-btn"
                  >
                    {isPinnedA ? "✓ 내 기기 고정됨" : "내 기기로 고정"}
                  </button>
                )}
              </div>
              <div className="v2-pill-row" role="group" aria-label="내 기기 출고 트림 선택">
                {deviceA.trims.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`v2-chip tabular ${t.id === trimA.id ? "is-active" : ""}`}
                    onClick={() => setTrimIdA(t.id)}
                    data-testid={`trim-a-${t.id}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {isCompare && deviceB && trimB ? (
              <div className="v2-trim-col is-secondary">
                <div className="v2-trim-head">
                  <h2 className="v2-device-h1 is-secondary" data-testid="device-title-secondary">
                    {deviceB.canonicalName}
                  </h2>
                </div>
                <div className="v2-pill-row" role="group" aria-label="비교 리퍼 기기 출고 트림 선택">
                  {deviceB.trims.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`v2-chip tabular ${t.id === trimB.id ? "is-active-blue" : ""}`}
                      onClick={() => setTrimIdB(t.id)}
                      data-testid={`trim-b-${t.id}`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              !embedMode && (
                <div className="v2-trim-col v2-quick-presets">
                  <span className="v2-kicker">인기 리퍼 바로 비교</span>
                  <div className="v2-pill-row">
                    {[
                      { label: "ThinkPad T480", q: "Lenovo ThinkPad T480" },
                      { label: "MacBook Air M1", q: "Apple MacBook Air 13 (M1, 2020)" },
                      { label: "P14s Gen 5 vs P16v Gen 2", a: "Lenovo ThinkPad P14s Gen 5 (Intel)", b: "Lenovo ThinkPad P16v Gen 2" },
                      { label: "MacBook Pro M4", q: "Apple MacBook Pro 14 (M4, 2024)" },
                      { label: "Galaxy Book4 Pro", q: "Samsung Galaxy Book4 Pro 14" },
                    ]
                      .filter((preset) => !preset.q || preset.q !== deviceA.canonicalName)
                      .slice(0, 4)
                      .map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        className="v2-chip"
                        onClick={() => {
                          if (preset.a && preset.b) void runLookup(preset.a, preset.b);
                          else if (preset.q) void runLookup(deviceA.canonicalName, preset.q);
                        }}
                      >
                        {preset.a ? preset.label : `vs ${preset.label}`}
                      </button>
                    ))}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          3. MAIN CONTENT: NOT_FOUND NOTICE OR 1-SCREEN 58:42 SPLIT WORKBENCH
         ==================================================================== */}
      <main className="v2-main">
        <div className="v2-wrap">
          {hasNotFound ? (
            <section className="v2-notfound" data-testid="not-found-panel">
              {([
                stateA.status === "not_found" ? { slot: "A" as const, data: stateA } : null,
                stateB && stateB.status === "not_found" ? { slot: "B" as const, data: stateB } : null,
              ].filter(Boolean) as Array<{ slot: "A" | "B"; data: Extract<ResolveResult, { status: "not_found" }> }>).map(
                ({ slot, data }) => (
                  <div key={slot} className="v2-notfound-block">
                    <span className="v2-kicker">정식 출시 모델 미확인</span>
                    <h1 className="v2-notfound-title">
                      &lsquo;{data.query}&rsquo;에 해당하는 정식 출시 기기를 찾을 수 없습니다.
                    </h1>
                    <p className="v2-notfound-reason">{data.reason}</p>
                    <div className="v2-notfound-sugs">
                      <span className="v2-kicker">바로 조회 가능한 정식 출시 모델</span>
                      <div className="v2-pill-row">
                        {data.suggestions.map((s) => (
                          <button
                            key={s.slug}
                            type="button"
                            className="v2-chip"
                            data-testid="not-found-suggestion"
                            onClick={() => {
                              if (slot === "A") void runLookup(s.canonicalName, deviceB ? deviceB.canonicalName : "");
                              else void runLookup(deviceA ? deviceA.canonicalName : inputA, s.canonicalName);
                            }}
                          >
                            {s.canonicalName}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )
              )}
            </section>
          ) : (
            deviceA &&
            trimA && (
              <div className="v2-split-board" data-testid="v2-split-board">
                {/* LEFT 58%: INTERACTIVE WHITE 3D SPATIAL POSITIONING */}
                <div className="v2-split-left">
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

                {/* RIGHT 42%: KREAM x APPLE COMPARE 6-ROW SPEC & REFURB INSPECTION SHEET */}
                <section className="v2-sheet" aria-label="스펙 및 리퍼비시 검수 시트" data-testid="v2-spec-sheet">
                  {/* A. 3-Axis Official Benchmark Summary Bar */}
                  <div className="v2-bench-strip" data-testid="bench-summary-strip">
                    <div className="v2-section-head">
                      <span className="v2-section-title">공인 벤치마크 3축</span>
                      <span className="v2-source-meta">{deviceA.sources.join(" · ")}</span>
                    </div>

                    <div className="v2-bench-grid">
                      {/* 1. Single-Core */}
                      <div className="v2-bench-cell" data-testid="bench-single">
                        <span className="v2-bench-label">
                          {deviceA.category === "gpu" ? "VRAM 용량" : "싱글코어 (GB6)"}
                        </span>
                        <div className="v2-bench-vals tabular">
                          <strong>
                            {deviceA.category === "gpu"
                              ? `${trimA.ramGb}GB`
                              : `${fmtNum(trimA.benchmarks.gb6Single)}점`}
                          </strong>
                          {isCompare && trimB && (
                            <>
                              <span className="v2-vs-sep">vs</span>
                              <strong className="is-blue">
                                {deviceB?.category === "gpu"
                                  ? `${trimB.ramGb}GB`
                                  : `${fmtNum(trimB.benchmarks.gb6Single)}점`}
                              </strong>
                              {singleRatio && singleRatio.winner !== "tie" && (
                                <span className={`v2-ratio-tag ${singleRatio.winner === "secondary" ? "is-blue" : ""}`}>
                                  {singleRatio.label}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {/* 2. Multi-Core */}
                      <div className="v2-bench-cell" data-testid="bench-multi">
                        <span className="v2-bench-label">
                          {deviceA.category === "gpu"
                            ? "OpenCL 연산"
                            : trimA.benchmarks.multiMetricKind === "cb_r23_multi"
                            ? "멀티 (CB R23)"
                            : "멀티 (GB6)"}
                        </span>
                        <div className="v2-bench-vals tabular">
                          <strong>{fmtNum(trimA.benchmarks.cbR23MultiOrGb6Multi)}점</strong>
                          {isCompare && trimB && (
                            <>
                              <span className="v2-vs-sep">vs</span>
                              <strong className="is-blue">{fmtNum(trimB.benchmarks.cbR23MultiOrGb6Multi)}점</strong>
                              {multiRatio && multiRatio.winner !== "tie" && (
                                <span className={`v2-ratio-tag ${multiRatio.winner === "secondary" ? "is-blue" : ""}`}>
                                  {multiRatio.label}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {/* 3. Graphics */}
                      <div className="v2-bench-cell" data-testid="bench-gpu">
                        <span className="v2-bench-label">
                          {trimA.benchmarks.gpuMetricKind === "metal"
                            ? "그래픽 (Metal)"
                            : trimA.benchmarks.gpuMetricKind === "timespy"
                            ? "그래픽 (Time Spy)"
                            : "그래픽 (GPU)"}
                        </span>
                        <div className="v2-bench-vals tabular">
                          <strong>{fmtNum(trimA.benchmarks.gpu3dMarkOrMetal)}점</strong>
                          {isCompare && trimB && (
                            <>
                              <span className="v2-vs-sep">vs</span>
                              <strong className="is-blue">{fmtNum(trimB.benchmarks.gpu3dMarkOrMetal)}점</strong>
                              {gpuRatio && gpuRatio.winner !== "tie" && (
                                <span className={`v2-ratio-tag ${gpuRatio.winner === "secondary" ? "is-blue" : ""}`}>
                                  {gpuRatio.label}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* B. Core 6-Row Hardware Specs (`01` ~ `06`, tabular-nums) */}
                  <div className="v2-specs-block" data-testid="core-6-specs">
                    <div className="v2-section-head">
                      <span className="v2-section-title">핵심 하드웨어 제원</span>
                      {isCompare && deviceB && (
                        <span className="v2-col-legend">
                          <i className="v2-dot dot-primary" /> {deviceA.shortName} ·{" "}
                          <i className="v2-dot dot-secondary" /> {deviceB.shortName}
                        </span>
                      )}
                    </div>

                    <dl className="v2-spec-list">
                      {/* 01 프로세서 */}
                      <div className="v2-spec-row" data-testid="spec-row-01">
                        <dt className="v2-spec-dt">
                          <span className="v2-idx tabular">01</span> 프로세서
                        </dt>
                        <dd className={`v2-spec-dd ${isCompare ? "is-compare" : ""}`}>
                          <span className="v2-val-a">{trimA.cpu}</span>
                          {isCompare && trimB && <span className="v2-val-b">{trimB.cpu}</span>}
                        </dd>
                      </div>

                      {/* 02 그래픽 */}
                      <div className="v2-spec-row" data-testid="spec-row-02">
                        <dt className="v2-spec-dt">
                          <span className="v2-idx tabular">02</span> 그래픽
                        </dt>
                        <dd className={`v2-spec-dd ${isCompare ? "is-compare" : ""}`}>
                          <span className="v2-val-a">{trimA.gpu}</span>
                          {isCompare && trimB && <span className="v2-val-b">{trimB.gpu}</span>}
                        </dd>
                      </div>

                      {/* 03 메모리 · 확장성 */}
                      <div className="v2-spec-row" data-testid="spec-row-03">
                        <dt className="v2-spec-dt">
                          <span className="v2-idx tabular">03</span> 메모리 · 확장성
                        </dt>
                        <dd className={`v2-spec-dd tabular ${isCompare ? "is-compare" : ""}`}>
                          <span className="v2-val-a">{fmtRamExpand(deviceA, trimA)}</span>
                          {isCompare && deviceB && trimB && (
                            <span className="v2-val-b">{fmtRamExpand(deviceB, trimB)}</span>
                          )}
                        </dd>
                      </div>

                      {/* 04 디스플레이 */}
                      <div className="v2-spec-row" data-testid="spec-row-04">
                        <dt className="v2-spec-dt">
                          <span className="v2-idx tabular">04</span> 디스플레이
                        </dt>
                        <dd className={`v2-spec-dd tabular ${isCompare ? "is-compare" : ""}`}>
                          <span className="v2-val-a">{fmtDisplayLine(deviceA)}</span>
                          {isCompare && deviceB && (
                            <span className="v2-val-b">
                              {fmtDisplayLine(deviceB)}
                              {nitsDeltaText && <em className="v2-inline-delta">{nitsDeltaText}</em>}
                            </span>
                          )}
                        </dd>
                      </div>

                      {/* 05 배터리 정격 용량 */}
                      <div className="v2-spec-row" data-testid="spec-row-05">
                        <dt className="v2-spec-dt">
                          <span className="v2-idx tabular">05</span>{" "}
                          {deviceA.battery.unit === "W" ? "전력 · 전원" : "배터리 정격 용량"}
                        </dt>
                        <dd className={`v2-spec-dd tabular ${isCompare ? "is-compare" : ""}`}>
                          <span className="v2-val-a">{fmtBatteryLine(deviceA)}</span>
                          {isCompare && deviceB && (
                            <span className="v2-val-b">
                              {fmtBatteryLine(deviceB)}
                              {batteryDeltaText && <em className="v2-inline-delta">{batteryDeltaText}</em>}
                            </span>
                          )}
                        </dd>
                      </div>

                      {/* 06 무게 */}
                      <div className="v2-spec-row" data-testid="spec-row-06">
                        <dt className="v2-spec-dt">
                          <span className="v2-idx tabular">06</span> 무게
                        </dt>
                        <dd className={`v2-spec-dd tabular ${isCompare ? "is-compare" : ""}`}>
                          <span className="v2-val-a">{fmtWeight(deviceA.weightGrams)}</span>
                          {isCompare && deviceB && (
                            <span className="v2-val-b">
                              {fmtWeight(deviceB.weightGrams)}
                              {weightDeltaText && <em className="v2-inline-delta">{weightDeltaText}</em>}
                            </span>
                          )}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {/* C. Refurbished Inspection Points (3 Hardware-Derived Lines) */}
                  <div className="v2-inspect-block" data-testid="refurb-inspection-block">
                    <div className="v2-section-head">
                      <span className="v2-section-title">
                        리퍼비시 검수 포인트{" "}
                        {isCompare && deviceB ? `(${deviceB.shortName} 기준)` : ""}
                      </span>
                      <span className="v2-source-meta">
                        {(isCompare && deviceB ? deviceB : deviceA).display.panelType
                          ? `${(isCompare && deviceB ? deviceB : deviceA).display.panelType} 패널`
                          : "하드웨어 실물 기준"}
                      </span>
                    </div>

                    <div className="v2-inspect-list">
                      {(isCompare && deviceB ? inspectionB : inspectionA).map((pt) => (
                        <div key={pt.id} className="v2-inspect-row" data-testid={`inspect-${pt.id}`}>
                          <div className="v2-inspect-top">
                            <span className="v2-inspect-label">{pt.label}</span>
                            <span className={`v2-inspect-val tone-${pt.tone}`}>{pt.value}</span>
                          </div>
                          <p className="v2-inspect-detail">{pt.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* D. Single Clean KREAM Refurbished CTA (Hidden in /embed mode) */}
                  {!embedMode && (
                    <div className="v2-cta-bar">
                      <a
                        href={buildKreamSearchUrl(isCompare && deviceB ? deviceB : deviceA, isCompare && trimB ? trimB : trimA)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="v2-kream-cta"
                        data-testid="kream-refurb-cta"
                      >
                        KREAM 리퍼 · 실매물 보기 ↗
                      </a>
                    </div>
                  )}
                </section>
              </div>
            )
          )}
        </div>
      </main>
    </div>
  );
}
