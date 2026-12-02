"use client";

import { useEffect, useId, useRef, useState } from "react";

interface Props {
  onSubmit: (q: string) => void;
  size?: "lg" | "sm";
  placeholder?: string;
  autoFocus?: boolean;
  initial?: string;
}

interface Item {
  label: string;
  kind: "cached" | "web";
}

export default function SearchBox({ onSubmit, size = "lg", placeholder = "기기 이름을 입력하세요", autoFocus, initial = "" }: Props) {
  const [value, setValue] = useState(initial);
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);
  const listId = useId();
  const abortRef = useRef<AbortController | null>(null);
  const boxRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const q = value.trim();
    if (q.length < 1) {
      setItems([]);
      setBusy(false);
      return;
    }
    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      setBusy(true);
      try {
        const r = await fetch(`/api/v1/suggest?q=${encodeURIComponent(q)}`, { signal: ac.signal });
        const data = (await r.json()) as { items?: Item[] };
        setItems(data.items ?? []);
        setActive(-1);
      } catch {
        // 자동완성 실패는 조용히 무시 (Enter 로 바로 검색 가능)
      } finally {
        if (!ac.signal.aborted) setBusy(false);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [value]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const submit = (q: string) => {
    const v = q.trim();
    if (!v) return;
    abortRef.current?.abort();
    setBusy(false);
    setOpen(false);
    setValue(v);
    onSubmit(v);
  };

  const showList = open && items.length > 0;

  return (
    <form
      ref={boxRef}
      className={`search search-${size}`}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        submit(active >= 0 && items[active] ? items[active].label : value);
      }}
    >
      <svg className="search-icon" width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="6" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="m13 13 4.5 4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label="기기 검색"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="search"
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && items.length) {
            e.preventDefault();
            setOpen(true);
            setActive((a) => (a + 1) % items.length);
          } else if (e.key === "ArrowUp" && items.length) {
            e.preventDefault();
            setActive((a) => (a <= 0 ? items.length - 1 : a - 1));
          } else if (e.key === "Escape") {
            setOpen(false);
            setActive(-1);
          }
        }}
      />
      {busy && <span className="spin search-spin" aria-label="자동완성 불러오는 중" />}
      <button type="submit" className="search-go">
        검색
      </button>
      {showList && (
        <ul className="suggest" id={listId} role="listbox">
          {items.map((it, i) => (
            <li
              key={it.label}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? "on" : undefined}
              onMouseDown={(e) => {
                e.preventDefault();
                submit(it.label);
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span>{it.label}</span>
              {it.kind === "cached" && <em>검색 기록</em>}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
