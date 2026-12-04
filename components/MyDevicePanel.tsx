"use client";

import { useEffect, useRef, useState } from "react";
import {
  LINUX_SPEC_COMMAND,
  MAC_ABOUT_URL,
  MAC_PILLS,
  PC_BASELINES,
  PHONE_PILLS,
  WINDOWS_ABOUT_URL,
  applePreset,
  asMyDevice,
  bestChipMatch,
  buildMyDeviceSpec,
  detectClient,
  isModelPreset,
  myDeviceName,
  parseSystemInfo,
  rankChips,
  saveMyDevice,
  type ChipItem,
  type ChipPreset,
  type ClientEnv,
  type DesktopOs,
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

async function matchChip(q: string | undefined, part: "cpu" | "gpu"): Promise<ChipItem | undefined> {
  if (!q) return undefined;
  return bestChipMatch(q, await searchChips(q, part), chipKey);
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

const OS_LABEL: Record<DesktopOs, string> = { windows: "Windows", mac: "macOS", linux: "Linux" };

function Arrow() {
  return (
    <svg className="arr" viewBox="0 0 12 12" aria-hidden>
      <path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ── 칩·모델 직접 검색 ──

function Finder({
  group,
  withModels,
  placeholder,
  seed,
  onChip,
  onModel,
}: {
  group: MyClass;
  withModels: boolean;
  placeholder: string;
  seed?: { text: string; n: number };
  onChip: (c: ChipItem) => void;
  onModel?: (query: string) => void;
}) {
  const [text, setText] = useState("");
  const [part, setPart] = useState<"cpu" | "gpu">("cpu");
  const [chips, setChips] = useState<ChipItem[]>([]);
  const [models, setModels] = useState<Array<{ label: string; query: string; sub?: string }>>([]);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!seed) return;
    setText(seed.text);
    setPart("cpu");
    ref.current?.focus({ preventScroll: true });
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
        const [c, m] = await Promise.all([searchChips(t, part, ctrl.signal), withModels ? searchModels(t, group, ctrl.signal) : Promise.resolve([])]);
        setChips(rankChips(t, c, chipKey).slice(0, 8));
        setModels(m.slice(0, 4));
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
  }, [text, part, withModels, group]);

  return (
    <div className="finder">
      <div className="finder-bar">
        <div className="os-seg sm" role="group" aria-label="검색할 부품">
          <button type="button" className={part === "cpu" ? "on" : ""} onClick={() => setPart("cpu")}>
            CPU
          </button>
          <button type="button" className={part === "gpu" ? "on" : ""} onClick={() => setPart("gpu")}>
            GPU
          </button>
        </div>
        <input ref={ref} className="glass-input" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      </div>
      {busy ? <p className="meta">DB에서 찾는 중…</p> : null}
      {models.length > 0 && onModel ? (
        <div className="pill-row" style={{ marginTop: 10 }}>
          {models.map((m) => (
            <button key={m.query} type="button" className="pill sm" onClick={() => onModel(m.query)}>
              {m.label}
            </button>
          ))}
        </div>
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
      ) : !busy && text.trim().length >= 2 && models.length === 0 ? (
        <p className="meta">일치하는 칩이 없습니다. 영문 모델번호(예: i5-12400F, RTX 4060)로 입력해 보세요.</p>
      ) : null}
    </div>
  );
}

// ── ① 사양 열기 / 명령어 복사 ──

function OpenStep({ os, autoGpu }: { os: DesktopOs; autoGpu?: ChipItem }) {
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(LINUX_SPEC_COMMAND);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
    window.setTimeout(() => setCopied(null), 2200);
  };
  return (
    <div className="step">
      <span className="no">1</span>
      <div>
        {os === "windows" ? (
          <>
            <h4>윈도우 사양 창 열기</h4>
            <p>열린 창에서 장치 사양 옆 [복사] 클릭</p>
            <a className="glass-btn" href={WINDOWS_ABOUT_URL}>
              윈도우 설정(정보) 바로 열기 ↗
            </a>
          </>
        ) : os === "mac" ? (
          <>
            <h4>이 Mac의 정보 열기</h4>
            <p>열린 창에서 &lsquo;칩(또는 프로세서) · 메모리&rsquo; 줄을 드래그 복사(⌘C)</p>
            <a className="glass-btn" href={MAC_ABOUT_URL}>
              이 Mac의 정보 바로 열기 ↗
            </a>
          </>
        ) : (
          <>
            <h4>터미널에서 사양 복사</h4>
            <p>터미널에 붙여넣고 실행하면 사양이 화면에 나오면서 클립보드에도 복사됩니다.</p>
            <code className="cmd">{LINUX_SPEC_COMMAND}</code>
            <button type="button" className="glass-btn" onClick={copy}>
              {copied === "ok" ? "복사했습니다" : copied === "fail" ? "복사 실패 · 위 명령어를 직접 선택해 주세요" : "터미널 명령어 복사"}
            </button>
          </>
        )}
        {autoGpu ? <p className="auto-note">이 브라우저에서 그래픽 {autoGpu.name}을(를) 감지했습니다. 붙여넣은 사양에 그래픽이 없으면 함께 씁니다.</p> : null}
      </div>
    </div>
  );
}

