"use client";

import { useEffect, useMemo, useState } from "react";
import { cleanWebglRenderer, parseMyDevice, type MyDeviceHints } from "@/lib/parseMyDevice";

interface MyDeviceModalProps {
  open: boolean;
  onClose: () => void;
  onApply: (deviceName: string, target: "A" | "B") => void;
}

interface NavigatorUAData {
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<{ model?: string; platform?: string }>;
}

function detectWebglRenderer(): string | null {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (!gl || !("getExtension" in gl)) return null;
    const ext = (gl as WebGLRenderingContext).getExtension("WEBGL_debug_renderer_info");
    if (!ext) return null;
    const raw = (gl as WebGLRenderingContext).getParameter(ext.UNMASKED_RENDERER_WEBGL);
    return typeof raw === "string" ? raw : null;
  } catch {
    return null;
  }
}

export function MyDeviceModal({ open, onClose, onApply }: MyDeviceModalProps) {
  const [rawText, setRawText] = useState("");
  const [hints, setHints] = useState<MyDeviceHints>({});
  const [autoMsg, setAutoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleGlobalPaste = (e: ClipboardEvent) => {
      // Only intercept if user isn't typing directly inside textarea
      const active = document.activeElement;
      if (active && active.tagName === "TEXTAREA") return;
      const clip = e.clipboardData?.getData("text");
      if (clip && clip.trim()) {
        setRawText(clip);
      }
    };

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("paste", handleGlobalPaste);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("paste", handleGlobalPaste);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [open, onClose]);

  const parsed = useMemo(() => parseMyDevice(rawText, hints), [rawText, hints]);

  async function handleBrowserDetect() {
    const nextHints: MyDeviceHints = {
      webglRenderer: detectWebglRenderer(),
      hardwareConcurrency: typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : null,
      deviceMemoryGB:
        "deviceMemory" in navigator && typeof (navigator as Navigator & { deviceMemory?: number }).deviceMemory === "number"
          ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
          : null,
    };

    const uaData = (navigator as Navigator & { userAgentData?: NavigatorUAData }).userAgentData;
    if (uaData?.getHighEntropyValues) {
      try {
        const hi = await uaData.getHighEntropyValues(["model", "platform"]);
        if (hi.model) nextHints.uaModel = hi.model;
        if (hi.platform) nextHints.uaPlatform = hi.platform;
      } catch {
        // Ignore denied UA-CH
      }
    }

    setHints(nextHints);
    const cleanedGpu = cleanWebglRenderer(nextHints.webglRenderer);
    setAutoMsg(
      [
        nextHints.uaModel ? `모델: ${nextHints.uaModel}` : null,
        cleanedGpu ? `GPU: ${cleanedGpu}` : "GPU: 가상/미감지(OS 사양 복붙 권장)",
        nextHints.hardwareConcurrency ? `논리코어: ${nextHints.hardwareConcurrency}` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    );
  }

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="내 기기 스펙 자동인식 및 복붙">
      <div className="modal-card">
        <div className="section-head" style={{ marginBottom: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.1rem" }}>내 기기 스펙 1초 입력기</h2>
            <p className="device-sub" style={{ marginTop: 2 }}>
              OS 사양 텍스트를 아무 곳에나 Ctrl+V로 붙여넣거나 브라우저 GPU/UA-CH를 자동 감지하세요.
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            닫기
          </button>
        </div>

        <div className="toolbar-actions" style={{ marginBottom: 10 }}>
          <button type="button" className="btn btn-sm btn-primary" onClick={handleBrowserDetect}>
            브라우저 GPU / 모델 자동 감지
          </button>
          <a
            href="ms-settings:about"
            className="btn btn-sm"
            title="Windows 설정 → 시스템 → 정보 바로 열기"
          >
            Windows 정보 열기
          </a>
        </div>

        {autoMsg && (
          <div className="status-banner" style={{ marginBottom: 10, padding: "8px 10px", fontSize: "0.82rem" }}>
            감지 결과: {autoMsg}
          </div>
        )}

        <div style={{ fontSize: "0.78rem", color: "var(--ink-muted)", marginBottom: 6 }}>
          지원 형식: Windows 설정&gt;정보(한/영) · macOS 시스템 리포트(한/영) · Linux <code>lscpu / free -h / lspci</code> · 다나와 PC 견적 · 중고 장터 설명글
        </div>

        <textarea
          className="textarea-box"
          placeholder="여기에 OS 시스템 정보나 PC 견적, 중고글을 붙여넣으세요..."
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />

        <div className="verdict-box" style={{ marginTop: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <strong style={{ fontSize: "0.88rem" }}>파싱 미리보기</strong>
            <span className="badge badge-fact">
              OS: {parsed.os} · 신뢰도: {parsed.confidence}
            </span>
          </div>
          <div style={{ marginTop: 6, fontSize: "0.94rem", fontWeight: 700 }}>
            {parsed.displayName || "인식된 기기명 없음"}
          </div>
          <div style={{ marginTop: 6, fontSize: "0.82rem", color: "var(--ink-secondary)", display: "flex", flexWrap: "wrap", gap: 10 }}>
            {parsed.specs.cpu && <span>CPU: {parsed.specs.cpu}</span>}
            {parsed.specs.gpu && <span>GPU: {parsed.specs.gpu}</span>}
            {parsed.specs.ramGB && <span className="tabular">RAM: {parsed.specs.ramGB}GB</span>}
            {parsed.specs.storage && <span>저장: {parsed.specs.storage}</span>}
            {parsed.specs.model && <span>모델코드: {parsed.specs.model}</span>}
            {parsed.specs.batteryHealth && <span className="tabular">배터리 효율: {parsed.specs.batteryHealth}%</span>}
          </div>
        </div>

        <div className="toolbar-actions" style={{ justifyContent: "flex-end", marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!parsed.displayName}
            onClick={() => {
              onApply(parsed.displayName, "B");
              onClose();
            }}
          >
            비교 기기(B)에 입력
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={!parsed.displayName}
            onClick={() => {
              onApply(parsed.displayName, "A");
              onClose();
            }}
          >
            내 기기(A)로 분석
          </button>
        </div>
      </div>
    </div>
  );
}
