"use client";

import { useEffect, useRef, useState } from "react";
import {
  MAC_PILLS,
  PC_BASELINES,
  PHONE_PILLS,
  appleChipOf,
  applePreset,
  asMyDevice,
  bestChipMatch,
  rankChips,
  buildMyDeviceSpec,
  detectClient,
  isModelPreset,
  looksLikeSystemInfo,
  myDeviceName,
  parseSystemInfo,
  saveMyDevice,
  type ChipItem,
  type ChipPreset,
  type ClientEnv,
  type MyClass,
  type Preset,
} from "@/lib/my-device";
import { chipKey } from "@/lib/normalize";
import type { Category, DeviceSpec, SpecResponse } from "@/lib/types";

// ── 데이터 호출 (모두 내부 D1 · 리퍼 카탈로그) ──

async function chipsByKeys(keys: string[]): Promise<ChipItem[]> {
  const r = await fetch(`/api/v1/chips?keys=${encodeURIComponent(keys.join(","))}`);
  if (!r.ok) return [];
  return ((await r.json()) as { items?: ChipItem[] }).items ?? [];
}

async function searchChips(q: string, part: "cpu" | "gpu", signal?: AbortSignal): Promise<ChipItem[]> {
  const r = await fetch(`/api/v1/chips?q=${encodeURIComponent(q)}&part=${part}`, { signal });
  if (!r.ok) return [];
  return ((await r.json()) as { items?: ChipItem[] }).items ?? [];
}

async function searchModels(q: string, group: MyClass, signal?: AbortSignal): Promise<Array<{ label: string; query: string; sub?: string }>> {
  const r = await fetch(`/api/v1/suggest?q=${encodeURIComponent(q)}&group=${group}`, { signal });
  if (!r.ok) return [];
  return ((await r.json()) as { items?: Array<{ label: string; query: string; sub?: string }> }).items ?? [];
}

async function fetchModelSpec(query: string): Promise<DeviceSpec | null> {
  const r = await fetch(`/api/v1/spec?q=${encodeURIComponent(query)}`);
  if (!r.ok) return null;
  const j = (await r.json()) as SpecResponse;
  return j.found ? j.spec : null;
}

function readRenderer(): string | null {
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl") ?? canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return null;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const v = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return typeof v === "string" ? v : null;
  } catch {
    return null;
  }
}

const scoreLine = (c: ChipItem) =>
  c.benchmarks
    .filter((b) => b.key !== "other")
    .map((b) => `${b.key === "gb6Single" ? "싱글" : b.key === "gb6Multi" ? "멀티" : "그래픽"} ${b.value.toLocaleString("ko-KR")}`)
    .join(" · ") || "실측 점수 등록됨";

// ── 칩·모델 검색 입력 (사양 복붙 파서 겸용) ──

