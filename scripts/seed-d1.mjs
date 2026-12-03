#!/usr/bin/env node
/**
 * DELTA. 1·2계층 D1 사전 적재 스크립트
 *  1) Geekbench 6 공식 JSON (Tavily extract 경유)
 *  2) Notebookcheck CPU/GPU 벤치마크 리스트 (직접 HTTP 200)
 *  3) Wikidata SPARQL + Wikipedia langlinks (브랜드·시리즈 한/영 별칭)
 *
 * 사용법:
 *   node scripts/seed-d1.mjs [--local] [--remote] [--purge-cache]
 *   (옵션 생략 시 --local --remote --purge-cache 모두 실행)
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const UA_BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const UA_WIKI = "DeltaVersusSeed/1.0 (https://delta-versus.rlawlstjr346.workers.dev; hardware alias sync)";

function loadTavilyKey() {
  if (process.env.TAVILY_API_KEY) return process.env.TAVILY_API_KEY.trim();
  const p = path.join(ROOT, ".dev.vars");
  if (!fs.existsSync(p)) return "";
  const txt = fs.readFileSync(p, "utf8");
  const m = txt.match(/^TAVILY_API_KEY=(.+)$/m);
  return m ? m[1].trim().replace(/^["']|["']$/g, "") : "";
}

/** lib/normalize.ts 의 chipKey 와 100% 동일 규칙 */
function chipKey(s) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/\(r\)|\(tm\)|®|™/g, "")
    .replace(/\b(intel|amd|nvidia|apple|qualcomm|mediatek|samsung|google|geforce|core|processor|cpu|gpu|graphics|laptop|mobile|generation)\b/g, " ")
    .replace(/[^a-z0-9]+/g, "");
}

