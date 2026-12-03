// 최소 PDF 텍스트 추출기 — 제조사 사양서 PDF(예: Lenovo PSREF)의 본문을 근거 텍스트로 쓰기 위한 것.
// 지원: FlateDecode 콘텐츠 스트림 · Type0/Identity-H 폰트의 ToUnicode CMap · 리터럴 문자열. 이미지·폰트 파일 스트림은 풀지 않는다.

function bytesToLatin1(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, Array.from(b.subarray(i, i + 32768)));
  return s;
}

function latin1ToBytes(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

async function inflate(data: Uint8Array): Promise<string> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return bytesToLatin1(new Uint8Array(await new Response(stream).arrayBuffer()));
}

/** 스트림 본문 — /Length 로 정확히 잘라 푼다 (Workers 의 DecompressionStream 은 zlib 끝 뒤의 군더더기 바이트를 오류로 본다) */
async function streamOf(obj: string, objs?: Map<number, string>): Promise<string> {
  const m = /stream\r?\n/.exec(obj);
  if (!m) return "";
  const head = obj.slice(0, m.index);
  const start = m.index + m[0].length;
  let len = -1;
  const direct = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(head);
  const ref = /\/Length\s+(\d+)\s+0\s+R/.exec(head);
  if (direct) len = Number(direct[1]);
  else if (ref && objs) len = Number((objs.get(Number(ref[1])) ?? "").trim()) || -1;
  const end = obj.indexOf("endstream", start);
  let raw = len > 0 ? obj.slice(start, start + len) : obj.slice(start, end < 0 ? undefined : end).replace(/\r?\n$/, "");
  if (!/FlateDecode/.test(head)) return raw;
  try {
    return await inflate(latin1ToBytes(raw));
  } catch {
    // 길이 정보가 틀린 파일: 끝 개행을 떼고 한 번 더
    try {
      raw = obj.slice(start, end < 0 ? undefined : end).replace(/\r?\n$/, "");
      return await inflate(latin1ToBytes(raw));
    } catch {
      return "";
    }
  }
}

function parseCMap(d: string): Map<number, string> {
  const map = new Map<number, string>();
  const utf16 = (hex: string) => {
    let s = "";
    for (let i = 0; i + 4 <= hex.length; i += 4) s += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
    return s;
  };
  for (const blk of d.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of blk[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(parseInt(m[1], 16), utf16(m[2]));
  for (const blk of d.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of blk[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) {
      const lo = parseInt(m[1], 16);
      const hi = parseInt(m[2], 16);
      const base = parseInt(m[3], 16);
      for (let g = lo; g <= hi && g - lo < 4096; g++) map.set(g, String.fromCharCode(base + (g - lo)));
    }
  }
  return map;
}

/** PDF 바이트 → 페이지 순서 텍스트 (줄 단위) */
export async function pdfText(bytes: Uint8Array, maxChars = 40000): Promise<string> {
  const src = bytesToLatin1(bytes);
  const objs = new Map<number, string>();
  for (const m of src.matchAll(/(\d+) 0 obj([\s\S]*?)endobj/g)) objs.set(Number(m[1]), m[2]);
  const cmaps = new Map<number, Map<number, string>>();
  const fontMap = async (ref: number): Promise<Map<number, string> | null> => {
    const tu = /\/ToUnicode\s+(\d+) 0 R/.exec(objs.get(ref) ?? "");
    if (!tu) return null;
    const id = Number(tu[1]);
    if (!cmaps.has(id)) cmaps.set(id, parseCMap(await streamOf(objs.get(id) ?? "", objs)));
    return cmaps.get(id)!;
  };
  const out: string[] = [];
  const pages = [...objs.entries()].filter(([, o]) => /\/Type\s*\/Page(?!s)/.test(o)).sort((a, b) => a[0] - b[0]);
  for (const [, page] of pages) {
    const fonts = new Map<string, Map<number, string> | null>();
    const fm = /\/Font\s*<<([\s\S]*?)>>/.exec(page);
    if (fm) for (const f of fm[1].matchAll(/\/(\w+)\s+(\d+) 0 R/g)) fonts.set(f[1], await fontMap(Number(f[2])));
    const cs = /\/Contents\s*(\[[^\]]*\]|\d+ 0 R)/.exec(page);
    for (const ref of cs ? cs[1].matchAll(/(\d+) 0 R/g) : []) {
      const d = await streamOf(objs.get(Number(ref[1])) ?? "", objs);
      let cur: Map<number, string> | null = null;
      // 2바이트 글리프(Type0 + ToUnicode) 또는 1바이트 단순 폰트
      const hex = (h: string) => {
        let s = "";
        if (cur) for (let i = 0; i + 4 <= h.length; i += 4) s += cur.get(parseInt(h.slice(i, i + 4), 16)) ?? "";
        else for (let i = 0; i + 2 <= h.length; i += 2) s += String.fromCharCode(parseInt(h.slice(i, i + 2), 16));
        return s;
      };
      const lit = (x: string) => x.replace(/\\([()\\])/g, "$1");
      for (const t of d.matchAll(/\/(\w+)\s+[\d.]+\s+Tf|<([0-9A-Fa-f]*)>\s*Tj|\(((?:\\.|[^\\)])*)\)\s*Tj|\[((?:\\.|[^\]\\])*)\]\s*TJ|\bET\b/g)) {
        if (t[1]) cur = fonts.get(t[1]) ?? null;
        else if (t[2] !== undefined) out.push(hex(t[2]));
        else if (t[3] !== undefined) out.push(lit(t[3]));
        else if (t[4] !== undefined) {
          // TJ 배열: 문자열 조각 + 자간 숫자 (큰 음수 간격은 띄어쓰기)
          let s = "";
          for (const part of t[4].matchAll(/<([0-9A-Fa-f]*)>|\(((?:\\.|[^\\)])*)\)|(-?[\d.]+)/g)) {
            if (part[1] !== undefined) s += hex(part[1]);
            else if (part[2] !== undefined) s += lit(part[2]);
            else if (Number(part[3]) < -200) s += " ";
          }
          out.push(s);
        } else out.push("\n");
      }
      if (out.length > 60000) break;
    }
    out.push("\n");
  }
  return out
    .join("")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, maxChars);
}
