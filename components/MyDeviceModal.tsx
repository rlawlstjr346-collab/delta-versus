"use client";

import { useEffect, useMemo, useState } from "react";
import type { DetectedClientEnv } from "@/lib/clientDeviceDetect";
import { parseMyDevice, type MyDeviceHints } from "@/lib/parseMyDevice";

interface MyDeviceModalProps {
  open: boolean;
  clientEnv: DetectedClientEnv;
  targetSlot?: "A" | "B";
  onClose: () => void;
  onApply: (deviceName: string, target: "A" | "B") => void;
}

interface QuickPickItem {
  label: string;
  query: string;
}

function buildQuickPicks(env: DetectedClientEnv): QuickPickItem[] {
  if (env.os === "macos") {
    return [
      { label: "MacBook Air M1", query: "Apple MacBook Air 13 (M1, 2020)" },
      { label: "MacBook Air M2", query: "Apple MacBook Air 13 (M2, 2022)" },
      { label: "MacBook Air M3", query: "Apple MacBook Air 13 (M3, 2024)" },
      { label: "MacBook Air M4", query: "Apple MacBook Air 13 (M4, 2025)" },
      { label: "MacBook Pro 14", query: "Apple MacBook Pro 14 (M4 Pro, 2024)" },
      { label: "Mac Studio", query: "Apple Mac Studio (M4 Max)" },
    ];
  }
  if (env.os === "ios") {
    return [
      { label: "iPhone 16 Pro", query: "Apple iPhone 16 Pro" },
      { label: "iPhone 15 Pro", query: "Apple iPhone 15 Pro" },
      { label: "iPhone 13 Pro", query: "Apple iPhone 13 Pro" },
      { label: "iPad Pro 11 M4", query: "Apple iPad Pro 11 (M4, 2024)" },
      { label: "iPad Air M2", query: "Apple iPad Air 11 (M2, 2024)" },
      { label: "MacBook Air M4", query: "Apple MacBook Air 13 (M4, 2025)" },
    ];
  }
  if (env.os === "android") {
    return [
      { label: "Galaxy S25 Ultra", query: "Samsung Galaxy S25 Ultra" },
      { label: "Galaxy S24 Ultra", query: "Samsung Galaxy S24 Ultra" },
      { label: "Galaxy Tab S10 Ultra", query: "Samsung Galaxy Tab S10 Ultra" },
      { label: "샤오신패드 2025", query: "Lenovo Xiaoxin Pad Pro 12.7 2025" },
      { label: "리전 Y700 3세대", query: "Lenovo Legion Y700 3rd Gen (2025)" },
      { label: "Galaxy Tab S9", query: "Samsung Galaxy Tab S9" },
    ];
  }
  // Windows / Linux / Unknown
  if (env.gpu) {
    return [
      { label: `Ryzen 5 7500F + ${env.gpu}`, query: `AMD Ryzen 5 7500F + ${env.gpu}` },
      { label: `Ryzen 7 7800X3D + ${env.gpu}`, query: `AMD Ryzen 7 7800X3D + ${env.gpu}` },
      { label: `Core i5-13600K + ${env.gpu}`, query: `Intel Core i5-13600K + ${env.gpu}` },
      { label: "7500F + RTX 4070 Ti", query: "AMD Ryzen 5 7500F + NVIDIA GeForce RTX 4070 Ti 조립 PC" },
      { label: "MacBook Air M4", query: "Apple MacBook Air 13 (M4, 2025)" },
      { label: "Mac Studio M4 Max", query: "Apple Mac Studio (M4 Max)" },
    ];
  }
  return [
    { label: "7500F + RTX 4070 Ti", query: "AMD Ryzen 5 7500F + NVIDIA GeForce RTX 4070 Ti 조립 PC" },
    { label: "MacBook Air M1", query: "Apple MacBook Air 13 (M1, 2020)" },
    { label: "MacBook Air M4", query: "Apple MacBook Air 13 (M4, 2025)" },
    { label: "MacBook Pro 14 M4 Pro", query: "Apple MacBook Pro 14 (M4 Pro, 2024)" },
    { label: "Mac Studio M4 Max", query: "Apple Mac Studio (M4 Max)" },
    { label: "Steam Deck OLED", query: "Valve Steam Deck OLED" },
  ];
}

function getSpecCopyCommand(os: DetectedClientEnv["os"]): { label: string; cmd: string } {
  if (os === "macos") {
    return {
      label: "macOS 사양 명령어 복사",
      cmd: "system_profiler SPHardwareDataType | head -n 14",
    };
  }
  if (os === "linux") {
    return {
      label: "Linux 사양 명령어 복사",
      cmd: 'lscpu | grep -E "Model name|CPU\\(s\\)" ; free -h | head -n 2 ; lspci | grep -i vga',
    };
  }
  return {
    label: "사양 복사 명령어 복사",
    cmd: "wmic cpu get name && wmic path win32_VideoController get name",
  };
}