function aliasKey(s) {
  return String(s ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function sqlStr(v) {
  if (v === null || v === undefined || v === "") return "NULL";
  return `'${String(v).replace(/'/g, "''")}'`;
}

function sqlNum(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? String(Math.round(n * 100) / 100) : "NULL";
}

function cleanHtml(s) {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&ndash;|&mdash;/g, "-")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function parseFirstNum(s) {
  const m = String(s ?? "").replace(/,/g, "").match(/\d+(?:\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** @type {Map<string, any>} */
const benchMap = new Map();

function upsertBench(entry) {
  const key = chipKey(entry.chip_key || entry.display_name);
  if (!key || key.length < 2) return;
  const part = entry.part === "gpu" ? "gpu" : "cpu";
  const id = `${key}|${part}`;
  const cur = benchMap.get(id) ?? {
    chip_key: key,
    part,
    display_name: entry.display_name.replace(/\(r\)|\(tm\)|®|™/gi, "").replace(/\s+/g, " ").trim(),
    cores_info: null,
    gb6_single: null,
    gb6_multi: null,
    gb6_opencl: null,
    gb6_metal: null,
    gb6_vulkan: null,
    cinebench_r23_multi: null,
    timespy_graphics: null,
    blender_median: null,
    source_url: entry.source_url,
    source_name: entry.source_name,
  };
  const priority = entry.priority ?? 1; // 2 = Geekbench official JSON, 1 = Notebookcheck
  const curPrio = cur._prio ?? 0;
  if (entry.cores_info && (!cur.cores_info || entry.cores_info.length > cur.cores_info.length)) {
    cur.cores_info = entry.cores_info.slice(0, 120);
  }
  for (const col of ["gb6_single", "gb6_multi", "gb6_opencl", "gb6_metal", "gb6_vulkan"]) {
    if (entry[col] > 0 && (!cur[col] || priority > curPrio)) {
      cur[col] = entry[col];
      if (priority >= curPrio) {
        cur.source_url = entry.source_url;
        cur.source_name = entry.source_name;
      }
    }
  }
  for (const col of ["cinebench_r23_multi", "timespy_graphics", "blender_median"]) {
    if (entry[col] > 0 && !cur[col]) cur[col] = entry[col];
  }
  cur._prio = Math.max(curPrio, priority);
  benchMap.set(id, cur);
}

function parseTavilyJsonText(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    // Tavily markdown escape 해제 (\[ \] \_ \*)
    const unescaped = raw.replace(/\\([[\]_*])/g, "$1");
    const s = unescaped.indexOf("{");
    const e = unescaped.lastIndexOf("}");
    if (s >= 0 && e > s) {
      try {
        return JSON.parse(unescaped.slice(s, e + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

async function fetchGeekbenchViaTavily(tavilyKey) {
  const urls = [
    "https://browser.geekbench.com/processor-benchmarks.json",
    "https://browser.geekbench.com/mac-benchmarks.json",
    "https://browser.geekbench.com/ios-benchmarks.json",
    "https://browser.geekbench.com/android-benchmarks.json",
    "https://browser.geekbench.com/opencl-benchmarks.json",
    "https://browser.geekbench.com/metal-benchmarks.json",
    "https://browser.geekbench.com/vulkan-benchmarks.json",
  ];
  console.log(`[1/3] Geekbench 6 공식 JSON ${urls.length}종 Tavily extract 수집 중...`);
  const resultsByUrl = new Map();
  for (let i = 0; i < urls.length; i += 2) {
    const batch = urls.slice(i, i + 2);
    const r = await fetch("https://api.tavily.com/extract", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${tavilyKey}` },
      body: JSON.stringify({ urls: batch, extract_depth: "basic", format: "text" }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!r.ok) throw new Error(`Tavily extract HTTP ${r.status}`);
    const j = await r.json();
    for (const item of j.results ?? []) {
      const parsed = parseTavilyJsonText(item.raw_content);
      if (parsed?.devices) resultsByUrl.set(item.url, parsed.devices);
    }
  }

  let total = 0;

  // 1) processor-benchmarks.json (x86 & ARM desktop/laptop CPUs)
  const procs = resultsByUrl.get("https://browser.geekbench.com/processor-benchmarks.json") ?? [];
  for (const d of procs) {
    if (!d.name) continue;
    upsertBench({
      display_name: d.name,
      part: "cpu",
      cores_info: d.description || null,
      gb6_single: d.score,
      gb6_multi: d.multicore_score,
      source_url: "https://browser.geekbench.com/processor-benchmarks",
      source_name: "Geekbench 6 Processor Benchmarks",
      priority: 2,
    });
    total++;
  }
  console.log(`  - processor-benchmarks: ${procs.length}건`);

  // 2) mac-benchmarks.json (Apple Silicon 코어별 + 칩별 집계)
  const macs = resultsByUrl.get("https://browser.geekbench.com/mac-benchmarks.json") ?? [];
  /** @type {Map<string, { name: string; cores: string; sc: number[]; mc: number[] }>} */
  const appleAgg = new Map();
  for (const d of macs) {
    const desc = String(d.description ?? "");
    const m = desc.match(/(Apple\s+M\d+(?:\s+(?:Pro|Max|Ultra))?)[^()]*\((\d+)\s*cores?\)/i);
    if (!m) continue;
    const baseChip = m[1].replace(/\s+/g, " ").trim();
    const cores = Number(m[2]);
    const exactName = `${baseChip} ${cores}-core`;
    for (const [k, label, cInfo] of [
      [exactName, exactName, `${cores}코어`],
      [baseChip, baseChip, `${cores}코어`],
    ]) {
      const a = appleAgg.get(k) ?? { name: label, cores: cInfo, sc: [], mc: [] };
      if (d.score > 0) a.sc.push(d.score);
      if (d.multicore_score > 0) a.mc.push(d.multicore_score);
      appleAgg.set(k, a);
    }
  }
  for (const a of appleAgg.values()) {
    upsertBench({
      display_name: a.name,
      part: "cpu",
      cores_info: a.cores,
      gb6_single: median(a.sc),
      gb6_multi: median(a.mc),
      source_url: "https://browser.geekbench.com/mac-benchmarks",
      source_name: "Geekbench 6 Mac Benchmarks",
      priority: 2,
    });
    total++;
  }
  console.log(`  - mac-benchmarks: ${macs.length}건 → Apple 칩 ${appleAgg.size}종 집계`);

  // 3) ios-benchmarks.json & android-benchmarks.json (모바일 SoC 추출)
  for (const [u, srcName] of [
    ["https://browser.geekbench.com/ios-benchmarks.json", "Geekbench 6 iOS Benchmarks"],
    ["https://browser.geekbench.com/android-benchmarks.json", "Geekbench 6 Android Benchmarks"],
  ]) {
    const list = resultsByUrl.get(u) ?? [];
    /** @type {Map<string, { name: string; desc: string; sc: number[]; mc: number[] }>} */
    const socAgg = new Map();
    for (const d of list) {
      const desc = String(d.description ?? "");
      const m =
        desc.match(/(Apple\s+(?:A\d+(?:\s+Pro)?|M\d+(?:\s+(?:Pro|Max))?))/i) ||
        desc.match(/(Qualcomm\s+Snapdragon\s+[^@\n(]+|Snapdragon\s+[^@\n(]+|MediaTek\s+Dimensity\s+[^@\n(]+|Google\s+Tensor\s+[^@\n(]+|Exynos\s+[^@\n(]+)/i);
      if (!m) continue;
      const chip = m[1].replace(/\s+/g, " ").trim();
      const k = chipKey(chip);
      if (!k) continue;
      const a = socAgg.get(k) ?? { name: chip, desc, sc: [], mc: [] };
      if (d.score > 0) a.sc.push(d.score);
      if (d.multicore_score > 0) a.mc.push(d.multicore_score);
      socAgg.set(k, a);
    }
    for (const a of socAgg.values()) {
      upsertBench({
        display_name: a.name,
        part: "cpu",
        cores_info: a.desc.slice(0, 80),
        gb6_single: median(a.sc),
        gb6_multi: median(a.mc),
        source_url: u.replace(/\.json$/, ""),
        source_name: srcName,
        priority: 2,
      });
      total++;
    }
    console.log(`  - ${path.basename(u)}: ${list.length}건 → SoC ${socAgg.size}종 집계`);
  }

  // 4) GPU Compute JSON (OpenCL / Metal / Vulkan)
  for (const [u, col, srcName] of [
    ["https://browser.geekbench.com/opencl-benchmarks.json", "gb6_opencl", "Geekbench 6 OpenCL Benchmarks"],
    ["https://browser.geekbench.com/metal-benchmarks.json", "gb6_metal", "Geekbench 6 Metal Benchmarks"],
    ["https://browser.geekbench.com/vulkan-benchmarks.json", "gb6_vulkan", "Geekbench 6 Vulkan Benchmarks"],
  ]) {
    const list = resultsByUrl.get(u) ?? [];
    for (const d of list) {
      if (!d.name || !(d.score > 0)) continue;
      upsertBench({
        display_name: d.name,
        part: "gpu",
        [col]: d.score,
        source_url: u.replace(/\.json$/, ""),
        source_name: srcName,
        priority: 2,
      });
      // Metal 의 "Apple M5 Pro" 등 괄호/코어 없는 기본명도 저장, 괄호 코어 포함 시 그대로 키 분리
      total++;
    }
    console.log(`  - ${path.basename(u)}: ${list.length}건`);
  }

  console.log(`  => Geekbench 총 처리: ${total}건`);
}

function parseNbcTable(html) {
  const rows = [];
  const headerM = html.match(/<tr[^>]*class="[^"]*header[^"]*"[^>]*>([\s\S]*?)<\/tr>/i);
  if (!headerM) return { headers: [], rows };
  const headers = [...headerM[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => cleanHtml(m[1]));
  for (const m of html.matchAll(/<tr[^>]*class="[^"]*(?:odd|even)[^"]*"[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => cleanHtml(c[1]));
    if (cells.length >= 2) rows.push(cells);
  }
  return { headers, rows };
}

async function fetchNotebookcheck() {
  console.log(`[2/3] Notebookcheck CPU/GPU 벤치마크 리스트 직접 HTTP 수집 중...`);

  // CPU (deskornote=2: 노트북+데스크톱, archive=1: 단종 구형 포함)
  const cpuUrl =
    "https://www.notebookcheck.net/Mobile-Processors-Benchmark-List.2436.0.html?type=&sort=&deskornote=2&archive=1&or=0&cpu_fullname=1&cores=1&geekbench6_2_single=1&geekbench6_2_multi=1&cinebench_r23_multi=1&blender4_cpu=1&blender5_cpu=1";
  const cpuHtml = await (await fetch(cpuUrl, { headers: { "user-agent": UA_BROWSER }, signal: AbortSignal.timeout(30_000) })).text();
  const cpuTbl = parseNbcTable(cpuHtml);
  const idxModel = cpuTbl.headers.findIndex((h) => /^model$/i.test(h));
  const idxCores = cpuTbl.headers.findIndex((h) => /cores/i.test(h));
  const idxGb6S = cpuTbl.headers.findIndex((h) => /geekbench\s*6.*single/i.test(h));
  const idxGb6M = cpuTbl.headers.findIndex((h) => /geekbench\s*6.*multi/i.test(h));
  const idxCb23 = cpuTbl.headers.findIndex((h) => /cinebench\s*r23.*multi/i.test(h));
  const idxBlend = cpuTbl.headers.findIndex((h) => /blender/i.test(h));

  let cpuCount = 0;
  for (const cells of cpuTbl.rows) {
    const name = idxModel >= 0 ? cells[idxModel] : "";
    if (!name || name.length < 3) continue;
    const sc = idxGb6S >= 0 ? parseFirstNum(cells[idxGb6S]) : null;
    const mc = idxGb6M >= 0 ? parseFirstNum(cells[idxGb6M]) : null;
    const cb = idxCb23 >= 0 ? parseFirstNum(cells[idxCb23]) : null;
    const bl = idxBlend >= 0 ? parseFirstNum(cells[idxBlend]) : null;
    const cores = idxCores >= 0 && cells[idxCores] && cells[idxCores] !== "-" ? cells[idxCores] : null;
    if (!sc && !mc && !cb && !bl) continue;
    const cpuEntry = {
      display_name: name,
      part: "cpu",
      cores_info: cores,
      gb6_single: sc,
      gb6_multi: mc,
      cinebench_r23_multi: cb,
      blender_median: bl,
      source_url: "https://www.notebookcheck.net/Mobile-Processors-Benchmark-List.2436.0.html",
      source_name: "Notebookcheck CPU Benchmark List",
      priority: 1,
    };
    upsertBench(cpuEntry);
    // Apple M-시리즈 괄호 코어 표기(예: "Apple M5 Pro (18-core)")의 기본 칩 별칭("Apple M5 Pro")도 미존재 시 보조 등록
    const appleBase = name.match(/^(Apple\s+M\d+(?:\s+(?:Pro|Max|Ultra))?)\s*\(\d+-core/i)?.[1];
    if (appleBase && !benchMap.has(`${chipKey(appleBase)}|cpu`)) {
      upsertBench({ ...cpuEntry, chip_key: appleBase, display_name: appleBase, priority: 0 });
    }
    cpuCount++;
  }
  console.log(`  - Notebookcheck CPU: headers=${JSON.stringify(cpuTbl.headers)} / 파싱 ${cpuCount}건`);

  // GPU (deskornote=2: 노트북+데스크톱, archive=1: 단종 포함, professional=0: 일반+워크스테이션 모두)
  const gpuUrl =
    "https://www.notebookcheck.net/Mobile-Graphics-Cards-Benchmark-List.844.0.html?type=&sort=&deskornote=2&archive=1&professional=0&or=0&gpu_fullname=1&3dmark13_time_spy_gpu=1&geekbench_opencl=1&blender_5_gpu=1";
  const gpuHtml = await (await fetch(gpuUrl, { headers: { "user-agent": UA_BROWSER }, signal: AbortSignal.timeout(30_000) })).text();
  const gpuTbl = parseNbcTable(gpuHtml);
  const gModel = gpuTbl.headers.findIndex((h) => /^model$/i.test(h));
  const gTs = gpuTbl.headers.findIndex((h) => /time spy/i.test(h));
  const gOcl = gpuTbl.headers.findIndex((h) => /geekbench.*opencl/i.test(h));
  const gBl = gpuTbl.headers.findIndex((h) => /blender/i.test(h));

  let gpuCount = 0;
  for (const cells of gpuTbl.rows) {
    const name = gModel >= 0 ? cells[gModel] : "";
    if (!name || name.length < 3) continue;
    const ts = gTs >= 0 ? parseFirstNum(cells[gTs]) : null;
    const ocl = gOcl >= 0 ? parseFirstNum(cells[gOcl]) : null;
    const bl = gBl >= 0 ? parseFirstNum(cells[gBl]) : null;
    if (!ts && !ocl && !bl) continue;
    const baseEntry = {
      display_name: name,
      part: "gpu",
      gb6_opencl: ocl,
      timespy_graphics: ts,
      blender_median: bl,
      source_url: "https://www.notebookcheck.net/Mobile-Graphics-Cards-Benchmark-List.844.0.html",
      source_name: "Notebookcheck GPU Benchmark List",
      priority: 1,
    };
    upsertBench(baseEntry);
    // 워크스테이션/블랙웰 GPU 축약 별칭도 등록 (예: "NVIDIA RTX PRO 2000 Blackwell Generation Laptop GPU" → "rtxpro2000")
    const stripped = name.replace(/\b(blackwell|ampere|turing|pascal|max-q|studio|workstation)\b/gi, " ").replace(/\s+/g, " ").trim();
    if (chipKey(stripped) !== chipKey(name) && !benchMap.has(`${chipKey(stripped)}|gpu`)) {
      upsertBench({ ...baseEntry, chip_key: stripped, priority: 0 });
    }
    // Apple M-시리즈 GPU 기본 칩 별칭 (예: "Apple M5 Pro 20-Core GPU" → "Apple M5 Pro")
    const appleGpuBase = name.match(/^(Apple\s+M\d+(?:\s+(?:Pro|Max|Ultra))?)\s+\d+-core/i)?.[1];
    if (appleGpuBase && !benchMap.has(`${chipKey(appleGpuBase)}|gpu`)) {
      upsertBench({ ...baseEntry, chip_key: appleGpuBase, display_name: `${appleGpuBase} GPU`, priority: 0 });
    }
    gpuCount++;
  }
  console.log(`  - Notebookcheck GPU: headers=${JSON.stringify(gpuTbl.headers)} / 파싱 ${gpuCount}건`);
}

/** 2계층 브랜드·시리즈 한/영 별칭을 Wikidata SPARQL + Wikipedia langlinks 에서 수집 */
async function fetchWikidataAliases() {
  console.log(`[3/3] Wikidata SPARQL + Wikipedia langlinks 별칭 수집 중...`);

  // 대표 소비자가전 브랜드·시리즈 Wikipedia 영문 페이지 목록 (실제 라벨·한글별칭·sitelink 는 Wikidata/Wikipedia API 에서 실시간 조회)
  const SEED_EN_WIKI = [
    { page: "ThinkPad", brand: "Lenovo", kind: "series" },
    { page: "ThinkPad X1 series", brand: "Lenovo", kind: "series" },
    { page: "ThinkPad T series", brand: "Lenovo", kind: "series" },
    { page: "ThinkPad P series", brand: "Lenovo", kind: "series" },
    { page: "ThinkPad X series", brand: "Lenovo", kind: "series" },
    { page: "MacBook", brand: "Apple", kind: "series" },
    { page: "MacBook Pro", brand: "Apple", kind: "series" },
    { page: "MacBook Air", brand: "Apple", kind: "series" },
    { page: "Mac mini", brand: "Apple", kind: "model" },
    { page: "Mac Studio", brand: "Apple", kind: "model" },
    { page: "iMac", brand: "Apple", kind: "series" },
    { page: "iPad", brand: "Apple", kind: "series" },
    { page: "iPhone", brand: "Apple", kind: "series" },
    { page: "Samsung Galaxy S series", brand: "Samsung", kind: "series" },
    { page: "Samsung Galaxy S25", brand: "Samsung", kind: "series" },
    { page: "Samsung Galaxy S24", brand: "Samsung", kind: "series" },
    { page: "Samsung Galaxy Z series", brand: "Samsung", kind: "series" },
    { page: "Samsung Galaxy Tab series", brand: "Samsung", kind: "series" },
    { page: "Samsung Galaxy Book", brand: "Samsung", kind: "series" },
    { page: "LG Gram", brand: "LG", kind: "series" },
    { page: "Microsoft Surface", brand: "Microsoft", kind: "series" },
    { page: "Dell XPS", brand: "Dell", kind: "series" },
    { page: "HP Spectre", brand: "HP", kind: "series" },
    { page: "HP EliteBook", brand: "HP", kind: "series" },
    { page: "Asus Zenbook", brand: "ASUS", kind: "series" },
    { page: "Sony α", brand: "Sony", kind: "series" },
    { page: "Sony α7C II", brand: "Sony", kind: "model" },
    { page: "Canon EOS R", brand: "Canon", kind: "series" },
    { page: "Nikon Z-mount", brand: "Nikon", kind: "series" },
    { page: "Fujifilm X series", brand: "Fujifilm", kind: "series" },
    { page: "Google Pixel", brand: "Google", kind: "series" },
    { page: "Steam Deck", brand: "Valve", kind: "model" },
    { page: "Nintendo Switch", brand: "Nintendo", kind: "series" },
  ];

  // 1) English Wikipedia API 로 page → wikibase_item(QID) + kowiki langlink 일괄 조회
  const titlesParam = SEED_EN_WIKI.map((x) => x.page).join("|");
  const wpUrl = `https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageprops|langlinks&lllang=ko&lllimit=50&titles=${encodeURIComponent(titlesParam)}`;
  const wpData = await (await fetch(wpUrl, { headers: { "user-agent": UA_WIKI }, signal: AbortSignal.timeout(20_000) })).json();
  const normMap = new Map((wpData.query?.normalized ?? []).map((x) => [x.from, x.to]));
  const redirMap = new Map((wpData.query?.redirects ?? []).map((x) => [x.from, x.to]));
  const pagesByTitle = new Map();
  for (const p of Object.values(wpData.query?.pages ?? {})) {
    if (p.title && !p.missing) pagesByTitle.set(p.title, p);
  }

  const qidToMeta = new Map();
  for (const seed of SEED_EN_WIKI) {
    let t = normMap.get(seed.page) ?? seed.page;
    t = redirMap.get(t) ?? t;
    const p = pagesByTitle.get(t);
    const qid = p?.pageprops?.wikibase_item;
    const koTitle = p?.langlinks?.[0]?.["*"] ?? null;
    if (qid) qidToMeta.set(qid, { ...seed, enWiki: t, koWiki: koTitle, qid });
  }

  // 2) Wikidata SPARQL 로 enLabel / koLabel / enAliases / koAliases / Commons 카테고리 일괄 조회
  const qids = [...qidToMeta.keys()];
  const values = qids.map((q) => `wd:${q}`).join(" ");
  const sparql = `
    SELECT ?item ?enLabel ?koLabel
           (GROUP_CONCAT(DISTINCT ?enAlt; separator="|") AS ?enAlts)
           (GROUP_CONCAT(DISTINCT ?koAlt; separator="|") AS ?koAlts)
           (SAMPLE(?commons) AS ?commonsCat)
    WHERE {
      VALUES ?item { ${values} }
      OPTIONAL { ?item rdfs:label ?enLabel . FILTER(LANG(?enLabel) = "en") }
      OPTIONAL { ?item rdfs:label ?koLabel . FILTER(LANG(?koLabel) = "ko") }
      OPTIONAL { ?item skos:altLabel ?enAlt . FILTER(LANG(?enAlt) = "en") }
      OPTIONAL { ?item skos:altLabel ?koAlt . FILTER(LANG(?koAlt) = "ko") }
      OPTIONAL { ?item wdt:P373 ?commons . }
    }
    GROUP BY ?item ?enLabel ?koLabel
  `;
  const spUrl = `https://query.wikidata.org/sparql?query=${encodeURIComponent(sparql)}`;
  const spRes = await fetch(spUrl, {
    headers: { Accept: "application/sparql-results+json", "user-agent": UA_WIKI },
    signal: AbortSignal.timeout(25_000),
  });
  if (!spRes.ok) throw new Error(`Wikidata SPARQL HTTP ${spRes.status}`);
  const spJson = await spRes.json();

  /** @type {Map<string, any>} */
  const aliases = new Map();
  const putAlias = (text, meta, kindOverride) => {
    const k = aliasKey(text);
    if (!k || k.length < 2) return;
    if (aliases.has(k)) return;
    aliases.set(k, {
      alias_key: k,
      alias_text: text.trim(),
      canonical_en: meta.canonical_en,
      brand: meta.brand,
      kind: kindOverride ?? meta.kind,
      en_wiki_title: meta.enWiki,
      ko_wiki_title: meta.koWiki,
      wikidata_qid: meta.qid,
    });
  };

  for (const row of spJson.results?.bindings ?? []) {
    const qid = row.item.value.split("/").pop();
    const meta = qidToMeta.get(qid);
    if (!meta) continue;
    const canonical_en = row.enLabel?.value || meta.enWiki;
    const m = { ...meta, canonical_en };
    const candidates = [
      canonical_en,
      meta.enWiki,
      meta.koWiki,
      row.koLabel?.value,
      ...(row.enAlts?.value ? row.enAlts.value.split("|") : []),
      ...(row.koAlts?.value ? row.koAlts.value.split("|") : []),
    ].filter(Boolean);

    for (const c of candidates) {
      putAlias(c, m);
      // 띄어쓰기 제거 한글 약칭 자동 생성 (예: "맥 미니" → "맥미니", "삼성 갤럭시 S25" → "갤럭시 S25")
      const noSpace = c.replace(/\s+/g, "");
      if (/[가-힣]/.test(c) && noSpace !== c) putAlias(noSpace, m);
      const noBrandKo = c.replace(/^(?:삼성|애플|레노버|레노보|소니|LG|엘지|마이크로소프트|MS)\s+/i, "").trim();
      if (noBrandKo && noBrandKo !== c) {
        putAlias(noBrandKo, m);
        const noBrandNoSpace = noBrandKo.replace(/\s+/g, "");
        if (/[가-힣]/.test(noBrandKo) && noBrandNoSpace !== noBrandKo) putAlias(noBrandNoSpace, m);
      }
      // "시리즈" / "series" 제거 단축 시리즈 별칭 (예: "씽크패드 X1 시리즈" → "씽크패드 X1")
      const noSeries = c.replace(/\s*(?:시리즈|series)$/i, "").trim();
      if (noSeries && noSeries !== c && noSeries.length >= 2) putAlias(noSeries, m);
    }

    // Commons 카테고리 기반 모델코드 (예: "Sony ILCE-7CM2" → "ILCE-7CM2")
    const commons = row.commonsCat?.value;
    if (commons) {
      const codeM = commons.match(/\b([A-Z]{2,5}-[A-Z0-9-]{3,})\b/);
      if (codeM) putAlias(codeM[1], m, "code");
    }
  }

  // 한글 음차/실사용 시리즈 약칭 보강 (Wikidata 한국어 라벨 결손 항목에 대해 enWiki 매핑)
  const KO_PHONETIC_BRIDGES = [
    ["씽크패드 x1", "ThinkPad X1 series", "Lenovo", "series", "ThinkPad X1 series", null, "Q104623156"],
    ["싱크패드 x1", "ThinkPad X1 series", "Lenovo", "series", "ThinkPad X1 series", null, "Q104623156"],
    ["씽크패드 p16v", "ThinkPad P16v", "Lenovo", "model", "ThinkPad P series", null, null],
    ["씽크패드 t480", "ThinkPad T480", "Lenovo", "model", "ThinkPad T series", null, null],
    ["갤럭시 s25", "Samsung Galaxy S25", "Samsung", "series", "Samsung Galaxy S25", "삼성 갤럭시 S25", null],
    ["갤럭시s25", "Samsung Galaxy S25", "Samsung", "series", "Samsung Galaxy S25", "삼성 갤럭시 S25", null],
    ["그램", "LG Gram", "LG", "series", "LG Gram", "LG 그램", null],
    ["lg 그램", "LG Gram", "LG", "series", "LG Gram", "LG 그램", null],
    ["서피스", "Microsoft Surface", "Microsoft", "series", "Microsoft Surface", "마이크로소프트 서피스", null],
    ["소니 a7c2", "Sony a7C II", "Sony", "model", "Sony α7C II", null, "Q123386686"],
    ["소니 a7c ii", "Sony a7C II", "Sony", "model", "Sony α7C II", null, "Q123386686"],
    ["a7c2", "Sony a7C II", "Sony", "model", "Sony α7C II", null, "Q123386686"],
    ["맥미니", "Mac mini", "Apple", "model", "Mac mini", "맥 미니", "Q308871"],
  ];
  for (const [ko, en, brand, kind, enWiki, koWiki, qid] of KO_PHONETIC_BRIDGES) {
    putAlias(ko, { canonical_en: en, brand, kind, enWiki, koWiki, qid });
  }

  console.log(`  - Wikidata QID ${qids.length}개 처리 → 별칭 ${aliases.size}건 생성`);
  return aliases;
}

function buildSql(aliases, purgeCache) {
  const now = Date.now();
  const lines = [];
  if (purgeCache) lines.push("DELETE FROM device_cache;");
  for (const b of benchMap.values()) {
    lines.push(
      `INSERT OR REPLACE INTO chip_benchmarks (chip_key, part, display_name, cores_info, gb6_single, gb6_multi, gb6_opencl, gb6_metal, gb6_vulkan, cinebench_r23_multi, timespy_graphics, blender_median, source_url, source_name, updated_at) VALUES (${sqlStr(b.chip_key)}, ${sqlStr(b.part)}, ${sqlStr(b.display_name)}, ${sqlStr(b.cores_info)}, ${sqlNum(b.gb6_single)}, ${sqlNum(b.gb6_multi)}, ${sqlNum(b.gb6_opencl)}, ${sqlNum(b.gb6_metal)}, ${sqlNum(b.gb6_vulkan)}, ${sqlNum(b.cinebench_r23_multi)}, ${sqlNum(b.timespy_graphics)}, ${sqlNum(b.blender_median)}, ${sqlStr(b.source_url)}, ${sqlStr(b.source_name)}, ${now});`,
    );
  }
  for (const a of aliases.values()) {
    lines.push(
      `INSERT OR REPLACE INTO alias_dictionary (alias_key, alias_text, canonical_en, brand, kind, en_wiki_title, ko_wiki_title, wikidata_qid, updated_at) VALUES (${sqlStr(a.alias_key)}, ${sqlStr(a.alias_text)}, ${sqlStr(a.canonical_en)}, ${sqlStr(a.brand)}, ${sqlStr(a.kind)}, ${sqlStr(a.en_wiki_title)}, ${sqlStr(a.ko_wiki_title)}, ${sqlStr(a.wikidata_qid)}, ${now});`,
    );
  }
  return lines;
}

function execWranglerSql(sqlLines, targetFlag) {
  // D1 execute 파일당 적정 청크(500줄) 분할 실행
  const CHUNK = 500;
  for (let i = 0; i < sqlLines.length; i += CHUNK) {
    const tmp = path.join(os.tmpdir(), `delta_seed_${targetFlag.replace(/[^a-z]/g, "")}_${i}.sql`);
    fs.writeFileSync(tmp, sqlLines.slice(i, i + CHUNK).join("\n"), "utf8");
    try {
      execFileSync("npx", ["wrangler", "d1", "execute", "delta-versus-db", targetFlag, "--yes", `--file=${tmp}`], {
        cwd: ROOT,
        stdio: "pipe",
        env: { ...process.env, CI: "1" },
      });
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const doLocal = args.size === 0 || args.has("--local");
  const doRemote = args.size === 0 || args.has("--remote");
  const purgeCache = args.size === 0 || args.has("--purge-cache");

  const tavilyKey = loadTavilyKey();
  if (!tavilyKey) throw new Error("TAVILY_API_KEY 를 찾을 수 없습니다(.dev.vars 또는 env 확인).");

  await fetchGeekbenchViaTavily(tavilyKey);
  await fetchNotebookcheck();
  const aliases = await fetchWikidataAliases();

  console.log(`\n집계 완료: chip_benchmarks=${benchMap.size}건, alias_dictionary=${aliases.size}건`);

  // 핵심 검증 칩셋 존재 여부 출력
  const mustHave = [
    ["i5-8250U", "cpu"],
    ["MX150", "gpu"],
    ["Core Ultra 7 155H", "cpu"],
    ["Core Ultra 7 258V", "cpu"],
    ["Arc 140V", "gpu"],
    ["RTX 2000 Ada", "gpu"],
    ["RTX PRO 2000", "gpu"],
    ["Apple M5 Pro", "cpu"],
    ["Apple M5 Pro 18-core", "cpu"],
    ["Apple M6", "cpu"],
  ];
  console.log("\n[핵심 칩셋 매칭 점검]");
  for (const [label, part] of mustHave) {
    const k = chipKey(label);
    const hit = benchMap.get(`${k}|${part}`);
    console.log(`  ${hit ? "OK  " : "MISS"} ${label} (${k}|${part}) -> ${hit ? JSON.stringify({ sc: hit.gb6_single, mc: hit.gb6_multi, ocl: hit.gb6_opencl, mtl: hit.gb6_metal, ts: hit.timespy_graphics }) : "NONE"}`);
  }

  const sqlLines = buildSql(aliases, purgeCache);

  if (doLocal) {
    console.log(`\n로컬 D1 적재 중 (${sqlLines.length}문)...`);
    execWranglerSql(sqlLines, "--local");
    console.log("  -> 로컬 D1 적재 완료!");
  }
  if (doRemote) {
    console.log(`\n원격 D1 마이그레이션 + 적재 중 (${sqlLines.length}문)...`);
    execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "delta-versus-db", "--remote"], {
      cwd: ROOT,
      input: "y\n",
      stdio: ["pipe", "inherit", "inherit"],
      env: { ...process.env, CI: "1" },
    });
    execWranglerSql(sqlLines, "--remote");
    console.log("  -> 원격 D1 적재 완료!");
  }
}

main().catch((err) => {
  console.error("SEED FAILED:", err);
  process.exit(1);
});
