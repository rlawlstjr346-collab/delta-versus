// Cloudflare Workers 바인딩 · 시크릿 접근 (개발 서버에서는 initOpenNextCloudflareForDev 가 .dev.vars · 로컬 D1 을 주입한다)

export interface D1Statement {
  bind(...values: unknown[]): {
    first<T = Record<string, unknown>>(): Promise<T | null>;
    all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
    run(): Promise<unknown>;
  };
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<unknown>;
}

export interface D1Like {
  prepare(sql: string): D1Statement;
}

export interface AppEnv {
  DB?: D1Like;
  TAVILY_API_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_API_KEYS?: string;
}

export async function getEnv(): Promise<AppEnv> {
  const out: AppEnv = {
    TAVILY_API_KEY: process.env.TAVILY_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_API_KEYS: process.env.GEMINI_API_KEYS,
  };
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const e = env as unknown as Record<string, unknown>;
    if (e.DB) out.DB = e.DB as D1Like;
    for (const k of ["TAVILY_API_KEY", "GEMINI_API_KEY", "GEMINI_API_KEYS"] as const) {
      if (typeof e[k] === "string" && e[k]) out[k] = e[k] as string;
    }
  } catch {
    // Cloudflare 컨텍스트 밖(테스트 등)
  }
  return out;
}
