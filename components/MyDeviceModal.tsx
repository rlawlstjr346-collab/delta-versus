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

type OsGuideTab = "windows" | "macos" | "linux";

const WINDOWS_SPEC_CMD =
  'powershell -NoProfile -Command "$c=(Get-CimInstance Win32_Processor).Name; $g=(Get-CimInstance Win32_VideoController | Where-Object {$_.Name -notmatch \'Basic|Microsoft\'}).Name -join \', \'; $r=[math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1GB); \\"Processor`t$c`nGPU_SMI: $g`nInstalled RAM`t$r.0 GB`nDevice specifications\\" | Set-Clipboard; Write-Host \'복사 완료 — 브라우저에 붙여넣기 하세요\'"';

const MACOS_SPEC_CMD = "system_profiler SPHardwareDataType | head -n 14 | pbcopy";

const LINUX_SPEC_CMD =
  "(lscpu | grep -iE 'Architecture|Model name|^CPU\\(s\\):'; free -h | grep -i '^Mem:'; nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>/dev/null | sed 's/^/GPU_SMI: /'; lspci | grep -iE 'vga|3d|display')";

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

function initialOsTab(os: DetectedClientEnv["os"]): OsGuideTab {
  if (os === "macos") return "macos";
  if (os === "linux") return "linux";
  return "windows";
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
  const [osTab, setOsTab] = useState<OsGuideTab>(() => initialOsTab(clientEnv.os));
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      setOsTab(initialOsTab(clientEnv.os));
    }
  }, [open, clientEnv.os]);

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
      osTab === "windows"
        ? WINDOWS_SPEC_CMD
        : osTab === "macos"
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

  const pasteShortcut = osTab === "macos" ? "Cmd+V" : "Ctrl+V";

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="내 기기 스펙 검증"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="my-device-modal"
    >
      <div className="mdm-sheet">
        <div className="mdm-head">
          <div>
            <h2 className="mdm-title">내 기기 스펙 검증</h2>
            <p className="mdm-sub">
              내 PC·노트북의 CPU·GPU·RAM 정보를 붙여넣으면 정확한 모델과 스펙으로 자동 저장됩니다.
            </p>
          </div>
          <button type="button" className="mdm-close-btn" onClick={onClose} aria-label="닫기">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {savedDevice && (
          <div className="mdm-saved-row" data-testid="saved-verified-card">
            <div className="mdm-saved-info">
              <span className="mdm-kicker">저장된 내 기기</span>
              <strong className="mdm-saved-name">{savedDevice.displayName}</strong>
              <span className="mdm-saved-meta tabular">
                {[savedDevice.cpu, savedDevice.gpu, savedDevice.ramGB ? `${savedDevice.ramGB}GB RAM` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <div className="mdm-saved-actions">
              <button
                type="button"
                className="btn-ink btn-sm"
                onClick={() => {
                  onApply(savedDevice.displayName, targetSlot);
                  onClose();
                }}
                data-testid="launch-saved-device-btn"
              >
                기준 기기로 적용
              </button>
              <button
                type="button"
                className="btn-outline btn-sm"
                onClick={handleClearSaved}
                data-testid="clear-saved-device-btn"
              >
                삭제
              </button>
            </div>
          </div>
        )}

        {/* Step 1: OS Guide Tabs */}
        <div className="mdm-section">
          <div className="mdm-step-head">
            <span className="mdm-step-label">1. 운영체제별 사양 복사</span>
            <div className="mdm-os-tabs" role="tablist" aria-label="운영체제 선택">
              {(
                [
                  { id: "windows", label: "Windows" },
                  { id: "macos", label: "macOS" },
                  { id: "linux", label: "Linux" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={osTab === tab.id}
                  className={`mdm-os-tab ${osTab === tab.id ? "is-active" : ""}`}
                  onClick={() => {
                    setOsTab(tab.id);
                    setCopied(false);
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {osTab === "windows" && (
            <div className="mdm-guide-body">
              <p className="mdm-guide-desc">
                <strong>설정 &gt; 시스템 &gt; 정보</strong>에서 장치 사양 <strong>[복사]</strong>를 누르거나, 아래 버튼으로 자동 복사 명령을 실행하세요.
              </p>
              <div className="mdm-actions">
                <a href="ms-settings:about" className="btn-ink btn-sm">
                  Windows 정보 창 열기
                </a>
                <button type="button" className="btn-outline btn-sm" onClick={copySpecCommand}>
                  {copied ? "복사 완료" : "PowerShell 명령 복사"}
                </button>
              </div>
            </div>
          )}

          {osTab === "macos" && (
            <div className="mdm-guide-body">
              <p className="mdm-guide-desc">
                <strong>이 Mac에 관하여 &gt; 시스템 리포트</strong>의 하드웨어 개요를 복사하거나, 아래 명령을 터미널에 실행해 클립보드에 담으세요.
              </p>
              <div className="mdm-actions">
                <button type="button" className="btn-ink btn-sm" onClick={copySpecCommand}>
                  {copied ? "복사 완료 — 실행 후 붙여넣기" : "시스템 정보 명령 복사"}
                </button>
              </div>
            </div>
          )}

          {osTab === "linux" && (
            <div className="mdm-guide-body">
              <p className="mdm-guide-desc">
                아래 버튼으로 CPU·RAM·GPU 조회 명령(<code>lscpu</code> · <code>free</code> · <code>nvidia-smi</code>)을 복사해 실행한 뒤 출력 결과를 붙여넣으세요.
              </p>
              <div className="mdm-actions">
                <button type="button" className="btn-ink btn-sm" onClick={copySpecCommand}>
                  {copied ? "명령 복사 완료" : "사양 조회 명령 복사"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Step 2: Paste & Instant Parse */}
        <div className="mdm-section">
          <div className="mdm-step-head">
            <span className="mdm-step-label">2. 사양 텍스트 붙여넣기 ({pasteShortcut})</span>
          </div>
          <textarea
            ref={textareaRef}
            className="mdm-textarea"
            placeholder={`복사한 PC 정보, 시스템 리포트, 또는 부품 견적서를 여기에 ${pasteShortcut}로 붙여넣으세요.`}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={4}
            data-testid="real-spec-textarea"
          />

          {rawText.trim() && (
            <div className="mdm-parse-bar" data-testid="real-spec-parse-bar">
              <div className="mdm-parse-info">
                <strong className="mdm-parse-name">{parsed.displayName || "인식된 기기가 없습니다"}</strong>
                <span className="mdm-parse-meta tabular">
                  {[
                    parsed.specs.cpu,
                    parsed.specs.gpu,
                    parsed.specs.ramGB ? `${parsed.specs.ramGB}GB RAM` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "CPU·GPU·RAM 모델명이 포함된 텍스트를 붙여넣어 주세요."}
                </span>
              </div>
              <button
                type="button"
                className="btn-ink btn-sm"
                disabled={!parsed.displayName}
                onClick={() => applyVerifiedParsed(parsed)}
                data-testid="apply-parsed-spec-btn"
              >
                저장 후 적용
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
