"use client";

import { useEffect, useRef } from "react";
import { resolve, viewToSearch, metricsOf, type ViewState } from "@/lib/derive";
import { NOT_FOUND_MESSAGE } from "@/lib/types";
import { ProgressBar } from "./Loading";
import { useSpec } from "./useSpec";
import { COLORS, GraphPanel } from "./Views";

/** /embed?q=… (또는 ?a=…&b=…) — 그래프 중심 임베드 뷰. 높이가 바뀔 때마다 부모 창에 DELTA_EMBED_HEIGHT 를 보낸다. */
export default function EmbedView({ view }: { view: ViewState }) {
  const sa = useSpec(view.a);
  const sb = useSpec(view.b);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.parent === window) return;
    const send = () => window.parent.postMessage({ type: "DELTA_EMBED_HEIGHT", height: Math.ceil(el.getBoundingClientRect().height) }, "*");
    const ro = new ResizeObserver(send);
    ro.observe(el);
    send();
    return () => ro.disconnect();
  }, []);

  let content: React.ReactNode;
  const states = view.b ? [sa, sb] : [sa];
  if (!view.a) content = <p className="meta">?q=기기명 으로 불러올 기기를 지정해 주세요.</p>;
  else if (states.some((s) => s.status === "loading" || s.status === "idle")) {
    content = (
      <>
        <ProgressBar value={0.3} />
        <p className="meta">웹에서 찾는 중입니다…</p>
      </>
    );
  } else if (states.some((s) => s.status === "error")) content = <p className="meta">잠시 검색이 원활하지 않습니다.</p>;
  else {
    const specs = states.map((s) => (s.status === "done" && s.res.found ? s.res.spec : null));
    if (specs.some((s) => !s)) content = <h1>{NOT_FOUND_MESSAGE}</h1>;
    else {
      const entries = specs.map((spec, i) => {
        const key = (i === 0 ? "a" : "b") as "a" | "b";
        const r = resolve(spec!, view.sel[key]);
        return { key, label: spec!.name, metrics: metricsOf(spec!, r), color: COLORS[key] };
      });
      content = (
        <>
          <h1>{entries.map((e) => e.label).join(" vs ")}</h1>
          <GraphPanel entries={entries} />
          <p className="meta" style={{ marginTop: 8 }}>
            <a href={`/${viewToSearch(view)}`} target="_blank" rel="noopener noreferrer">
              DELTA.에서 자세히 보기
            </a>
          </p>
        </>
      );
    }
  }
  return (
    <div className="embed" ref={ref}>
      {content}
    </div>
  );
}
