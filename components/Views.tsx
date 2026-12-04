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
import { barCeiling, barRatio, commonRows, defaultGraphMode, deriveTags, multiplier, roleOf, sheetMetrics, shortNames, sourceChips } from "@/lib/compare";
import { applyKreamPreselect, buildKreamSearchUrl, parseKreamQuery } from "@/lib/kream";
import { MY_QUERY, loadMyDevice, myClassOf } from "@/lib/my-device";
import { addSources } from "@/lib/normalize";
import type { CpuOption, DeviceSpec, GpuOption, Source } from "@/lib/types";
import Graph3D from "./Graph3D";
import MyDevicePanel from "./MyDevicePanel";
import Parts from "./Parts";
import TechPanel from "./TechPanel";
import { Seg, Term } from "./ui";

export const COLORS = { a: "#222222", b: "#0071E3" } as const;
const WIN_BLUE = "#0071E3";
const LOSE_GRAY = "#8E8E93";

const BENCH_BASIS =
  "Geekbench 6 · Cinebench R23 점수는 선택된 프로세서(CPU)·그래픽(GPU) 칩셋의 표준 평균 기준이며, 메모리(RAM) 용량 변경에 따라 점수가 달라지지 않습니다(완제품 발열·전력 설계에 따라 실사용 편차 존재).";

const REFURB_NOTE = "출고 사양·표준 벤치마크 기준이며, 중고·리퍼비시 기기는 개체별 배터리 효율에 따라 실사용 시간이 다를 수 있습니다.";

interface FocusReq {
  mode: GraphMode;
  metricId: string;
  seq: number;
}

