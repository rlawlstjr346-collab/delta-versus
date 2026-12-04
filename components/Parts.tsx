"use client";

import { useEffect, useState } from "react";
import { withVariant, type Resolved, type Selection } from "@/lib/derive";
import type { Benchmark, CpuOption, DeviceSpec, GpuOption, Source } from "@/lib/types";
import { PartSelect, Tabs } from "./ui";

interface D1ChipResult {
  id: string;
  part: "cpu" | "gpu";
  name: string;
  detail?: string;
  kind: "integrated" | "discrete";
  benchmarks: Benchmark[];
  sourceUrl: string;
  sourceName: string;
}

/** 세대 탭 + 출고 CTO 부품 독립 선택기 + D1 3,836종 칩 직접 대입 슬롯 */
export default function Parts({
  spec,
  sel,
  r,
  onChange,
  onInjectChip,
}: {
  spec: DeviceSpec;
  sel: Selection;
  r: Resolved;
  onChange: (s: Selection) => void;
  onInjectChip?: (part: "cpu" | "gpu", option: CpuOption | GpuOption, source?: Source) => void;
}) {
  const v = r.variant;
  const set = (field: keyof Selection) => (id: string) => onChange({ ...sel, v: v.id, [field]: id });

  const [chipOpen, setChipOpen] = useState(false);
  const [chipQ, setChipQ] = useState("");
  const [chipPart, setChipPart] = useState<"cpu" | "gpu">("cpu");
  const [chipHits, setChipHits] = useState<D1ChipResult[]>([]);
  const [chipBusy, setChipBusy] = useState(false);

  const canInjectChip = !!onInjectChip && (v.cpus.length > 0 || v.gpus.length > 0 || ["laptop", "desktop", "phone", "tablet", "console"].includes(spec.category));

  useEffect(() => {
    if (!chipOpen || chipQ.trim().length < 2) {
      setChipHits([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setChipBusy(true);
      try {
        const res = await fetch(`/api/v1/chips?q=${encodeURIComponent(chipQ.trim())}&part=${chipPart}`, { signal: ctrl.signal });
        if (!res.ok) return;
        const j = (await res.json()) as { items?: D1ChipResult[] };
        setChipHits(j.items ?? []);
      } catch {
        // abort/network ignore
      } finally {
        setChipBusy(false);
      }
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [chipOpen, chipQ, chipPart]);

  const chipBtn = canInjectChip ? (
    <button
      type="button"
      className="txt-btn"
      onClick={() => {
        // 기본형 Apple Mx 칩이면 같은 세대 상위 칩(Mx Pro) 실측 구성을 바로 보여 준다 (지우고 다른 칩 검색 가능)
        const base = !chipOpen && !chipQ ? r.cpu?.name.match(/^Apple (M\d+) \d+-core$/i) : null;
        if (base) {
          setChipPart("cpu");
          setChipQ(`${base[1]} Pro`);
        }
        setChipOpen((x) => !x);
      }}
      aria-expanded={chipOpen}
    >
      {chipOpen ? "닫기" : "칩 변경"}
    </button>
  ) : null;
  const multi = <T,>(list: T[]) => (list.length > 1 ? list : []);

  return (
    <div className="cfg">
      {spec.variants.length > 1 ? (
        <Tabs label="세대 · 출시 연식" items={spec.variants.map((x) => ({ id: x.id, label: x.label }))} value={v.id} onChange={(id) => onChange(withVariant(spec, sel, id))} />
      ) : null}
      <div className="parts">
        {v.cpus.length > 0 ? (
          <PartSelect label="프로세서" aside={chipBtn} options={v.cpus.map((c) => ({ id: c.id, label: c.detail ? `${c.name} · ${c.detail}` : c.name }))} value={r.cpu?.id} onChange={set("cpu")} />
        ) : chipBtn ? (
          <div className="part">
            <span className="lbl">프로세서 {chipBtn}</span>
            <span className="fixed">정보 없음</span>
          </div>
        ) : null}
        <PartSelect label="그래픽" options={v.gpus.map((g) => ({ id: g.id, label: gpuLabel(g) }))} value={r.gpu?.id} onChange={set("gpu")} />
        <PartSelect label="메모리" options={v.rams.map((d) => ({ id: d.id, label: d.label }))} value={r.ram?.id} onChange={set("ram")} />
        <PartSelect label="화면" options={multi(v.displays).map((d) => ({ id: d.id, label: d.label }))} value={r.display?.id} onChange={set("disp")} />
        <PartSelect label="배터리" options={multi(v.batteries).map((d) => ({ id: d.id, label: d.label }))} value={r.battery?.id} onChange={set("bat")} />
      </div>

      {chipOpen && canInjectChip ? (
        <div className="chip-slot">
          <div className="chip-slot-bar">
            <div className="chip-part-toggle" role="group" aria-label="대입할 부품 종류">
              <button type="button" className={chipPart === "cpu" ? "on" : ""} onClick={() => setChipPart("cpu")}>
                CPU
              </button>
              <button type="button" className={chipPart === "gpu" ? "on" : ""} onClick={() => setChipPart("gpu")}>
                GPU
              </button>
            </div>
            <input
              type="search"
              value={chipQ}
              onChange={(e) => setChipQ(e.target.value)}
              placeholder={chipPart === "cpu" ? "다른 프로세서 이름 검색" : "다른 그래픽 이름 검색"}
              aria-label="칩 검색"
              autoFocus
            />
          </div>
          {chipBusy ? <div className="meta" style={{ marginTop: 8 }}>DB 검색 중…</div> : null}
          {!chipBusy && chipQ.trim().length >= 2 && chipHits.length === 0 ? (
            <div className="meta" style={{ marginTop: 8 }}>일치하는 칩이 없습니다. 영문 모델번호로 입력해 보세요.</div>
          ) : null}
          {chipHits.length > 0 ? (
            <ul className="chip-results">
              {chipHits.map((it) => {
                const scoreHint = it.benchmarks
                  .filter((b) => b.key !== "other")
                  .map((b) => `${b.key === "gb6Single" ? "싱글" : b.key === "gb6Multi" ? "멀티" : "GPU"} ${b.value.toLocaleString("ko-KR")}`)
                  .join(" · ");
                return (
                  <li key={it.id}>
                    <button
                      type="button"
                      onClick={() => {
                        const opt =
                          it.part === "cpu"
                            ? ({ id: it.id, name: it.name, detail: it.detail, benchmarks: it.benchmarks } as CpuOption)
                            : ({ id: it.id, name: it.name, kind: it.kind, detail: it.detail, benchmarks: it.benchmarks } as GpuOption);
                        onInjectChip?.(it.part, opt, { title: it.sourceName, url: it.sourceUrl, kind: "benchmark" });
                        setChipOpen(false);
                        setChipQ("");
                        setChipHits([]);
                      }}
                    >
                      <span className="cn">{it.name}</span>
                      <span className="cs num">{scoreHint || "벤치 등록됨"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** "(내장)" 표기와 같은 뜻만 되풀이하는 부가 설명(예: "내장 그래픽")은 빼고 보여준다 */
function gpuLabel(g: { name: string; kind: "integrated" | "discrete"; detail?: string }): string {
  const detail = g.detail && !/^[^\d]*(내장|외장|통합)[^\d]*$/.test(g.detail) ? g.detail : undefined;
  return `${g.name}${g.kind === "discrete" ? " (외장)" : " (내장)"}${detail ? ` · ${detail}` : ""}`;
}
