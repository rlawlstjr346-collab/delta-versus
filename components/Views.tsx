"use client";

import { useState } from "react";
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
import type { Benchmark, DeviceSpec, Source } from "@/lib/types";
import Graph3D from "./Graph3D";
import Parts, { configRows } from "./Parts";
import { CATEGORY_LABEL, host, SearchBox, Seg, Term } from "./ui";

export const COLORS = { a: "#1D1D1F", b: "#0071E3" } as const;

function yearSpan(spec: DeviceSpec): string {
  const ys = spec.variants.map((v) => v.year).filter((y): y is number => !!y);
  if (ys.length === 0) return "";
  const lo = Math.min(...ys), hi = Math.max(...ys);
  return lo === hi ? `${lo}년` : `${lo}–${hi}년`;
}

function Meta({ spec }: { spec: DeviceSpec }) {
  return <div className="meta">{[spec.brand, CATEGORY_LABEL[spec.category], yearSpan(spec)].filter(Boolean).join(" · ")}</div>;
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

export function GraphPanel({ entries }: { entries: Array<{ key: "a" | "b"; label: string; metrics: Metric[] }> }) {
  const [mode, setMode] = useState<GraphMode>("perf");
  const { mode: eff, axes, perfAvailable } = pickAxes(mode, entries.map((e) => e.metrics));
  if (axes.length === 0) return <p className="meta">그래프로 나타낼 수 있는 공통 수치가 없습니다.</p>;
  const points = entries.map((e) => ({
    key: e.key,
    label: e.label,
    color: COLORS[e.key],
    coords: coordsOf(e.metrics, axes),
    values: axes.map((ax) => e.metrics.find((m) => m.id === ax.id)?.value ?? null),
  }));
  const adv = entries.length === 2 ? combinedAdvantage(entries[0].metrics, entries[1].metrics, axes) : null;
  const leader = adv && adv.winner !== "tie" ? entries.find((e) => e.key === adv.winner)! : null;
  return (
    <Graph3D
      axes={axes}
      points={points}
      vector={entries.length === 2}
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

// ── 벤치마크 막대 (단독: 같은 세대의 다른 부품 옵션과 나란히) ──

interface BarSet {
  id: string;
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
        const id = `${prefix}:${b.key === "other" ? b.name.toLowerCase() : b.key}`;
        const m = metricLabel(b);
        const s = sets.get(id) ?? { id, label: m.label, hint: m.hint, basis: b.name, rows: [] };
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

function Bars({ r }: { r: Resolved }) {
  const sets = benchSets(r);
  if (sets.length === 0) return <p className="meta">웹에서 확인된 벤치마크 점수가 없습니다.</p>;
  return (
    <div className="bars">
      {sets.map((s) => {
        const max = Math.max(...s.rows.map((x) => x.value));
        return (
          <div className="bar-group" key={s.id}>
            <h3>
              <Term tip={s.hint}>{s.label}</Term>
              <span className="meta">{s.basis}</span>
            </h3>
            {s.rows.map((row) => (
              <div className={`bar-row${row.selected ? " sel" : ""}`} key={row.id}>
                <span className="name" title={row.name}>
                  {row.name}
                </span>
                <span className="track">
                  <span className="fill" style={{ display: "block", transform: `scaleX(${row.value / max})` }} />
                </span>
                <a className="val num" href={row.url} target="_blank" rel="noopener noreferrer" title={`출처: ${host(row.url)}`}>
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
      {sources.map((s) => (
        <li key={s.url}>
          <a href={s.url} target="_blank" rel="noopener noreferrer">
            <span className="host">{host(s.url)}</span>
            {s.title}
          </a>
        </li>
      ))}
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

// ── 단독 뷰 ──

export function SingleView({
  spec,
  sel,
  onSel,
  onAdd,
  onRefresh,
}: {
  spec: DeviceSpec;
  sel: Selection;
  onSel: (s: Selection) => void;
  onAdd: (q: string) => void;
  onRefresh: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const r = resolve(spec, sel);
  const metrics = metricsOf(spec, r);
  return (
    <main className="wrap fade-in">
      <header className="dev-head">
        <Meta spec={spec} />
        <h1>{spec.name}</h1>
        <div className="actions">
          <button className="btn solid" onClick={() => setAdding((x) => !x)} aria-expanded={adding}>
            + 비교 기기 추가
          </button>
          <button className="btn" onClick={onRefresh}>
            다시 검색
          </button>
        </div>
        {adding ? (
          <div className="add-form">
            <SearchBox onSubmit={onAdd} cta="비교" autoFocus label="비교할 기기" placeholder="비교할 기기 이름" />
          </div>
        ) : null}
      </header>
      <section className="section" style={{ paddingTop: 0 }}>
        <Parts spec={spec} sel={sel} r={r} onChange={onSel} />
      </section>
      {metrics.length > 0 ? (
        <section className="section">
          <h2>핵심 수치</h2>
          <div className="keynums">
            {metrics.slice(0, 6).map((m) => (
              <div className="keynum" key={m.id}>
                <div className="v">
                  <Num m={m} />
                </div>
                <div className="l">
                  <Term tip={m.hint}>{m.label}</Term>
                  {m.part ? ` · ${m.part}` : ""}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
      <section className="section">
        <h2>체급 그래프</h2>
        <GraphPanel entries={[{ key: "a", label: spec.name, metrics }]} />
      </section>
      {r.variant.cpus.length + r.variant.gpus.length > 0 ? (
        <section className="section">
          <h2>벤치마크</h2>
          <Bars r={r} />
        </section>
      ) : null}
      <section className="section">
        <h2>상세 제원</h2>
        <SpecTable r={r} />
      </section>
      <section className="section">
        <h2>출처</h2>
        <SourcesList sources={spec.sources} />
      </section>
    </main>
  );
}

// ── 1:1 비교 뷰 ──

const LOWER_WORD: Record<string, string> = { weightG: "더 가벼움", thicknessMm: "더 얇음" };

function CompareSheet({ a, b }: { a: Metric[]; b: Metric[] }) {
  const rows = compareMetrics(a, b);
  if (rows.length === 0) return null;
  return (
    <div>
      {rows.map((row) => {
        const max = Math.max(row.a?.value ?? 0, row.b?.value ?? 0);
        const cell = (side: "a" | "b") => {
          const m = row[side];
          if (!m) return <div className="v na">정보 없음</div>;
          const cls = row.winner === null ? "tie" : row.winner === "tie" ? "tie" : row.winner === side ? "win" : "lose";
          // 낮을수록 좋은 지표는 막대를 뒤집지 않고 실제 값 비율 그대로 보여준다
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
          <div className="sheet-row" key={row.id}>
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
  onSel,
  onReplace,
  onRemove,
  onRefresh,
}: {
  specs: { a: DeviceSpec; b: DeviceSpec };
  sel: { a: Selection; b: Selection };
  onSel: (side: "a" | "b", s: Selection) => void;
  onReplace: (side: "a" | "b", q: string) => void;
  onRemove: (side: "a" | "b") => void;
  onRefresh: (side: "a" | "b") => void;
}) {
  const [editing, setEditing] = useState<"a" | "b" | null>(null);
  const ra = resolve(specs.a, sel.a);
  const rb = resolve(specs.b, sel.b);
  const ma = metricsOf(specs.a, ra);
  const mb = metricsOf(specs.b, rb);
  return (
    <main className="fade-in">
      <div className="cmp-head">
        <div className="wrap cols">
          {(["a", "b"] as const).map((s) => (
            <div className="nm" key={s}>
              <i style={{ background: COLORS[s] }} aria-hidden />
              <span>{specs[s].name}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="wrap">
        <section className="section cols">
          {(["a", "b"] as const).map((s) => {
            const r = s === "a" ? ra : rb;
            return (
              <div className="col" key={s}>
                <Meta spec={specs[s]} />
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
                </div>
                {editing === s ? (
                  <div className="add-form">
                    <SearchBox onSubmit={(q) => { setEditing(null); onReplace(s, q); }} cta="바꾸기" autoFocus label={`기기 ${s.toUpperCase()} 바꾸기`} placeholder="다른 기기 이름" />
                  </div>
                ) : null}
                <div style={{ marginTop: 20 }}>
                  <Parts spec={specs[s]} sel={sel[s]} r={r} onChange={(x) => onSel(s, x)} />
                </div>
              </div>
            );
          })}
        </section>
        <section className="section">
          <h2>체급 그래프</h2>
          <GraphPanel
            entries={[
              { key: "a", label: specs.a.name, metrics: ma },
              { key: "b", label: specs.b.name, metrics: mb },
            ]}
          />
        </section>
        <section className="section">
          <h2>수치 비교</h2>
          <CompareSheet a={ma} b={mb} />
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
        </section>
      </div>
    </main>
  );
}
