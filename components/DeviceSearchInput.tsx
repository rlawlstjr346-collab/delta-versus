"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { searchAutocompleteDevices, type AutocompleteOption } from "@/lib/autocomplete";

interface DeviceSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onSelectOption?: (option: AutocompleteOption) => void;
  onSubmitEnter?: () => void;
  placeholder: string;
  label: string;
  testId: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function DeviceSearchInput({
  value,
  onChange,
  onSelectOption,
  onSubmitEnter,
  placeholder,
  label,
  testId,
  inputRef,
}: DeviceSearchInputProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const suggestions = useMemo(() => searchAutocompleteDevices(value, 8), [value]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [value]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  function commitOption(opt: AutocompleteOption) {
    onChange(opt.name);
    setOpen(false);
    setActiveIndex(-1);
    onSelectOption?.(opt);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      if (!open && suggestions.length > 0) {
        setOpen(true);
      }
      if (suggestions.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
      return;
    }

    if (e.key === "ArrowUp") {
      if (suggestions.length > 0) {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
      return;
    }

    if (e.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }

    if (e.key === "Enter") {
      if (open && activeIndex >= 0 && suggestions[activeIndex]) {
        e.preventDefault();
        commitOption(suggestions[activeIndex]);
        return;
      }
      setOpen(false);
      if (onSubmitEnter) {
        e.preventDefault();
        onSubmitEnter();
      }
    }
  }

  const showDropdown = open && value.trim().length > 0 && suggestions.length > 0;

  return (
    <div className="dsi-wrap" ref={wrapRef}>
      <label className="dsi-label" htmlFor={`${listboxId}-input`}>
        {label}
      </label>
      <div className={`dsi-field ${open ? "is-focused" : ""}`}>
        <span className="dsi-search-icon" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="7.5" />
            <path d="m20 20-3.8-3.8" />
          </svg>
        </span>
        <input
          id={`${listboxId}-input`}
          ref={inputRef}
          type="text"
          className="dsi-input"
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            showDropdown && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
          }
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          data-testid={testId}
        />
        {value.length > 0 && (
          <button
            type="button"
            className="dsi-clear-btn"
            aria-label={`${label} 지우기`}
            onClick={() => {
              onChange("");
              setOpen(false);
              inputRef?.current?.focus();
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        )}
      </div>

      {showDropdown && (
        <ul
          id={listboxId}
          className="dsi-dropdown"
          role="listbox"
          aria-label={`${label} 추천 모델`}
          data-testid={`${testId}-dropdown`}
        >
          {suggestions.map((opt, idx) => (
            <li
              key={opt.id}
              id={`${listboxId}-opt-${idx}`}
              role="option"
              aria-selected={idx === activeIndex}
              className={`dsi-option ${idx === activeIndex ? "is-active" : ""}`}
              onMouseDown={(e) => {
                // Prevent input blur before selection commits
                e.preventDefault();
                commitOption(opt);
              }}
              onMouseEnter={() => setActiveIndex(idx)}
            >
              <div className="dsi-opt-main">
                <span className="dsi-opt-name" title={opt.displayLabel}>
                  {opt.displayLabel}
                </span>
                {opt.subtitle && <span className="dsi-opt-sub tabular">{opt.subtitle}</span>}
              </div>
              <span className="dsi-opt-cat">{opt.categoryLabel}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
