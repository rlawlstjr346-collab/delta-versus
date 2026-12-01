export const OS_SPEC_COMMANDS = {
  windows:
    'powershell -NoProfile -Command "$c=(Get-CimInstance Win32_Processor).Name; $g=(Get-CimInstance Win32_VideoController | Where-Object {$_.Name -notmatch \'Basic|Microsoft\'}).Name -join \', \'; $r=[math]::Round((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory/1GB); \\"Processor`t$c`nGPU_SMI: $g`nInstalled RAM`t$r.0 GB`nDevice specifications\\" | Set-Clipboard; Write-Host \'복사 완료 — 브라우저에 붙여넣기 하세요\'"',
  macos: "system_profiler SPHardwareDataType | head -n 14 | pbcopy",
  linux:
    "(LC_ALL=C lscpu | grep -iE 'Architecture|Model name|^CPU\\(s\\):|Thread\\(s\\) per core|Core\\(s\\) per socket'; LC_ALL=C free -h | grep -i '^Mem:'; nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>/dev/null | sed 's/^/GPU_SMI: /'; LC_ALL=C lspci | grep -iE 'vga|3d|display') | (wl-copy 2>/dev/null || xclip -selection clipboard 2>/dev/null || xsel --clipboard --input 2>/dev/null || cat)",
} as const;

export interface MyDeviceHints {
  webglRenderer?: string | null;
  uaModel?: string | null;
  uaPlatform?: string | null;
  deviceMemoryGB?: number | null;
  hardwareConcurrency?: number | null;
}

export interface ParsedDeviceSpecs {
  cpu: string | null;
  cpuCores: number | null;
  gpu: string | null;
  ramGB: number | null;
  storage: string | null;
  model: string | null;
  osVersion: string | null;
  batteryHealth: number | null;
}

export interface ParsedMyDevice {
  os: "windows" | "macos" | "linux" | "android" | "ios" | "text" | "unknown";
  displayName: string;
  specs: ParsedDeviceSpecs;
  sources: Array<"text" | "webgl" | "ua-ch">;
  confidence: "high" | "medium" | "low";
}

const MASKED_OR_GENERIC_GPU_PATTERNS: RegExp[] = [
  /,\s*or similar\b/i, // Firefox/Zen SanitizeRenderer privacy buckets (e.g. "NVIDIA GeForce GTX 980, or similar")
  /(?:^|:\s*)Apple GPU(?=$|[,)])/i, // Safari / iOS masked generic GPU (direct or inside ANGLE Metal wrapper)
  /SwiftShader|llvmpipe|softpipe|Lavapipe|Software\s*Rasterizer|Software\s*Renderer|Microsoft\s*Basic\s*Render|Subzero|Parallels|VMware|VirtualBox|Virtio/i,
  /^(?:NVIDIA|AMD|ATI|Intel|Mesa)\b[^0-9]*$/i, // Vendor-only generic string with no model number
];

/**
 * Returns true if the WebGL renderer string is browser-masked (Firefox ", or similar",
 * Safari "Apple GPU"), a virtual/software renderer, or a generic vendor string with no model number.
 * Zero-guesswork rule: masked/generic strings MUST NEVER be treated as a real GPU.
 */
export function isMaskedOrGenericGpu(raw?: string | null): boolean {
  if (!raw) return true;
  const text = raw.trim();
  if (!text) return true;
  return MASKED_OR_GENERIC_GPU_PATTERNS.some((re) => re.test(text));
}

const STANDARD_RAM_GB = [4, 6, 8, 12, 16, 18, 24, 32, 36, 48, 64, 96, 128, 192, 256, 384, 512];

