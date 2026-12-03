"use client";

import { useEffect, useRef, useState } from "react";
import {
  combinedAdvantage,
  compareMetrics,
  coordsOf,
  formatValue,
  metricsOf,
  pickAxes,
  resolve,
  type GraphMode,
  type Metric,
  type Resolved,
  type Selection,
} from "@/lib/derive";
import { applyKreamPreselect, buildKreamSearchUrl, kreamBreadcrumbCategory, parseKreamQuery } from "@/lib/kream";
import { addSources, classifySourceKind, mergeBenchmarks } from "@/lib/normalize";
import type { Benchmark, CpuOption, DeviceSpec, GpuOption, Source, SourceKind } from "@/lib/types";
import Graph3D from "./Graph3D";
import Parts, { configRows } from "./Parts";
import { CATEGORY_LABEL, host, SearchBox, Seg, Term } from "./ui";

export type DisplayMode = "kream" | "sheet";

export const COLORS = { a: "#1D1D1F", b: "#0071E3" } as const;
const WIN_BLUE = "#0071E3";
const LOSE_GRAY = "#8E8E93";

const SOURCE_BADGE: Record<SourceKind, { label: string; cls: string }> = {
  official: { label: "공식 사양서", cls: "src-tag official" },
  encyclopedia: { label: "하드웨어 백과", cls: "src-tag encyclopedia" },
  wiki: { label: "위키 계보", cls: "src-tag wiki" },
  benchmark: { label: "벤치마크 DB", cls: "src-tag benchmark" },
  web: { label: "웹 문서", cls: "src-tag web" },
};

const REFURB_DISCLAIMER =
  "출고 사양 및 표준 벤치마크 기준이며, KREAM 중고·리퍼비시(95점·S/A등급) 기기는 개체별 배터리 효율에 따라 실사용 시간이 다를 수 있습니다.";

interface FocusReq {
  mode: GraphMode;
  metricId: string;
  seq: number;
}

function yearSpan(spec: DeviceSpec): string {
  const ys = spec.variants.map((v) => v.year).filter((y): y is number => !!y);
  if (ys.length === 0) return "";
  const lo = Math.min(...ys), hi = Math.max(...ys);
  return lo === hi ? `${lo}년` : `${lo}–${hi}년`;
}

function Meta({ spec }: { spec: DeviceSpec }) {
  return <div className="meta">{[spec.brand, CATEGORY_LABEL[spec.category], yearSpan(spec)].filter(Boolean).join(" · ")}</div>;
}

function ModeBar({ mode, onChange }: { mode: DisplayMode; onChange: (m: DisplayMode) => void }) {
  return (
    <div className="mode-bar">
      <Seg<DisplayMode>
        label="보기 모드"
        value={mode}
        onChange={onChange}
        items={[
          { id: "kream", label: "KREAM 상세페이지 적용 뷰" },
          { id: "sheet", label: "단독 스펙 시트 뷰" },
        ]}
      />
    </div>
  );
}

