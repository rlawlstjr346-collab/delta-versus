// Geekbench 6 점수 결합 — 런타임 스크래핑 없이 정적 참조 테이블(lib/geekbench-chips.json)로 조회한다.
// 테이블 출처: Notebookcheck 공개 벤치마크 리스트의 Geekbench 6.7 평균값 (scripts/build-geekbench-chips.mjs 로 재생성).
// Single / Multi(CPU) · Compute(GPU OpenCL) 외 다른 벤치마크는 섞지 않는다. 테이블에 없으면 점수를 만들지 않고 null.
import chips from "./geekbench-chips.json";

export type ScoreKind = "geekbench_table" | "geekbench_sourced";

export interface CpuScore {
  single: number;
  multi: number;
  matched: string;
  kind: ScoreKind;
  url: string;
  samples: number;
}

export interface ComputeScore {
  compute: number;
  matched: string;
  kind: ScoreKind;
  url: string;
  samples: number;
}

interface CpuRow {
  single: number;
  multi: number;
  n: number;
  cores: number | null;
}
interface GpuRow {
  opencl: number;
  n: number;
}
const TABLE = chips as { urls: { cpu: string; gpu: string }; cpu: Record<string, CpuRow>; gpu: Record<string, GpuRow> };
const CPU_ROWS = Object.entries(TABLE.cpu);
const GPU_ROWS = Object.entries(TABLE.gpu);

// ---------------------------------------------------------------------------
// 엄격 이름 매칭 — 등급 토큰(pro/max/ti/super/laptop …)이 한쪽에만 있으면 다른 칩으로 본다.
// ---------------------------------------------------------------------------

const NOISE = new Set(["apple", "intel", "amd", "nvidia", "geforce", "radeon", "graphics", "processor", "cpu", "gpu", "chip", "with", "the", "core", "cores", "integrated", "generation", "gen", "soc", "qualcomm", "samsung", "google", "mediatek", "snapdragon", "for", "galaxy"]);
const GUARDS = ["pro", "max", "ultra", "plus", "ti", "super", "xt", "xtx", "hx", "hs", "x3d", "laptop", "mobile", "elite", "lite", "mini"];

/** 표기 차이 정규화: 전각 → 반각, 유니코드 하이픈 → "-", "16코어" · "16C CPU" → "16-core" */
export function normalizeChipName(name: string): string {
  return name
    .replace(/[™®©]/g, "")
    .normalize("NFKC")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\b\d+\s*GB\s*G?DDR\d+X?\b/gi, " ")
    .replace(/(\d+)\s*-?\s*코어/g, "$1-core")
    .replace(/(\d+)\s*c\s+(cpu|gpu)\b/gi, "$1-core $2")
    // "M5 Pro with 18-core CPU and 20-core GPU" → "M5 Pro 18-core" (구성 설명절은 칩 이름이 아니다)
    .replace(/\s+with\s+(\d+)-core\s+cpu\b.*$/i, " $1-core")
    .replace(/\s+with\s+.*$/i, "");
}

