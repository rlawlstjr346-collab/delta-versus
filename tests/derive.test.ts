import { describe, expect, it } from "vitest";
import { advantage, combinedAdvantage, compareMetrics, coord, metricsOf, parseView, pickAxes, resolve, viewToSearch, withVariant } from "@/lib/derive";
import type { DeviceSpec } from "@/lib/types";

const bench = (key: "gb6Single" | "gb6Multi" | "gb6Gpu", value: number) => ({ key, name: key, value, url: "https://x.example" });

const laptop: DeviceSpec = {
  query: "p16v",
  name: "ThinkPad P16v",
  brand: "Lenovo",
  category: "laptop",
  fetchedAt: 0,
  sources: [],
  variants: [
    {
      id: "gen-2",
      label: "Gen 2",
      cpus: [
        { id: "u7", name: "Core Ultra 7 155H", benchmarks: [bench("gb6Single", 2400), bench("gb6Multi", 12400)] },
        { id: "u9", name: "Core Ultra 9 185H", benchmarks: [bench("gb6Single", 2500), bench("gb6Multi", 13600)] },
      ],
      gpus: [{ id: "arc", name: "Arc", kind: "integrated", benchmarks: [bench("gb6Gpu", 30000)] }],
      displays: [{ id: "fhd", label: "FHD", brightnessNits: 300 }, { id: "uhd", label: "UHD", brightnessNits: 800 }],
      rams: [],
      storages: [],
      batteries: [{ id: "90", label: "90Wh", wh: 90 }],
      physical: { weightG: 2200 },
      specGroups: [],
    },
    { id: "gen-1", label: "Gen 1", cpus: [{ id: "i5", name: "i5-13500H", benchmarks: [] }], gpus: [], displays: [], rams: [], storages: [], batteries: [], physical: {}, specGroups: [] },
  ],
};

const camera: DeviceSpec = {
  ...laptop,
  name: "a7C II",
  category: "camera",
  variants: [{ id: "2023", label: "2023", cpus: [], gpus: [], displays: [], rams: [], storages: [], batteries: [], physical: { sensorMp: 33, burstFps: 10, weightG: 514 }, specGroups: [] }],
};

describe("derive", () => {
  it("resolves selected parts and overrides physical metrics instantly", () => {
    const r = resolve(laptop, { cpu: "u9", disp: "uhd" });
    expect(r.cpu?.id).toBe("u9");
    expect(r.phys.brightnessNits).toBe(800);
    expect(r.phys.batteryWh).toBe(90);
    const m = metricsOf(laptop, r);
    expect(m.find((x) => x.id === "gb6Multi")?.value).toBe(13600);
    expect(m[0].id).toBe("gb6Single");
  });

  it("drops part selections that do not exist in the new variant", () => {
    expect(withVariant(laptop, { v: "gen-2", cpu: "u9" }, "gen-1")).toMatchObject({ v: "gen-1", cpu: undefined });
  });

  it("computes integer advantage percentages", () => {
    expect(advantage(13600, 12400, "higher")).toEqual({ winner: "a", pct: 10 });
    expect(advantage(1580, 2200, "lower")).toEqual({ winner: "a", pct: 39 });
    expect(advantage(100, 100, "higher")).toEqual({ winner: "tie", pct: 0 });
  });

  it("falls back to physical axes for devices without CPU/GPU scores", () => {
    const ma = metricsOf(camera, resolve(camera, {}));
    const p = pickAxes("perf", [ma]);
    expect(p.mode).toBe("phys");
    expect(p.perfAvailable).toBe(false);
    expect(p.axes.map((a) => a.id)).toEqual(["sensorMp", "burstFps", "weightG"]);
  });

  it("uses only metrics both devices share when comparing", () => {
    const a = metricsOf(laptop, resolve(laptop, { cpu: "u9" }));
    const b = metricsOf(laptop, resolve(laptop, { cpu: "u7" }));
    const { axes } = pickAxes("perf", [a, b]);
    expect(axes.map((x) => x.id)).toEqual(["gb6Single", "gb6Multi", "gb6Gpu"]);
    const adv = combinedAdvantage(a, b, axes)!;
    expect(adv.winner).toBe("a");
    expect(adv.pct).toBeGreaterThan(0);
    const rows = compareMetrics(a, b);
    expect(rows.find((r) => r.id === "gb6Single")).toMatchObject({ winner: "a", pct: 4 });
  });

  it("maps values to 0..1 log coordinates, inverting lower-is-better axes", () => {
    const ax = { id: "weightG", label: "가벼움", unit: "g", better: "lower" as const, scale: [40, 6000] as [number, number] };
    expect(coord(500, ax)).toBeGreaterThan(coord(2000, ax));
    expect(coord(1e9, { ...ax, better: "higher" })).toBe(1);
  });

  it("round-trips view state through the URL", () => {
    const v = parseView(new URLSearchParams("a=ThinkPad T480&b=p16v&b.cpu=u9&b.v=gen-2"));
    expect(v).toMatchObject({ a: "ThinkPad T480", b: "p16v", sel: { a: {}, b: { cpu: "u9", v: "gen-2" } } });
    expect(parseView(new URLSearchParams(viewToSearch(v)))).toEqual(v);
    const s = parseView({ q: "맥미니 m5", cpu: "m6" });
    expect(s).toMatchObject({ a: "맥미니 m5", sel: { a: { cpu: "m6" } } });
    expect(viewToSearch(s)).toBe("?q=%EB%A7%A5%EB%AF%B8%EB%8B%88+m5&cpu=m6");
  });
});

describe("defaults and axis grouping", () => {
  it("selects the part with the most Geekbench 6 scores by default", () => {
    const spec: DeviceSpec = { ...laptop, variants: [{ ...laptop.variants[0], cpus: [{ id: "x", name: "X", benchmarks: [bench("gb6Single", 1000)] }, ...laptop.variants[0].cpus] }] };
    expect(resolve(spec, {}).cpu?.id).toBe("u7");
    expect(resolve(spec, { cpu: "x" }).cpu?.id).toBe("x");
  });

  it("never mixes physical metrics into performance axes", () => {
    const a = metricsOf(laptop, resolve(laptop, {}));
    const b = a.filter((m) => m.id !== "gb6Multi");
    const { mode, axes } = pickAxes("perf", [a, b]);
    expect(mode).toBe("perf");
    expect(axes.map((x) => x.id)).toEqual(["gb6Single", "gb6Gpu"]);
  });
});
