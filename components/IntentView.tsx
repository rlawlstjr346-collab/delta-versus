"use client";

import { useState } from "react";
import { formatWeight, refineQuery, runIntent, skuSearch, type IntentDevice, type IntentQuery } from "@/lib/intent";
import { Seg } from "./ui";

type Mode = "intent" | "sku";

function BigNumber({ g }: { g: number }) {
  const s = formatWeight(g);
  const m = s.match(/^([\d.]+)(\D+)$/);
  return (
    <span className="ic-num">
      {m ? m[1] : s}
      <small>{m ? m[2] : ""}</small>
    </span>
  );
}

function Card({ x, picked, pickedCount, onOpen, onPick }: { x: IntentDevice; picked: boolean; pickedCount: number; onOpen: () => void; onPick: () => void }) {
  return (
    <li className={`ic${picked ? " picked" : ""}`}>
      <button type="button" className="ic-main" onClick={onOpen} aria-label={`${x.name} 상세 사양 보기`}>
        <span className="ic-top">
          <span className="ic-brand">{x.brand}</span>
          <span className={`ic-badge${x.refurb ? " refurb" : ""}`}>{x.refurb ? "리퍼" : "신품"}</span>
        </span>
        <span className="ic-name">{x.name}</span>
        <BigNumber g={x.weightG} />
        <span className="ic-core">{x.core}</span>
        <span className="ic-reason">{x.reason}</span>
      </button>
      <button type="button" className="ic-pick" aria-pressed={picked} onClick={onPick} disabled={!picked && pickedCount >= 2}>
        {picked ? "선택됨" : "+ 1:1 비교"}
      </button>
    </li>
  );
}

export default function IntentView({
  intent,
  onSearch,
  onOpen,
  onCompare,
}: {
  intent: IntentQuery;
  onSearch: (q: string) => void;
  onOpen: (query: string) => void;
  onCompare: (a: string, b: string) => void;
}) {
  const [mode, setMode] = useState<Mode>("intent");
  const [picked, setPicked] = useState<string[]>([]);
  const r = runIntent(intent);
  const list = r.candidates;
  const n = list.length;
  const sku = skuSearch(intent.raw);
  const byId = (id: string) => list.find((x) => x.id === id);

  const pick = (x: IntentDevice) => {
    if (picked.includes(x.id)) return setPicked(picked.filter((id) => id !== x.id));
    const next = [...picked, x.id];
    if (next.length === 2) {
      const [a, b] = next.map((id) => byId(id)!);
      onCompare(a.query, b.query);
      return;
    }
    setPicked(next);
  };

  return (
    <main className="wrap intent fade-in">
      <section className="intent-bar" aria-label="의도 → 물리 스펙 번역">
        <div className="intent-head">
          <div className="intent-read">
            <p className="intent-eyebrow">해석된 탐색 기준</p>
            <h1 className="intent-criteria">
              {r.criteria.map((c, i) => (
                <span key={c}>
                  {i > 0 ? <span className="dot" aria-hidden="true"> · </span> : null}
                  {c}
                </span>
              ))}
            </h1>
            <p className="intent-q">&lsquo;{intent.raw}&rsquo;를 무게·크기·구조 조건으로 바꿔 후보를 좁혔습니다.</p>
          </div>
          <Seg<Mode>
            label="검색 방식 비교"
            value={mode}
            onChange={setMode}
            items={[
              { id: "intent", label: "의도 검색 ON" },
              { id: "sku", label: "기존 SKU 검색(모델명 전용)" },
            ]}
          />
        </div>
        {mode === "intent" && r.refine.length > 0 ? (
          <div className="intent-refine" role="group" aria-label="조건 좁히기">
            {r.refine.map((c) => (
              <button key={c.label} type="button" className="intent-chip" onClick={() => onSearch(refineQuery(intent.raw, c.append))}>
                {c.label}
              </button>
            ))}
          </div>
        ) : null}
      </section>

      {mode === "sku" ? (
        <section className="sku-empty fade-in" aria-live="polite">
          {sku.length === 0 ? (
            <>
              <h2>기존 모델명 전용 검색에서는 &lsquo;{intent.raw}&rsquo;에 대한 결과가 없습니다</h2>
              <p>정확한 브랜드·품번 입력이 필요합니다. 예) 리코 GR IV, 맥북 에어 13 M4</p>
            </>
          ) : (
            <>
              <h2>모델명 전용 검색 결과 {sku.length}종</h2>
              <p>{sku.map((x) => x.name).join(", ")}</p>
            </>
          )}
          <button type="button" className="btn-primary" onClick={() => setMode("intent")}>
            의도 검색 켜서 후보 {n}종 보기
          </button>
        </section>
      ) : n === 0 ? (
        <section className="sku-empty fade-in">
          <h2>조건에 맞는 후보가 없습니다</h2>
          <p>조건을 하나 덜어 내면 다시 후보가 보입니다.</p>
          <button type="button" className="btn" onClick={() => window.history.back()}>
            이전 조건으로
          </button>
        </section>
      ) : (
        <section aria-label="후보 기기">
          <div className="intent-actions">
            <p className="intent-count" aria-live="polite">
              {picked.length === 1 ? (
                <>
                  <b>{byId(picked[0])?.name}</b> 선택됨 · 한 대 더 고르면 바로 1:1 비교합니다
                  <button type="button" className="intent-clear" onClick={() => setPicked([])}>
                    선택 해제
                  </button>
                </>
              ) : (
                <>
                  후보 <b className="num">{n}</b>종 · 카드를 누르면 상세 사양으로 이동
                </>
              )}
            </p>
            {n >= 2 ? (
              <button type="button" className="btn-primary" onClick={() => onCompare(list[0].query, list[1].query)}>
                상위 2개 모델 1:1 체급 비교 →
              </button>
            ) : null}
          </div>
          <ul className="intent-grid">
            {list.map((x) => (
              <Card key={x.id} x={x} picked={picked.includes(x.id)} pickedCount={picked.length} onOpen={() => onOpen(x.query)} onPick={() => pick(x)} />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
