import {
  buildInspectionPoints,
  getCategoryBenchmarkCeilings,
  isBrandCompatible,
  MASTER_CATALOG,
  type QueryGuardResult,
} from "./catalog";
import { extractBandwidthGbps, extractChargingWatts } from "./diff";
import { buildSpace3DScene } from "./space3d";
import type {
  DeviceCategory,
  DeviceSpec,
  DeviceTrim,
  InspectionPoint,
  MetricFocusRef,
  QuantMeta,
  TechDomain,
  UniversalDeviceSpec,
  UniversalHeroMetric,
  UniversalQuantBar,
  UniversalSpace3D,
  UniversalSpaceAxis,
  UniversalSpacePeer,
  UniversalSpecGroup,
  UniversalSpecRow,
  UniversalTrimOption,
} from "./types";
import { DOMAIN_LABELS } from "./types";

const VALID_DOMAINS = new Set<TechDomain>([
  "mac",
  "laptop",
  "desktop",
  "phone",
  "tablet",
  "umpc",
  "console",
  "camera",
  "audio",
  "monitor",
  "wearable",
  "gpu",
  "cpu",
  "other",
]);

export function slugifyTech(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "device";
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

function calibratedGpu(trim: DeviceTrim, category: DeviceCategory): number {
  if ((category === "mac" || category === "laptop") && trim.benchmarks.gpuMetricKind === "metal") {
    return Math.round(trim.benchmarks.gpu3dMarkOrMetal / 4.8);
  }
  return trim.benchmarks.gpu3dMarkOrMetal;
}

function fmtMultiLabel(device: DeviceSpec, trim: DeviceTrim): string {
  if (device.category === "gpu") return "Geekbench 6 OpenCL 연산";
  return trim.benchmarks.multiMetricKind === "cb_r23_multi"
    ? "Cinebench R23 멀티코어"
    : "Geekbench 6 멀티코어";
}

function fmtGpuLabel(trim: DeviceTrim): string {
  return trim.benchmarks.gpuMetricKind === "metal"
    ? "Geekbench 6 Metal 그래픽"
    : "3DMark Time Spy 그래픽";
}

function fmtRamLine(device: DeviceSpec, trim: DeviceTrim): { main: string; sub: string } {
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

function fmtPanelGamut(device: DeviceSpec): string {
  const d = device.display;
  if (!d.panelType) return "외장 디스플레이 규격에 따름";
  const parts = [d.panelType, d.refreshHz ? `${d.refreshHz}Hz` : null];
  if (d.panelType === "Mini-LED") parts.push("P3 광색역 · 10억 색상");
  else if (d.panelType === "OLED") parts.push("DCI-P3 100% 광색역");
  else if (device.brand === "Apple") parts.push("P3 광색역 · True Tone");
  else if (/p14s|p16v|x1-carbon|gram|zenbook|zephyrus/i.test(device.slug)) {
    parts.push("sRGB 100% (상위 옵션 DCI-P3)");
  } else {
    parts.push("sRGB 표준 색역 (패널 옵션별 상이)");
  }
  return parts.filter(Boolean).join(" · ");
}

function fmtPorts(device: DeviceSpec): string {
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

function discoverCatalogRelatedModels(device: DeviceSpec): string[] {
  const familyTokens = device.canonicalName
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !["apple", "samsung", "lenovo", "nvidia", "geforce"].includes(w));
  const head = familyTokens.slice(0, 2).join(" ");

  const siblings = MASTER_CATALOG.filter((d) => {
    if (d.slug === device.slug) return false;
    if (d.category !== device.category) return false;
    if (d.brand === device.brand && head && d.canonicalName.toLowerCase().includes(head)) return true;
    return false;
  })
    .sort((a, b) => b.releaseYear - a.releaseYear)
    .slice(0, 4)
    .map((d) => d.canonicalName);

  if (siblings.length >= 2) return siblings;

  const sameBrand = MASTER_CATALOG.filter(
    (d) => d.slug !== device.slug && d.category === device.category && d.brand === device.brand
  )
    .sort((a, b) => b.releaseYear - a.releaseYear)
    .slice(0, 4)
    .map((d) => d.canonicalName);

  return Array.from(new Set([...siblings, ...sameBrand])).slice(0, 4);
}

function buildHeroMetricsFromLegacy(device: DeviceSpec, trim: DeviceTrim): UniversalHeroMetric[] {
  const canUseMobility =
    device.display.brightnessNits !== null &&
    device.battery.capacityWhOrMah !== null &&
    device.battery.unit !== "W" &&
    device.weightGrams > 0;

  const multiLabel = fmtMultiLabel(device, trim);
  const m1: UniversalHeroMetric = {
    id: "primary-perf",
    label: multiLabel,
    displayValue: fmtNum(trim.benchmarks.cbR23MultiOrGb6Multi),
    subLabel: multiLabel,
    quant: {
      numericValue: trim.benchmarks.cbR23MultiOrGb6Multi,
      unit: "",
      higherIsBetter: true,
    },
    focus3d: { mode: "performance", axisIndex: 1 },
  };

  let m2: UniversalHeroMetric;
  if (device.category === "gpu") {
    m2 = {
      id: "secondary-perf",
      label: "그래픽 (3DMark Time Spy)",
      displayValue: fmtNum(trim.benchmarks.gpu3dMarkOrMetal),
      subLabel: "3DMark Time Spy Graphics 기준",
      quant: { numericValue: trim.benchmarks.gpu3dMarkOrMetal, unit: "", higherIsBetter: true },
      focus3d: { mode: "performance", axisIndex: 2 },
    };
  } else if (!device.display.sizeInch || !device.display.panelType) {
    m2 = {
      id: "secondary-perf",
      label: "디스플레이 출력",
      displayValue: "외장 출력",
      subLabel: "본체 내장 화면 없음 · 외장 모니터 연결",
      quant: { numericValue: null, unit: "nits", higherIsBetter: true },
      focus3d: { mode: "performance", axisIndex: 2 },
    };
  } else {
    const subParts = [
      `${device.display.sizeInch.toFixed(1)}형 ${device.display.panelType}`,
      device.display.refreshHz ? `${device.display.refreshHz}Hz` : null,
    ].filter(Boolean);
    m2 = {
      id: "secondary-perf",
      label: "최대 화면 밝기",
      displayValue: device.display.brightnessNits
        ? `${fmtNum(device.display.brightnessNits)} nits`
        : `${device.display.sizeInch.toFixed(1)}형`,
      subLabel: subParts.join(" · "),
      quant: {
        numericValue: device.display.brightnessNits,
        unit: "nits",
        higherIsBetter: true,
        spaceBeforeUnit: true,
      },
      focus3d: canUseMobility
        ? { mode: "mobility", axisIndex: 0 }
        : { mode: "performance", axisIndex: 1, dynamicY: true },
    };
  }

  let m3: UniversalHeroMetric;
  if (device.category === "gpu") {
    const tdp = device.battery.capacityWhOrMah;
    m3 = {
      id: "weight-or-power",
      label: "정격 소비전력 (TDP)",
      displayValue: tdp ? `${tdp} W` : "—",
      subLabel: device.battery.chargingSpec,
      quant: {
        numericValue: tdp,
        unit: "W",
        higherIsBetter: false,
        suffix: "저전력",
      },
      focus3d: { mode: "performance", axisIndex: 1, dynamicY: true },
    };
  } else {
    m3 = {
      id: "weight-or-power",
      label: "무게",
      displayValue: fmtWeight(device.weightGrams),
      subLabel: device.category === "phone" || device.category === "tablet" ? "본체 실측 무게" : "본체 기준 무게",
      quant: {
        numericValue: device.weightGrams,
        unit: "g",
        higherIsBetter: false,
        suffix: "가벼움",
      },
      focus3d: canUseMobility
        ? { mode: "mobility", axisIndex: 2 }
        : { mode: "performance", axisIndex: 1, dynamicY: true },
    };
  }

  let m4: UniversalHeroMetric;
  if (device.category === "gpu") {
    m4 = {
      id: "capacity",
      label: "전용 VRAM 용량",
      displayValue: `${trim.ramGb} GB`,
      subLabel: `${device.ramSpec.standard} 그래픽 메모리`,
      quant: {
        numericValue: trim.ramGb,
        unit: "GB",
        higherIsBetter: true,
        suffix: "용량",
        useMultiplierOnExactMultiple: true,
      },
      focus3d: { mode: "performance", axisIndex: 0 },
    };
  } else if (!device.battery.capacityWhOrMah) {
    m4 = {
      id: "capacity",
      label: "전원 및 충전",
      displayValue: "AC 전원",
      subLabel: device.battery.chargingSpec,
      quant: { numericValue: null, unit: "W", higherIsBetter: true },
      focus3d: { mode: "performance", axisIndex: 1 },
    };
  } else {
    const unit = device.battery.unit;
    const numStr = unit === "mAh" ? fmtNum(device.battery.capacityWhOrMah) : String(device.battery.capacityWhOrMah);
    m4 = {
      id: "capacity",
      label: unit === "W" ? "최대 소비전력" : "배터리 정격 용량",
      displayValue: `${numStr} ${unit}`,
      subLabel: device.battery.chargingSpec,
      quant: {
        numericValue: device.battery.capacityWhOrMah,
        unit,
        higherIsBetter: unit !== "W",
        spaceBeforeUnit: true,
      },
      focus3d: canUseMobility
        ? { mode: "mobility", axisIndex: 1 }
        : { mode: "performance", axisIndex: 1, dynamicY: true },
    };
  }

  return [m1, m2, m3, m4];
}

function buildQuantBarsFromLegacy(device: DeviceSpec, trim: DeviceTrim): UniversalQuantBar[] {
  const ceil = getCategoryBenchmarkCeilings(device.category);
  const bars: UniversalQuantBar[] = [];
  if (trim.benchmarks.gb6Single > 0) {
    bars.push({
      id: "single",
      label: "싱글코어 (Geekbench 6)",
      displayValue: fmtNum(trim.benchmarks.gb6Single),
      numericValue: trim.benchmarks.gb6Single,
      barValue: trim.benchmarks.gb6Single,
      unit: "pts",
      ceiling: Math.max(ceil.single, trim.benchmarks.gb6Single),
      higherIsBetter: true,
      source: device.sources[0] ?? "Geekbench 6 DB",
      focus3d: { mode: "performance", axisIndex: 0 },
    });
  }
  bars.push({
    id: "multi",
    label: fmtMultiLabel(device, trim),
    displayValue: fmtNum(trim.benchmarks.cbR23MultiOrGb6Multi),
    numericValue: trim.benchmarks.cbR23MultiOrGb6Multi,
    barValue: trim.benchmarks.cbR23MultiOrGb6Multi,
    unit: "pts",
    ceiling: Math.max(ceil.multi, trim.benchmarks.cbR23MultiOrGb6Multi),
    higherIsBetter: true,
    source: fmtMultiLabel(device, trim),
    focus3d: { mode: "performance", axisIndex: 1 },
  });
  const gpuCal = calibratedGpu(trim, device.category);
  bars.push({
    id: "gpu",
    label: fmtGpuLabel(trim),
    displayValue: fmtNum(trim.benchmarks.gpu3dMarkOrMetal),
    numericValue: trim.benchmarks.gpu3dMarkOrMetal,
    barValue: gpuCal,
    unit: "pts",
    ceiling: Math.max(ceil.gpuCalibrated, gpuCal),
    higherIsBetter: true,
    source: fmtGpuLabel(trim),
    focus3d: { mode: "performance", axisIndex: 2 },
  });
  return bars;
}

function buildSpecGroupsFromLegacy(device: DeviceSpec, trim: DeviceTrim): UniversalSpecGroup[] {
  const ram = fmtRamLine(device, trim);
  const bw = extractBandwidthGbps(device.ramSpec.standard);
  const chargeW = extractChargingWatts(device.battery.chargingSpec);

  return [
    {
      id: "chip",
      title: "칩 및 메모리",
      rows: [
        { key: "cpu", label: "프로세서", value: trim.cpu },
        { key: "gpu", label: "그래픽", value: trim.gpu },
        {
          key: "ram",
          label: "메모리 및 확장성",
          value: ram.main,
          sub: ram.sub,
          quant: {
            numericValue: trim.ramGb,
            unit: "GB",
            higherIsBetter: true,
            suffix: "용량",
            useMultiplierOnExactMultiple: true,
          },
        },
        ...(bw
          ? [
              {
                key: "bandwidth",
                label: "메모리 대역폭",
                value: `${bw} GB/s`,
                quant: { numericValue: bw, unit: "GB/s", higherIsBetter: true },
              },
            ]
          : []),
      ],
    },
    {
      id: "display",
      title: "디스플레이",
      rows: [
        {
          key: "screen",
          label: "화면 크기 및 해상도",
          value: device.display.sizeInch
            ? `${device.display.sizeInch.toFixed(1)}형 · ${device.display.resolution ?? ""}`
            : "외장 모니터 연결 (내장 디스플레이 없음)",
          quant: device.display.sizeInch
            ? { numericValue: device.display.sizeInch, unit: "형", higherIsBetter: true, tolerance: 0.05 }
            : undefined,
        },
        {
          key: "panel",
          label: "패널 · 주사율 · 색역",
          value: fmtPanelGamut(device),
          quant: device.display.refreshHz
            ? {
                numericValue: device.display.refreshHz,
                unit: "Hz",
                higherIsBetter: true,
                suffix: "주사율",
                useMultiplierOnExactMultiple: true,
              }
            : undefined,
        },
      ],
    },
    {
      id: "battery",
      title: "배터리 및 연결",
      rows: [
        {
          key: "charging",
          label: "충전 규격 및 어댑터",
          value: device.battery.chargingSpec,
          quant: chargeW ? { numericValue: chargeW, unit: "W", higherIsBetter: true } : undefined,
        },
        {
          key: "ports",
          label: "주요 포트 구성",
          value: fmtPorts(device),
        },
      ],
    },
  ];
}

function buildSpace3DFromLegacy(device: DeviceSpec, trim: DeviceTrim): UniversalSpace3D {
  const perfScene = buildSpace3DScene(device, trim.id, null, null, "performance");
  const mobScene = perfScene.canUseMobilityMode
    ? buildSpace3DScene(device, trim.id, null, null, "mobility")
    : null;

  const primaryNode = perfScene.nodes.find((n) => n.role === "primary")!;
  const mobPrimary = mobScene?.nodes.find((n) => n.role === "primary") ?? null;
  const mobBySlug = new Map(mobScene?.nodes.map((n) => [n.slug, n]) ?? []);

  const peers: UniversalSpacePeer[] = perfScene.nodes
    .filter((n) => n.role === "peer")
    .map((p) => {
      const m = mobBySlug.get(p.slug);
      return {
        slug: p.slug,
        canonicalName: p.canonicalName,
        shortName: p.shortName,
        trimLabel: p.trimLabel,
        x: p.rawX,
        y: p.rawY,
        z: p.rawZ,
        mx: m?.rawX,
        my: m?.rawY,
        mz: m?.rawZ,
      };
    });

  return {
    primaryModeLabel: "성능 3D",
    primaryAxes: [
      { label: perfScene.axes.xLabel, unit: perfScene.axes.xUnit, higherIsBetter: true },
      { label: perfScene.axes.yLabel, unit: perfScene.axes.yUnit, higherIsBetter: true },
      { label: perfScene.axes.zLabel, unit: perfScene.axes.zUnit, higherIsBetter: true },
    ],
    primaryCoords: [primaryNode.rawX, primaryNode.rawY, primaryNode.rawZ],
    secondaryModeLabel: mobScene ? "휴대 · 화면 3D" : undefined,
    secondaryAxes: mobScene
      ? [
          { label: mobScene.axes.xLabel, unit: mobScene.axes.xUnit, higherIsBetter: true },
          { label: mobScene.axes.yLabel, unit: mobScene.axes.yUnit, higherIsBetter: true },
          { label: mobScene.axes.zLabel, unit: mobScene.axes.zUnit, higherIsBetter: false },
        ]
      : undefined,
    secondaryCoords: mobPrimary ? [mobPrimary.rawX, mobPrimary.rawY, mobPrimary.rawZ] : undefined,
    peers,
  };
}

function legacyCategoryLabel(device: DeviceSpec): string {
  if (device.category === "mac") {
    if (/mac-mini|mac-studio/i.test(device.slug)) return "Mac 데스크톱";
    return "MacBook";
  }
  if (device.category === "laptop") {
    if (/p14s|p16|workstation/i.test(device.slug)) return "모바일 워크스테이션";
    return "노트북";
  }
  return DOMAIN_LABELS[device.category];
}

export function catalogDeviceToUniversal(device: DeviceSpec): UniversalDeviceSpec {
  const baseTrim = device.trims[0];
  const baseSpace = buildSpace3DFromLegacy(device, baseTrim);

  const trims: UniversalTrimOption[] = device.trims.map((t) => {
    const h = buildHeroMetricsFromLegacy(device, t);
    const b = buildQuantBarsFromLegacy(device, t);
    const ram = fmtRamLine(device, t);
    const tScene = buildSpace3DScene(device, t.id, null, null, "performance");
    const pNode = tScene.nodes.find((n) => n.role === "primary");

    const heroOverrides: UniversalTrimOption["heroOverrides"] = {};
    for (const item of h) {
      heroOverrides[item.id] = {
        displayValue: item.displayValue,
        subLabel: item.subLabel,
        numericValue: item.quant.numericValue,
      };
    }

    const barOverrides: UniversalTrimOption["barOverrides"] = {};
    for (const bar of b) {
      barOverrides[bar.id] = {
        displayValue: bar.displayValue,
        numericValue: bar.numericValue,
        barValue: bar.barValue,
      };
    }

    return {
      id: t.id,
      label: t.label,
      heroOverrides,
      barOverrides,
      specOverrides: {
        cpu: { value: t.cpu },
        gpu: { value: t.gpu },
        ram: { value: ram.main, sub: ram.sub, numericValue: t.ramGb },
      },
      xyzOverride: pNode ? [pNode.rawX, pNode.rawY, pNode.rawZ] : undefined,
    };
  });

  return {
    schemaVersion: 3,
    slug: device.slug,
    canonicalName: device.canonicalName,
    shortName: device.shortName,
    brand: device.brand,
    domain: device.category,
    categoryLabel: legacyCategoryLabel(device),
    releaseYear: device.releaseYear,
    aliases: device.aliases,
    relatedModels: discoverCatalogRelatedModels(device),
    trims,
    heroMetrics: buildHeroMetricsFromLegacy(device, baseTrim),
    quantBars: buildQuantBarsFromLegacy(device, baseTrim),
    specGroups: buildSpecGroupsFromLegacy(device, baseTrim),
    checkPoints: buildInspectionPoints(device, baseTrim),
    space3d: baseSpace,
    sources: device.sources,
    legacy: device,
  };
}

export function resolveActiveUniversalView(
  spec: UniversalDeviceSpec,
  trimId?: string | null
): {
  trim: UniversalTrimOption;
  heroMetrics: UniversalHeroMetric[];
  quantBars: UniversalQuantBar[];
  specGroups: UniversalSpecGroup[];
  space3d: UniversalSpace3D;
} {
  const trim = (trimId ? spec.trims.find((t) => t.id === trimId) : undefined) ?? spec.trims[0];
  if (!trim) {
    return {
      trim: { id: "default", label: "기본 구성" },
      heroMetrics: spec.heroMetrics,
      quantBars: spec.quantBars,
      specGroups: spec.specGroups,
      space3d: spec.space3d,
    };
  }

  const heroMetrics = spec.heroMetrics.map((m) => {
    const ov = trim.heroOverrides?.[m.id];
    if (!ov) return m;
    return {
      ...m,
      displayValue: ov.displayValue ?? m.displayValue,
      subLabel: ov.subLabel ?? m.subLabel,
      quant: {
        ...m.quant,
        numericValue: ov.numericValue !== undefined ? ov.numericValue : m.quant.numericValue,
      },
    };
  });

  const quantBars = spec.quantBars.map((b) => {
    const ov = trim.barOverrides?.[b.id];
    if (!ov) return b;
    return {
      ...b,
      displayValue: ov.displayValue ?? b.displayValue,
      numericValue: ov.numericValue ?? b.numericValue,
      barValue: ov.barValue ?? ov.numericValue ?? b.barValue,
      ceiling: Math.max(b.ceiling, ov.barValue ?? ov.numericValue ?? b.numericValue),
    };
  });

  const specGroups = spec.specGroups.map((g) => ({
    ...g,
    rows: g.rows.map((r) => {
      const ov = trim.specOverrides?.[r.key];
      if (!ov) return r;
      return {
        ...r,
        value: ov.value ?? r.value,
        sub: ov.sub ?? r.sub,
        quant:
          r.quant && ov.numericValue !== undefined
            ? { ...r.quant, numericValue: ov.numericValue }
            : r.quant,
      };
    }),
  }));

  const space3d: UniversalSpace3D = {
    ...spec.space3d,
    primaryCoords: trim.xyzOverride ?? spec.space3d.primaryCoords,
    secondaryCoords: trim.secondaryXyzOverride ?? spec.space3d.secondaryCoords,
  };

  return { trim, heroMetrics, quantBars, specGroups, space3d };
}

/**
 * Produces a lightweight DeviceSpec shim for non-PC open-world devices so backwards-compatible
 * API consumers expecting `device.canonicalName` / `device.trims` never break.
 */
export function universalToLegacyShim(u: UniversalDeviceSpec): DeviceSpec {
  if (u.legacy) return u.legacy;
  const legacyCat: DeviceCategory =
    u.domain === "mac" ||
    u.domain === "laptop" ||
    u.domain === "phone" ||
    u.domain === "tablet" ||
    u.domain === "umpc" ||
    u.domain === "gpu"
      ? u.domain
      : "laptop";

  const [x, y, z] = u.space3d.primaryCoords;
  return {
    slug: u.slug,
    canonicalName: u.canonicalName,
    shortName: u.shortName,
    brand: u.brand,
    category: legacyCat,
    releaseYear: u.releaseYear,
    aliases: u.aliases,
    trims: u.trims.map((t) => ({
      id: t.id,
      label: t.label,
      cpu: u.specGroups[0]?.rows[0]?.value ?? u.categoryLabel,
      gpu: u.specGroups[0]?.rows[1]?.value ?? u.brand,
      ramGb: 16,
      storageGb: null,
      benchmarks: {
        gb6Single: Math.max(1, Math.round(x)),
        cbR23MultiOrGb6Multi: Math.max(1, Math.round(y)),
        gpu3dMarkOrMetal: Math.max(1, Math.round(z)),
        multiMetricKind: "gb6_multi",
        gpuMetricKind: "gb6_gpu",
      },
    })),
    ramSpec: {
      standard: u.categoryLabel,
      slotType: "soldered_fixed",
      maxRamGb: 16,
    },
    display: {
      sizeInch: null,
      resolution: null,
      panelType: null,
      refreshHz: null,
      brightnessNits: null,
    },
    battery: {
      capacityWhOrMah: null,
      unit: "Wh",
      chargingSpec: u.specGroups[2]?.rows[0]?.value ?? "제조사 공식 사양",
    },
    weightGrams: 500,
    sources: u.sources,
  };
}

// ============================================================================
// RUNTIME SCHEMA VALIDATOR & NORMALIZER FOR OPEN-WORLD RESOLVER OUTPUT
// ============================================================================

const PRICE_SCRUB_RE = /(?:약\s*)?\d{1,3}(?:,\d{3})+\s*원|\d+\s*만원|\$\s*\d{2,5}/g;
const CJK_IDEOGRAPH_RE = /[\u4E00-\u9FFF\u3040-\u30FF]+/g;

function cleanText(val: unknown, fallback = ""): string {
  if (typeof val !== "string") return fallback;
  return val.replace(PRICE_SCRUB_RE, "").replace(CJK_IDEOGRAPH_RE, "").replace(/\s+/g, " ").trim() || fallback;
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const cleaned = val.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    if (cleaned) {
      const n = Number(cleaned[0]);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

export const SUBJECTIVE_OR_PRICE_AXIS_RE =
  /음질|가격|가성비|디자인|만족도?|인기|평점|체감|sound\s*quality|audio\s*quality|price|value\s*for\s*money|design|rating/i;

export function isObjectiveAxisLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return false;
  return !SUBJECTIVE_OR_PRICE_AXIS_RE.test(trimmed);
}

export function getDefaultAxesForDomain(domain: TechDomain): [UniversalSpaceAxis, UniversalSpaceAxis, UniversalSpaceAxis] {
  switch (domain) {
    case "camera":
      return [
        { label: "유효 화소", unit: "MP", higherIsBetter: true },
        { label: "연사 · 영상 체급", unit: "pts", higherIsBetter: true },
        { label: "휴대성 (무게)", unit: "g", higherIsBetter: false },
      ];
    case "audio":
      return [
        { label: "배터리 지속", unit: "h", higherIsBetter: true },
        { label: "ANC 감쇠 체급", unit: "pts", higherIsBetter: true },
        { label: "경량성 (무게)", unit: "g", higherIsBetter: false },
      ];
    case "monitor":
      return [
        { label: "주사율", unit: "Hz", higherIsBetter: true },
        { label: "최대 밝기", unit: "nits", higherIsBetter: true },
        { label: "해상도 · 응답 체급", unit: "pts", higherIsBetter: true },
      ];
    case "wearable":
      return [
        { label: "배터리 지속", unit: "h", higherIsBetter: true },
        { label: "화면 밝기", unit: "nits", higherIsBetter: true },
        { label: "경량성 (무게)", unit: "g", higherIsBetter: false },
      ];
    case "console":
    case "umpc":
      return [
        { label: "그래픽 연산", unit: "pts", higherIsBetter: true },
        { label: "화면 · 출력 체급", unit: "pts", higherIsBetter: true },
        { label: "휴대성 (무게)", unit: "g", higherIsBetter: false },
      ];
    case "gpu":
      return [
        { label: "래스터 성능", unit: "pts", higherIsBetter: true },
        { label: "VRAM 용량", unit: "GB", higherIsBetter: true },
        { label: "정격 전력 (TDP)", unit: "W", higherIsBetter: false },
      ];
    case "cpu":
      return [
        { label: "싱글 연산 (GB6)", unit: "pts", higherIsBetter: true },
        { label: "멀티 연산 (CB R23)", unit: "pts", higherIsBetter: true },
        { label: "정격 전력 (TDP)", unit: "W", higherIsBetter: false },
      ];
    case "phone":
    case "tablet":
      return [
        { label: "싱글 연산 (GB6)", unit: "pts", higherIsBetter: true },
        { label: "멀티 연산 (GB6)", unit: "pts", higherIsBetter: true },
        { label: "그래픽 (GPU)", unit: "pts", higherIsBetter: true },
      ];
    default:
      return [
        { label: "싱글 연산 (GB6)", unit: "pts", higherIsBetter: true },
        { label: "멀티 연산 (CB R23)", unit: "pts", higherIsBetter: true },
        { label: "그래픽 (3D)", unit: "pts", higherIsBetter: true },
      ];
  }
}

function axisSemanticScore(metricLabel: string, metricUnit: string, axis: UniversalSpaceAxis): number {
  const mLab = metricLabel.toLowerCase();
  const aLab = axis.label.toLowerCase();
  const mUnit = metricUnit.toLowerCase().trim();
  const aUnit = axis.unit.toLowerCase().trim();

  let score = 0;
  if (mUnit && aUnit && mUnit === aUnit && mUnit !== "pts") score += 4;
  if (aLab.includes(mLab) || mLab.includes(aLab)) score += 6;

  const groups: Array<[RegExp, RegExp]> = [
    [/싱글|single/i, /싱글|single/i],
    [/멀티|multi|cinebench/i, /멀티|multi|cinebench/i],
    [/그래픽|gpu|3dmark|time\s*spy|metal|래스터/i, /그래픽|gpu|3d|time\s*spy|래스터/i],
    [/밝기|nits|니트/i, /밝기|nits|니트/i],
    [/배터리|지속|wh|mah|시간/i, /배터리|지속|wh|mah|시간/i],
    [/무게|가벼움|경량|weight|휴대/i, /무게|가벼움|경량|weight|휴대/i],
    [/화소|mp|메가픽셀/i, /화소|mp/i],
    [/연사|fps|동영상|영상/i, /연사|영상|동영상/i],
    [/주사율|hz/i, /주사율|hz/i],
    [/vram|메모리/i, /vram/i],
    [/tdp|전력|소비전력/i, /tdp|전력|소비전력/i],
    [/anc|노이즈/i, /anc|노이즈/i],
    [/화면|크기|인치|형/i, /화면|크기|인치/i],
    [/iso/i, /iso/i],
  ];

  for (const [reM, reA] of groups) {
    if (reM.test(mLab) && reA.test(aLab)) score += 5;
  }
  return score;
}

/**
 * Deterministically maps any quantitative hero metric or benchmark bar to its optimal 3D mode & axis.
 * When a metric does not match any of the default 3/6 axes, marks `dynamicY: true` so clicking it
 * binds that metric directly onto the vertical Y axis.
 */
export function inferMetricFocus3D(
  label: string,
  unit: string,
  space3d: UniversalSpace3D
): MetricFocusRef {
  let best: MetricFocusRef | null = null;
  let bestScore = 0;

  space3d.primaryAxes.forEach((axis, idx) => {
    const s = axisSemanticScore(label, unit, axis);
    if (s > bestScore) {
      bestScore = s;
      best = { mode: "performance", axisIndex: idx as 0 | 1 | 2 };
    }
  });

  if (space3d.secondaryAxes) {
    space3d.secondaryAxes.forEach((axis, idx) => {
      const s = axisSemanticScore(label, unit, axis);
      if (s > bestScore) {
        bestScore = s;
        best = { mode: "mobility", axisIndex: idx as 0 | 1 | 2 };
      }
    });
  }

  if (best && bestScore >= 4) return best;
  return { mode: "performance", axisIndex: 1, dynamicY: true };
}

export function normalizeUniversalSpec(raw: unknown): UniversalDeviceSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const canonicalName = cleanText(obj.canonicalName);
  const brand = cleanText(obj.brand);
  if (!canonicalName || canonicalName.length < 2 || !brand) return null;

  const rawDomain = cleanText(obj.domain, "other").toLowerCase() as TechDomain;
  const domain: TechDomain = VALID_DOMAINS.has(rawDomain) ? rawDomain : "other";
  const categoryLabel = cleanText(obj.categoryLabel, DOMAIN_LABELS[domain]);
  const slug = slugifyTech(cleanText(obj.slug, canonicalName));
  const shortName = cleanText(obj.shortName, canonicalName).slice(0, 30);

  const yearRaw = toFiniteNumber(obj.releaseYear);
  const releaseYear = yearRaw && yearRaw >= 2005 && yearRaw <= 2027 ? Math.round(yearRaw) : 2024;

  const aliases = Array.isArray(obj.aliases)
    ? obj.aliases.map((a) => cleanText(a)).filter(Boolean).slice(0, 10)
    : [];

  const relatedModels = Array.isArray(obj.relatedModels)
    ? Array.from(
        new Set(
          obj.relatedModels
            .map((r) => cleanText(r))
            .filter((r) => r.length >= 2 && r.toLowerCase() !== canonicalName.toLowerCase())
        )
      ).slice(0, 5)
    : [];

  // Trims
  const rawTrims = Array.isArray(obj.trims) ? obj.trims : [];
  const trims: UniversalTrimOption[] = rawTrims
    .map((t, idx) => {
      if (typeof t === "string") {
        return { id: `trim-${idx + 1}`, label: cleanText(t, "기본 구성") };
      }
      if (!t || typeof t !== "object") return null;
      const to = t as Record<string, unknown>;
      const label = cleanText(to.label, `구성 ${idx + 1}`);
      const id = slugifyTech(cleanText(to.id, `trim-${idx + 1}`));
      const trimOut: UniversalTrimOption = { id, label };
      if (to.heroOverrides && typeof to.heroOverrides === "object") {
        trimOut.heroOverrides = to.heroOverrides as UniversalTrimOption["heroOverrides"];
      }
      if (to.barOverrides && typeof to.barOverrides === "object") {
        trimOut.barOverrides = to.barOverrides as UniversalTrimOption["barOverrides"];
      }
      if (to.specOverrides && typeof to.specOverrides === "object") {
        trimOut.specOverrides = to.specOverrides as UniversalTrimOption["specOverrides"];
      }
      if (Array.isArray(to.xyzOverride) && to.xyzOverride.length === 3) {
        const nums = to.xyzOverride.map(toFiniteNumber);
        if (nums.every((n): n is number => n !== null && n > 0)) {
          trimOut.xyzOverride = [nums[0], nums[1], nums[2]];
        }
      }
      return trimOut;
    })
    .filter((t): t is UniversalTrimOption => Boolean(t));

  if (trims.length === 0) {
    trims.push({ id: "standard", label: "기본 출고 사양" });
  }

  // Hero metrics (require at least 2, normalize to 4)
  const rawHero = Array.isArray(obj.heroMetrics) ? obj.heroMetrics : [];
  const heroMetrics: UniversalHeroMetric[] = rawHero
    .map((h, idx): UniversalHeroMetric | null => {
      if (!h || typeof h !== "object") return null;
      const ho = h as Record<string, unknown>;
      const label = cleanText(ho.label);
      const displayValue = cleanText(ho.displayValue);
      if (!label || !displayValue) return null;
      const qObj = (ho.quant && typeof ho.quant === "object" ? ho.quant : ho) as Record<string, unknown>;
      const numericValue = toFiniteNumber(qObj.numericValue);
      const unit = cleanText(qObj.unit, "");
      const higherIsBetter = typeof qObj.higherIsBetter === "boolean" ? qObj.higherIsBetter : true;
      return {
        id: slugifyTech(cleanText(ho.id, `hero-${idx + 1}`)),
        label,
        displayValue,
        subLabel: cleanText(ho.subLabel, label),
        quant: {
          numericValue,
          unit,
          higherIsBetter,
          spaceBeforeUnit: unit.length >= 2 && unit !== "Hz" && unit !== "GB" && unit !== "MP" && unit !== "g",
          suffix: !higherIsBetter ? (unit === "g" || unit === "kg" ? "가벼움" : unit === "W" ? "저전력" : "우세") : undefined,
        },
      };
    })
    .filter((x): x is UniversalHeroMetric => x !== null)
    .slice(0, 4);

  if (heroMetrics.length < 2) return null;

  // Quant bars (normalize 3 bars)
  const rawBars = Array.isArray(obj.quantBars) ? obj.quantBars : [];
  const quantBars: UniversalQuantBar[] = rawBars
    .map((b, idx): UniversalQuantBar | null => {
      if (!b || typeof b !== "object") return null;
      const bo = b as Record<string, unknown>;
      const label = cleanText(bo.label);
      const num = toFiniteNumber(bo.numericValue);
      if (!label || num === null || num <= 0) return null;
      const unit = cleanText(bo.unit, "");
      const rawCeil = toFiniteNumber(bo.ceiling);
      const ceiling = rawCeil && rawCeil > 0 ? Math.max(rawCeil, num * 1.05) : Math.max(num * 1.25, 100);
      const displayValue = cleanText(
        bo.displayValue,
        `${num >= 1000 ? fmtNum(num) : num}${unit && unit !== "pts" ? ` ${unit}` : ""}`
      );
      return {
        id: slugifyTech(cleanText(bo.id, `bar-${idx + 1}`)),
        label,
        displayValue,
        numericValue: num,
        barValue: num,
        unit,
        ceiling,
        higherIsBetter: typeof bo.higherIsBetter === "boolean" ? bo.higherIsBetter : true,
        source: cleanText(bo.source, "제조사 공식 제원"),
      };
    })
    .filter((x): x is UniversalQuantBar => x !== null)
    .slice(0, 3);

  if (quantBars.length === 0) return null;

  // Spec groups (3~4 sections)
  const rawGroups = Array.isArray(obj.specGroups) ? obj.specGroups : [];
  const specGroups: UniversalSpecGroup[] = rawGroups
    .map((g, gIdx): UniversalSpecGroup | null => {
      if (!g || typeof g !== "object") return null;
      const go = g as Record<string, unknown>;
      const title = cleanText(go.title);
      const rawRows = Array.isArray(go.rows) ? go.rows : [];
      const rows: UniversalSpecRow[] = rawRows
        .map((r, rIdx): UniversalSpecRow | null => {
          if (!r || typeof r !== "object") return null;
          const ro = r as Record<string, unknown>;
          const label = cleanText(ro.label);
          const value = cleanText(ro.value);
          if (!label || !value) return null;
          let quant: QuantMeta | undefined;
          if (ro.quant && typeof ro.quant === "object") {
            const qo = ro.quant as Record<string, unknown>;
            const nv = toFiniteNumber(qo.numericValue);
            if (nv !== null && nv > 0) {
              quant = {
                numericValue: nv,
                unit: cleanText(qo.unit, ""),
                higherIsBetter: typeof qo.higherIsBetter === "boolean" ? qo.higherIsBetter : true,
              };
            }
          }
          return {
            key: slugifyTech(cleanText(ro.key, `row-${gIdx}-${rIdx}`)),
            label,
            value,
            sub: cleanText(ro.sub) || undefined,
            quant,
          };
        })
        .filter((r): r is UniversalSpecRow => r !== null);

      if (!title || rows.length === 0) return null;
      return {
        id: slugifyTech(cleanText(go.id, `group-${gIdx + 1}`)),
        title,
        rows: rows.slice(0, 5),
      };
    })
    .filter((g): g is UniversalSpecGroup => g !== null)
    .slice(0, 4);

  if (specGroups.length === 0) return null;

  // Checkpoints (ensure exactly 3)
  const rawCps = Array.isArray(obj.checkPoints) ? obj.checkPoints : [];
  const checkPoints: InspectionPoint[] = rawCps
    .map((c, idx) => {
      if (!c || typeof c !== "object") return null;
      const co = c as Record<string, unknown>;
      const label = cleanText(co.label, `검수 항목 ${idx + 1}`);
      const value = cleanText(co.value);
      const detail = cleanText(co.detail);
      if (!value) return null;
      const toneRaw = cleanText(co.tone, "neutral");
      const tone: InspectionPoint["tone"] =
        toneRaw === "positive" || toneRaw === "caution" ? toneRaw : "neutral";
      return {
        id: slugifyTech(cleanText(co.id, `cp-${idx + 1}`)),
        label,
        value,
        detail: detail || `${label} 정상 작동 및 외관 손상 여부 확인`,
        tone,
      };
    })
    .filter((c): c is InspectionPoint => Boolean(c))
    .slice(0, 3);

  while (checkPoints.length < 3) {
    const idx = checkPoints.length;
    checkPoints.push({
      id: `cp-auto-${idx + 1}`,
      label: idx === 0 ? "외관 · 기능 검수" : idx === 1 ? "구성품 · 시리얼" : "단자 · 배터리 상태",
      value: idx === 0 ? "핵심 하드웨어 정상 작동 확인" : idx === 1 ? "정품 시리얼 · 보증 이력 확인" : "충전 단자 · 전원 안정성 점검",
      detail: "KREAM 리퍼비시 및 중고 거래 시 필수 확인 기준에 따라 실물 상태를 점검하세요.",
      tone: "neutral",
    });
  }

  // Space 3D
  const defaultAxes = getDefaultAxesForDomain(domain);
  const rawS3 = (obj.space3d && typeof obj.space3d === "object" ? obj.space3d : {}) as Record<string, unknown>;

  const parseAxes = (rawAxes: unknown): [UniversalSpaceAxis, UniversalSpaceAxis, UniversalSpaceAxis] | null => {
    if (!Array.isArray(rawAxes) || rawAxes.length !== 3) return null;
    const mapped = rawAxes.map((a, idx) => {
      if (!a || typeof a !== "object") return defaultAxes[idx];
      const ao = a as Record<string, unknown>;
      const rawLabel = cleanText(ao.label, defaultAxes[idx].label);
      const isObj = isObjectiveAxisLabel(rawLabel);
      return {
        label: isObj ? rawLabel : defaultAxes[idx].label,
        unit: isObj ? cleanText(ao.unit, defaultAxes[idx].unit) : defaultAxes[idx].unit,
        higherIsBetter: isObj
          ? typeof ao.higherIsBetter === "boolean"
            ? ao.higherIsBetter
            : defaultAxes[idx].higherIsBetter
          : defaultAxes[idx].higherIsBetter,
      };
    });
    return [mapped[0], mapped[1], mapped[2]];
  };

  const primaryAxes = parseAxes(rawS3.primaryAxes ?? rawS3.axes) ?? defaultAxes;
  const parseCoords = (rawCoords: unknown): [number, number, number] | null => {
    if (!Array.isArray(rawCoords) || rawCoords.length !== 3) return null;
    const nums = rawCoords.map(toFiniteNumber);
    if (nums.some((n) => n === null || n <= 0)) return null;
    return [nums[0]!, nums[1]!, nums[2]!];
  };

  const fallbackCoords: [number, number, number] = [
    quantBars[0]?.numericValue ?? 70,
    quantBars[1]?.numericValue ?? quantBars[0]?.numericValue ?? 70,
    quantBars[2]?.numericValue ?? quantBars[0]?.numericValue ?? 70,
  ];
  const primaryCoords = parseCoords(rawS3.primaryCoords ?? rawS3.coords) ?? fallbackCoords;

  const secondaryAxes = parseAxes(rawS3.secondaryAxes) ?? undefined;
  const secondaryCoords = parseCoords(rawS3.secondaryCoords) ?? undefined;

  const rawPeers = Array.isArray(rawS3.peers) ? rawS3.peers : [];
  const seenPeerSlugs = new Set<string>([slug]);
  const peers: UniversalSpacePeer[] = [];

  for (const p of rawPeers) {
    if (!p || typeof p !== "object") continue;
    const po = p as Record<string, unknown>;
    const pName = cleanText(po.canonicalName ?? po.name);
    if (!pName || pName.toLowerCase() === canonicalName.toLowerCase()) continue;
    const pSlug = slugifyTech(cleanText(po.slug, pName));
    if (seenPeerSlugs.has(pSlug)) continue;
    const px = toFiniteNumber(po.x);
    const py = toFiniteNumber(po.y);
    const pz = toFiniteNumber(po.z);
    if (px === null || py === null || pz === null || px <= 0 || py <= 0 || pz <= 0) continue;

    seenPeerSlugs.add(pSlug);
    const mx = toFiniteNumber(po.mx) ?? undefined;
    const my = toFiniteNumber(po.my) ?? undefined;
    const mz = toFiniteNumber(po.mz) ?? undefined;

    peers.push({
      slug: pSlug,
      canonicalName: pName,
      shortName: cleanText(po.shortName, pName).slice(0, 24),
      trimLabel: cleanText(po.trimLabel) || undefined,
      x: px,
      y: py,
      z: pz,
      mx: mx && mx > 0 ? mx : undefined,
      my: my && my > 0 ? my : undefined,
      mz: mz && mz > 0 ? mz : undefined,
    });
    if (peers.length >= 8) break;
  }

  const sources = Array.isArray(obj.sources)
    ? Array.from(new Set(obj.sources.map((s) => cleanText(s)).filter(Boolean))).slice(0, 5)
    : [];
  if (sources.length === 0) sources.push("제조사 공식 제원", "공인 실측 DB");

  const space3d: UniversalSpace3D = {
    primaryModeLabel: cleanText(
      rawS3.primaryModeLabel,
      domain === "camera" || domain === "audio" || domain === "monitor" || domain === "wearable"
        ? "핵심 체급 3D"
        : "성능 3D"
    ),
    primaryAxes,
    primaryCoords,
    secondaryModeLabel: secondaryAxes && secondaryCoords ? cleanText(rawS3.secondaryModeLabel, "휴대 · 화면 3D") : undefined,
    secondaryAxes,
    secondaryCoords,
    peers,
  };

  // Attach deterministic 3D axis focus mappings to every hero metric & quantitative bar
  const mappedHeroMetrics = heroMetrics.map((m) => ({
    ...m,
    focus3d: m.focus3d ?? inferMetricFocus3D(m.label, m.quant.unit, space3d),
  }));
  const mappedQuantBars = quantBars.map((b) => ({
    ...b,
    focus3d: b.focus3d ?? inferMetricFocus3D(b.label, b.unit, space3d),
  }));

  return {
    schemaVersion: 3,
    slug,
    canonicalName,
    shortName,
    brand,
    domain,
    categoryLabel,
    releaseYear,
    aliases,
    relatedModels,
    trims,
    heroMetrics: mappedHeroMetrics,
    quantBars: mappedQuantBars,
    specGroups,
    checkPoints,
    space3d,
    sources,
  };
}

export function isUniversalCompatibleWithGuard(spec: UniversalDeviceSpec, guard: QueryGuardResult): boolean {
  if (guard.contradictory) return false;
  if (!isBrandCompatible(spec.brand, guard.expectedBrand)) return false;

  const corpus = `${spec.canonicalName} ${spec.shortName} ${spec.aliases.join(" ")} ${spec.trims.map((t) => t.label).join(" ")} ${spec.specGroups.flatMap((g) => g.rows.map((r) => r.value)).join(" ")}`.toLowerCase();

  if (guard.platformHint === "amd" && !/amd|ryzen/i.test(corpus)) {
    return false;
  }
  if (guard.platformHint === "intel" && !/intel|core/i.test(corpus)) {
    return false;
  }
  for (const tok of guard.genTokens) {
    if (/^m\d{1,2}$/.test(tok)) {
      if (!new RegExp(`(?:^|[^a-z0-9])${tok}(?=$|[^0-9])`, "i").test(corpus)) return false;
    } else if (tok.startsWith("iphone_")) {
      const num = tok.slice(7);
      if (!new RegExp(`\\biphone\\s*${num}(?=$|[^0-9])`, "i").test(corpus)) return false;
    } else if (tok.startsWith("rtx_")) {
      const num = tok.slice(4);
      if (!new RegExp(`\\brtx\\s*${num}(?=$|[^0-9])`, "i").test(corpus)) return false;
    }
  }
  return true;
}

export function buildUniversalKreamUrl(spec: UniversalDeviceSpec): string {
  const base = spec.canonicalName
    .replace(/^(?:Apple|Samsung|Lenovo|Sony|LG|ASUS|Dell|HP|Microsoft|Nintendo|NVIDIA\s+GeForce|AMD)\s+/i, "")
    .replace(/\s*\([^)]*20\d{2}[^)]*\)/g, "")
    .trim();
  return `https://kream.co.kr/search?keyword=${encodeURIComponent(base || spec.canonicalName)}`;
}

export function buildUniversalDanawaUrl(spec: UniversalDeviceSpec): string {
  const base = spec.canonicalName.replace(/\s*\([^)]*20\d{2}[^)]*\)/g, "").trim();
  return `https://search.danawa.com/dsearch.php?query=${encodeURIComponent(base || spec.canonicalName)}`;
}
