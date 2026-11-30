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

const LINUX_SPEC_CMD =
  "(lscpu | grep -iE 'Architecture|Model name|^CPU\\(s\\):'; free -h | grep -i '^Mem:'; nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>/dev/null | sed 's/^/GPU_SMI: /'; lspci | grep -iE 'vga|3d|display') | tee /dev/tty | (command -v pbcopy >/dev/null && pbcopy || true)";

const WINDOWS_SPEC_CMD =
  'powershell -NoProfile -Command "$c=(Get-CimInstance Win32_Processor).Name; $g=(Get-CimInstance Win32_VideoController | Where-Object {$_.Name -notmatch \'Basic|Microsoft\'}).Name -join \', \'; $r=[math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1GB); \\"Processor`t$c`nGPU_SMI: $g`nInstalled RAM`t$r.0 GB`nDevice specifications\\" | Set-Clipboard; Write-Host \'복사 완료 — 브라우저에 붙여넣기 하세요\'"';

const MACOS_SPEC_CMD = "system_profiler SPHardwareDataType | head -n 14 | pbcopy";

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
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const hints: MyDeviceHints = useMemo(
    () => ({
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
      setCopied(false);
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

  async function copySpecCommand() {
    const cmd =
      clientEnv.os === "windows"
        ? WINDOWS_SPEC_CMD
        : clientEnv.os === "macos"
        ? MACOS_SPEC_CMD
        : LINUX_SPEC_CMD;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Clipboard API unavailable
    }
  }

  function handleClearSaved() {
    clearSavedVerifiedDevice();
    onSavedDeviceChange(null);
    window.setTimeout(() => textareaRef.current?.focus(), 30);
  }

  const pasteShortcut = clientEnv.os === "macos" ? "Cmd+V" : "Ctrl+V";

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="내 컴퓨터 사양 찾기"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="my-device-modal"
    >
      <div className="clarity-modal">
        <div className="cm-head">
          <div>
            <h2 className="cm-title">내 컴퓨터 사양 붙여넣기로 찾기</h2>
            <p className="cm-sub">조립 PC나 정확한 모델명을 모를 때, 사양을 복사해 붙여넣으면 자동으로 찾아드립니다.</p>
          </div>
          <button type="button" className="cm-close-btn" onClick={onClose} aria-label="닫기">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {savedDevice && (
          <div className="cm-saved-card" data-testid="saved-verified-card">
            <div className="cm-saved-info">
              <span className="cm-saved-kicker">최근 저장한 내 기기</span>
              <strong className="cm-saved-name">{savedDevice.displayName}</strong>
              <span className="cm-saved-meta tabular">
                {[savedDevice.cpu, savedDevice.gpu, savedDevice.ramGB ? `${savedDevice.ramGB}GB RAM` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <div className="cm-saved-actions">
              <button
                type="button"
                className="btn-solid btn-sm"
                onClick={() => {
                  onApply(savedDevice.displayName, targetSlot);
                  onClose();
                }}
                data-testid="launch-saved-device-btn"
              >
                바로 입력하기
              </button>
              <button
                type="button"
                className="btn-soft btn-sm"
                onClick={handleClearSaved}
                data-testid="clear-saved-device-btn"
              >
                삭제
              </button>
            </div>
          </div>
        )}

        <div className="cm-steps">
          {/* Step 1 */}
          <div className="cm-step-box">
            <div className="cm-step-head">
              <span className="cm-step-num tabular">1</span>
              <h3 className="cm-step-title">사양 복사하기</h3>
            </div>

            {clientEnv.os === "windows" ? (
              <>
                <p className="cm-step-desc">
                  아래 버튼으로 Windows 정보 창을 열어 <strong>[복사]</strong>를 누르거나, 자동 복사 버튼을 이용하세요.
                </p>
                <div className="cm-step-actions">
                  <a href="ms-settings:about" className="btn-solid btn-sm">
                    Windows 내 PC 정보 열기
                  </a>
                  <button type="button" className="btn-soft btn-sm" onClick={copySpecCommand}>
                    {copied ? "복사 완료" : "사양 복사하기"}
                  </button>
                </div>
              </>
            ) : clientEnv.os === "macos" ? (
              <>
                <p className="cm-step-desc">
                  <strong>이 Mac에 관하여 &gt; 시스템 리포트</strong>에서 하드웨어 개요를 복사하거나 아래 버튼을 눌러 복사하세요.
                </p>
                <div className="cm-step-actions">
                  <button type="button" className="btn-solid btn-sm" onClick={copySpecCommand}>
                    {copied ? "복사 완료 — 실행 후 붙여넣기" : "사양 복사하기"}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="cm-step-desc">
                  컴퓨터 정보·다나와 견적표 텍스트를 복사하거나, 아래 버튼으로 내 컴퓨터 사양을 복사하세요.
                </p>
                <div className="cm-step-actions">
                  <button type="button" className="btn-solid btn-sm" onClick={copySpecCommand}>
                    {copied ? "복사 완료 — 붙여넣기 하세요" : "사양 복사하기"}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Step 2 */}
          <div className="cm-step-box">
            <div className="cm-step-head">
              <span className="cm-step-num tabular">2</span>
              <h3 className="cm-step-title">여기에 붙여넣기 ({pasteShortcut})</h3>
            </div>
            <textarea
              ref={textareaRef}
              className="cm-textarea"
              placeholder={`복사한 컴퓨터 정보나 부품 견적서를 여기에 ${pasteShortcut}로 붙여넣어 주세요.`}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={3}
              data-testid="real-spec-textarea"
            />

            {rawText.trim() && (
              <div className="cm-parse-result" data-testid="real-spec-parse-bar">
                <div className="cm-parse-info">
                  <strong className="cm-parse-name">{parsed.displayName || "인식된 기기가 없습니다"}</strong>
                  <span className="cm-parse-meta tabular">
                    {[
                      parsed.specs.cpu,
                      parsed.specs.gpu,
                      parsed.specs.ramGB ? `${parsed.specs.ramGB}GB RAM` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "CPU·그래픽카드 모델명이 포함된 텍스트를 붙여넣어 주세요"}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-solid btn-sm"
                  disabled={!parsed.displayName}
                  onClick={() => applyVerifiedParsed(parsed)}
                  data-testid="apply-parsed-spec-btn"
                >
                  이 사양으로 입력
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