const ANDROID_MODEL_MAP: Record<string, string> = {
  // Galaxy S25 series
  "SM-S938": "Galaxy S25 Ultra",
  "SM-S936": "Galaxy S25+",
  "SM-S931": "Galaxy S25",
  // Galaxy S24 series
  "SM-S928": "Galaxy S24 Ultra",
  "SM-S926": "Galaxy S24+",
  "SM-S921": "Galaxy S24",
  // Galaxy S23 series
  "SM-S918": "Galaxy S23 Ultra",
  "SM-S916": "Galaxy S23+",
  "SM-S911": "Galaxy S23",
  // Galaxy S22 series
  "SM-S908": "Galaxy S22 Ultra",
  "SM-S906": "Galaxy S22+",
  "SM-S901": "Galaxy S22",
  // Galaxy Z Fold / Flip
  "SM-F956": "Galaxy Z Fold6",
  "SM-F741": "Galaxy Z Flip6",
  "SM-F946": "Galaxy Z Fold5",
  "SM-F731": "Galaxy Z Flip5",
  // Galaxy Tab
  "SM-X920": "Galaxy Tab S10 Ultra",
  "SM-X820": "Galaxy Tab S10+",
  "SM-X910": "Galaxy Tab S9 Ultra",
  "SM-X810": "Galaxy Tab S9+",
  "SM-X710": "Galaxy Tab S9",
  // Lenovo Xiaoxin / Legion Tab
  "TB375FC": "Lenovo Xiaoxin Pad Pro 12.7 2025",
  "TB371FC": "Lenovo Xiaoxin Pad Pro 12.7 2023",
  "TB320FC": "Lenovo Legion Y700 2023",
  "TB321FU": "Lenovo Legion Y700 2025",
};

function lookupAndroidModel(modelCode: string): string {
  const upper = modelCode.trim().toUpperCase();
  if (ANDROID_MODEL_MAP[upper]) return ANDROID_MODEL_MAP[upper];
  // Samsung suffix (N/B/U/W/0) strip: SM-S938N -> SM-S938
  const prefix7 = upper.slice(0, 7);
  if (ANDROID_MODEL_MAP[prefix7]) return ANDROID_MODEL_MAP[prefix7];
  if (/^PIXEL\s+\d/i.test(modelCode)) return modelCode.trim();
  return modelCode.trim();
}

function normalizeRamGB(rawGB: number): number {
  if (!Number.isFinite(rawGB) || rawGB <= 0) return 0;
  const rounded = Math.round(rawGB);
  if (STANDARD_RAM_GB.includes(rounded)) return rounded;
  // Linux `free -h` reports usable GiB slightly below installed GB (e.g. 30Gi -> 32GB, 15.2Gi -> 16GB)
  for (const std of STANDARD_RAM_GB) {
    if (rawGB <= std && rawGB >= std * 0.85) return std;
  }
  return rounded;
}

function cleanCpuName(raw: string): string {
  let s = raw
    .replace(/\(R\)|\(TM\)|®|™/gi, "")
    .replace(/^\d+(?:st|nd|rd|th)\s+Gen\s+/i, "")
    .replace(/\b\d+-Core\s+Processor\b/gi, "")
    .replace(/\bProcessor\b/gi, "")
    .replace(/\bw\/\s*Radeon[\s\S]*$/i, "")
    .replace(/\bwith\s+Radeon[\s\S]*$/i, "")
    .replace(/\bCPU\s*@\s*[\d.]+\s*[GM]Hz\b/gi, "")
    .replace(/@?\s*[\d.]+\s*[GM]Hz\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  // Normalize Korean Ryzen/Intel mentions if present
  s = s.replace(/라이젠\s*(\d)/g, "Ryzen $1").replace(/인텔\s*코어/g, "Intel Core");
  return s;
}

export function cleanWebglRenderer(raw?: string | null): string | null {
  if (!raw) return null;
  const text = raw.trim();
  if (!text || isMaskedOrGenericGpu(text)) return null;

  // ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Max, Unspecified Version)
  const metalMatch = text.match(/ANGLE\s+Metal\s+Renderer:\s*([^,)]+)/i);
  if (metalMatch) {
    const metalName = metalMatch[1].trim();
    return isMaskedOrGenericGpu(metalName) ? null : metalName;
  }

  // ANGLE (Vendor, DeviceName (0x...) Direct3D11 ..., D3D11)
  const angleMatch = text.match(/^ANGLE\s*\(([^,]+),\s*(.+)\)$/i);
  let inner = angleMatch ? angleMatch[2] : text;

  // Strip trailing backend info after comma (e.g., ", D3D11" or ", OpenGL 4.6")
  inner = inner.replace(/,\s*(?:D3D\d+|Direct3D\d*|OpenGL.*|Vulkan.*|Metal.*|Unspecified Version)$/i, "");
  // Strip shader/backend tokens and PCI IDs
  inner = inner
    .replace(/\(\s*0x[0-9a-f]+\s*\)/gi, "")
    .replace(/\bDirect3D\d+[\s\S]*$/i, "")
    .replace(/\bD3D\d+[\s\S]*$/i, "")
    .replace(/\bOpenGL[\s\S]*$/i, "")
    .replace(/\bVulkan[\s\S]*$/i, "")
    .replace(/\bvs_\d+_\d+[\s\S]*$/i, "")
    .replace(/\/PCIe\/SSE2$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!inner || isMaskedOrGenericGpu(inner)) return null;
  return inner;
}

