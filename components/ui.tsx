"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** 슬라이딩 캡슐 탭 */
export function Tabs<T extends string>({ items, value, onChange, label }: { items: Array<{ id: T; label: string }>; value: T; onChange: (id: T) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [cap, setCap] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector<HTMLButtonElement>(`button[data-id="${CSS.escape(value)}"]`);
      if (!el) return;
      setCap({ x: el.offsetLeft, w: el.offsetWidth });
    };
    measure();
    const el = root.querySelector<HTMLButtonElement>(`button[data-id="${CSS.escape(value)}"]`);
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(root);
    return () => ro?.disconnect();
  }, [value, items.length]);
  return (
    <div className="tabs" role="tablist" aria-label={label} ref={ref}>
      {cap ? <span className="cap" style={{ transform: `translateX(${cap.x}px)`, width: cap.w }} /> : null}
      {items.map((it) => (
        <button key={it.id} data-id={it.id} role="tab" aria-selected={it.id === value} onClick={() => onChange(it.id)}>
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** 2~3칸 세그먼트 토글 */
export function Seg<T extends string>({ items, value, onChange, label }: { items: Array<{ id: T; label: string; disabled?: boolean }>; value: T; onChange: (id: T) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [cap, setCap] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      const el = root.querySelector<HTMLButtonElement>(`button[data-id="${CSS.escape(value)}"]`);
      if (el) setCap({ x: el.offsetLeft - 3, w: el.offsetWidth });
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(root);
    return () => ro?.disconnect();
  }, [value]);
  return (
    <div className="seg" role="group" aria-label={label} ref={ref}>
      {cap ? <span className="cap" style={{ transform: `translateX(${cap.x}px)`, width: cap.w }} /> : null}
      {items.map((it) => (
        <button key={it.id} data-id={it.id} aria-pressed={it.id === value} disabled={it.disabled} onClick={() => onChange(it.id)}>
          {it.label}
        </button>
      ))}
    </div>
  );
}

export function PartSelect({ label, options, value, onChange, aside }: { label: string; options: Array<{ id: string; label: string }>; value?: string; onChange: (id: string) => void; aside?: React.ReactNode }) {
  if (options.length === 0) return null;
  const id = `ps-${label}-${Math.abs(hash(options.map((o) => o.id).join()))}`;
  if (options.length === 1)
    return (
      <div className="part">
        <span className="lbl">
          {label} {aside}
        </span>
        <span className="fixed">{options[0].label}</span>
      </div>
    );
  return (
    <div className="part">
      <span className="lbl">
        <label htmlFor={id}>{label}</label> {aside}
      </span>
      <div className="select">
        <select id={id} value={value ?? options[0].id} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

/** 전문 용어 풀이 (호버·포커스·탭) */
export function Term({ children, tip }: { children: React.ReactNode; tip?: string }) {
  if (!tip) return <>{children}</>;
  return (
    <span className="term">
      <button type="button" aria-label={`${typeof children === "string" ? children : "용어"} 설명`}>
        {children}
      </button>
      <span className="tip" role="tooltip">
        {tip}
      </span>
    </span>
  );
}

interface SuggestItem {
  label: string;
  query: string;
  sub?: string;
}

/** 실시간 자동완성 내장 검색창 (입력 전에는 어떤 모델도 미리 노출하지 않는다) */
export function SearchBox({
  onSubmit,
  placeholder = "기기명 또는 KREAM 상품명을 입력하세요",
  big,
  initial = "",
  cta = "검색",
  autoFocus,
  label = "기기 검색",
}: {
  onSubmit: (q: string) => void;
  placeholder?: string;
  big?: boolean;
  initial?: string;
  cta?: string;
  autoFocus?: boolean;
  label?: string;
}) {
  const [v, setV] = useState(initial);
  const [items, setItems] = useState<SuggestItem[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wrapRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const q = v.trim();
    if (!open || q.length < 1) {
      setItems([]);
      setActive(-1);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/suggest?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (!res.ok) return;
        const j = (await res.json()) as { items?: SuggestItem[] };
        setItems(j.items ?? []);
        setActive(-1);
      } catch {
        // ignore abort
      }
    }, 140);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [v, open]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, []);

  const commit = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setOpen(false);
    setItems([]);
    onSubmit(trimmed);
  };

  return (
    <form
      ref={wrapRef}
      className="search-wrap"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (active >= 0 && items[active]) commit(items[active].query);
        else commit(v);
      }}
    >
      <div className={`search${big ? " big" : ""}`}>
        <label className="sr" htmlFor={`s-${label}`}>
          {label}
        </label>
        <input
          id={`s-${label}`}
          value={v}
          onChange={(e) => {
            setV(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (v.trim().length >= 1) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (!open || items.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => (i + 1) % items.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => (i <= 0 ? items.length - 1 : i - 1));
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder={placeholder}
          autoFocus={autoFocus}
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          aria-autocomplete="list"
          aria-expanded={open && items.length > 0}
        />
        <button type="submit">{cta}</button>
      </div>
      {open && items.length > 0 ? (
        <ul className="ac-list" role="listbox" aria-label="검색 자동완성">
          {items.map((it, idx) => (
            <li key={it.query} role="option" aria-selected={idx === active}>
              <button
                type="button"
                className={idx === active ? "on" : ""}
                onMouseDown={(e) => {
                  e.preventDefault();
                  setV(it.query);
                  commit(it.query);
                }}
              >
                <span className="ac-label">{it.label}</span>
                {it.sub ? <span className="ac-sub">{it.sub}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </form>
  );
}

export const CATEGORY_LABEL: Record<string, string> = {
  laptop: "노트북",
  desktop: "데스크톱",
  phone: "스마트폰",
  tablet: "태블릿",
  camera: "카메라",
  audio: "음향기기",
  wearable: "웨어러블",
  console: "게임기",
  other: "기기",
};

export function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
