export type Intent =
  | { mode: "single"; a: string; b: null }
  | { mode: "compare"; a: string; b: string };

const BINARY_OP = /\s+(?:vs\.?|v\.s\.?|versus|대)\s+|\s*(?:→|->|↔|<->)\s*/i;
const SWITCH_VERB =
  /^(.+?)에서\s*(.+?)\s*(?:갈아탈까|갈아타기|넘어갈까|넘어가기|갈까|바꿀까|바꾸기|기변할까|기변|업글할까|업그레이드할까|살까)\s*\??$/;
const SUFFIX_OP = /^(.+?)\s*(?:비교|차이점|차이)(?:\s*(?:분석|좀|해줘|알려줘|해 줘))*\s*\??$/;
const CONJ = /^(.+?)(?:와|과|이랑|랑|하고)\s+(.+)$/;

const hasDigit = (t: string) => /\d/.test(t);

/** "아이폰 16 프로로" → "아이폰 16 프로", "S25 울트라로" → "S25 울트라", "16프로"는 유지 */
function stripDirectionalParticle(s: string): string {
  const t = s.trim();
  if (t.endsWith("으로")) return t.slice(0, -2).trim();
  if (t.endsWith("로")) {
    // "프로"로 끝나는 단어는 조사 아님 (단, "프로로"는 조사)
    if (t.endsWith("프로로")) return t.slice(0, -1);
    if (t.endsWith("프로")) return t;
    return t.slice(0, -1).trim();
  }
  return t;
}

/** B가 모델 토큰(숫자 포함)으로 시작하면 A의 브랜드/라인 접두어를 승계: "갤럭시 S23" + "S25 울트라" → "갤럭시 S25 울트라" */
function inheritPrefix(a: string, b: string): string {
  const bTokens = b.split(/\s+/);
  if (!hasDigit(bTokens[0])) return b;
  const aTokens = a.split(/\s+/);
  const firstModelIdx = aTokens.findIndex(hasDigit);
  if (firstModelIdx <= 0) {
    // "아이폰 13프로"처럼 접두어+숫자가 붙은 토큰: 앞 토큰이 있는 경우만
    return b;
  }
  const prefix = aTokens.slice(0, firstModelIdx).join(" ");
  if (b.toLowerCase().startsWith(prefix.toLowerCase())) return b;
  return `${prefix} ${b}`;
}

function finalize(aRaw: string, bRaw: string): Intent | null {
  const a = aRaw.trim().replace(/[,，]$/, "").trim();
  let b = bRaw.trim().replace(/[?？]+$/, "").trim();
  if (!a || !b) return null;
  b = inheritPrefix(a, b);
  return { mode: "compare", a, b };
}

function splitPair(body: string): [string, string] | null {
  const t = body.trim();
  const conj = t.match(CONJ);
  if (conj) return [conj[1], conj[2]];
  const sep = t.split(/\s*(?:,|，|&|\s\/\s)\s*/);
  if (sep.length === 2 && sep[0] && sep[1]) return [sep[0], sep[1]];
  // "아이패드 프로 M4 맥북 에어 M4" → 첫 모델 토큰(숫자 포함) 뒤에서 분할
  const tokens = t.split(/\s+/);
  const idx = tokens.findIndex(hasDigit);
  if (idx >= 0 && idx < tokens.length - 1) {
    return [tokens.slice(0, idx + 1).join(" "), tokens.slice(idx + 1).join(" ")];
  }
  return null;
}

export function parseIntent(inputA: string, inputB?: string | null): Intent {
  const a = (inputA ?? "").trim();
  const b = (inputB ?? "").trim();
  if (a && b) return { mode: "compare", a, b };

  const bin = a.split(BINARY_OP);
  if (bin.length === 2) {
    const r = finalize(bin[0], bin[1]);
    if (r) return r;
  }

  const sw = a.match(SWITCH_VERB);
  if (sw) {
    const r = finalize(sw[1], stripDirectionalParticle(sw[2]));
    if (r) return r;
  }

  const suf = a.match(SUFFIX_OP);
  if (suf) {
    const pair = splitPair(suf[1]);
    if (pair) {
      const r = finalize(pair[0], pair[1]);
      if (r) return r;
    }
  }

  return { mode: "single", a, b: null };
}