/** 2계층 상위 시리즈 검색 시 타이틀 상단에 노출되는 하위 상세 모델 원클릭 전환 바 */
function SiblingBar({ spec, onSelect }: { spec: DeviceSpec; onSelect: (model: string) => void }) {
  const list = spec.siblingModels;
  if (!list || list.length < 2) return null;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const curNorm = norm(spec.name);
  return (
    <nav className="siblings" aria-label={`${spec.seriesName ?? "시리즈"} 하위 모델 전환`}>
      <span className="sib-lbl">{spec.seriesName ? `${spec.seriesName} 라인업` : "하위 모델"}</span>
      <div className="sib-list">
        {list.map((m) => {
          const mNorm = norm(m);
          const active = curNorm === mNorm || curNorm.endsWith(mNorm) || mNorm.endsWith(curNorm);
          return (
            <button
              key={m}
              type="button"
              className={`sib-pill${active ? " on" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => {
                if (!active) onSelect(m);
              }}
            >
              {m}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/** 선택된 CPU·GPU 부품의 벤치마크를 실시간으로 보강하는 원클릭 버튼 */
function BenchRefreshBtn({
  spec,
  r,
  onPatch,
}: {
  spec: DeviceSpec;
  r: Resolved;
  onPatch: (next: DeviceSpec) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const chips: Array<{ name: string; part: "cpu" | "gpu" }> = [];
  if (r.cpu) chips.push({ name: r.cpu.name, part: "cpu" });
  if (r.gpu) chips.push({ name: r.gpu.name, part: "gpu" });
  if (chips.length === 0) return null;

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      const resp = await fetch("/api/v1/bench", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chips, force: true, cacheQuery: spec.query }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as { benchmarks?: Record<string, Benchmark[]>; sources?: Source[] };
      const map = new Map<string, Benchmark[]>(Object.entries(data.benchmarks ?? {}));
      const docs = (data.sources ?? []).map((s) => ({ url: s.url, title: s.title, text: "" }));
      const next = addSources(mergeBenchmarks(spec, map), docs);
      onPatch(next);
      const count = [...map.values()].reduce((s, l) => s + l.length, 0);
      setNote(count > 0 ? `${count}개 점수 반영` : "추가 점수 없음");
    } catch {
      setNote("보강 실패");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="bench-refresh">
      <button type="button" className="btn sm" onClick={run} disabled={busy}>
        {busy ? "벤치마크 검색 중…" : "선택 부품 벤치마크 재검색"}
      </button>
      {note ? <span className="meta">{note}</span> : null}
    </span>
  );
}

function injectChipIntoSpec(
  spec: DeviceSpec,
  variantId: string,
  part: "cpu" | "gpu",
  option: CpuOption | GpuOption,
  source?: Source,
): DeviceSpec {
  const variants = spec.variants.map((v) => {
    if (v.id !== variantId) return v;
    if (part === "cpu") {
      const exists = v.cpus.some((c) => c.id === option.id);
      return exists ? v : { ...v, cpus: [...v.cpus, option as CpuOption] };
    }
    const exists = v.gpus.some((g) => g.id === option.id);
    return exists ? v : { ...v, gpus: [...v.gpus, option as GpuOption] };
  });
  const next: DeviceSpec = { ...spec, variants };
  return source ? addSources(next, [{ url: source.url, title: source.title, text: "" }]) : next;
}

function Num({ m }: { m: Metric }) {
  const txt = formatValue(m.value, m.unit);
  const unit = m.unit === "점" ? "점" : "";
  return (
    <span className="num">
      {txt}
      {unit ? <small>{unit}</small> : null}
    </span>
  );
}

// ── 3D 그래프 패널 ──

export function GraphPanel({
  entries,
  focusReq,
}: {
  entries: Array<{ key: "a" | "b"; label: string; metrics: Metric[] }>;
  focusReq?: FocusReq | null;
}) {
  const [mode, setMode] = useState<GraphMode>("perf");

  useEffect(() => {
    if (focusReq) setMode(focusReq.mode);
  }, [focusReq]);

  const { mode: eff, axes, perfAvailable } = pickAxes(mode, entries.map((e) => e.metrics));
  if (axes.length === 0) return <p className="meta">그래프로 나타낼 수 있는 공통 수치가 없습니다.</p>;

  const adv = entries.length === 2 ? combinedAdvantage(entries[0].metrics, entries[1].metrics, axes) : null;
  const leader = adv && adv.winner !== "tie" ? entries.find((e) => e.key === adv.winner)! : null;

  // 단독 뷰: #0071E3, 1:1 비교 뷰: 우위 #0071E3 · 열세 #8E8E93 (동률 시 a=#1D1D1F, b=#0071E3)
  const colorFor = (k: "a" | "b") => {
    if (entries.length === 1) return WIN_BLUE;
    if (!adv || adv.winner === "tie") return COLORS[k];
    return adv.winner === k ? WIN_BLUE : LOSE_GRAY;
  };

  const points = entries.map((e) => ({
    key: e.key,
    label: e.label,
    color: colorFor(e.key),
    coords: coordsOf(e.metrics, axes),
    values: axes.map((ax) => e.metrics.find((m) => m.id === ax.id)?.value ?? null),
  }));

  const vectorDir =
    entries.length === 2 && adv
      ? {
          fromKey: adv.winner === "a" ? "b" : "a",
          toKey: adv.winner === "a" ? "a" : "b",
          badge: adv.winner === "tie" ? `${axes.length}축 합산 동률` : `${axes.length}축 합산 +${adv.pct}%`,
        }
      : undefined;

  const focusIdx = focusReq ? axes.findIndex((ax) => ax.id === focusReq.metricId) : -1;
  const externalFocus = focusReq && focusIdx >= 0 ? { axisIndex: focusIdx, seq: focusReq.seq } : null;

  return (
    <Graph3D
      axes={axes}
      points={points}
      vector={entries.length === 2}
      vectorDir={vectorDir}
      externalFocus={externalFocus}
      hud={
        <>
          <Seg
            label="그래프 축"
            value={eff}
            onChange={setMode}
            items={[
              { id: "perf", label: "성능", disabled: !perfAvailable },
              { id: "phys", label: "물리" },
            ]}
          />
          {adv ? (
            <span className={`big-badge num${adv.winner === "tie" ? " tie" : ""}`}>
              {leader ? `${leader.label} · ${axes.length}축 합산 +${adv.pct}%` : `${axes.length}축 합산 동률`}
            </span>
          ) : null}
        </>
      }
    />
  );
}

// ── 벤치마크 막대 ──

interface BarSet {
  id: string;
  metricId: string;
  label: string;
  hint?: string;
  basis: string;
  rows: Array<{ id: string; name: string; value: number; url: string; selected: boolean }>;
}

function benchSets(r: Resolved): BarSet[] {
  const sets = new Map<string, BarSet>();
  const add = (parts: Array<{ id: string; name: string; benchmarks: Benchmark[] }>, selId: string | undefined, prefix: string) => {
    for (const p of parts)
      for (const b of p.benchmarks) {
        const metricId = b.key === "other" ? `other:${b.name.toLowerCase()}` : b.key;
        const id = `${prefix}:${metricId}`;
        const m = metricLabel(b);
        const s = sets.get(id) ?? { id, metricId, label: m.label, hint: m.hint, basis: b.name, rows: [] };
        s.rows.push({ id: p.id, name: p.name, value: b.value, url: b.url, selected: p.id === selId });
        sets.set(id, s);
      }
  };
  add(r.variant.cpus, r.cpu?.id, "cpu");
  add(r.variant.gpus, r.gpu?.id, "gpu");
  return [...sets.values()].map((s) => ({ ...s, rows: s.rows.sort((a, b) => b.value - a.value) }));
}

function metricLabel(b: Benchmark): { label: string; hint?: string } {
  if (b.key === "gb6Single") return { label: "싱글코어 성능", hint: "Geekbench 6 싱글코어 점수. 앱 실행·웹 서핑처럼 한 가지 일을 처리하는 빠르기입니다." };
  if (b.key === "gb6Multi") return { label: "멀티코어 성능", hint: "Geekbench 6 멀티코어 점수. 여러 코어를 함께 쓰는 작업의 빠르기입니다." };
  if (b.key === "gb6Gpu") return { label: "그래픽 성능", hint: "Geekbench 6 GPU 연산 점수. 사진·영상 효과, 3D, AI 처리 능력입니다." };
  return { label: b.name };
}

function Bars({ r, onFocusMetric }: { r: Resolved; onFocusMetric?: (metricId: string, group: GraphMode) => void }) {
  const sets = benchSets(r);
  if (sets.length === 0) return <p className="meta">확인된 벤치마크 점수가 없습니다. 위 버튼으로 선택 부품 점수를 보강할 수 있습니다.</p>;
  return (
    <div className="bars">
      {sets.map((s) => {
        const max = Math.max(...s.rows.map((x) => x.value));
        const is3dAxis = s.metricId === "gb6Single" || s.metricId === "gb6Multi" || s.metricId === "gb6Gpu";
        return (
          <div className="bar-group" key={s.id}>
            <h3>
              <Term tip={s.hint}>{s.label}</Term>
              <span className="meta">{s.basis}</span>
            </h3>
            {s.rows.map((row) => (
              <div
                className={`bar-row${row.selected ? " sel" : ""}${is3dAxis && onFocusMetric ? " clickable" : ""}`}
                key={row.id}
                onClick={is3dAxis && onFocusMetric ? () => onFocusMetric(s.metricId, "perf") : undefined}
                title={is3dAxis ? "클릭하면 3D 그래프에서 이 축을 강조합니다" : undefined}
              >
                <span className="name" title={row.name}>
                  {row.name}
                </span>
                <span className="track">
                  <span className="fill" style={{ display: "block", transform: `scaleX(${row.value / max})` }} />
                </span>
                <a
                  className="val num"
                  href={row.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`출처: ${host(row.url)}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  {row.value.toLocaleString("ko-KR")}
                </a>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function SourcesList({ sources }: { sources: Source[] }) {
  if (sources.length === 0) return null;
  return (
    <ul className="sources">
      {sources.map((s) => {
        const kind = s.kind ?? classifySourceKind(s.url);
        const badge = SOURCE_BADGE[kind];
        return (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noopener noreferrer">
              <span className={badge.cls}>[{badge.label}]</span>
              <span className="host">{host(s.url)}</span>
              {s.title}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function SpecTable({ r }: { r: Resolved }) {
  const groups = [{ title: "선택한 구성", rows: configRows(r) }, ...r.variant.specGroups];
  return (
    <div>
      {groups.map((g) => (
        <div className="spec-group" key={g.title}>
          <h3>{g.title}</h3>
          {g.rows.map((row, i) => (
            <div className="spec-row" key={`${row.label}-${i}`}>
              <span className="k">{row.label}</span>
              <span>{row.value}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function summaryConfigLine(r: Resolved): string {
  const parts = [r.cpu?.name, r.ram?.label, r.storage?.label].filter(Boolean);
  if (parts.length > 0) return parts.join(" · ");
  if (r.phys.sensorMp) return `${r.phys.sensorMp}MP${r.phys.burstFps ? ` · ${r.phys.burstFps}fps` : ""}${r.phys.weightG ? ` · ${r.phys.weightG}g` : ""}`;
  return r.variant.label;
}

// ── 단독 뷰 (KREAM 상세페이지 적용 뷰 ↔ 단독 스펙 시트 뷰) ──

export function SingleView({
  spec,
  sel,
  viewMode,
  onViewMode,
  onSel,
  onAdd,
  onRefresh,
  onSwitchModel,
  onPatchSpec,
}: {
  spec: DeviceSpec;
  sel: Selection;
  viewMode: DisplayMode;
  onViewMode: (m: DisplayMode) => void;
  onSel: (s: Selection) => void;
  onAdd: (q: string) => void;
  onRefresh: () => void;
  onSwitchModel: (q: string) => void;
  onPatchSpec: (next: DeviceSpec) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [focusReq, setFocusReq] = useState<FocusReq | null>(null);
  const graphSecRef = useRef<HTMLElement>(null);

  const parsed = parseKreamQuery(spec.query);
  const effSel = applyKreamPreselect(spec, parsed, sel);
  const r = resolve(spec, effSel);
  const metrics = metricsOf(spec, r);
  const kreamUrl = buildKreamSearchUrl(spec, r);
  const kreamCat = kreamBreadcrumbCategory(spec);

  const perfAxisIds = new Set(pickAxes("perf", [metrics]).axes.map((a) => a.id));
  const physAxisIds = new Set(pickAxes("phys", [metrics]).axes.map((a) => a.id));

  const focusMetric = (metricId: string, group: GraphMode) => {
    setFocusReq((prev) => ({ mode: group, metricId, seq: (prev?.seq ?? 0) + 1 }));
    graphSecRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleInjectChip = (part: "cpu" | "gpu", option: CpuOption | GpuOption, source?: Source) => {
    onPatchSpec(injectChipIntoSpec(spec, r.variant.id, part, option, source));
    onSel({ ...effSel, v: r.variant.id, [part]: option.id });
  };

  return (
    <main className="wrap fade-in">
      <ModeBar mode={viewMode} onChange={onViewMode} />

      {viewMode === "kream" ? (
        <header className="kream-pdp-head">
          <div className="kream-crumb">
            <span>SHOP</span>
            <span aria-hidden>›</span>
            <span>테크</span>
            <span aria-hidden>›</span>
            <span>{kreamCat}</span>
          </div>
          <SiblingBar spec={spec} onSelect={onSwitchModel} />
          <div className="kream-title-row">
            <div className="kream-brand-line">
              <span className="kream-brand">{spec.brand || "TECH"}</span>
              {parsed.grade ? <span className="grade-badge">{parsed.grade}</span> : null}
              {yearSpan(spec) ? <span className="meta">{yearSpan(spec)}</span> : null}
            </div>
            <h1>{parsed.isKreamTitle ? parsed.raw : spec.name}</h1>
            {parsed.isKreamTitle && parsed.raw.toLowerCase() !== spec.name.toLowerCase() ? (
              <div className="kream-subname">{spec.name}</div>
            ) : null}
          </div>

          <div className="kream-meta-bar">
            <div className="km-cell">
              <span className="km-k">확정 사양</span>
              <span className="km-v">{summaryConfigLine(r)}</span>
            </div>
            <div className="km-cell">
              <span className="km-k">출시 연도</span>
              <span className="km-v num">{yearSpan(spec) || r.variant.label}</span>
            </div>
            <div className="km-cell">
              <span className="km-k">등록 단위 연동</span>
              <span className="km-v">KREAM ONE SIZE 매물 → 옵션 통합 시뮬레이션</span>
            </div>
            <div className="km-cell km-cta">
              <a className="btn solid sm" href={kreamUrl} target="_blank" rel="noopener noreferrer">
                KREAM에서 이 매물 시세 보기 ↗
              </a>
            </div>
          </div>

          <div className="actions">
            <button className="btn solid" onClick={() => setAdding((x) => !x)} aria-expanded={adding}>
              + 비교 기기 검색
            </button>
            <button className="btn" onClick={onRefresh}>
              사양 다시 검색
            </button>
          </div>
          {adding ? (
            <div className="add-form">
              <SearchBox onSubmit={onAdd} cta="비교" autoFocus label="비교할 기기" placeholder="비교할 기기 또는 KREAM 상품명 입력" />
            </div>
          ) : null}

          <nav className="kream-pdp-tabs" aria-label="KREAM 상세페이지 탭 프레임">
            <a href="#pdp-top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
              상품
            </a>
            <a href={kreamUrl} target="_blank" rel="noopener noreferrer">
              체결 시세 ↗
            </a>
            <span className="on" aria-current="page">
              상세 스펙 · 체급 (DELTA.)
            </span>
            <a href="#kream-compare-slot">1:1 비교</a>
          </nav>
        </header>
      ) : (
        <header className="dev-head">
          <SiblingBar spec={spec} onSelect={onSwitchModel} />
          <div className="kream-brand-line">
            <Meta spec={spec} />
            {parsed.grade ? <span className="grade-badge">{parsed.grade}</span> : null}
          </div>
          <h1>{spec.name}</h1>
          <div className="actions">
            <button className="btn solid" onClick={() => setAdding((x) => !x)} aria-expanded={adding}>
              + 비교 기기 검색
            </button>
            <button className="btn" onClick={onRefresh}>
              다시 검색
            </button>
          </div>
          {adding ? (
            <div className="add-form">
              <SearchBox onSubmit={onAdd} cta="비교" autoFocus label="비교할 기기" placeholder="비교할 기기 이름 입력" />
            </div>
          ) : null}
        </header>
      )}

      <section className="section" style={{ paddingTop: viewMode === "kream" ? 24 : 0 }}>
        <Parts
          spec={spec}
          sel={effSel}
          r={r}
          onChange={onSel}
          onInjectChip={handleInjectChip}
          kreamSearchUrl={viewMode === "kream" ? kreamUrl : undefined}
        />
      </section>

      {metrics.length > 0 ? (
        <section className="section">
          <h2>핵심 수치</h2>
          <div className="keynums">
            {metrics.slice(0, 6).map((m) => {
              const targetMode: GraphMode | null =
                m.group === "perf" && perfAxisIds.has(m.id)
                  ? "perf"
                  : m.group === "phys" && physAxisIds.has(m.id)
                    ? "phys"
                    : null;
              return (
                <div
                  className={`keynum${targetMode ? " clickable" : ""}`}
                  key={m.id}
                  onClick={targetMode ? () => focusMetric(m.id, targetMode) : undefined}
                  role={targetMode ? "button" : undefined}
                  tabIndex={targetMode ? 0 : undefined}
                  onKeyDown={
                    targetMode
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            focusMetric(m.id, targetMode);
                          }
                        }
                      : undefined
                  }
                  title={targetMode ? "클릭하면 3D 그래프에서 이 축으로 회전합니다" : undefined}
                >
                  <div className="v">
                    <Num m={m} />
                  </div>
                  <div className="l">
                    <Term tip={m.hint}>{m.label}</Term>
                    {m.part ? ` · ${m.part}` : ""}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <section className="section" ref={graphSecRef}>
        <h2>체급 그래프</h2>
        <GraphPanel entries={[{ key: "a", label: spec.name, metrics }]} focusReq={focusReq} />
      </section>

      {r.variant.cpus.length + r.variant.gpus.length > 0 ? (
        <section className="section">
          <div className="sec-title">
            <span>벤치마크</span>
            <BenchRefreshBtn spec={spec} r={r} onPatch={onPatchSpec} />
          </div>
          <Bars r={r} onFocusMetric={focusMetric} />
        </section>
      ) : null}

      <section className="section">
        <h2>상세 제원</h2>
        <SpecTable r={r} />
      </section>

      <section className="section" id="kream-compare-slot">
        <h2>+ 비교 기기 검색</h2>
        <p className="meta" style={{ marginTop: -8, marginBottom: 14 }}>
          다른 기기명이나 KREAM 상품명을 입력하면 현재 기기와 즉시 1:1 체급 비교로 전환됩니다.
        </p>
        <div className="add-form" style={{ marginTop: 0 }}>
          <SearchBox onSubmit={onAdd} cta="1:1 비교" label="하단 비교 기기 검색" placeholder="비교할 기기명 또는 KREAM 상품명 입력" />
        </div>
      </section>

      <section className="section">
        <h2>출처</h2>
        <SourcesList sources={spec.sources} />
        <p className="disclaimer">{REFURB_DISCLAIMER}</p>
      </section>
    </main>
  );
}

// ── 1:1 비교 뷰 ──

const LOWER_WORD: Record<string, string> = { weightG: "더 가벼움", thicknessMm: "더 얇음" };

function CompareSheet({
  a,
  b,
  onFocusMetric,
}: {
  a: Metric[];
  b: Metric[];
  onFocusMetric?: (metricId: string, group: GraphMode) => void;
}) {
  const rows = compareMetrics(a, b);
  if (rows.length === 0) return null;
  const perfIds = new Set(pickAxes("perf", [a, b]).axes.map((x) => x.id));
  const physIds = new Set(pickAxes("phys", [a, b]).axes.map((x) => x.id));
  return (
    <div>
      {rows.map((row) => {
        const max = Math.max(row.a?.value ?? 0, row.b?.value ?? 0);
        const targetMode: GraphMode | null =
          row.group === "perf" && perfIds.has(row.id) ? "perf" : row.group === "phys" && physIds.has(row.id) ? "phys" : null;
        const cell = (side: "a" | "b") => {
          const m = row[side];
          if (!m) return <div className="v na">정보 없음</div>;
          const cls = row.winner === null ? "tie" : row.winner === "tie" ? "tie" : row.winner === side ? "win" : "lose";
          return (
            <>
              <div className={`v ${cls}`}>
                <Num m={m} />
                {row.winner === side ? <span className="badge num">{m.better === "lower" ? `${row.pct}% ${LOWER_WORD[row.id] ?? "더 낮음"}` : `+${row.pct}%`}</span> : row.winner === "tie" && side === "a" ? <span className="badge tie">동률</span> : null}
              </div>
              {m.part ? <div className="part-of" title={m.part}>{m.part}</div> : null}
              <div className={`mini ${cls}`}>
                <i style={{ transform: `scaleX(${max ? m.value / max : 0})` }} />
              </div>
            </>
          );
        };
        return (
          <div
            className={`sheet-row${targetMode && onFocusMetric ? " clickable" : ""}`}
            key={row.id}
            onClick={targetMode && onFocusMetric ? () => onFocusMetric(row.id, targetMode) : undefined}
            title={targetMode ? "클릭하면 3D 그래프에서 이 축을 강조합니다" : undefined}
          >
            <div className="lab">
              <Term tip={row.hint}>{row.label}</Term>
              {row.basis && row.basis !== row.label ? <span>{row.basis}</span> : null}
            </div>
            <div className="cols">
              <div className="col">{cell("a")}</div>
              <div className="col">{cell("b")}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CompareSpecTable({ ra, rb }: { ra: Resolved; rb: Resolved }) {
  const ga = [{ title: "선택한 구성", rows: configRows(ra) }, ...ra.variant.specGroups];
  const gb = [{ title: "선택한 구성", rows: configRows(rb) }, ...rb.variant.specGroups];
  const titles = [...new Set([...ga.map((g) => g.title), ...gb.map((g) => g.title)])];
  return (
    <div>
      {titles.map((t) => {
        const A = ga.find((g) => g.title === t)?.rows ?? [];
        const B = gb.find((g) => g.title === t)?.rows ?? [];
        const labels = [...new Set([...A.map((x) => x.label), ...B.map((x) => x.label)])];
        return (
          <div className="spec-group" key={t}>
            <h3>{t}</h3>
            {labels.map((l) => {
              const va = A.find((x) => x.label === l)?.value;
              const vb = B.find((x) => x.label === l)?.value;
              return (
                <div className="spec-row c3" key={l}>
                  <span className="k">{l}</span>
                  <span className={va ? "" : "x"}>{va ?? "—"}</span>
                  <span className={vb ? "" : "x"}>{vb ?? "—"}</span>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

export function CompareView({
  specs,
  sel,
  viewMode,
  onViewMode,
  onSel,
  onReplace,
  onRemove,
  onRefresh,
  onPatchSpec,
}: {
  specs: { a: DeviceSpec; b: DeviceSpec };
  sel: { a: Selection; b: Selection };
  viewMode: DisplayMode;
  onViewMode: (m: DisplayMode) => void;
  onSel: (side: "a" | "b", s: Selection) => void;
  onReplace: (side: "a" | "b", q: string) => void;
  onRemove: (side: "a" | "b") => void;
  onRefresh: (side: "a" | "b") => void;
  onPatchSpec: (side: "a" | "b", next: DeviceSpec) => void;
}) {
  const [editing, setEditing] = useState<"a" | "b" | null>(null);
  const [focusReq, setFocusReq] = useState<FocusReq | null>(null);
  const graphSecRef = useRef<HTMLElement>(null);

  const pa = parseKreamQuery(specs.a.query);
  const pb = parseKreamQuery(specs.b.query);
  const effA = applyKreamPreselect(specs.a, pa, sel.a);
  const effB = applyKreamPreselect(specs.b, pb, sel.b);
  const ra = resolve(specs.a, effA);
  const rb = resolve(specs.b, effB);
  const ma = metricsOf(specs.a, ra);
  const mb = metricsOf(specs.b, rb);
  const headAxes = pickAxes("perf", [ma, mb]).axes;
  const headAdv = headAxes.length > 0 ? combinedAdvantage(ma, mb, headAxes) : null;
  const headColor = (s: "a" | "b") => (!headAdv || headAdv.winner === "tie" ? COLORS[s] : headAdv.winner === s ? WIN_BLUE : LOSE_GRAY);

  const focusMetric = (metricId: string, group: GraphMode) => {
    setFocusReq((prev) => ({ mode: group, metricId, seq: (prev?.seq ?? 0) + 1 }));
    graphSecRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <main className="fade-in">
      <div className="cmp-head">
        <div className="wrap cols">
          {(["a", "b"] as const).map((s) => {
            const p = s === "a" ? pa : pb;
            return (
              <div className="nm" key={s}>
                <i style={{ background: headColor(s) }} aria-hidden />
                <span>{specs[s].name}</span>
                {p.grade ? <span className="grade-badge sm">{p.grade}</span> : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className="wrap">
        <ModeBar mode={viewMode} onChange={onViewMode} />
        <section className="section cols" style={{ paddingTop: 12 }}>
          {(["a", "b"] as const).map((s) => {
            const r = s === "a" ? ra : rb;
            const p = s === "a" ? pa : pb;
            const eff = s === "a" ? effA : effB;
            const kUrl = buildKreamSearchUrl(specs[s], r);
            return (
              <div className="col" key={s}>
                {viewMode === "kream" ? (
                  <div className="kream-crumb">
                    <span>SHOP</span>
                    <span aria-hidden>›</span>
                    <span>테크</span>
                    <span aria-hidden>›</span>
                    <span>{kreamBreadcrumbCategory(specs[s])}</span>
                  </div>
                ) : null}
                <SiblingBar spec={specs[s]} onSelect={(m) => onReplace(s, m)} />
                <div className="kream-brand-line">
                  <Meta spec={specs[s]} />
                  {p.grade ? <span className="grade-badge">{p.grade}</span> : null}
                </div>
                <h1>{specs[s].name}</h1>
                <div className="actions">
                  <button className="btn" onClick={() => setEditing(editing === s ? null : s)} aria-expanded={editing === s}>
                    바꾸기
                  </button>
                  <button className="btn" onClick={() => onRefresh(s)}>
                    다시 검색
                  </button>
                  <button className="btn" onClick={() => onRemove(s)}>
                    빼기
                  </button>
                  <BenchRefreshBtn spec={specs[s]} r={r} onPatch={(next) => onPatchSpec(s, next)} />
                </div>
                {editing === s ? (
                  <div className="add-form">
                    <SearchBox onSubmit={(q) => { setEditing(null); onReplace(s, q); }} cta="바꾸기" autoFocus label={`기기 ${s.toUpperCase()} 바꾸기`} placeholder="다른 기기 또는 KREAM 상품명" />
                  </div>
                ) : null}
                <div style={{ marginTop: 20 }}>
                  <Parts
                    spec={specs[s]}
                    sel={eff}
                    r={r}
                    onChange={(x) => onSel(s, x)}
                    onInjectChip={(part, opt, src) => {
                      onPatchSpec(s, injectChipIntoSpec(specs[s], r.variant.id, part, opt, src));
                      onSel(s, { ...eff, v: r.variant.id, [part]: opt.id });
                    }}
                    kreamSearchUrl={viewMode === "kream" ? kUrl : undefined}
                  />
                </div>
              </div>
            );
          })}
        </section>

        <section className="section" ref={graphSecRef}>
          <h2>체급 그래프</h2>
          <GraphPanel
            entries={[
              { key: "a", label: pa.grade ? `${specs.a.name} (${pa.grade.split(" ")[0]})` : specs.a.name, metrics: ma },
              { key: "b", label: pb.grade ? `${specs.b.name} (${pb.grade.split(" ")[0]})` : specs.b.name, metrics: mb },
            ]}
            focusReq={focusReq}
          />
        </section>

        <section className="section">
          <h2>수치 비교</h2>
          <CompareSheet a={ma} b={mb} onFocusMetric={focusMetric} />
        </section>

        <section className="section">
          <h2>상세 제원</h2>
          <div className="spec-row c3" style={{ fontWeight: 700 }}>
            <span className="k">항목</span>
            <span>{specs.a.name}</span>
            <span>{specs.b.name}</span>
          </div>
          <CompareSpecTable ra={ra} rb={rb} />
        </section>

        <section className="section">
          <h2>출처</h2>
          <SourcesList sources={[...specs.a.sources, ...specs.b.sources.filter((s) => !specs.a.sources.some((x) => x.url === s.url))]} />
          <p className="disclaimer">{REFURB_DISCLAIMER}</p>
        </section>
      </div>
    </main>
  );
}