/**
 * Parses `nvidia-smi --query-gpu=name,memory.total --format=csv,noheader` output
 * (with or without optional `GPU_SMI:` prefix) as the highest-priority real NVIDIA GPU source.
 */
function parseNvidiaSmiGpu(text: string): string | null {
  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Explicit prefix from our Linux one-liner: "GPU_SMI: NVIDIA GeForce RTX 4070 Ti, 12282 MiB"
    const prefixed = line.match(/^GPU_SMI:\s*([^,\r\n]+)/i);
    if (prefixed) {
      const name = prefixed[1].trim();
      if (name && !isMaskedOrGenericGpu(name)) {
        return /^NVIDIA\b/i.test(name) ? name : `NVIDIA ${name}`;
      }
    }

    // Raw nvidia-smi CSV line: "NVIDIA GeForce RTX 4070 Ti, 12282 MiB"
    const csvMatch = line.match(
      /^((?:NVIDIA\s+)?(?:GeForce|RTX|GTX|Quadro|Tesla|Titan|A\d{2,4}|L\d{2}|H\d{3})[^,\r\n]*),\s*\d+(?:\.\d+)?\s*(?:MiB|MB|GiB|GB)\b/i
    );
    if (csvMatch) {
      const name = csvMatch[1].trim();
      if (name && !isMaskedOrGenericGpu(name)) {
        return /^NVIDIA\b/i.test(name) ? name : `NVIDIA ${name}`;
      }
    }
  }
  return null;
}

function parseLspciGpu(text: string): string | null {
  const lines = text.split(/\r?\n/).filter((l) => /VGA compatible controller|3D controller|Display controller/i.test(l));
  if (lines.length === 0) return null;

  const parsed: { name: string; discrete: boolean }[] = [];
  for (const line of lines) {
    const isNvidia = /NVIDIA/i.test(line);
    const isAmd = /AMD|ATI/i.test(line);
    const isIntel = /Intel/i.test(line);
    const bracketMatches = [...line.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]);
    // Skip vendor-only brackets like [AMD/ATI]
    const modelBracket = bracketMatches.find((b) => !/^(AMD\/ATI|NVIDIA|Intel)$/i.test(b));

    let name = modelBracket ? modelBracket.trim() : line.replace(/^.*?controller:\s*/i, "").replace(/\(rev\s+[0-9a-f]+\)/i, "").trim();
    if (isNvidia && !/^NVIDIA\b/i.test(name)) name = `NVIDIA ${name}`;
    if (isAmd && !/^AMD\b/i.test(name) && /Radeon/i.test(name)) name = `AMD ${name}`;

    const isDiscrete =
      (isNvidia && /GeForce|RTX|GTX|Quadro|Tesla|Titan/i.test(name)) ||
      (isAmd && /RX\s*\d{3,4}|Radeon\s*Pro|W\d{4}/i.test(name)) ||
      (isIntel && /Arc\s+[AB]\d{3}/i.test(name));

    parsed.push({ name: name.replace(/\s+/g, " ").trim(), discrete: isDiscrete });
  }

  const best = parsed.find((p) => p.discrete) ?? parsed[0];
  return best?.name ?? null;
}