export function tokens(name: string): string[] {
  return normalizeChipName(name)
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/@.*$/, " ")
    .replace(/(\d+)\s*-?\s*core/g, " ")
    .replace(/[^a-z0-9+]+/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function strictMatch(candidate: string, target: string): boolean {
  const c = new Set(tokens(candidate));
  const t = tokens(target);
  const sig = t.filter((x) => !NOISE.has(x) && !GUARDS.includes(x));
  if (sig.length === 0) return false;
  if (!sig.every((x) => c.has(x))) return false;
  for (const g of GUARDS) if (c.has(g) !== t.includes(g)) return false;
  // 후보에 숫자 모델 토큰이 더 있으면 다른 칩 (예: "8 elite" vs "8 elite gen 5")
  const extraModelTokens = [...c].filter((x) => /\d/.test(x) && !t.includes(x));
  return extraModelTokens.length === 0;
}

/** 이름의 "14-Core" / "20-Core GPU" 코어 수 (없으면 null) */
export function coreTier(name: string): number | null {
  const m = /(\d+)\s*-?\s*core/i.exec(normalizeChipName(name));
  return m ? Number(m[1]) : null;
}

/**
 * 같은 칩 계열 후보 중 코어 tier 가 맞는 행을 고른다.
 * - 코어 수가 주어지면: 같은 코어 수 행 → 코어 수 미상 대표 행 순. 다른 코어 수로 측정된 행은 쓰지 않는다 (다른 tier 점수를 붙이지 않음).
 * - 코어 수가 없으면: 대표 행 → 측정 표본이 가장 많은 행.
 */
function pick<T extends { n: number }>(rows: Array<[string, T]>, target: string, cores: number | null | undefined, rowCores: (name: string, row: T) => number | null, galaxy = false): [string, T] | null {
  let m = rows.filter(([name]) => strictMatch(name, target));
  if (m.length === 0) return null;
  // 갤럭시 전용 클럭 칩("… for Galaxy")이 따로 있으면 갤럭시 기기에는 그 행을 쓴다
  const forGalaxy = m.filter(([name]) => /for galaxy/i.test(name));
  if (galaxy && forGalaxy.length) m = forGalaxy;
  else if (!galaxy) m = m.filter(([name]) => !/for galaxy/i.test(name)).length ? m.filter(([name]) => !/for galaxy/i.test(name)) : m;
  const generic = m.filter(([name]) => coreTier(name) === null);
  const bySamples = (a: [string, T], b: [string, T]) => b[1].n - a[1].n || a[0].length - b[0].length;
  if (cores) {
    const exact = m.filter(([name, row]) => rowCores(name, row) === cores).sort(bySamples);
    if (exact.length) return exact[0];
    return generic.filter(([name, row]) => rowCores(name, row) === null).sort(bySamples)[0] ?? null;
  }
  return (generic.length ? generic : m).sort(bySamples)[0];
}

export function lookupCpu(processor: string, cpuCores?: number | null, galaxy = false): CpuScore | null {
  if (!processor) return null;
  const hit = pick(CPU_ROWS, processor, cpuCores, (name, row) => coreTier(name) ?? row.cores, galaxy || /for galaxy/i.test(processor));
  if (!hit) return null;
  const [name, row] = hit;
  return { single: row.single, multi: row.multi, matched: name, kind: "geekbench_table", url: TABLE.urls.cpu, samples: row.n };
}

/**
 * 이름에 등급이 빠진 Intel 내장 그래픽("Intel Arc Graphics", "Iris Xe Graphics")을 함께 출고되는 CPU 로 특정한다 (Intel 공식 사양 기준).
 * - Core Ultra 1세대 H: Ultra 5 → Arc 7코어, Ultra 7·9 → Arc 8코어
 * - Core Ultra 200H: Ultra 5 → Arc 130T, Ultra 7·9 → Arc 140T / 200V: Ultra 5 → 130V, Ultra 7·9 → 140V
 * - 11~13세대 Core i: i3·i5 → Iris Xe 80EU, i7·i9 → 96EU
 */
export function intelIgpuFor(gpu: string, cpu: string): string | null {
  const g = gpu.toLowerCase();
  // "Intel Graphics"(단일 채널 메모리 동작)·UHD 는 Arc/Iris 와 성능이 달라 특정하지 않는다
  if (!/\b(arc|iris)\b/.test(g) || /\barc\s+(a|b)\d{3}|\d{3}[tv]\b|\d-core/.test(g)) return null;
  const c = normalizeChipName(cpu).toLowerCase();
  let m: RegExpExecArray | null;
  if ((m = /ultra\s*([3579])\s*(1\d\d)h/.exec(c))) return m[1] === "5" || m[1] === "3" ? "Intel Arc 7-Core iGPU" : "Intel Arc 8-Core iGPU";
  if ((m = /ultra\s*([3579])\s*(2\d\d)h/.exec(c))) return m[1] === "5" || m[1] === "3" ? "Intel Arc Graphics 130T" : "Intel Arc Graphics 140T";
  if ((m = /ultra\s*([3579])\s*(2\d\d)v/.exec(c))) return m[1] === "5" || m[1] === "3" ? "Intel Arc Graphics 130V" : "Intel Arc Graphics 140V";
  if ((m = /\bi([3579])-?1[123]\d{3}/.exec(c)) && /iris/.test(g)) return m[1] === "3" || m[1] === "5" ? "Intel Iris Xe Graphics G7 80EUs" : "Intel Iris Xe Graphics G7 96EUs";
  return null;
}

export interface ComputeHints {
  /** 노트북·휴대 기기: "RTX 2000 Ada" 처럼 Laptop 표기를 뺀 이름을 노트북용 GPU 로 찾는다 */
  laptop?: boolean;
  /** 함께 출고되는 CPU 이름 (내장 그래픽 등급 특정) */
  cpu?: string;
}

export function lookupCompute(gpu: string, gpuCores?: number | null, hints: ComputeHints = {}): ComputeScore | null {
  if (!gpu) return null;
  const names = [gpu];
  if (hints.cpu) {
    const ig = intelIgpuFor(gpu, hints.cpu);
    if (ig) names.unshift(ig);
  }
  // 노트북은 같은 이름의 노트북용 GPU 를 먼저 (데스크톱 카드 점수를 붙이지 않게)
  if (hints.laptop && !/laptop|mobile|\d{3,4}m\b/i.test(gpu) && /\b(rtx|gtx|geforce|quadro)\b/i.test(gpu)) names.splice(names.length - 1, 0, `${gpu} Laptop`);
  for (const n of names) {
    const r = lookupComputeExact(n, gpuCores);
    if (r) return r;
  }
  return null;
}

function lookupComputeExact(gpu: string, gpuCores?: number | null): ComputeScore | null {
  const hit = pick(GPU_ROWS, gpu, gpuCores, (name) => coreTier(name));
  if (!hit) return null;
  const [name, row] = hit;
  return { compute: row.opencl, matched: name, kind: "geekbench_table", url: TABLE.urls.gpu, samples: row.n };
}

/** D1 chip_gb6: 캐시 키 — 칩 이름 토큰 + 코어 tier */
export function chipKey(processor: string, cores?: number | null): string {
  return `${tokens(processor).join("-")}${cores ? `@${cores}c` : ""}`;
}