export function MyDeviceModal({
  open,
  clientEnv,
  targetSlot = "A",
  onClose,
  onApply,
}: MyDeviceModalProps) {
  const [rawText, setRawText] = useState("");
  const [copied, setCopied] = useState(false);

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
  const quickPicks = useMemo(() => buildQuickPicks(clientEnv), [clientEnv]);
  const copySpec = useMemo(() => getSpecCopyCommand(clientEnv.os), [clientEnv.os]);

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
        onApply(result.displayName, targetSlot);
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
  }, [open, hints, onApply, onClose, targetSlot]);

  if (!open) return null;

  async function handleCopyCommand() {
    try {
      await navigator.clipboard.writeText(copySpec.cmd);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="내 기기 바로 띄우기"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="my-device-modal"
    >
      <div className="raycast-modal">
        {/* Top Command Header */}
        <div className="rm-head">
          <div className="rm-head-left">
            <span className="rm-badge telemetry-num">
              {clientEnv.os.toUpperCase()}
              {clientEnv.gpu ? ` · ${clientEnv.gpu}` : ""}
              {clientEnv.cores ? ` · ${clientEnv.cores}T` : ""}
            </span>
            <h2 className="rm-title">지금 쓰는 내 기기 바로 띄우기</h2>
          </div>
          <button type="button" className="rm-close-btn" onClick={onClose} aria-label="닫기">
            <kbd className="kbd-cap">ESC</kbd>
          </button>
        </div>

        {/* Tier 0: Live Detected Hardware 1st-Priority Synthesis Card */}
        {clientEnv.liveCard && (
          <div className="rm-section rm-section-live" data-testid="live-detected-card">
            <div className="rm-live-head">
              <span className="rm-live-pill">감지된 내 사양으로 바로 시작</span>
              <div className="rm-live-tags telemetry-num">
                {clientEnv.liveCard.tags.slice(0, 3).map((tag) => (
                  <span key={tag} className="rm-live-tag">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
            <div className="rm-live-body">
              <div className="rm-live-info">
                <div className="rm-live-title">{clientEnv.liveCard.title}</div>
                <div className="rm-live-sub">{clientEnv.liveCard.subtitle}</div>
              </div>
              <div className="rm-live-actions">
                <button
                  type="button"
                  className="pill-cta pill-cta-sm"
                  onClick={() => {
                    onApply(clientEnv.liveCard!.query, targetSlot);
                    onClose();
                  }}
                  data-testid="live-detected-launch"
                >
                  바로 시작 →
                </button>
                {clientEnv.liveCard.secondaryAction && (
                  <button
                    type="button"
                    className="rm-util-pill"
                    onClick={() => {
                      onApply(clientEnv.liveCard!.secondaryAction!.query, targetSlot);
                      onClose();
                    }}
                    data-testid="live-detected-secondary"
                  >
                    {clientEnv.liveCard.secondaryAction.label}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Tier 1: 0.5-Second 1-Click Launch Pills */}
        <div className="rm-section">
          <div className="rm-section-label">대표 기기 0.5초 원클릭 등판</div>
          <div className="rm-pill-grid">
            {quickPicks.map((item) => (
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

        {/* Tier 2: Precision OS Paste Dropzone */}
        <div className="rm-section rm-section-paste">
          <div className="rm-paste-head">
            <span className="rm-section-label">100% 정밀 실측 복붙 (Ctrl+V 즉시 착륙)</span>
            <div className="rm-paste-tools">
              {clientEnv.os === "windows" && (
                <a href="ms-settings:about" className="rm-util-pill">
                  Windows 정보 열기
                </a>
              )}
              <button type="button" className="rm-util-pill" onClick={handleCopyCommand}>
                {copied ? "명령어 복사됨" : copySpec.label}
              </button>
            </div>
          </div>

          <textarea
            className="rm-textarea"
            placeholder="Windows 설정>정보 · macOS 시스템 리포트 · lscpu/lspci · 다나와 견적을 여기에 Ctrl+V 하면 자동으로 창이 닫히며 3D 좌표계에 착륙합니다..."
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            rows={3}
          />

          {rawText.trim() && (
            <div className="rm-parse-bar">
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
                onClick={() => {
                  onApply(parsed.displayName, targetSlot);
                  onClose();
                }}
              >
                3D 좌표계에 띄우기
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
