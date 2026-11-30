"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  clearSavedVerifiedDevice,
  saveVerifiedDevice,
  type DetectedClientEnv,
  type SavedVerifiedDevice,
} from "@/lib/clientDeviceDetect";
import { parseMyDevice, type MyDeviceHints, type ParsedMyDevice } from "@/lib/parseMyDevice";

interface MyDeviceModalProps {
  open: boolean;
  clientEnv: DetectedClientEnv;
  savedDevice: SavedVerifiedDevice | null;
  targetSlot?: "A" | "B";
  onClose: () => void;
  onApply: (deviceName: string, target: "A" | "B") => void;
  onSavedDeviceChange: (device: SavedVerifiedDevice | null) => void;
}

interface QuickPickItem {
  label: string;
  query: string;
}

// Pure reference showcase devices — NEVER polluted with browser WebGL strings or guessed CPUs
const PURE_REFERENCE_PRESETS: QuickPickItem[] = [
  { label: "MacBook Air M4", query: "Apple MacBook Air 13 (M4, 2025)" },
  { label: "Mac Studio M4 Max", query: "Apple Mac Studio (M4 Max)" },
  { label: "RTX 4070 Super vs RTX 5070", query: "RTX 4070 Super vs RTX 5070" },
  { label: "샤오신패드 프로 12.7 2025", query: "Lenovo Xiaoxin Pad Pro 12.7 2025" },
  { label: "Galaxy S25 Ultra", query: "Samsung Galaxy S25 Ultra" },
  { label: "Steam Deck OLED", query: "Valve Steam Deck OLED" },
];

const LINUX_REAL_SPEC_CMD =
  "(lscpu | grep -iE 'Architecture|Model name|^CPU\\(s\\):'; free -h | grep -i '^Mem:'; nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>/dev/null | sed 's/^/GPU_SMI: /'; lspci | grep -iE 'vga|3d|display') | tee /dev/tty | (wl-copy 2>/dev/null || xclip -selection clipboard 2>/dev/null || xsel -b 2>/dev/null || true)";

const WINDOWS_POWERSHELL_CMD =
  'powershell -NoProfile -Command "$c=(Get-CimInstance Win32_Processor).Name; $g=(Get-CimInstance Win32_VideoController | Where-Object {$_.Name -notmatch \'Basic|Microsoft\'}).Name -join \', \'; $r=[math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1GB); \\"Processor`t$c`nGPU_SMI: $g`nInstalled RAM`t$r.0 GB`nDevice specifications\\" | Set-Clipboard; Write-Host \'클립보드 복사 완료 — 브라우저에서 Ctrl+V\'"';

const MACOS_REAL_SPEC_CMD = "system_profiler SPHardwareDataType | head -n 14 | pbcopy";

function toSavedDevice(parsed: ParsedMyDevice): SavedVerifiedDevice {
  return {
    displayName: parsed.displayName,
    cpu: parsed.specs.cpu,
    gpu: parsed.specs.gpu,
    ramGB: parsed.specs.ramGB,
    os: parsed.os,
    savedAt: new Date().toISOString(),
  };
}

