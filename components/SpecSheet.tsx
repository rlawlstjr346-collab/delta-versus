"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { COLORS, TONE_STYLE, compareComposite, compareMetric, type MetricComparison } from "@/lib/compare";
import {
  DOMAINS,
  METRICS,
  axisLabel,
  compileSelection,
  decodeSelection,
  encodeSelection,
  formatCapacity,
  formatMetric,
  formatMetricText,
  normalizeAxis,
  pickCallouts,
  resolveAxisKey,
  type Device,
  type MetricKey,
  type Resolved,
  type Selection,
  type SpecGroup,
} from "@/lib/schema";
import type { FetchState } from "./DeltaApp";
import SearchBox from "./SearchBox";
import SpecStage3D, { type StagePoint } from "./SpecStage3D";

export interface SideState {
  query: string;
  sel: string;
  fetch: FetchState;
}

interface Props {
  embed: boolean;
  sides: SideState[];
  onSelect: (i: number, sel: string) => void;
  onRetry: (i: number) => void;
  onRefresh: (i: number) => void;
  /** 오류 화면에서 캐시된 비슷한 기기로 바꿔 보기 */
  onReplace: (i: number, q: string) => void;
  onAddCompare: (q: string) => void;
  onRemoveCompare: (i: number) => void;
}

const BENCH_KEYS: MetricKey[] = ["gb6Single", "gb6Multi", "gb6Compute"];

