// 실제 Tavily · Gemini 네트워크 호출. LIVE=1 일 때만 실행한다 (예: LIVE=1 npx vitest run tests/live.pipeline.test.ts).
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveSpec } from "@/lib/search";

const live = process.env.LIVE === "1";
function loadVars() {
  try {
    for (const line of readFileSync(".dev.vars", "utf8").split("\n")) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
    }
  } catch {}
}

describe.skipIf(!live)("live pipeline", () => {
  loadVars();
  const env = { TAVILY_API_KEY: process.env.TAVILY_API_KEY, GEMINI_API_KEY: process.env.GEMINI_API_KEY, GEMINI_API_KEYS: process.env.GEMINI_API_KEYS };
  const queries = (process.env.LIVE_Q ?? "ThinkPad T480|아이폰 99").split("|");
  for (const q of queries) {
    it(q, async () => {
      const t = Date.now();
      const res = await resolveSpec(env, q, { onStage: (s, l) => console.log(q, s, l, Date.now() - t) });
      if (process.env.LIVE_OUT) writeFileSync(`${process.env.LIVE_OUT}/${encodeURIComponent(q)}.json`, JSON.stringify(res, null, 1));
      console.log(q, res.found, Date.now() - t);
      if (q.includes("99")) expect(res.found).toBe(false);
      else expect(res.found).toBe(true);
    }, 240_000);
  }
});
