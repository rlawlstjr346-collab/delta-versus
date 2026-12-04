"use client";

import { useCallback, useEffect, useState } from "react";
import { isMyQuery, loadMyDevice, myClassOfQuery } from "@/lib/my-device";
import type { DeviceSpec, SpecResponse, StageEvent } from "@/lib/types";

const MY_MISSING = "저장된 내 기기가 없습니다. 기기 상세 화면의 '내 컴퓨터와 비교' 또는 '내 기기와 비교'에서 먼저 선택해 주세요.";

export type SpecState =
  | { status: "idle" }
  | { status: "loading"; stage: number; startedAt: number }
  | { status: "done"; res: SpecResponse }
  | { status: "error"; message: string };

// 같은 탭에서 이미 받은 결과는 다시 부르지 않는다
const memo = new Map<string, SpecResponse>();
const keyOf = (q: string) => q.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * q 가 바뀌는 그 렌더에서 곧바로 loading 상태를 돌려준다(0ms 전환).
 * nonce 가 바뀌면 refresh=1 로 다시 검색한다.
 */
export function useSpec(q: string | undefined, nonce = 0): SpecState & { patchSpec: (spec: DeviceSpec) => void } {
  const id = q ? `${keyOf(q)}#${nonce}` : "";
  const [state, setState] = useState<{ id: string; s: SpecState }>({ id: "", s: { status: "idle" } });

  const patchSpec = useCallback(
    (spec: DeviceSpec) => {
      if (!q) return;
      const res: SpecResponse = { found: true, spec, cached: false };
      if (!isMyQuery(q)) memo.set(keyOf(q), res);
      setState({ id, s: { status: "done", res } });
    },
    [id, q],
  );

  useEffect(() => {
    if (!q) return;
    // 내 기기(my:pc · my:mobile)는 서버를 거치지 않고 이 브라우저에 저장된 합성 스펙을 쓴다
    if (isMyQuery(q)) {
      const spec = loadMyDevice(myClassOfQuery(q));
      setState({ id, s: { status: "done", res: spec ? { found: true, spec, cached: true } : { found: false, message: MY_MISSING } } });
      return;
    }
    const refresh = nonce > 0;
    const hit = !refresh ? memo.get(keyOf(q)) : undefined;
    if (hit) {
      setState({ id, s: { status: "done", res: hit } });
      return;
    }
    const ctrl = new AbortController();
    const startedAt = performance.now();
    setState({ id, s: { status: "loading", stage: 1, startedAt } });
    (async () => {
      try {
        const r = await fetch(`/api/v1/spec?q=${encodeURIComponent(q)}&stream=1${refresh ? "&refresh=1" : ""}`, { signal: ctrl.signal });
        if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line) as StageEvent;
            if (ev.type === "stage") setState({ id, s: { status: "loading", stage: ev.stage, startedAt } });
            else if (ev.type === "result") {
              if (ev.data.found) memo.set(keyOf(q), ev.data);
              setState({ id, s: { status: "done", res: ev.data } });
            } else if (ev.type === "error") setState({ id, s: { status: "error", message: ev.message } });
          }
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") setState({ id, s: { status: "error", message: (e as Error).message } });
      }
    })();
    return () => ctrl.abort();
  }, [id, q, nonce]);

  if (!q) return { status: "idle", patchSpec };
  // 새 검색어로 바뀐 직후(이펙트 실행 전) 렌더에서도 바로 로딩 화면을 그린다
  if (state.id !== id) {
    const hit = nonce === 0 && !isMyQuery(q) ? memo.get(keyOf(q)) : undefined;
    return hit ? { status: "done", res: hit, patchSpec } : { status: "loading", stage: 1, startedAt: performance.now(), patchSpec };
  }
  return { ...state.s, patchSpec };
}