export function MyDeviceModal({
  open,
  clientEnv,
  savedDevice,
  targetSlot = "A",
  onClose,
  onApply,
  onSavedDeviceChange,
}: MyDeviceModalProps) {
  const [rawText, setRawText] = useState("");
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const hints: MyDeviceHints = useMemo(
    () => ({
      // Strictly null when masked/generic so parseMyDevice never merges fake GPUs
      webglRenderer: clientEnv.gpu,
      hardwareConcurrency: clientEnv.cores,
      deviceMemoryGB: clientEnv.memoryGb,
      uaModel: clientEnv.uaModel,
      uaPlatform: clientEnv.os,
    }),
    [clientEnv]
  );

  const parsed = useMemo(() => parseMyDevice(rawText, hints), [rawText, hints]);

  function applyVerifiedParsed(result: ParsedMyDevice) {
    if (!result.displayName) return;
    const verified = toSavedDevice(result);
    saveVerifiedDevice(verified);
    onSavedDeviceChange(verified);
    onApply(verified.displayName, targetSlot);
    onClose();
  }

  useEffect(() => {
    if (!open) {
      setRawText("");
      setCopiedCmd(null);
      return;
    }

    const handleGlobalPaste = (e: ClipboardEvent) => {
      const clip = e.clipboardData?.getData("text");
      if (!clip || !clip.trim()) return;
      const result = parseMyDevice(clip, hints);
      if (result.displayName && result.confidence !== "low") {
        e.preventDefault();
        const verified = toSavedDevice(result);
        saveVerifiedDevice(verified);
        onSavedDeviceChange(verified);
        onApply(verified.displayName, targetSlot);
        onClose();
        return;
      }
      setRawText(clip);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("paste", handleGlobalPaste);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("paste", handleGlobalPaste);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, hints, onApply, onClose, onSavedDeviceChange, targetSlot]);

  if (!open) return null;

  async function copyCommand(cmd: string, tag: string) {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(tag);
      window.setTimeout(() => setCopiedCmd(null), 2200);
    } catch {
      // Clipboard API denied
    }
  }

  function handleClearSaved() {
    clearSavedVerifiedDevice();
    onSavedDeviceChange(null);
    window.setTimeout(() => textareaRef.current?.focus(), 30);
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="내 기기 실측 불러오기"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="my-device-modal"
    >
      <div className="raycast-modal">
        {/* Top Command Header with Honest Privacy/Hardware Status Badge */}
        <div className="rm-head">
          <div className="rm-head-left">
            <span className="rm-badge telemetry-num" data-testid="modal-status-badge">
              {clientEnv.statusBadge}
            </span>
            <h2 className="rm-title">100% 정확한 내 사양 불러오기 (추측 0%)</h2>
          </div>
          <button type="button" className="rm-close-btn" onClick={onClose} aria-label="닫기">
            <kbd className="kbd-cap">ESC</kbd>
          </button>
        </div>

        {/* Tier 0: Saved Verified Real Device (from localStorage delta:verified-my-device:v1) */}
        {savedDevice && (
          <div className="rm-section rm-section-saved" data-testid="saved-verified-card">
            <div className="rm-live-head">
              <span className="rm-live-pill">저장된 내 실측 사양</span>
              <span className="rm-live-tag telemetry-num">
                {[savedDevice.os.toUpperCase(), savedDevice.ramGB ? `${savedDevice.ramGB}GB RAM` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <div className="rm-live-body">
              <div className="rm-live-info">
                <div className="rm-live-title">{savedDevice.displayName}</div>
                <div className="rm-live-sub telemetry-num">
                  {[savedDevice.cpu, savedDevice.gpu].filter(Boolean).join(" · ") || "실측 저장 완료"}
                </div>
              </div>
              <div className="rm-live-actions">
                <button
                  type="button"
                  className="pill-cta pill-cta-sm"
                  onClick={() => {
                    onApply(savedDevice.displayName, targetSlot);
                    onClose();
                  }}
                  data-testid="launch-saved-device-btn"
                >
                  저장된 사양 바로 띄우기 →
                </button>
                <button
                  type="button"
                  className="rm-util-pill"
                  onClick={handleClearSaved}
                  data-testid="clear-saved-device-btn"
                >
                  다시 측정 / 삭제
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tier 1 (Top Priority): 3-Second 100% Real OS Spec Paste */}
        <div className="rm-section rm-section-realpaste" data-testid="real-spec-paste-section">
          <div className="rm-step-card">
            {clientEnv.os === "linux" && (
              <>
                <div className="rm-step-row">
                  <button
                    type="button"
                    className="pill-cta rm-step-cta"
                    onClick={() => copyCommand(LINUX_REAL_SPEC_CMD, "linux")}
                    data-testid="copy-linux-spec-cmd"
                  >
                    {copiedCmd === "linux"
                      ? "복사 완료 — 터미널에 붙여넣고 Enter 후 Ctrl+V"
                      : "1단계 · 터미널 실측 명령어 복사 (자동 클립보드 저장)"}
                  </button>
                </div>
                <p className="rm-step-guide">
                  <code>lscpu</code> · <code>free -h</code> · <code>nvidia-smi</code> · <code>lspci</code>로 실제
                  CPU·GPU·RAM을 추출해 클립보드(<code>wl-copy</code>/<code>xclip</code>/<code>xsel</code>)에 자동
                  복사합니다. 터미널에서 Enter 후 이 창에서 <strong>Ctrl+V</strong>만 누르세요.
                </p>
              </>
            )}

            {clientEnv.os === "windows" && (
              <>
                <div className="rm-step-row">
                  <a href="ms-settings:about" className="pill-cta rm-step-cta">
                    1단계 · Windows 내 PC 정보 열기
                  </a>
                  <button
                    type="button"
                    className="rm-util-pill"
                    onClick={() => copyCommand(WINDOWS_POWERSHELL_CMD, "win")}
                  >
                    {copiedCmd === "win" ? "명령어 복사됨" : "PowerShell 실측 명령어 복사"}
                  </button>
                </div>
                <p className="rm-step-guide">
                  설정 &gt; 정보에서 <strong>[복사]</strong> 클릭 후 이 창에서 <strong>Ctrl+V</strong>하세요.
                  {clientEnv.gpuMasked
                    ? " Firefox 등 보안 브라우저에서는 GPU가 숨겨지므로 PowerShell 명령어 또는 작업 관리자 GPU 이름을 함께 붙여넣으면 100% 정확합니다."
                    : " CPU·RAM과 실측 GPU를 자동 결합합니다."}
                </p>
              </>
            )}

            {clientEnv.os === "macos" && (
              <>
                <div className="rm-step-row">
                  <button
                    type="button"
                    className="pill-cta rm-step-cta"
                    onClick={() => copyCommand(MACOS_REAL_SPEC_CMD, "mac")}
                  >
                    {copiedCmd === "mac"
                      ? "복사 완료 — 터미널에 붙여넣고 Enter 후 Cmd+V"
                      : "1단계 · 시스템 정보 복사 명령어 (pbcopy)"}
                  </button>
                </div>
                <p className="rm-step-guide">
                  터미널에 붙여넣고 Enter 치거나 <strong>이 Mac에 관하여 &gt; 시스템 리포트</strong> 하드웨어 개요를
                  복사한 뒤 <strong>Cmd+V</strong>하면 즉시 3D 좌표계에 착륙합니다.
                </p>
              </>
            )}

            {clientEnv.os !== "linux" && clientEnv.os !== "windows" && clientEnv.os !== "macos" && (
              <>
                <div className="rm-step-row">
                  <button
                    type="button"
                    className="pill-cta rm-step-cta"
                    onClick={() => copyCommand(LINUX_REAL_SPEC_CMD, "generic")}
                  >
                    {copiedCmd === "generic" ? "실측 명령어 복사됨" : "1단계 · 사양 추출 명령어 복사"}
                  </button>
                </div>
                <p className="rm-step-guide">
                  기기 모델명이나 Windows/macOS/Linux 시스템 정보·다나와 견적을 아래에 <strong>Ctrl+V</strong>하면
                  추측 없이 실측 사양을 파싱합니다.
                </p>
              </>
            )}
          </div>

          <textarea
            ref={textareaRef}
            className="rm-textarea"
            placeholder="2단계 · 복사한 시스템 정보(lscpu/nvidia-smi · Windows 설정>정보 · macOS 시스템 리포트 · 다나와 견적)를 여기에 Ctrl+V 하세요..."
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={3}
            data-testid="real-spec-textarea"
          />

          {rawText.trim() && (
            <div className="rm-parse-bar" data-testid="real-spec-parse-bar">
              <div className="rm-parse-info">
                <span className="rm-parse-name">{parsed.displayName || "인식된 기기명 없음"}</span>
                <span className="rm-parse-meta telemetry-num">
                  {[
                    parsed.specs.cpu,
                    parsed.specs.gpu,
                    parsed.specs.ramGB ? `${parsed.specs.ramGB}GB RAM` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </div>
              <button
                type="button"
                className="pill-cta pill-cta-sm"
                disabled={!parsed.displayName}
                onClick={() => applyVerifiedParsed(parsed)}
                data-testid="apply-parsed-spec-btn"
              >
                실측 사양 저장 후 띄우기
              </button>
            </div>
          )}

          {/* Optional Auxiliary Chip: ONLY when unmasked concrete GPU or exact Android UA-CH model exists */}
          {clientEnv.liveCard && (
            <div className="rm-aux-chip" data-testid="webgl-verified-aux-chip">
              <div className="rm-aux-text">
                <span className="rm-aux-title">{clientEnv.liveCard.title}</span>
                <span className="rm-aux-sub">{clientEnv.liveCard.subtitle}</span>
              </div>
              <button
                type="button"
                className="rm-util-pill"
                onClick={() => {
                  onApply(clientEnv.liveCard!.query, targetSlot);
                  onClose();
                }}
                data-testid="webgl-verified-aux-btn"
              >
                {clientEnv.liveCard.kind === "android_uach" ? "바로 띄우기 →" : "단품 보기 →"}
              </button>
            </div>
          )}
        </div>

        {/* Tier 2 (Bottom): Pure Reference Presets (Zero WebGL contamination, Zero guessed CPUs) */}
        <div className="rm-section rm-section-presets" data-testid="reference-presets-section">
          <div className="rm-section-label">대표 기기 빠른 체험</div>
          <div className="rm-pill-grid">
            {PURE_REFERENCE_PRESETS.map((item) => (
              <button
                key={item.label}
                type="button"
                className="rm-pick-pill"
                onClick={() => {
                  onApply(item.query, targetSlot);
                  onClose();
                }}
              >
                <span>{item.label}</span>
                <span className="rm-pick-arrow">→</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