// ── ② 붙여넣기 → 즉시 매칭 ──

function PasteStep({ os, busy, onText }: { os: DesktopOs; busy: boolean; onText: (text: string) => void }) {
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const key = os === "mac" ? "⌘V" : "Ctrl+V";

  const readClipboard = async () => {
    setMsg(null);
    try {
      const t = await navigator.clipboard.readText();
      if (!t.trim()) {
        setMsg("클립보드가 비어 있습니다. 1단계에서 사양을 먼저 복사해 주세요.");
        return;
      }
      setText(t);
      onText(t);
    } catch {
      ref.current?.focus();
      setMsg(`브라우저가 클립보드 읽기를 막았습니다. 아래 칸을 누르고 ${key}로 붙여넣어 주세요.`);
    }
  };

  return (
    <div className="step">
      <span className="no">2</span>
      <div>
        <h4>붙여넣으면 바로 비교</h4>
        <p>복사한 사양에서 CPU·그래픽·메모리를 찾아 실측 점수로 즉시 비교합니다.</p>
        <button type="button" className="glass-btn" disabled={busy} onClick={readClipboard}>
          {os === "linux" ? "복사된 사양 바로 붙여넣기" : "복사한 사양 붙여넣기"}
        </button>
        <textarea
          ref={ref}
          className="my-input glass-area"
          rows={2}
          value={text}
          placeholder={`또는 여기에 ${key}`}
          aria-label="복사한 사양 붙여넣기"
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (t.trim()) {
              e.preventDefault();
              setText(t);
              onText(t);
            }
          }}
        />
        {text.trim() ? (
          <button type="button" className="txt-btn" style={{ marginTop: 6 }} disabled={busy} onClick={() => onText(text)}>
            입력한 내용으로 매칭
          </button>
        ) : null}
        {msg ? (
          <p className="meta" role="status" style={{ margin: "6px 0 0" }}>
            {msg}
          </p>
        ) : null}
      </div>
    </div>
  );
}

// ── 패널 본체 ──

type Tab = DesktopOs | "base";

