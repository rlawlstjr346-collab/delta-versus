// Gemini JSON 호출 — 이 키로 generateContent 가 가능한 모델만 골라 순서대로 폴백한다. 키가 여러 개면 429 시 다음 키.

const API = "https://generativelanguage.googleapis.com/v1beta";

/** 선호 순서 (빠르고 저렴한 순). /models 목록에 없는 모델은 건너뛴다. */
export const MODEL_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.5-flash",
  "gemini-3-flash-preview",
  "gemini-3.6-flash",
  "gemini-2.5-flash-lite",
  "gemini-flash-lite-latest",
];

let listed: { at: number; names: Set<string> | null } | null = null;

export function apiKeys(env: { GEMINI_API_KEY?: string; GEMINI_API_KEYS?: string }): string[] {
  return [...new Set([env.GEMINI_API_KEYS, env.GEMINI_API_KEY].flatMap((v) => (v ?? "").split(",")).map((s) => s.trim()).filter(Boolean))];
}

async function availableModels(key: string): Promise<Set<string> | null> {
  if (listed && Date.now() - listed.at < 30 * 60_000) return listed.names;
  let names: Set<string> | null = null;
  try {
    const r = await fetch(`${API}/models?pageSize=1000`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(5000) });
    if (r.ok) {
      const d = (await r.json()) as { models?: Array<{ name?: string; supportedGenerationMethods?: string[] }> };
      names = new Set((d.models ?? []).filter((m) => m.supportedGenerationMethods?.includes("generateContent")).map((m) => String(m.name).replace(/^models\//, "")));
    }
  } catch {
    names = null;
  }
  listed = { at: Date.now(), names };
  return names;
}

/** 모델 응답 텍스트에서 JSON 을 꺼낸다 (코드펜스 · 앞뒤 잡음 허용) */
export function parseJsonText(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const s = t.indexOf("{");
    const e = t.lastIndexOf("}");
    if (s >= 0 && e > s) return JSON.parse(t.slice(s, e + 1));
    throw new Error("JSON 파싱 실패");
  }
}

export async function geminiJson(
  env: { GEMINI_API_KEY?: string; GEMINI_API_KEYS?: string },
  prompt: string,
  opts: { timeoutMs?: number; maxOutputTokens?: number } = {},
): Promise<unknown> {
  const keys = apiKeys(env);
  if (keys.length === 0) throw new Error("GEMINI_API_KEY 없음");
  const avail = await availableModels(keys[0]);
  const chain = MODEL_CHAIN.filter((m) => !avail || avail.has(m));
  let lastErr = "";
  for (const model of chain) {
    for (const key of keys) {
      try {
        const r = await fetch(`${API}/models/${model}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0, maxOutputTokens: opts.maxOutputTokens ?? 32768 },
          }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 90_000),
        });
        if (r.status === 429) {
          lastErr = `${model} 429`;
          continue; // 다음 키
        }
        if (!r.ok) {
          lastErr = `${model} ${r.status}`;
          break; // 다음 모델
        }
        const d = (await r.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> };
        const text = (d.candidates?.[0]?.content?.parts ?? [])
          .filter((p) => !p.thought)
          .map((p) => p.text ?? "")
          .join("");
        if (!text) {
          lastErr = `${model} 빈 응답`;
          break;
        }
        return parseJsonText(text);
      } catch (e) {
        lastErr = `${model} ${(e as Error).message}`;
        break;
      }
    }
  }
  throw new Error(`Gemini 호출 실패: ${lastErr}`);
}
