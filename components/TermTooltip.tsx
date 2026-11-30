"use client";

import { useEffect, useId, useRef, useState } from "react";
import { findGlossaryEntry, tokenizeTextWithGlossary, type GlossaryEntry } from "@/lib/glossary";

interface TermTooltipProps {
  term: string;
  children?: React.ReactNode;
  entryOverride?: GlossaryEntry;
}

export function TermTooltip({ term, children, entryOverride }: TermTooltipProps) {
  const entry = entryOverride ?? findGlossaryEntry(term);
  const [open, setOpen] = useState(false);
  const [align, setAlign] = useState<"center" | "left" | "right">("center");
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function openWithEdgeCheck() {
    if (wrapRef.current && typeof window !== "undefined") {
      const rect = wrapRef.current.getBoundingClientRect();
      const vw = window.innerWidth;
      if (rect.left < 150) setAlign("left");
      else if (vw - rect.right < 150) setAlign("right");
      else setAlign("center");
    }
    setOpen(true);
  }

  if (!entry) {
    return <>{children ?? term}</>;
  }

  return (
    <span
      ref={wrapRef}
      className="tt-wrap"
      onMouseEnter={openWithEdgeCheck}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="tt-trigger"
        aria-describedby={open ? tooltipId : undefined}
        aria-expanded={open}
        onFocus={openWithEdgeCheck}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          if (open) setOpen(false);
          else openWithEdgeCheck();
        }}
        data-testid={`term-tooltip-${entry.id}`}
      >
        {children ?? term}
      </button>
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`tt-bubble tt-align-${align}`}
          data-testid={`term-bubble-${entry.id}`}
        >
          <strong className="tt-bubble-title">{entry.term}</strong>
          <span className="tt-bubble-body">{entry.definition}</span>
        </span>
      )}
    </span>
  );
}

interface RichGlossaryTextProps {
  text: string;
  maxTooltips?: number;
}

export function RichGlossaryText({ text, maxTooltips = 3 }: RichGlossaryTextProps) {
  const segments = tokenizeTextWithGlossary(text, maxTooltips);
  return (
    <>
      {segments.map((seg, i) =>
        seg.entry ? (
          <TermTooltip key={`${seg.entry.id}-${i}`} term={seg.text} entryOverride={seg.entry}>
            {seg.text}
          </TermTooltip>
        ) : (
          <span key={i}>{seg.text}</span>
        )
      )}
    </>
  );
}
