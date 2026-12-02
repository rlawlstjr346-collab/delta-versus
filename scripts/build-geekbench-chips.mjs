#!/usr/bin/env node
// Geekbench 6 칩 기준 점수표(lib/geekbench-chips.json) 생성기.
// 출처: Notebookcheck 공개 벤치마크 리스트(프로세서 · GPU)의 Geekbench 6.7 측정 평균값.
//  - 리스트에 실제로 표시된 값만 수록한다 (추정·보간·임의 생성 없음).
//  - "3881.5n2" 처럼 n 접미사는 평균에 쓰인 측정 기기 수.
// 사용: node scripts/build-geekbench-chips.mjs  (요청 2건, 수동 갱신용 — 런타임에서 실행하지 않는다)
import { writeFileSync } from "node:fs";

const UA = "DELTA-spec/1.0 (+https://delta-versus.rlawlstjr346.workers.dev)";
const CPU_URL = "https://www.notebookcheck.net/Mobile-Processors-Benchmark-List.2436.0.html";
const GPU_URL = "https://www.notebookcheck.net/Mobile-Graphics-Cards-Benchmark-List.844.0.html";

async function post(url, fields) {
  const body = new URLSearchParams(fields);
  const r = await fetch(url, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" }, body });
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.text();
}

const decode = (s) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;| /g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#8209;|‑/g, "-")
    .replace(/\s+/g, " ")
    .trim();

function table(html) {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => decode(c[1])));
  const header = rows.find((r) => r.includes("Model"));
  if (!header) throw new Error("no header");
  return { header, rows: rows.filter((r) => r !== header && r.length === header.length && r[header.indexOf("Model")]) };
}

/** "3881.5n2" → { value: 3882, n: 2 }, 빈 값·비수치 → null */
function score(cell) {
  const m = /^([\d.]+)(?:n(\d+))?$/.exec((cell ?? "").replace(/,/g, ""));
  if (!m) return null;
  const v = Math.round(Number(m[1]));
  return Number.isFinite(v) && v > 0 ? { value: v, n: m[2] ? Number(m[2]) : 1 } : null;
}

const cpuHtml = await post(CPU_URL, [
  ["deskornote", "2"],
  ["cpu_fullname", "1"],
  ["cores", "1"],
  ["gameselect[]", "geekbench6_2_single"],
  ["gameselect[]", "geekbench6_2_multi"],
]);
const gpuHtml = await post(GPU_URL, { deskornote: "2", gpu_fullname: "1", gpubenchmarks: "1", geekbench_opencl: "1" });

const cpu = {};
{
  const { header, rows } = table(cpuHtml);
  const iModel = header.indexOf("Model");
  const iS = header.findIndex((h) => /^Geekbench 6\.\d+ Single-Core$/.test(h));
  const iM = header.findIndex((h) => /^Geekbench 6\.\d+ Multi-Core$/.test(h));
  const iC = header.findIndex((h) => /^Cores/.test(h));
  if (iS < 0 || iM < 0) throw new Error(`cpu columns missing: ${header.join(" | ")}`);
  for (const r of rows) {
    const s = score(r[iS]);
    const m = score(r[iM]);
    if (!s || !m) continue;
    const name = r[iModel].replace(/\s+\*$/, "");
    const cores = iC >= 0 ? Number((r[iC] ?? "").split("/")[0]) || null : null;
    cpu[name] = { single: s.value, multi: m.value, n: Math.min(s.n, m.n), cores };
  }
}

const gpu = {};
{
  const { header, rows } = table(gpuHtml);
  const iModel = header.indexOf("Model");
  const iO = header.findIndex((h) => /^Geekbench 6\.\d+ GPU OpenCL/.test(h));
  if (iO < 0) throw new Error(`gpu column missing: ${header.join(" | ")}`);
  for (const r of rows) {
    const o = score(r[iO]);
    if (!o) continue;
    gpu[r[iModel].replace(/\s+\*$/, "")] = { opencl: o.value, n: o.n };
  }
}

const out = {
  source: "Notebookcheck benchmark lists — Geekbench 6.7 averages",
  urls: { cpu: CPU_URL, gpu: GPU_URL },
  fetchedAt: new Date().toISOString().slice(0, 10),
  cpu,
  gpu,
};
writeFileSync(new URL("../lib/geekbench-chips.json", import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
console.log(`cpu ${Object.keys(cpu).length} · gpu ${Object.keys(gpu).length}`);
