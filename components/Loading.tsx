"use client";

import { useEffect, useState } from "react";
import { STAGES } from "@/lib/types";

export interface LoadingSide {
  key: string;
  query: string;
  /** 현재 진행 단계 (1~5), 완료면 6 */
  stage: number;
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="progress" role="progressbar" aria-label="검색 진행" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}>
      <i style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, value))})` }} />
    </div>
  );
}

export default function Loading({ sides }: { sides: LoadingSide[] }) {
  const [start] = useState(() => Date.now());
  const [now, setNow] = useState(start);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, []);
  const elapsed = ((now - start) / 1000).toFixed(1);
  // 단계 사이에도 진행바가 조금씩 차오르도록 경과 시간을 섞는다
  const frac = sides.reduce((s, x) => s + Math.min(1, (x.stage - 1) / STAGES.length), 0) / sides.length;
  const creep = Math.min(0.12, (now - start) / 250_000);
  return (
    <>
      <ProgressBar value={0.06 + frac * 0.86 + creep} />
      <section className="wrap loading fade-in" aria-live="polite">
        <h2>웹에서 찾는 중입니다</h2>
        <div className="meta">처음 찾는 기기는 사양과 벤치마크를 모아 정리하느라 20~40초 정도 걸립니다.</div>
        <div className="timer num">
          {elapsed}
          <small>초</small>
        </div>
        {sides.map((s) => (
          <div className="load-side" key={s.key}>
            {sides.length > 1 ? <h3>{s.query}</h3> : null}
            <ol className="stages">
              {STAGES.map((label, i) => {
                const n = i + 1;
                const cls = n < s.stage ? "done" : n === s.stage ? "on" : "";
                return (
                  <li key={label} className={cls}>
                    <span className="dot" aria-hidden />
                    <span>
                      {n}. {label}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </section>
    </>
  );
}