export default function SpecSheet({ embed, sides, onSelect, onRetry, onRefresh, onReplace, onAddCompare, onRemoveCompare }: Props) {
  const compare = sides.length === 2;
  const [adding, setAdding] = useState(false);
  const [modeIdx, setModeIdx] = useState(0);
  const [focus, setFocus] = useState<{ axis: number | null; nonce: number }>({ axis: null, nonce: 0 });
  const stageRef = useRef<HTMLElement>(null);

  // 0ms 재계산: 선택 변경 → 순수 동기 컴파일
  const resolved: Array<Resolved | null> = useMemo(
    () => sides.map((s) => (s.fetch.phase === "found" ? compileSelection(s.fetch.device, decodeSelection(s.sel)) : null)),
    [sides],
  );
  const ready = resolved.every((r): r is Resolved => r !== null);
  const rs = ready ? (resolved as Resolved[]) : [];
  const domain = rs[0]?.device.domain ?? "other";
  const modes = DOMAINS[domain].modes;
  const mode = modes[Math.min(modeIdx, modes.length - 1)];
  const axisKeys = mode.axes.map((slot) => resolveAxisKey(slot, ...rs.map((r) => r.metrics))) as [MetricKey, MetricKey, MetricKey];

  const sameDevice = compare && rs.length === 2 && rs[0].device.slug === rs[1].device.slug;
  const shortName = (r: Resolved) => (sameDevice ? r.configLabel || r.tier.label : r.device.name);

  const focusKey = (key: MetricKey) => {
    const mi = modes.findIndex((m) => m.axes.some((slot) => resolveAxisKey(slot, ...rs.map((r) => r.metrics)) === key));
    if (mi < 0) return;
    const axis = modes[mi].axes.findIndex((slot) => resolveAxisKey(slot, ...rs.map((r) => r.metrics)) === key);
    setModeIdx(mi);
    setFocus((f) => ({ axis, nonce: f.nonce + 1 }));
    const el = stageRef.current;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 52 || r.bottom > window.innerHeight) {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: window.scrollY + r.top - 72, behavior: reduce ? "auto" : "smooth" });
      }
    }
  };
  const isAxisKey = (key: MetricKey) => modes.some((m) => m.axes.some((slot) => resolveAxisKey(slot, ...rs.map((r) => r.metrics)) === key));

  // 3D 좌표
  const coordsOf = (r: Resolved) => axisKeys.map((k) => normalizeAxis(domain, k, r.metrics[k])) as [number | null, number | null, number | null];
  let points: StagePoint[] = [];
  let badge: { text: string; color: string } | null = null;
  if (ready && !compare) points = [{ id: "a", label: shortName(rs[0]), coords: coordsOf(rs[0]), color: COLORS.blue }];
  if (ready && compare) {
    const ca = coordsOf(rs[0]);
    const cb = coordsOf(rs[1]);
    const comp = compareComposite(ca, cb);
    const colorOf = (side: "a" | "b") => (comp.winner === "tie" || comp.winner === null ? COLORS.ink : comp.winner === side ? COLORS.blue : COLORS.loserDot);
    points = [
      { id: "a", label: shortName(rs[0]), coords: ca, color: colorOf("a") },
      { id: "b", label: shortName(rs[1]), coords: cb, color: colorOf("b") },
    ];
    if (comp.winner === "tie") badge = { text: "동일", color: COLORS.ink };
    else if (comp.winner && comp.pct !== null) badge = { text: `3축 합산 +${comp.pct}%`, color: COLORS.blue };
  }

  // 핵심 요약 지표
  const calloutKeys: MetricKey[] = !ready
    ? []
    : compare
      ? (() => {
          const both = DOMAINS[domain].callouts.filter((k) => rs.every((r) => r.metrics[k] !== undefined));
          const either = pickCallouts(domain, { ...rs[1].metrics, ...rs[0].metrics }, 8).filter((k) => !both.includes(k));
          return [...both, ...either].slice(0, 4);
        })()
      : pickCallouts(domain, rs[0].metrics);
  const benchKeys = BENCH_KEYS.filter((k) => rs.some((r) => r.metrics[k] !== undefined));

  return (
    <main className={`sheet${embed ? " embed" : ""}${compare ? " compare" : ""}`}>
      {/* 기기 헤더 */}
      <section className="heads" style={{ gridTemplateColumns: `repeat(${sides.length}, minmax(0, 1fr))` }}>
        {sides.map((s, i) => (
          <DeviceHead
            key={i}
            side={s}
            resolved={resolved[i]}
            compare={compare}
            onSelect={(sel) => onSelect(i, encodeSelection(sel))}
            onRetry={() => onRetry(i)}
            onRefresh={() => onRefresh(i)}
            onReplace={(q) => onReplace(i, q)}
            onRemove={compare ? () => onRemoveCompare(i) : undefined}
          />
        ))}
        {!compare && !embed && sides[0].fetch.phase === "found" && (
          <button type="button" className="add-compare" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M6 1.5v9M1.5 6h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            비교 기기 추가
          </button>
        )}
      </section>

      {adding && !compare && (
        <section className="adder fade-in">
          <SearchBox
            size="sm"
            autoFocus
            placeholder="비교할 기기 이름"
            onSubmit={(q) => {
              setAdding(false);
              onAddCompare(q);
            }}
          />
          {sides[0].fetch.phase === "found" && (
            <button
              type="button"
              className="ghost"
              onClick={() => {
                setAdding(false);
                onAddCompare(sides[0].query);
              }}
            >
              이 기기의 다른 사양과 비교
            </button>
          )}
        </section>
      )}

      {ready && (
        <>
          {/* 핵심 요약 */}
          {!embed && calloutKeys.length > 0 && (
            <section className="block callouts fade-in" aria-label="핵심 요약">
              {compare ? (
                <CompareCallouts keys={calloutKeys} rs={rs} onPick={focusKey} isAxis={isAxisKey} focusKey={focus.axis !== null ? axisKeys[focus.axis] : null} />
              ) : (
                <div className="callout-row">
                  {calloutKeys.map((k) => (
                    <Callout key={k} k={k} value={rs[0].metrics[k]!} onPick={isAxisKey(k) ? () => focusKey(k) : undefined} active={focus.axis !== null && axisKeys[focus.axis] === k} />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* 3D 체급 비교 */}
          <section className="block stage-block fade-in" ref={stageRef} aria-label="3D 체급 그래프">
            <div className="block-head">
              <h2>{compare ? "3D 체급 비교" : "3D 체급 위치"}</h2>
              {modes.length > 1 && (
                <Segmented
                  options={modes.map((m) => m.label)}
                  value={Math.min(modeIdx, modes.length - 1)}
                  onChange={(i) => {
                    setModeIdx(i);
                    setFocus((f) => ({ axis: null, nonce: f.nonce + 1 }));
                  }}
                  label="그래프 축 구성"
                />
              )}
            </div>
            <div className="stage-surface">
              <SpecStage3D
                axes={axisKeys.map((k) => ({ label: axisLabel(k) })) as [{ label: string }, { label: string }, { label: string }]}
                points={points}
                focusAxis={focus.axis}
                focusNonce={focus.nonce}
                badge={badge}
                compact={embed}
              />
            </div>
            <p className="caption">
              각 축은 {DOMAINS[domain].label} 기준 상한(
              {axisKeys
                .map((k) => {
                  const cap = DOMAINS[domain].caps[k];
                  if (cap === undefined) return `${METRICS[k].label}`;
                  return METRICS[k].better === "lower" ? `${METRICS[k].label} 0에 가까울수록 1` : `${METRICS[k].label} ${formatMetricText(k, cap)}`;
                })
                .join(" · ")}
              ) 대비 비율로 배치됩니다.
            </p>
          </section>

          {/* 실측 벤치마크 */}
          {!embed && benchKeys.length > 0 && (
            <section className="block fade-in" aria-label="실측 성능">
              <div className="block-head">
                <h2>실측 성능</h2>
                <span className="block-sub">Geekbench 6</span>
              </div>
              <div className="bench">
                {benchKeys.map((k) => (
                  <BenchRow key={k} k={k} rs={rs} domain={domain} onPick={() => focusKey(k)} active={focus.axis !== null && axisKeys[focus.axis] === k} names={rs.map(shortName)} />
                ))}
              </div>
              <p className="caption">
                {rs.map((r, i) => (
                  <span key={i}>
                    {compare && `${shortName(r)}: `}
                    {r.tier.bench ? r.tier.bench.label : "공개 측정값 없음"}
                    {i < rs.length - 1 && "  ·  "}
                  </span>
                ))}
              </p>
            </section>
          )}

          {/* 세부 제원 */}
          <section className="block fade-in" aria-label="세부 제원">
            <div className="block-head">
              <h2>세부 제원</h2>
            </div>
            <div className="tables" style={{ gridTemplateColumns: `repeat(${rs.length}, minmax(0, 1fr))` }}>
              {rs.map((r, i) => (
                <SpecTables key={i} groups={[configGroup(r), ...r.device.specGroups]} title={compare ? shortName(r) : undefined} />
              ))}
            </div>
          </section>

          {!embed && (
            <footer className="sources">
              <h2>출처</h2>
              {rs.map((r, i) => (
                <div key={i} className="source-row">
                  {compare && <span className="source-name">{shortName(r)}</span>}
                  <ul>
                    {r.device.sources.map((s) => (
                      <li key={s.url}>
                        <a href={s.url} target="_blank" rel="noopener noreferrer">
                          {s.title}
                        </a>
                      </li>
                    ))}
                    {r.device.sources.length === 0 && <li>공개 출처 정보 없음</li>}
                  </ul>
                  <span className="source-meta num">{new Date(r.device.fetchedAt).toLocaleDateString("ko-KR")} 조회</span>
                </div>
              ))}
            </footer>
          )}
        </>
      )}
    </main>
  );
}

// ---------------------------------------------------------------------------

function configGroup(r: Resolved): SpecGroup {
  const rows: SpecGroup["rows"] = [];
  if (r.device.variants.length > 1) rows.push({ label: "모델", value: r.variant.label });
  if (r.tier.label !== "기본 구성") rows.push({ label: "칩셋", value: r.tier.label });
  if (r.tier.processor && r.tier.processor !== r.tier.label) rows.push({ label: "프로세서", value: r.tier.processor });
  if (r.tier.gpu) rows.push({ label: "그래픽", value: r.tier.gpu });
  if (r.display) rows.push({ label: "디스플레이", value: r.display.label });
  for (const k of Object.keys(METRICS) as MetricKey[]) {
    const v = r.metrics[k];
    if (v === undefined) continue;
    rows.push({ label: METRICS[k].label, value: k === "ramGb" || k === "storageGb" ? formatCapacity(v) : formatMetricText(k, v) });
  }
  return { title: "선택한 구성", rows };
}

function Term({ k }: { k: MetricKey }) {
  const hint = METRICS[k].hint;
  if (!hint) return <>{METRICS[k].label}</>;
  return (
    <span className="term" tabIndex={0} data-tip={hint}>
      {METRICS[k].label}
    </span>
  );
}

function Callout({ k, value, onPick, active }: { k: MetricKey; value: number; onPick?: () => void; active: boolean }) {
  const f = formatMetric(k, value);
  const body = (
    <>
      <span className="callout-label">
        <Term k={k} />
      </span>
      <span className="callout-value num">
        {f.value}
        <small>{f.unit}</small>
      </span>
    </>
  );
  return onPick ? (
    <button type="button" className={`callout${active ? " on" : ""}`} onClick={onPick} aria-pressed={active}>
      {body}
    </button>
  ) : (
    <div className="callout">{body}</div>
  );
}

function CompareCallouts({ keys, rs, onPick, isAxis, focusKey }: { keys: MetricKey[]; rs: Resolved[]; onPick: (k: MetricKey) => void; isAxis: (k: MetricKey) => boolean; focusKey: MetricKey | null }) {
  return (
    <div className="ccall">
      {keys.map((k) => {
        const c = compareMetric(k, rs[0].metrics[k], rs[1].metrics[k]);
        const clickable = isAxis(k);
        const Tag = clickable ? "button" : "div";
        return (
          <Tag key={k} type={clickable ? "button" : undefined} className={`ccall-row${focusKey === k ? " on" : ""}`} onClick={clickable ? () => onPick(k) : undefined}>
            <span className="callout-label">
              <Term k={k} />
            </span>
            <span className="ccall-pair">
              <CompareValue c={c} side="a" />
              <CompareValue c={c} side="b" />
            </span>
          </Tag>
        );
      })}
    </div>
  );
}

function CompareValue({ c, side }: { c: MetricComparison; side: "a" | "b" }) {
  const v = c[side];
  const tone = c.tone[side];
  const showBadge = c.winner === side || c.winner === "tie";
  if (v === null) return <span className="ccall-cell empty">공개 수치 없음</span>;
  const f = formatMetric(c.key, v);
  return (
    <span className="ccall-cell">
      <span className="callout-value num" style={{ color: TONE_STYLE[tone].text }}>
        {f.value}
        <small>{f.unit}</small>
      </span>
      {showBadge && c.badge && (
        <span className={`badge${c.winner === "tie" ? " tie" : ""}`} style={c.winner === "tie" ? undefined : { background: COLORS.blue }}>
          {c.badge}
        </span>
      )}
    </span>
  );
}

function BenchRow({ k, rs, domain, onPick, active, names }: { k: MetricKey; rs: Resolved[]; domain: Device["domain"]; onPick: () => void; active: boolean; names: string[] }) {
  const values = rs.map((r) => r.metrics[k] ?? null);
  const compare = rs.length === 2;
  const c = compare ? compareMetric(k, values[0], values[1]) : null;
  const cap = DOMAINS[domain].caps[k] ?? Math.max(...values.map((v) => v ?? 0));
  const scale = compare ? Math.max(...values.map((v) => v ?? 0)) : cap;
  return (
    <button type="button" className={`bench-row${active ? " on" : ""}`} onClick={onPick} aria-pressed={active}>
      <span className="bench-label">
        <Term k={k} />
      </span>
      <span className="bench-bars">
        {values.map((v, i) => {
          const tone = c ? c.tone[i === 0 ? "a" : "b"] : "win";
          const style = TONE_STYLE[tone];
          const ratio = v && scale ? Math.min(1, v / scale) : 0;
          return (
            <span className="bench-line" key={i}>
              {compare && <span className="bench-who">{names[i]}</span>}
              <span className="bar">
                <span className="bar-fill" style={{ transform: `scaleX(${ratio})`, background: style.bar }} />
              </span>
              <span className="bench-val num" style={{ color: v === null ? "#86868B" : style.text }}>
                {v === null ? "없음" : formatMetric(k, v).value}
              </span>
              {c && c.winner === (i === 0 ? "a" : "b") && c.badge && <span className="badge" style={{ background: COLORS.blue }}>{c.badge}</span>}
              {c && c.winner === "tie" && <span className="badge tie">동일</span>}
            </span>
          );
        })}
      </span>
    </button>
  );
}

function SpecTables({ groups, title }: { groups: SpecGroup[]; title?: string }) {
  return (
    <div className="spec-col">
      {title && <p className="spec-col-title">{title}</p>}
      {groups.map((g) => (
        <div className="spec-group" key={g.title}>
          <h3>{g.title}</h3>
          <dl>
            {g.rows.map((row, i) => (
              <div key={`${row.label}-${i}`}>
                <dt>{row.label}</dt>
                <dd className="num">{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 헤더 · 선택기
// ---------------------------------------------------------------------------

const STEPS: Array<{ id: "spec" | "bench" | "sheet"; label: string }> = [
  { id: "spec", label: "공식 제원 탐색" },
  { id: "bench", label: "실측 벤치마크 대조" },
  { id: "sheet", label: "3D 시트 생성" },
];

function DeviceHead({
  side,
  resolved,
  compare,
  onSelect,
  onRetry,
  onRefresh,
  onReplace,
  onRemove,
}: {
  side: SideState;
  resolved: Resolved | null;
  compare: boolean;
  onSelect: (s: Selection) => void;
  onRetry: () => void;
  onRefresh: () => void;
  onReplace: (q: string) => void;
  onRemove?: () => void;
}) {
  const f = side.fetch;
  if (f.phase === "loading") {
    const idx = f.stage === null ? 0 : STEPS.findIndex((s) => s.id === f.stage);
    return (
      <div className="head" aria-busy="true">
        <p className="head-query">{side.query}</p>
        <ol className="steps">
          {STEPS.map((s, i) => (
            <li key={s.id} className={i < idx ? "done" : i === idx ? "now" : ""}>
              <span className="step-dot" aria-hidden="true">
                {i < idx ? (
                  <svg width="10" height="10" viewBox="0 0 10 10">
                    <path d="m2 5.2 2 2L8 3" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : i === idx ? (
                  <span className="spin" />
                ) : null}
              </span>
              {s.label}
            </li>
          ))}
        </ol>
        <div className="skel-wrap" aria-hidden="true">
          <div className="skel" style={{ height: 28, width: "60%" }} />
          <div className="skel" style={{ height: 36, width: "100%", marginTop: 16 }} />
          <div className="skel-grid">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skel" style={{ height: 64 }} />
            ))}
          </div>
          <div className="skel" style={{ height: 220, marginTop: 20, borderRadius: 18 }} />
        </div>
      </div>
    );
  }
  if (f.phase === "error" || f.phase === "not_found") {
    return (
      <div className="head status" role="status">
        <p className="head-query">{side.query}</p>
        <p className="status-msg">{f.phase === "not_found" ? "공식 제원을 찾지 못했습니다." : "검색을 완료하지 못했습니다."}</p>
        <p className="status-sub">{f.message}</p>
        {f.phase === "error" && f.suggestions && f.suggestions.length > 0 && (
          <div className="alt-picks">
            <p className="alt-picks-label">이미 검색된 비슷한 기기</p>
            <div className="alt-picks-list">
              {f.suggestions.map((name) => (
                <button key={name} type="button" className="ghost" onClick={() => onReplace(name)}>
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="head-actions">
          {f.phase === "error" ? (
            <button type="button" className="primary" onClick={onRetry}>
              다시 시도
            </button>
          ) : (
            <p className="status-sub">정식 모델명이나 영문 이름으로 다시 검색해 보세요.</p>
          )}
          {onRemove && (
            <button type="button" className="ghost" onClick={onRemove}>
              비교에서 빼기
            </button>
          )}
        </div>
      </div>
    );
  }
  if (!resolved) return null;
  const { device, variant, tier, selection } = resolved;
  const set = (patch: Partial<Selection>) => onSelect({ ...selection, ...patch });
  return (
    <div className="head fade-in">
      <p className="head-brand">
        {device.brand}
        {device.brand && " · "}
        {DOMAINS[device.domain].label}
        {variant.year ? ` · ${variant.year}년` : ""}
      </p>
      <h1 className="head-name">{device.name}</h1>
      {device.variants.length > 1 && (
        <Segmented
          options={device.variants.map((v) => v.label)}
          value={device.variants.findIndex((v) => v.id === variant.id)}
          onChange={(i) => set({ variantId: device.variants[i].id, tierId: device.variants[i].tiers[0].id, ramGb: null, storageGb: null, displayId: null })}
          label="모델 선택"
          wrap
        />
      )}
      <div className="selects">
        {variant.tiers.length > 1 && (
          <Select label="칩셋" value={tier.id} options={variant.tiers.map((t) => ({ value: t.id, label: t.label }))} onChange={(v) => set({ tierId: v, ramGb: null, storageGb: null })} />
        )}
        {tier.ramGb.length > 1 && (
          <Select label="메모리" value={String(selection.ramGb)} options={tier.ramGb.map((g) => ({ value: String(g), label: formatCapacity(g) }))} onChange={(v) => set({ ramGb: Number(v) })} />
        )}
        {tier.storageGb.length > 1 && (
          <Select
            label="저장공간"
            value={String(selection.storageGb)}
            options={tier.storageGb.map((g) => ({ value: String(g), label: formatCapacity(g) }))}
            onChange={(v) => set({ storageGb: Number(v) })}
          />
        )}
        {variant.displays.length > 1 && (
          <Select label="디스플레이" value={selection.displayId ?? ""} options={variant.displays.map((d) => ({ value: d.id, label: d.label }))} onChange={(v) => set({ displayId: v })} />
        )}
      </div>
      {f.phase === "found" && f.stale && (
        <p className="notice">실시간 검색 한도로 이전에 저장된 스펙을 보여 드립니다. 한도가 풀리면 '최신 스펙 재검색'으로 갱신할 수 있습니다.</p>
      )}
      {device.provenance === "backup" && (
        <p className="notice">실시간 공식 문서 검색이 일시적으로 제한되어 공개 백과·검색 자료로 정리한 임시 결과입니다. 저장되지 않으며, 재검색으로 다시 확인할 수 있습니다.</p>
      )}
      <div className="head-actions">
        <button type="button" className="ghost" onClick={onRefresh}>
          <svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M12 7a5 5 0 1 1-1.6-3.7M12 1.8v2.9H9.1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          최신 스펙 재검색
        </button>
        {compare && onRemove && (
          <button type="button" className="ghost" onClick={onRemove}>
            비교에서 빼기
          </button>
        )}
      </div>
    </div>
  );
}

function Select({ label, value, options, onChange }: { label: string; value: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void }) {
  return (
    <label className="select">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="m2 3.5 3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  );
}

/** 슬라이딩 캡슐 세그먼트 탭 (transform 기반) */
function Segmented({ options, value, onChange, label, wrap }: { options: string[]; value: number; onChange: (i: number) => void; label: string; wrap?: boolean }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const [pill, setPill] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = refs.current[value];
      if (el) setPill({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [value, options.length]);
  return (
    <div className={`seg${wrap ? " wrap" : ""}`} role="tablist" aria-label={label}>
      {pill && <span className="seg-pill" style={{ transform: `translate(${pill.x}px, ${pill.y}px)`, width: pill.w, height: pill.h }} />}
      {options.map((o, i) => (
        <button key={`${o}-${i}`} ref={(el) => void (refs.current[i] = el)} type="button" role="tab" aria-selected={i === value} className={i === value ? "on" : undefined} onClick={() => onChange(i)}>
          {o}
        </button>
      ))}
    </div>
  );
}