function useFocus() {
  const [focusReq, setFocusReq] = useState<FocusReq | null>(null);
  const ref = useRef<HTMLElement>(null);
  const focus = (metricId: string, mode: GraphMode) => {
    setFocusReq((prev) => ({ mode, metricId, seq: (prev?.seq ?? 0) + 1 }));
    ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  return { focusReq, ref, focus };
}

/** 2계층 상위 시리즈 검색 시 타이틀 상단에 노출되는 하위 상세 모델 원클릭 전환 바 */
function SiblingBar({ spec, onSelect }: { spec: DeviceSpec; onSelect: (model: string) => void }) {
  const list = spec.siblingModels;
  if (!list || list.length < 2) return null;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
  const curNorm = norm(spec.name);
  return (
    <nav className="siblings" aria-label={`${spec.seriesName ?? "시리즈"} 하위 모델 전환`}>
      {list.map((m) => {
        const mNorm = norm(m);
        const active = curNorm === mNorm || curNorm.endsWith(mNorm) || mNorm.endsWith(curNorm);
        return (
          <button key={m} type="button" className={`sib-pill${active ? " on" : ""}`} aria-current={active ? "page" : undefined} onClick={() => !active && onSelect(m)}>
            {m}
          </button>
        );
      })}
    </nav>
  );
}

function injectChipIntoSpec(spec: DeviceSpec, variantId: string, part: "cpu" | "gpu", option: CpuOption | GpuOption, source?: Source): DeviceSpec {
  const variants = spec.variants.map((v) => {
    if (v.id !== variantId) return v;
    if (part === "cpu") return v.cpus.some((c) => c.id === option.id) ? v : { ...v, cpus: [...v.cpus, option as CpuOption] };
    return v.gpus.some((g) => g.id === option.id) ? v : { ...v, gpus: [...v.gpus, option as GpuOption] };
  });
  const next: DeviceSpec = { ...spec, variants };
  return source ? addSources(next, [{ url: source.url, title: source.title, text: "" }]) : next;
}

function Val({ m }: { m: Metric }) {
  return (
    <span className="num">
      {formatValue(m.value, m.unit)}
      {m.unit === "점" ? <small>점</small> : null}
    </span>
  );
}

// ── 3D 그래프 패널 ──

export function GraphPanel({ entries, focusReq }: { entries: Array<{ key: "a" | "b"; label: string; metrics: Metric[] }>; focusReq?: FocusReq | null }) {
  // null = 자동 (벤치 미보유 시 상세 스펙 3D) · 사용자가 토글하면 그 선택을 따른다
  const [mode, setMode] = useState<GraphMode | null>(null);

  useEffect(() => {
    if (focusReq) setMode(focusReq.mode);
  }, [focusReq]);

  const sets = entries.map((e) => e.metrics);
  const { mode: eff, axes, perfAvailable } = pickAxes(mode ?? defaultGraphMode(sets), sets);
  if (axes.length === 0) return <p className="meta">그래프로 나타낼 수 있는 공통 수치가 없습니다.</p>;

  const adv = entries.length === 2 ? combinedAdvantage(entries[0].metrics, entries[1].metrics, axes) : null;
  const leader = adv && adv.winner !== "tie" ? entries.find((e) => e.key === adv.winner)! : null;

  // 단독 뷰: #0071E3, 1:1 비교 뷰: 우위 #0071E3 · 열세 #8E8E93 (동률 시 a=#222222, b=#0071E3)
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
          {perfAvailable ? (
            <Seg
              label="그래프 축"
              value={eff}
              onChange={setMode}
              items={[
                { id: "perf", label: "성능" },
                { id: "phys", label: "물리" },
              ]}
            />
          ) : (
            <span className="mode-chip">상세 스펙 3D</span>
          )}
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

// ── 벤치마크 · 특화 태그 · 배수 ──

function Tags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <ul className="tags" aria-label="성향 태그">
      {tags.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}

function MetricHead({ m, axisMode, onFocus }: { m: Metric; axisMode: GraphMode | null; onFocus?: (id: string, mode: GraphMode) => void }) {
  const role = roleOf(m.id);
  return (
    <div className="mh">
      <span className="mh-l">
        <Term tip={m.hint}>{m.label}</Term>
        {role && role !== m.label ? <span className="role">{role}</span> : null}
      </span>
      {axisMode && onFocus ? (
        <button type="button" className="txt-btn" onClick={() => onFocus(m.id, axisMode)}>
          3D 축 보기
        </button>
      ) : null}
    </div>
  );
}

function Bar({ ratio, tone }: { ratio: number; tone: "ink" | "win" | "lose" }) {
  return (
    <span className="track" aria-hidden>
      <i className={tone} style={{ transform: `scaleX(${ratio})` }} />
    </span>
  );
}

const axisModes = (sets: Metric[][]) => {
  const perf = new Set(pickAxes("perf", sets).axes.map((a) => a.id));
  const phys = new Set(pickAxes("phys", sets).axes.map((a) => a.id));
  return (m: Metric): GraphMode | null => (m.group === "perf" && perf.has(m.id) ? "perf" : m.group === "phys" && phys.has(m.id) ? "phys" : null);
};

const hasBench = (rows: Metric[]) => rows.some((m) => m.group === "perf");

function BasisCaption() {
  return <p className="sec-cap">{BENCH_BASIS}</p>;
}

function BenchSingle({ spec, r, metrics, onFocus }: { spec: DeviceSpec; r: Resolved; metrics: Metric[]; onFocus: (id: string, mode: GraphMode) => void }) {
  const rows = sheetMetrics(spec.category, metrics);
  const modeOf = axisModes([metrics]);
  if (rows.length === 0) return <p className="meta">확인된 실측 수치가 없습니다. 프로세서 옆 &lsquo;칩 변경&rsquo;으로 다른 칩을 대입해 볼 수 있습니다.</p>;
  const discrete = r.gpu?.kind === "discrete";
  return (
    <>
      {hasBench(rows) ? <BasisCaption /> : null}
      <Tags tags={deriveTags(spec.category, metrics, r)} />
      <div className="mrows">
        {rows.map((m) => {
          const ceil = barCeiling(m.id, spec.category, discrete);
          return (
            <div className="mrow" key={m.id}>
              <MetricHead m={m} axisMode={modeOf(m)} onFocus={onFocus} />
              <div className="bar-line">
                <Bar ratio={barRatio(m.value, ceil)} tone="ink" />
                <span className="v">
                  <Val m={m} />
                </span>
              </div>
              <div className="mfoot">
                <span>{[m.basis, m.part].filter(Boolean).join(" · ")}</span>
                {ceil > 0 ? <span className="num">상한 {formatValue(ceil, m.unit)}{m.unit === "점" ? "점" : ""} 기준</span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function BenchCompare({
  specs,
  rs,
  ma,
  mb,
  onFocus,
}: {
  specs: { a: DeviceSpec; b: DeviceSpec };
  rs: { a: Resolved; b: Resolved };
  ma: Metric[];
  mb: Metric[];
  onFocus: (id: string, mode: GraphMode) => void;
}) {
  const ids = new Set([...sheetMetrics(specs.a.category, ma), ...sheetMetrics(specs.b.category, mb)].map((m) => m.id));
  const rows = commonRows(compareMetrics(ma, mb).filter((row) => ids.has(row.id)));
  const modeOf = axisModes([ma, mb]);
  if (rows.length === 0) return <p className="meta">두 기기에서 함께 확인된 실측 수치가 없습니다.</p>;
  const names = shortNames(specs.a.name, specs.b.name);
  return (
    <>
    {rows.some((row) => row.group === "perf") ? <BasisCaption /> : null}
    <div className="mrows">
      {rows.map((row) => {
        const base = (row.a ?? row.b)!;
        const ceil = Math.max(
          barCeiling(row.id, specs.a.category, rs.a.gpu?.kind === "discrete"),
          barCeiling(row.id, specs.b.category, rs.b.gpu?.kind === "discrete"),
        );
        const fallbackMax = Math.max(row.a?.value ?? 0, row.b?.value ?? 0);
        const mul = row.a && row.b ? multiplier(row.id, row.a.value, row.b.value, base.better) : null;
        const line = (side: "a" | "b") => {
          const m = row[side];
          const tone = !mul || mul.winner === "tie" ? "ink" : mul.winner === side ? "win" : "lose";
          return (
            <div className={`bar-line cmp ${tone}`} key={side}>
              <span className="who" title={specs[side].name}>
                <i style={{ background: COLORS[side] }} aria-hidden />
                <span>{names[side === "a" ? 0 : 1]}</span>
              </span>
              {m ? <Bar ratio={barRatio(m.value, ceil, fallbackMax)} tone={tone} /> : <span className="track" aria-hidden />}
              <span className="v">
                {m ? <Val m={m} /> : <span className="na">정보 없음</span>}
                {mul?.label && mul.winner === side ? <span className="x-badge num">{mul.label}</span> : null}
              </span>
            </div>
          );
        };
        return (
          <div className="mrow" key={row.id}>
            <MetricHead m={base} axisMode={modeOf(base)} onFocus={onFocus} />
            {line("a")}
            {line("b")}
            {row.basis ? <div className="mfoot"><span>{row.basis}</span></div> : null}
          </div>
        );
      })}
    </div>
    </>
  );
}

function SourceFoot({ sources, benchUrls }: { sources: Source[]; benchUrls: string[] }) {
  const chips = sourceChips([...sources.map((s) => s.url), ...benchUrls]);
  return (
    <footer className="src-foot">
      {chips.length > 0 ? (
        <ul className="src-chips" aria-label="출처">
          {chips.map((c) => (
            <li key={c.label}>
              <a href={c.url} target="_blank" rel="noopener noreferrer">
                {c.label}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="note">{REFURB_NOTE}</p>
    </footer>
  );
}

const benchUrlsOf = (ms: Metric[]) => ms.filter((m) => m.group === "perf" && m.url).map((m) => m.url!);

function KreamLink({ href }: { href: string }) {
  return (
    <a className="sub-link" href={href} target="_blank" rel="noopener noreferrer">
      KREAM 시세 ↗
    </a>
  );
}

// ── 단독 뷰 ──

export function SingleView({
  spec,
  sel,
  onSel,
  onAdd,
  onSwitchModel,
  onPatchSpec,
}: {
  spec: DeviceSpec;
  sel: Selection;
  onSel: (s: Selection) => void;
  onAdd: (q: string) => void;
  onSwitchModel: (q: string) => void;
  onPatchSpec: (next: DeviceSpec) => void;
}) {
  const [panel, setPanel] = useState<"tech" | "my" | null>(null);
  const [hasMine, setHasMine] = useState(false);
  const { focusReq, ref, focus } = useFocus();
  const popRef = useRef<HTMLDivElement>(null);
  const cls = myClassOf(spec.category);

  // 이 브라우저에 저장된 내 기기 여부 (SSR 이후 클라이언트에서만 확인)
  useEffect(() => {
    setHasMine(!!cls && !!loadMyDevice(cls));
  }, [cls]);

  // 플로팅 글래스 팝오버 — 바깥 클릭 · Escape 로 닫는다
  useEffect(() => {
    if (!panel) return;
    const onDown = (e: PointerEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setPanel(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPanel(null);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [panel]);

  const parsed = parseKreamQuery(spec.query);
  const effSel = applyKreamPreselect(spec, parsed, sel);
  const r = resolve(spec, effSel);
  const metrics = metricsOf(spec, r);

  return (
    <main className="sheet fade-in">
      <header className="sh-head">
        <SiblingBar spec={spec} onSelect={onSwitchModel} />
        <div className="sh-row">
          <div className="sh-title">
            <div className="eyebrow">
              <span>테크 · 리퍼비시 스펙</span>
              {parsed.grade ? <span className="grade-badge">{parsed.grade}</span> : null}
            </div>
            <h1>{spec.name}</h1>
          </div>
          <div className="sh-actions multi" ref={popRef}>
            {cls ? (
              hasMine ? (
                // 내 기기 저장됨: [ 내 컴퓨터와 비교 | 변경 ] 일체형 분할 캡슐 — 본체는 즉시 비교, 변경은 설정 팝오버
                <span className="act-split" role="group" aria-label={cls === "pc" ? "내 컴퓨터와 비교" : "내 기기와 비교"}>
                  <button type="button" className="act-main" onClick={() => onAdd(MY_QUERY[cls])}>
                    {cls === "pc" ? "내 컴퓨터와 비교" : "내 기기와 비교"}
                  </button>
                  <button
                    type="button"
                    className="act-change"
                    aria-expanded={panel === "my"}
                    aria-haspopup="dialog"
                    aria-label={cls === "pc" ? "내 컴퓨터 변경" : "내 기기 변경"}
                    onClick={() => setPanel((x) => (x === "my" ? null : "my"))}
                  >
                    변경
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="act-btn act-primary"
                  aria-expanded={panel === "my"}
                  aria-haspopup="dialog"
                  onClick={() => setPanel((x) => (x === "my" ? null : "my"))}
                >
                  {cls === "pc" ? "내 컴퓨터와 비교" : "내 기기와 비교"}
                </button>
              )
            ) : null}
            <button
              type="button"
              className="act-btn act-ghost"
              aria-expanded={panel === "tech"}
              aria-haspopup="dialog"
              onClick={() => setPanel((x) => (x === "tech" ? null : "tech"))}
            >
              테크기기 비교
              <svg className="chev" viewBox="0 0 10 10" aria-hidden>
                <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <KreamLink href={buildKreamSearchUrl(spec, r)} />
            {panel === "tech" ? (
              <div className="glass-pop" role="dialog" aria-label="테크기기 비교">
                <TechPanel name={spec.name} category={spec.category} onPick={onAdd} />
              </div>
            ) : null}
            {panel === "my" && cls ? (
              <div className="glass-pop wide" role="dialog" aria-label={cls === "pc" ? "내 컴퓨터와 비교" : "내 기기와 비교"}>
                <MyDevicePanel category={spec.category} group={cls} onCompare={(c) => onAdd(MY_QUERY[c])} />
              </div>
            ) : null}
          </div>
        </div>
        <Parts
          spec={spec}
          sel={effSel}
          r={r}
          onChange={onSel}
          onInjectChip={(part, opt, src) => {
            onPatchSpec(injectChipIntoSpec(spec, r.variant.id, part, opt, src));
            onSel({ ...effSel, v: r.variant.id, [part]: opt.id });
          }}
        />
      </header>

      <section className="sh-sec" ref={ref}>
        <GraphPanel entries={[{ key: "a", label: spec.name, metrics }]} focusReq={focusReq} />
      </section>

      <section className="sh-sec">
        <h2>실측 성능</h2>
        <BenchSingle spec={spec} r={r} metrics={metrics} onFocus={focus} />
      </section>

      <SourceFoot sources={spec.sources} benchUrls={benchUrlsOf(metrics)} />
    </main>
  );
}

// ── 1:1 비교 뷰 ──

export function CompareView({
  specs,
  sel,
  onSel,
  onRemove,
  onPatchSpec,
}: {
  specs: { a: DeviceSpec; b: DeviceSpec };
  sel: { a: Selection; b: Selection };
  onSel: (side: "a" | "b", s: Selection) => void;
  onRemove: (side: "a" | "b") => void;
  onPatchSpec: (side: "a" | "b", next: DeviceSpec) => void;
}) {
  const { focusReq, ref, focus } = useFocus();

  const p = { a: parseKreamQuery(specs.a.query), b: parseKreamQuery(specs.b.query) };
  const eff = { a: applyKreamPreselect(specs.a, p.a, sel.a), b: applyKreamPreselect(specs.b, p.b, sel.b) };
  const rs = { a: resolve(specs.a, eff.a), b: resolve(specs.b, eff.b) };
  const ma = metricsOf(specs.a, rs.a);
  const mb = metricsOf(specs.b, rs.b);
  const graphLabel = (s: "a" | "b") => (p[s].grade ? `${specs[s].name} (${p[s].grade!.split(" ")[0]})` : specs[s].name);

  return (
    <main className="sheet fade-in">
      <header className="sh-head">
        <div className="sh-row">
          <div className="sh-title">
            <div className="eyebrow">
              <span>테크 · 리퍼비시 스펙 비교</span>
            </div>
            <h1 className="vs-title">
              {specs.a.name}
              <span className="vs">vs</span>
              {specs.b.name}
            </h1>
          </div>
          <div className="sh-actions">
            <button className="btn-primary" onClick={() => onRemove("b")}>
              비교 종료
            </button>
            <KreamLink href={buildKreamSearchUrl(specs.a, rs.a)} />
          </div>
        </div>
        <div className="cmp-cols">
          {(["a", "b"] as const).map((s) => (
            <div className="cmp-col" key={s}>
              <div className="cmp-name">
                <i style={{ background: COLORS[s] }} aria-hidden />
                <span>{specs[s].name}</span>
                {p[s].grade ? <span className="grade-badge sm">{p[s].grade}</span> : null}
              </div>
              <Tags tags={deriveTags(specs[s].category, s === "a" ? ma : mb, rs[s])} />
              <Parts
                spec={specs[s]}
                sel={eff[s]}
                r={rs[s]}
                onChange={(x) => onSel(s, x)}
                onInjectChip={(part, opt, src) => {
                  onPatchSpec(s, injectChipIntoSpec(specs[s], rs[s].variant.id, part, opt, src));
                  onSel(s, { ...eff[s], v: rs[s].variant.id, [part]: opt.id });
                }}
              />
            </div>
          ))}
        </div>
      </header>

      <section className="sh-sec" ref={ref}>
        <GraphPanel
          entries={[
            { key: "a", label: graphLabel("a"), metrics: ma },
            { key: "b", label: graphLabel("b"), metrics: mb },
          ]}
          focusReq={focusReq}
        />
      </section>

      <section className="sh-sec">
        <h2>실측 성능 비교</h2>
        <BenchCompare specs={specs} rs={rs} ma={ma} mb={mb} onFocus={focus} />
      </section>

      <SourceFoot
        sources={[...specs.a.sources, ...specs.b.sources.filter((s) => !specs.a.sources.some((x) => x.url === s.url))]}
        benchUrls={[...benchUrlsOf(ma), ...benchUrlsOf(mb)]}
      />
    </main>
  );
}