function parseDanawaOrPcText(text: string): {
  cpu: string | null;
  gpu: string | null;
  ramGB: number | null;
  storage: string | null;
} {
  let cpu: string | null = null;
  let gpu: string | null = null;
  let ramGB: number | null = null;
  let storage: string | null = null;

  // CPU: AMD 라이젠5-5세대 7500F / AMD Ryzen 5 7500F / Intel Core i5-13400F / 인텔 코어i7-14세대 14700K
  const ryzenKo = text.match(/(?:AMD\s*)?라이젠\s*(\d)(?:-\d+세대)?\s*(\d{4}[A-Z0-9]*)/i);
  const ryzenEn = text.match(/(?:AMD\s*)?Ryzen\s*(\d)\s*(\d{4}[A-Z0-9]*)/i);
  const intelKo = text.match(/(?:인텔\s*)?코어\s*(i[3579]|울트라\s*[579])(?:-\d+세대)?\s*[-]?\s*(\d{4,5}[A-Z]*)/i);
  const intelEn = text.match(/(?:Intel\s*)?Core\s*(i[3579]|Ultra\s*[579])[-\s]*(\d{4,5}[A-Z]*)/i);

  if (ryzenKo) cpu = `AMD Ryzen ${ryzenKo[1]} ${ryzenKo[2].toUpperCase()}`;
  else if (ryzenEn) cpu = `AMD Ryzen ${ryzenEn[1]} ${ryzenEn[2].toUpperCase()}`;
  else if (intelKo) {
    const tier = intelKo[1].replace(/울트라\s*/i, "Ultra ");
    cpu = /^i/i.test(tier) ? `Intel Core ${tier}-${intelKo[2].toUpperCase()}` : `Intel Core ${tier} ${intelKo[2].toUpperCase()}`;
  } else if (intelEn) {
    const tier = intelEn[1];
    cpu = /^i/i.test(tier) ? `Intel Core ${tier}-${intelEn[2].toUpperCase()}` : `Intel Core ${tier} ${intelEn[2].toUpperCase()}`;
  }

  // GPU: 지포스 RTX 4070 Ti / RTX 4070 Ti SUPER / 라데온 RX 7800 XT
  const rtx = text.match(/(?:NVIDIA\s*)?(?:GeForce\s*|지포스\s*)?(RTX|GTX)\s*(\d{4})(?:\s*(Ti\s*SUPER|Ti|SUPER))?/i);
  const rx = text.match(/(?:AMD\s*)?(?:Radeon\s*|라데온\s*)?RX\s*(\d{4})(?:\s*(XTX|XT|GRE))?/i);
  if (rtx) {
    const suffix = rtx[3]
      ? " " +
        rtx[3]
          .replace(/\s+/g, " ")
          .split(" ")
          .map((w) => (/^ti$/i.test(w) ? "Ti" : w.toUpperCase()))
          .join(" ")
      : "";
    gpu = `NVIDIA GeForce ${rtx[1].toUpperCase()} ${rtx[2]}${suffix}`;
  } else if (rx) {
    const suffix = rx[2] ? ` ${rx[2].toUpperCase()}` : "";
    gpu = `AMD Radeon RX ${rx[1]}${suffix}`;
  }

  // RAM: DDR5-5600 (16GB) x2 or 32GB RAM
  const ddrMulti = text.match(/DDR[45][^\n/]*?\(?\s*(\d+)\s*GB\s*\)?\s*[xX×*]\s*(\d+)/i);
  const ddrSingle = text.match(/DDR[45][^\n/]*?\(?\s*(\d+)\s*GB\s*\)?/i);
  const ramDirect = text.match(/(?:RAM|램|메모리)\s*[:：]?\s*(\d+)\s*(?:GB|기가)/i);
  if (ddrMulti) ramGB = Number(ddrMulti[1]) * Number(ddrMulti[2]);
  else if (ddrSingle) ramGB = Number(ddrSingle[1]);
  else if (ramDirect) ramGB = Number(ramDirect[1]);

  // Storage: P41 1TB / NVMe 2TB / SSD 512GB / 256기가
  const storageTb = text.match(/\b(\d+(?:\.\d+)?)\s*(?:TB|테라)\b/i);
  const storageGb = text.match(/(?:SSD|NVMe|P41|P31|990|980|SN850X?)[^\n/]*?\b(256|512|1000|2000)\s*GB\b/i);
  if (storageTb) {
    storage = `${storageTb[1]}TB`;
  } else if (storageGb) {
    storage = `${storageGb[1]}GB`;
  }

  return { cpu, gpu, ramGB, storage };
}