export default function MyDevicePanel({ category, group, onCompare }: { category: Category; group: MyClass; onCompare: (cls: MyClass) => void }) {
  const [env, setEnv] = useState<ClientEnv | null>(null);
  const [tab, setTab] = useState<Tab>("windows");
  const [autoGpu, setAutoGpu] = useState<ChipItem | undefined>();
  const [cpu, setCpu] = useState<ChipItem | undefined>();
  const [gpu, setGpu] = useState<ChipItem | undefined>();
  const [ramGb, setRamGb] = useState<number | undefined>();
  const [searchOpen, setSearchOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [hint, setHint] = useState<{ label: string; query: string } | null>(null);
  const [seed, setSeed] = useState<{ text: string; n: number } | undefined>();

  // 접속 환경 감지 (UA · 논리 코어 · WebGL 렌더러) → 기본 탭
  useEffect(() => {
    const e = detectClient({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      hardwareConcurrency: navigator.hardwareConcurrency,
      renderer: readRenderer(),
    });
    setEnv(e);
    setTab(e.mobile ? "base" : e.os === "mac" || e.os === "linux" ? e.os : "windows");
  }, []);

  // 데스크톱 접속: WebGL GPU 를 D1 칩으로 미리 매칭 (Apple Silicon 은 칩 단위로 매칭하므로 제외)
  useEffect(() => {
    if (!env?.gpuName || env.mobile || env.appleChip) return;
    let alive = true;
    matchChip(env.gpuName, "gpu")
      .then((m) => alive && m && setAutoGpu(m))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [env]);

  // 안드로이드 모델코드 → 리퍼 카탈로그 매칭 힌트
  useEffect(() => {
    if (group !== "mobile" || !env?.androidModel) return;
    let alive = true;
    searchModels(env.androidModel, "mobile")
      .then((m) => alive && m[0] && setHint({ label: m[0].label, query: m[0].query }))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [env, group]);

  const pcCategory = (g?: ChipItem): Category => (group !== "pc" ? category : g?.kind === "discrete" || category === "desktop" ? "desktop" : "laptop");

  const finish = (spec: DeviceSpec | null, fail: string) => {
    if (!spec) {
      setNote(fail);
      return;
    }
    saveMyDevice(group, spec);
    onCompare(group);
  };

  const pickChipPreset = async (p: ChipPreset, ram?: number) => {
    setBusy(p.id);
    setNote(null);
    try {
      const items = await chipsByKeys(p.keys);
      const g = items.find((x) => x.part === "gpu");
      finish(buildMyDeviceSpec({ name: p.name, category: pcCategory(g), cpu: items.find((x) => x.part === "cpu"), gpu: g, ramGb: ram }), "실측 점수를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  };

  const pickModel = async (query: string, id = query) => {
    setBusy(id);
    setNote(null);
    try {
      const spec = await fetchModelSpec(query);
      finish(spec ? asMyDevice(spec, group) : null, "모델 사양을 불러오지 못했습니다.");
    } finally {
      setBusy(null);
    }
  };

  const pickPreset = (p: Preset) => (isModelPreset(p) ? pickModel(p.query, p.id) : pickChipPreset(p));

  /** 붙여넣은 사양 → D1 실측 칩 매칭 → 즉시 비교 (CPU 모델을 확정 못 하면 직접 검색으로 이어준다) */
  const ingest = async (text: string, os: DesktopOs) => {
    setBusy("paste");
    setNote(null);
    try {
      const p = parseSystemInfo(text);
      if (p.appleChip) {
        const pre = applePreset(p.appleChip, p.cpuCores);
        if (pre) return await pickChipPreset(pre, p.ramGb);
        setNote(`Apple ${p.appleChip} 칩의 실측 점수가 아직 DB에 없습니다.`);
        return;
      }
      const [c, g] = await Promise.all([matchChip(p.cpu, "cpu"), matchChip(p.gpu, "gpu")]);
      // 붙여넣은 사양에 그래픽이 없으면, 그 OS 에서 접속 중일 때만 WebGL 감지 그래픽을 합친다
      const gpuFinal = g ?? (env?.os === os ? autoGpu : undefined);
      if (c) {
        finish(buildMyDeviceSpec({ name: myDeviceName("pc", c, gpuFinal), category: pcCategory(gpuFinal), cpu: c, gpu: gpuFinal, ramGb: p.ramGb }), "실측 점수가 없는 칩입니다.");
        return;
      }
      if (gpuFinal) setGpu(gpuFinal);
      if (p.ramGb) setRamGb(p.ramGb);
      setSearchOpen(true);
      if (p.cpuHint || p.cpu) setSeed({ text: p.cpuHint ?? p.cpu!, n: Date.now() });
      setNote(
        p.cpuHint
          ? `'${p.cpuHint}'처럼 모델번호가 없어 정확한 칩을 고를 수 없습니다. 아래 검색에서 CPU 모델을 골라 주세요.`
          : p.cpu
            ? `'${p.cpu}'와 일치하는 실측 칩을 찾지 못했습니다. 아래 검색에서 골라 주세요.`
            : "붙여넣은 내용에서 프로세서를 찾지 못했습니다. 1단계의 사양 전체를 복사해 주세요.",
      );
    } finally {
      setBusy(null);
    }
  };

  const commitPicked = () =>
    finish(
      buildMyDeviceSpec({ name: myDeviceName(group, cpu, gpu, !!cpu && /^Apple M\d/i.test(cpu.name)), category: pcCategory(gpu), cpu, gpu, ramGb }),
      "CPU 또는 GPU를 하나 이상 골라 주세요.",
    );

  if (!env) return <div className="pop-body" aria-busy="true" />;

  // ── 폰·태블릿 매물: 지금 쓰는 내 기기 선택 ──
  if (group === "mobile") {
    return (
      <div className="pop-body">
        <h3 className="pop-h">지금 쓰는 내 폰·태블릿 선택</h3>
        {hint ? (
          <button type="button" className="pill hero" disabled={busy === hint.query} onClick={() => pickModel(hint.query)}>
            감지된 내 기기 ({hint.label})로 바로 비교
          </button>
        ) : (
          <p className="pop-cap">세대를 고르면 바로 비교합니다.{env.androidModel ? ` (모델코드 ${env.androidModel})` : ""}</p>
        )}
        <div className="pill-row" style={{ marginTop: 10 }}>
          {PHONE_PILLS.map((p) => (
            <button key={p.id} type="button" className="pill sm" disabled={busy === p.id} onClick={() => pickPreset(p)}>
              {p.label}
            </button>
          ))}
        </div>
        <p className="pop-cap" style={{ marginTop: 14 }}>
          모델명 · 칩 직접 검색
        </p>
        <Finder
          group="mobile"
          withModels
          placeholder="예: 아이패드 에어 M1, 갤럭시 Z 플립5"
          onModel={(q) => pickModel(q)}
          onChip={(c) => finish(buildMyDeviceSpec({ name: myDeviceName("mobile", c.part === "cpu" ? c : undefined, c.part === "gpu" ? c : undefined), category, [c.part]: c }), "실측 점수가 없는 칩입니다.")}
        />
        {note ? <p className="meta" role="status">{note}</p> : null}
      </div>
    );
  }

  // ── 노트북·데스크톱 매물: 내 컴퓨터 ──
  const desktopTab = tab !== "base" ? tab : null;
  const macDetected = env.appleChip ? applePreset(env.appleChip) : null;
  const tabs: Array<{ id: Tab; label: string }> = [
    ...(env.mobile ? [{ id: "base" as Tab, label: "기준점" }] : []),
    ...(["windows", "mac", "linux"] as DesktopOs[]).map((id) => ({ id: id as Tab, label: OS_LABEL[id] })),
  ];

  return (
    <div className="pop-body">
      <div className="pop-top">
        <h3 className="pop-h">{tab === "base" ? "집에 있는 내 컴퓨터 기준 선택" : "내 컴퓨터와 비교"}</h3>
        <div className="os-seg" role="tablist" aria-label="운영체제">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? "on" : ""}
              onClick={() => {
                setTab(t.id);
                setNote(null);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "base" ? (
        <>
          <p className="pop-cap">손에 든 폰이 아니라 집에 있는 컴퓨터와 비교합니다. 가장 비슷한 기준점을 고르세요.</p>
          <div className="tile-grid">
            {PC_BASELINES.map((p) => (
              <button key={p.id} type="button" className="tile" disabled={busy === p.id} onClick={() => pickChipPreset(p)}>
                <span className="tt">
                  <span className="tn">{p.label}</span>
                  <small>{p.sub}</small>
                </span>
                <Arrow />
              </button>
            ))}
          </div>
          <p className="pop-cap" style={{ marginTop: 14 }}>
            모델명 · CPU/GPU 직접 검색
          </p>
          <Finder
            group="pc"
            withModels
            placeholder="예: 맥북 에어 M2, i7-1165G7, RTX 3060"
            onModel={(q) => pickModel(q)}
            onChip={(c) =>
              finish(
                buildMyDeviceSpec({ name: myDeviceName("pc", c.part === "cpu" ? c : undefined, c.part === "gpu" ? c : undefined), category: pcCategory(c.part === "gpu" ? c : undefined), [c.part]: c }),
                "실측 점수가 없는 칩입니다.",
              )
            }
          />
        </>
      ) : null}

      {desktopTab ? (
        <>
          <OpenStep os={desktopTab} autoGpu={env.os === desktopTab ? autoGpu : undefined} />
          <PasteStep key={desktopTab} os={desktopTab} busy={busy === "paste"} onText={(t) => ingest(t, desktopTab)} />
          {busy === "paste" ? <p className="meta">사양을 실측 DB와 맞추는 중…</p> : null}
          {desktopTab === "mac" ? (
            <div className="quick-row">
              {macDetected ? (
                <button type="button" className="pill sm hero" disabled={busy === macDetected.id} onClick={() => pickChipPreset(macDetected)}>
                  감지된 내 Mac (Apple {env.appleChip})으로 바로 비교
                </button>
              ) : null}
              <span className="quick-lbl">빠른 선택</span>
              {MAC_PILLS.map((p) => (
                <button key={p.id} type="button" className="pill sm" disabled={busy === p.id} onClick={() => pickChipPreset(p)}>
                  {p.label}
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}

      {note ? (
        <p className="meta" role="status" style={{ marginTop: 10 }}>
          {note}
        </p>
      ) : null}

      {desktopTab ? (
        <div className="fold">
          <button type="button" className="fold-btn" aria-expanded={searchOpen} onClick={() => setSearchOpen((x) => !x)}>
            칩 이름으로 직접 검색
            <svg className="chev" viewBox="0 0 10 10" aria-hidden>
              <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {searchOpen ? (
            <div className="fold-body">
              <Finder group="pc" withModels={false} seed={seed} placeholder="CPU·GPU 이름 (예: i5-12400F, RTX 4060)" onChip={(c) => (c.part === "cpu" ? setCpu(c) : setGpu(c))} />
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
                      <span className="pn">{gpu.name}</span>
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
              <div className="my-row">
                <button type="button" className="glass-btn" disabled={!cpu && !gpu} onClick={commitPicked}>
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
                    }}
                  >
                    다시 고르기
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