function Finder({
  group,
  withModels,
  pasteParser,
  placeholder,
  seed,
  onChip,
  onParsed,
  onModel,
}: {
  group: MyClass;
  withModels: boolean;
  pasteParser: boolean;
  placeholder: string;
  seed?: { text: string; part: "cpu" | "gpu"; n: number };
  onChip: (c: ChipItem) => void;
  onParsed: (p: { cpu?: ChipItem; gpu?: ChipItem; ramGb?: number; cpuText?: string }) => void;
  onModel: (query: string) => void;
}) {
  const [text, setText] = useState("");
  const [part, setPart] = useState<"cpu" | "gpu">("cpu");
  const [chips, setChips] = useState<ChipItem[]>([]);
  const [models, setModels] = useState<Array<{ label: string; query: string; sub?: string }>>([]);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!seed) return;
    setText(seed.text);
    setPart(seed.part);
    ref.current?.focus();
  }, [seed]);

  useEffect(() => {
    const t = text.trim();
    if (t.length < 2) {
      setChips([]);
      setModels([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        if (pasteParser && looksLikeSystemInfo(text)) {
          const p = parseSystemInfo(text);
          const [cpuHits, gpuHits] = await Promise.all([
            p.cpu ? searchChips(p.cpu, "cpu", ctrl.signal) : Promise.resolve([]),
            p.gpu ? searchChips(p.gpu, "gpu", ctrl.signal) : Promise.resolve([]),
          ]);
          const cpu = p.cpu ? bestChipMatch(p.cpu, cpuHits, chipKey) : undefined;
          const gpu = p.gpu ? bestChipMatch(p.gpu, gpuHits, chipKey) : undefined;
          onParsed({ cpu, gpu, ramGb: p.ramGb, cpuText: p.cpu });
          setChips([]);
          setModels([]);
          return;
        }
        const [c, m] = await Promise.all([searchChips(t, part, ctrl.signal), withModels ? searchModels(t, group, ctrl.signal) : Promise.resolve([])]);
        setChips(rankChips(t, c, chipKey).slice(0, 8));
        setModels(m.slice(0, 5));
      } catch {
        // abort 무시
      } finally {
        setBusy(false);
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
    // onParsed 는 매 렌더 새로 만들어지므로 입력이 바뀔 때만 다시 실행한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, part, withModels, pasteParser, group]);

  return (
    <div>
      <div className="my-row" style={{ marginTop: 0 }}>
        <div className="chip-part-toggle" role="group" aria-label="검색할 부품">
          <button type="button" className={part === "cpu" ? "on" : ""} onClick={() => setPart("cpu")}>
            CPU
          </button>
          <button type="button" className={part === "gpu" ? "on" : ""} onClick={() => setPart("gpu")}>
            GPU
          </button>
        </div>
      </div>
      <textarea
        ref={ref}
        className="my-input"
        style={{ marginTop: 8 }}
        rows={pasteParser ? 2 : 1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      {busy ? <p className="meta">DB에서 찾는 중…</p> : null}
      {models.length > 0 ? (
        <>
          <p className="sub-h">리퍼 등록 모델</p>
          <div className="pill-row">
            {models.map((m) => (
              <button key={m.query} type="button" className="pill" onClick={() => onModel(m.query)}>
                {m.label}
                {m.sub ? <small>{m.sub}</small> : null}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {chips.length > 0 ? (
        <ul className="chip-results">
          {chips.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  onChip(c);
                  setText("");
                }}
              >
                <span className="cn">{c.name}</span>
                <span className="cs num">{scoreLine(c)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : !busy && text.trim().length >= 2 && !(pasteParser && looksLikeSystemInfo(text)) && models.length === 0 ? (
        <p className="meta">일치하는 칩이 없습니다. 영문 모델번호(예: i5-12400F, RTX 4060)로 입력해 보세요.</p>
      ) : null}
    </div>
  );
}

// ── 패널 본체 ──

export default function MyDevicePanel({ category, group, onCompare }: { category: Category; group: MyClass; onCompare: (cls: MyClass) => void }) {
  const [env, setEnv] = useState<ClientEnv | null>(null);
  const [cpu, setCpu] = useState<ChipItem | undefined>();
  const [gpu, setGpu] = useState<ChipItem | undefined>();
  const [ramGb, setRamGb] = useState<number | undefined>();
  const [autoGpu, setAutoGpu] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [hint, setHint] = useState<{ label: string; query: string } | null>(null);
  const [seed, setSeed] = useState<{ text: string; part: "cpu" | "gpu"; n: number } | undefined>();

  // 접속 환경 감지 (UA · 논리 코어 · WebGL 렌더러)
  useEffect(() => {
    const e = detectClient({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      hardwareConcurrency: navigator.hardwareConcurrency,
      renderer: readRenderer(),
    });
    setEnv(e);
  }, []);

  const mode: "windows" | "mac" | "linux" | "other" | "pc-remote" | "mobile" | null = !env
    ? null
    : group === "mobile"
      ? "mobile"
      : env.mobile
        ? "pc-remote"
        : env.os === "windows" || env.os === "mac" || env.os === "linux"
          ? env.os
          : "other";

  // 데스크톱 접속: WebGL GPU 자동 프리셋
  useEffect(() => {
    if (!env?.gpuName || (mode !== "windows" && mode !== "linux" && mode !== "other")) return;
    let alive = true;
    searchChips(env.gpuName, "gpu")
      .then((hits) => {
        const m = bestChipMatch(env.gpuName!, hits, chipKey);
        if (alive && m) {
          setGpu((cur) => cur ?? m);
          setAutoGpu(true);
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [env, mode]);

  // 안드로이드 모델코드 → 리퍼 카탈로그 매칭 힌트
  useEffect(() => {
    if (mode !== "mobile" || !env?.androidModel) return;
    let alive = true;
    searchModels(env.androidModel, "mobile")
      .then((m) => alive && m[0] && setHint({ label: m[0].label, query: m[0].query }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [env, mode]);

  const finishSpec = (spec: DeviceSpec | null, fail: string) => {
    if (!spec) {
      setNote(fail);
      return;
    }
    saveMyDevice(group, spec);
    onCompare(group);
  };

  const pickChipPreset = async (p: ChipPreset) => {
    setBusy(p.id);
    setNote(null);
    try {
      const items = await chipsByKeys(p.keys);
      const c = items.find((x) => x.part === "cpu");
      const g = items.find((x) => x.part === "gpu");
      finishSpec(buildMyDeviceSpec({ name: p.name, category: group === "pc" ? (category === "desktop" ? "desktop" : "laptop") : category, cpu: c, gpu: g }), "실측 점수를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  };

  const pickModel = async (query: string, id = query) => {
    setBusy(id);
    setNote(null);
    try {
      const spec = await fetchModelSpec(query);
      finishSpec(spec ? asMyDevice(spec, group) : null, "모델 사양을 불러오지 못했습니다.");
    } finally {
      setBusy(null);
    }
  };

  const pickPreset = (p: Preset) => (isModelPreset(p) ? pickModel(p.query, p.id) : pickChipPreset(p));

  const commitPicked = () => {
    const isMac = !!cpu && /^Apple M\d/i.test(cpu.name);
    finishSpec(
      buildMyDeviceSpec({
        name: myDeviceName(group, cpu, gpu, isMac),
        category: group === "pc" ? (gpu?.kind === "discrete" || category === "desktop" ? "desktop" : "laptop") : category,
        cpu,
        gpu,
        ramGb,
      }),
      "CPU 또는 GPU를 하나 이상 골라 주세요.",
    );
  };

  if (!env || !mode) return <section className="cmp-panel" aria-busy="true" />;

  const title = group === "pc" ? (mode === "pc-remote" ? "집에 있는 내 컴퓨터 기준 선택" : "내 컴퓨터와 비교") : "지금 쓰는 내 폰·태블릿 선택";
  const macChip = mode === "mac" ? env.appleChip ?? appleChipOf(env.gpuName) : undefined;
  const macDetected = macChip ? applePreset(macChip) : null;

  const picked =
    group === "pc" && mode !== "pc-remote" ? (
      <>
        {cpu || gpu || ramGb ? (
          <ul className="picked" aria-label="선택한 내 사양">
            {cpu ? (
              <li>
                <span className="pk">CPU</span>
                <span className="pn">{cpu.name}</span>
                <span className="ps num">{scoreLine(cpu)}</span>
              </li>
            ) : null}
            {gpu ? (
              <li>
                <span className="pk">GPU</span>
                <span className="pn">
                  {gpu.name}
                  {autoGpu ? <small className="meta"> · 자동 감지</small> : null}
                </span>
                <span className="ps num">{scoreLine(gpu)}</span>
              </li>
            ) : null}
            {ramGb ? (
              <li>
                <span className="pk">RAM</span>
                <span className="pn num">{ramGb}GB</span>
                <span className="ps" />
              </li>
            ) : null}
          </ul>
        ) : null}
        <div className="my-row my-go">
          <button type="button" className="btn-primary" disabled={!cpu && !gpu} onClick={commitPicked}>
            이 사양으로 비교
          </button>
          {cpu || gpu ? (
            <button
              type="button"
              className="txt-btn"
              onClick={() => {
                setCpu(undefined);
                setGpu(undefined);
                setRamGb(undefined);
                setAutoGpu(false);
              }}
            >
              다시 고르기
            </button>
          ) : null}
        </div>
      </>
    ) : null;

  const finder = (pasteParser: boolean, withModels: boolean, placeholder: string) => (
    <Finder
      group={group}
      withModels={withModels}
      pasteParser={pasteParser}
      placeholder={placeholder}
      seed={seed}
      onChip={(c) => {
        if (mode === "pc-remote" || mode === "mobile") {
          // 모바일에서 칩 하나를 고르면 그 칩 기준점으로 바로 비교
          finishSpec(buildMyDeviceSpec({ name: myDeviceName(group, c.part === "cpu" ? c : undefined, c.part === "gpu" ? c : undefined), category: group === "pc" ? "laptop" : category, [c.part]: c }), "실측 점수가 없는 칩입니다.");
          return;
        }
        if (c.part === "cpu") setCpu(c);
        else {
          setGpu(c);
          setAutoGpu(false);
        }
      }}
      onParsed={(p) => {
        if (p.cpu) setCpu(p.cpu);
        if (p.gpu) {
          setGpu(p.gpu);
          setAutoGpu(false);
        }
        if (p.ramGb) setRamGb(p.ramGb);
        setNote(p.cpu ? null : p.cpuText ? `'${p.cpuText}'와 일치하는 실측 칩을 찾지 못했습니다. CPU 검색으로 직접 골라 주세요.` : "붙여넣은 내용에서 프로세서 줄을 찾지 못했습니다.");
      }}
      onModel={(q) => pickModel(q)}
    />
  );

  return (
    <section className="cmp-panel fade-in" aria-label={title}>
      <h3>{title}</h3>

      {mode === "windows" ? (
        <>
          <p className="panel-note">
            {autoGpu && gpu ? `그래픽(${gpu.name})은 브라우저에서 자동으로 찾았습니다` : "브라우저가 그래픽 정보를 숨겨 자동 감지가 되지 않았습니다"}
            {env.logicalCores ? ` · 논리 코어 ${env.logicalCores}개` : ""}. 윈도우 사양 창의 [복사] 내용을 붙여넣거나 CPU·GPU를 검색하세요.
          </p>
          <div className="my-row" style={{ marginTop: 0, marginBottom: 10 }}>
            <a className="btn-ghost sm" href="ms-settings:about">
              윈도우 사양 창 열기 ↗
            </a>
            <span className="meta">설정 › 시스템 › 정보 › 장치 사양 [복사]</span>
          </div>
          {finder(true, false, "여기에 붙여넣기 또는 CPU·GPU 이름 검색 (예: i5-12400F)")}
          {picked}
        </>
      ) : null}

      {mode === "mac" ? (
        <>
          {macDetected ? (
            <div className="pill-row" style={{ marginBottom: 12 }}>
              <button type="button" className="pill hero" disabled={busy === macDetected.id} onClick={() => pickChipPreset(macDetected)}>
                감지된 내 Mac (Apple {macChip})으로 바로 비교
              </button>
            </div>
          ) : (
            <p className="panel-note"> 메뉴 › 이 Mac에 관하여에서 칩 이름을 확인한 뒤 골라 주세요.</p>
          )}
          <div className="pill-row">
            {MAC_PILLS.map((p) => (
              <button key={p.id} type="button" className="pill" disabled={busy === p.id} onClick={() => pickChipPreset(p)}>
                {p.label}
              </button>
            ))}
            <button type="button" className="pill" onClick={() => setSeed({ text: "Core i5-8", part: "cpu", n: Date.now() })}>
              구형 인텔 Mac(i5/i7)
            </button>
          </div>
          <p className="sub-h">직접 검색</p>
          {finder(true, false, "CPU·GPU 이름 검색 (예: i7-9750H, Radeon Pro 5500M)")}
          {picked}
        </>
      ) : null}

      {mode === "linux" || mode === "other" ? (
        <>
          <p className="panel-note">
            {autoGpu && gpu ? `그래픽(${gpu.name})은 브라우저에서 자동으로 찾았습니다. ` : ""}시스템 정보 화면의 사양을 붙여넣거나 CPU·GPU를 검색하세요.
          </p>
          {finder(true, false, "사양 붙여넣기 또는 CPU·GPU 이름 검색 (예: Ryzen 5 5600X)")}
          {picked}
        </>
      ) : null}

      {mode === "pc-remote" ? (
        <>
          <p className="panel-note">지금 손에 든 폰이 아니라 집에 있는 컴퓨터와 비교합니다. 가장 비슷한 기준점을 고르거나 모델·CPU를 검색하세요.</p>
          <div className="pill-row">
            {PC_BASELINES.map((p) => (
              <button key={p.id} type="button" className="pill" disabled={busy === p.id} onClick={() => pickChipPreset(p)}>
                {p.label}
                <small>{p.sub}</small>
              </button>
            ))}
          </div>
          <p className="sub-h">모델명 · CPU/GPU 직접 검색</p>
          {finder(false, true, "예: 맥북 에어 M2, i7-1165G7, RTX 3060")}
        </>
      ) : null}

      {mode === "mobile" ? (
        <>
          {hint ? (
            <div className="pill-row" style={{ marginBottom: 12 }}>
              <button type="button" className="pill hero" disabled={busy === hint.query} onClick={() => pickModel(hint.query)}>
                감지된 내 기기 ({hint.label})로 바로 비교
              </button>
            </div>
          ) : (
            <p className="panel-note">지금 쓰는 폰·태블릿의 세대를 고르세요.{env.androidModel ? ` (모델코드 ${env.androidModel})` : ""}</p>
          )}
          <div className="pill-row">
            {PHONE_PILLS.map((p) => (
              <button key={p.id} type="button" className="pill" disabled={busy === p.id} onClick={() => pickPreset(p)}>
                {p.label}
              </button>
            ))}
          </div>
          <p className="sub-h">모델명 · 칩 직접 검색</p>
          {finder(false, true, "예: 아이패드 에어 M1, 갤럭시 Z 플립5, Snapdragon 8 Gen 2")}
        </>
      ) : null}

      {note ? <p className="meta" role="status">{note}</p> : null}
    </section>
  );
}
