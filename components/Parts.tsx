"use client";

import { withVariant, type Selection, type Resolved } from "@/lib/derive";
import type { DeviceSpec } from "@/lib/types";
import { PartSelect, Tabs } from "./ui";

/** 세대 탭 + 출고 CTO 부품 독립 선택기 */
export default function Parts({ spec, sel, r, onChange }: { spec: DeviceSpec; sel: Selection; r: Resolved; onChange: (s: Selection) => void }) {
  const v = r.variant;
  const set = (field: keyof Selection) => (id: string) => onChange({ ...sel, v: v.id, [field]: id });
  return (
    <div>
      {spec.variants.length > 1 ? (
        <Tabs label="세대 · 출시 연식" items={spec.variants.map((x) => ({ id: x.id, label: x.label }))} value={v.id} onChange={(id) => onChange(withVariant(spec, sel, id))} />
      ) : (
        <div className="meta">{v.label}</div>
      )}
      <div className="parts">
        <PartSelect label="프로세서" options={v.cpus.map((c) => ({ id: c.id, label: c.detail ? `${c.name} · ${c.detail}` : c.name }))} value={r.cpu?.id} onChange={set("cpu")} />
        <PartSelect label="그래픽" options={v.gpus.map((g) => ({ id: g.id, label: gpuLabel(g) }))} value={r.gpu?.id} onChange={set("gpu")} />
        <PartSelect label="화면" options={v.displays.map((d) => ({ id: d.id, label: d.label }))} value={r.display?.id} onChange={set("disp")} />
        <PartSelect label="메모리" options={v.rams.map((d) => ({ id: d.id, label: d.label }))} value={r.ram?.id} onChange={set("ram")} />
        <PartSelect label="저장공간" options={v.storages.map((d) => ({ id: d.id, label: d.label }))} value={r.storage?.id} onChange={set("ssd")} />
        <PartSelect label="배터리" options={v.batteries.map((d) => ({ id: d.id, label: d.label }))} value={r.battery?.id} onChange={set("bat")} />
      </div>
    </div>
  );
}

/** "(내장)" 표기와 같은 뜻만 되풀이하는 부가 설명(예: "내장 그래픽")은 빼고 보여준다 */
function gpuLabel(g: { name: string; kind: "integrated" | "discrete"; detail?: string }): string {
  const detail = g.detail && !/^[^\d]*(내장|외장|통합)[^\d]*$/.test(g.detail) ? g.detail : undefined;
  return `${g.name}${g.kind === "discrete" ? " (외장)" : " (내장)"}${detail ? ` · ${detail}` : ""}`;
}

/** 선택한 구성 요약 행 (제원표 맨 위) */
export function configRows(r: Resolved): Array<{ label: string; value: string }> {
  const rows: Array<{ label: string; value: string }> = [{ label: "세대", value: r.variant.label }];
  if (r.cpu) rows.push({ label: "프로세서", value: r.cpu.detail ? `${r.cpu.name} (${r.cpu.detail})` : r.cpu.name });
  if (r.gpu) rows.push({ label: "그래픽", value: `${r.gpu.name}${r.gpu.detail ? ` (${r.gpu.detail})` : ""}` });
  if (r.display) rows.push({ label: "화면", value: [r.display.label, r.display.resolution].filter(Boolean).join(" · ") });
  if (r.ram) rows.push({ label: "메모리", value: r.ram.label });
  if (r.storage) rows.push({ label: "저장공간", value: r.storage.label });
  if (r.battery) rows.push({ label: "배터리", value: r.battery.label });
  return rows;
}