function compactGpuForCombo(gpu: string): string {
  return gpu
    .replace(/^NVIDIA\s+GeForce\s+/i, "")
    .replace(/^AMD\s+Radeon\s+/i, "Radeon ")
    .replace(/^Intel\s+Arc\s+/i, "Arc ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildPcDisplayName(cpu: string | null, gpu: string | null, ramGB?: number | null): string {
  const ramSuffix = ramGB && Number.isFinite(ramGB) && ramGB > 0 ? ` (${Math.round(ramGB)}GB)` : "";
  if (cpu && gpu) {
    return `${cpu} + ${compactGpuForCombo(gpu)}${ramSuffix}`;
  }
  if (gpu) {
    // Pure official GPU name — NEVER append artificial " PC"
    return gpu;
  }
  if (cpu) {
    return `${cpu}${ramSuffix}`;
  }
  return "내 PC";
}

function parseExplicitWindowsGpu(text: string): string | null {
  const smi = parseNvidiaSmiGpu(text);
  if (smi) return smi;

  const labeled = text.match(/(?:Graphics\s*Card|GPU|그래픽\s*카드|비디오\s*카드)\s*[:：\t]\s*([^\r\n]+)/i);
  if (labeled) {
    const first = labeled[1].split(",")[0]?.trim() ?? "";
    if (first && !isMaskedOrGenericGpu(first)) return first;
  }

  const fromText = parseDanawaOrPcText(text).gpu;
  if (fromText && !isMaskedOrGenericGpu(fromText)) return fromText;
  return null;
}

export function parseMyDevice(rawText: string, hints: MyDeviceHints = {}): ParsedMyDevice {
  const text = (rawText ?? "").trim();
  const sources: Array<"text" | "webgl" | "ua-ch"> = [];
  if (text) sources.push("text");

  const specs: ParsedDeviceSpecs = {
    cpu: null,
    cpuCores: null,
    gpu: null,
    ramGB: null,
    storage: null,
    model: null,
    osVersion: null,
    batteryHealth: null,
  };

  const webglGpu = cleanWebglRenderer(hints.webglRenderer);

  // 1. Windows ms-settings:about / PowerShell / Korean Windows summary (EN / KO)
  if (/Device specifications|Windows specifications|장치 사양|Windows 사양|Installed RAM|설치된 RAM|그래픽\s*카드\s*[:：\t]/i.test(text)) {
    const procMatch = text.match(/(?:Processor|프로세서)\s*[:：\t ]+([^\r\n]+)/i);
    if (procMatch) specs.cpu = cleanCpuName(procMatch[1]);

    const ramMatch = text.match(/(?:Installed RAM|설치된 RAM|설치된 메모리)\s*[:：\t ]+([\d.]+)\s*(?:GB|기가)/i);
    if (ramMatch) specs.ramGB = normalizeRamGB(Number(ramMatch[1]));

    const edMatch = text.match(/(?:Edition|에디션)\s*[:：\t ]+([^\r\n]+)/i);
    const verMatch = text.match(/(?:Version|버전)\s*[:：\t ]+([^\r\n]+)/i);
    if (edMatch || verMatch) {
      specs.osVersion = [edMatch?.[1]?.trim(), verMatch?.[1]?.trim()].filter(Boolean).join(" ");
    }

    const textGpu = parseExplicitWindowsGpu(text);
    if (textGpu) {
      specs.gpu = textGpu;
    } else if (webglGpu) {
      specs.gpu = webglGpu;
      sources.push("webgl");
    }

    const displayName = buildPcDisplayName(specs.cpu, specs.gpu, specs.ramGB);
    return {
      os: "windows",
      displayName,
      specs,
      sources,
      confidence: specs.cpu || specs.gpu ? "high" : "medium",
    };
  }

  // 2. macOS System Report (EN / KO)
  if (/Hardware Overview:|하드웨어 개요:|Model Identifier:|모델 식별자:/i.test(text)) {
    const modelNameMatch = text.match(/(?:Model Name|모델 이름)\s*:\s*([^\r\n]+)/i);
    const modelIdMatch = text.match(/(?:Model Identifier|모델 식별자)\s*:\s*([^\r\n]+)/i);
    const chipMatch = text.match(/(?:Chip|Processor Name|칩|프로세서 이름)\s*:\s*([^\r\n]+)/i);
    const coresMatch = text.match(/(?:Total Number of Cores|총 코어 개수)\s*:\s*(\d+)/i);
    const memMatch = text.match(/(?:Memory|메모리)\s*:\s*(\d+)\s*GB/i);

    const modelName = modelNameMatch?.[1]?.trim() ?? null;
    if (modelIdMatch) specs.model = modelIdMatch[1].trim();
    if (chipMatch) specs.cpu = cleanCpuName(chipMatch[1]);
    if (coresMatch) specs.cpuCores = Number(coresMatch[1]);
    if (memMatch) specs.ramGB = Number(memMatch[1]);

    if (webglGpu && !specs.gpu) {
      specs.gpu = webglGpu;
      sources.push("webgl");
    }

    const displayName = [modelName, specs.cpu].filter(Boolean).join(" ") || "Mac";
    return {
      os: "macos",
      displayName,
      specs,
      sources,
      confidence: modelName || specs.cpu ? "high" : "medium",
    };
  }

  // 3. Linux lscpu / free / nvidia-smi / lspci (EN & KO locale resilient!)
  if (
    /Architecture:|아키텍처:|Model name:|모델\s*이름:|CPU\s*모델:|코어당\s*스레드\s*수:|소켓당\s*코어\s*수:|VGA compatible controller|3D controller|Display controller|(?:Mem|메모리):\s+\d|GPU_SMI:|,\s*\d+\s*MiB\b/i.test(
      text
    )
  ) {
    const cpuMatch = text.match(/(?:Model name|모델\s*이름|CPU\s*모델)\s*[:：]\s*([^\r\n]+)/i);
    if (cpuMatch) {
      specs.cpu = cleanCpuName(cpuMatch[1]);
    } else {
      // Fallback: extract CPU directly from text if lscpu key label was omitted or localized differently
      const fallbackPc = parseDanawaOrPcText(text);
      if (fallbackPc.cpu) specs.cpu = fallbackPc.cpu;
    }

    const coresMatch = text.match(/^(?:CPU\(s\)|CPU)\s*[:：]\s*(\d+)/im);
    if (coresMatch) {
      specs.cpuCores = Number(coresMatch[1]);
    } else {
      const coresPerSocket = text.match(/(?:Core\(s\)\s*per\s*socket|소켓당\s*코어\s*수)\s*[:：]\s*(\d+)/i);
      const threadsPerCore = text.match(/(?:Thread\(s\)\s*per\s*core|코어당\s*스레드\s*수)\s*[:：]\s*(\d+)/i);
      if (coresPerSocket) {
        const c = Number(coresPerSocket[1]);
        const t = threadsPerCore ? Number(threadsPerCore[1]) : 1;
        if (Number.isFinite(c) && c > 0) specs.cpuCores = c * Math.max(1, t);
      }
    }

    const memMatch = text.match(/(?:Mem|메모리)\s*[:：]\s*([\d.]+)\s*(GiB|Gi|GB|G|MiB|Mi|MB|M)\b/i);
    if (memMatch) {
      const val = Number(memMatch[1]);
      const unit = memMatch[2].toLowerCase();
      if (unit.startsWith("m")) {
        specs.ramGB = normalizeRamGB(val / 1024);
      } else {
        specs.ramGB = normalizeRamGB(val);
      }
    }

    // Highest priority: real nvidia-smi output -> lspci -> text GPU -> unmasked WebGL fallback
    const smiGpu = parseNvidiaSmiGpu(text);
    const lspciGpu = parseLspciGpu(text);
    if (smiGpu) {
      specs.gpu = smiGpu;
    } else if (lspciGpu) {
      specs.gpu = lspciGpu;
    } else {
      const fallbackGpu = parseDanawaOrPcText(text).gpu;
      if (fallbackGpu) {
        specs.gpu = fallbackGpu;
      } else if (webglGpu) {
        specs.gpu = webglGpu;
        sources.push("webgl");
      }
    }

    const displayName = buildPcDisplayName(specs.cpu, specs.gpu, specs.ramGB);
    return {
      os: "linux",
      displayName,
      specs,
      sources,
      confidence: specs.cpu || specs.gpu ? "high" : "medium",
    };
  }

  // 4. Android UA-CH (no text or mobile hint)
  if (!text && hints.uaModel) {
    sources.push("ua-ch");
    specs.model = hints.uaModel.trim();
    if (hints.deviceMemoryGB) specs.ramGB = hints.deviceMemoryGB;
    if (hints.hardwareConcurrency) specs.cpuCores = hints.hardwareConcurrency;
    if (webglGpu) {
      specs.gpu = webglGpu;
      sources.push("webgl");
    }
    const isAndroid = /android/i.test(hints.uaPlatform ?? "") || /^SM-|^Pixel|^TB\d/i.test(specs.model);
    return {
      os: isAndroid ? "android" : "unknown",
      displayName: lookupAndroidModel(specs.model),
      specs,
      sources,
      confidence: "high",
    };
  }

  // 5. Natural language / Danawa PC quote / Used market listing
  if (text) {
    const pc = parseDanawaOrPcText(text);
    if (pc.cpu || pc.gpu) {
      specs.cpu = pc.cpu;
      specs.gpu = pc.gpu ?? webglGpu;
      if (!pc.gpu && webglGpu) sources.push("webgl");
      specs.ramGB = pc.ramGB;
      specs.storage = pc.storage;
      return {
        os: "text",
        displayName: buildPcDisplayName(specs.cpu, specs.gpu, specs.ramGB),
        specs,
        sources,
        confidence: specs.cpu && specs.gpu ? "high" : "medium",
      };
    }

    // Used listing / mobile device description
    const storageMatch = text.match(/(?:^|\s)(64|128|256|512)\s*(?:GB|기가)(?=$|\s|[,/])|(?:^|\s)([124])\s*(?:TB|테라)(?=$|\s|[,/])/i);
    if (storageMatch) {
      specs.storage = storageMatch[1] ? `${storageMatch[1]}GB` : `${storageMatch[2]}TB`;
    }

    const battMatch = text.match(/배터리(?:\s*효율|\s*성능)?\s*[:：]?\s*(\d{2,3})\s*%/i);
    if (battMatch) specs.batteryHealth = Number(battMatch[1]);

    // Extract clean device name before storage / color / condition noise
    let cleanName = text;
    if (storageMatch && typeof storageMatch.index === "number" && storageMatch.index > 2) {
      cleanName = text.slice(0, storageMatch.index).trim();
    } else {
      cleanName = text
        .replace(/(?:배터리[\s\S]*|풀박스[\s\S]*|팝니다[\s\S]*|판매[\s\S]*|급처[\s\S]*|미개봉[\s\S]*|S급[\s\S]*|A급[\s\S]*)/i, "")
        .trim();
    }
    cleanName = cleanName.replace(/[,/|\-–]+$/, "").trim();

    return {
      os: "text",
      displayName: cleanName || text.slice(0, 60),
      specs,
      sources,
      confidence: cleanName ? "medium" : "low",
    };
  }

  // 6. Fallback with WebGL / browser hints only
  if (webglGpu) {
    specs.gpu = webglGpu;
    sources.push("webgl");
    if (hints.deviceMemoryGB) specs.ramGB = hints.deviceMemoryGB;
    if (hints.hardwareConcurrency) specs.cpuCores = hints.hardwareConcurrency;
    const isMac = /apple\s*m\d/i.test(webglGpu) || /mac/i.test(hints.uaPlatform ?? "");
    return {
      os: isMac ? "macos" : "unknown",
      displayName: webglGpu,
      specs,
      sources,
      confidence: "low",
    };
  }

  return {
    os: "unknown",
    displayName: "",
    specs,
    sources,
    confidence: "low",
  };
}
