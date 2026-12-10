"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import styles from "./multi-select.module.css";

export interface MultiSelectProps {
  label?: string;
  hint?: string;
  value: string[];
  onChange: (next: string[]) => void;
  options?: string[];
  placeholder?: string;
  allowCustom?: boolean;
  name?: string;
}

/**
 * Searchable chip MultiSelect input ported from Sumeet's Zapply UI.
 * Supports keyboard navigation (Enter/comma to add, Backspace to remove last,
 * Escape to close), preset filtering, and custom entries.
 */
export function MultiSelect({
  label,
  hint,
  value,
  onChange,
  options = [],
  placeholder = "Select or type to add…",
  allowCustom = true,
  name,
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const selectedLower = useMemo(
    () => new Set(value.map((v) => v.trim().toLowerCase())),
    [value],
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return options.filter((opt) => {
      const optLow = opt.toLowerCase();
      if (selectedLower.has(optLow)) return false;
      return !q || optLow.includes(q);
    });
  }, [options, query, selectedLower]);

  const trimmedQuery = query.trim();
  const canCreateCustom =
    allowCustom &&
    trimmedQuery.length > 0 &&
    !selectedLower.has(trimmedQuery.toLowerCase()) &&
    !options.some((o) => o.toLowerCase() === trimmedQuery.toLowerCase());

  const addItem = (item: string) => {
    const clean = item.trim();
    if (!clean) return;
    if (selectedLower.has(clean.toLowerCase())) {
      setQuery("");
      return;
    }
    onChange([...value, clean]);
    setQuery("");
    inputRef.current?.focus();
  };

  const removeItem = (idx: number) => {
    onChange(value.filter((_, i) => i !== idx));
  };

  return (
    <div ref={containerRef} className={styles.root}>
      {label ? <span className={styles.label}>{label}</span> : null}

      <div
        className={styles.box}
        onClick={() => {
          setOpen(true);
          inputRef.current?.focus();
        }}
      >
        {value.map((item, idx) => (
          <span key={`${item}-${idx}`} className={styles.chip}>
            <span>{item}</span>
            <button
              type="button"
              className={styles.chipRemove}
              onClick={(e) => {
                e.stopPropagation();
                removeItem(idx);
              }}
              aria-label={`Remove ${item}`}
            >
              ×
            </button>
          </span>
        ))}

        <input
          ref={inputRef}
          type="text"
          name={name}
          data-multiselect-input="true"
          aria-label={label || name || "Multi-select input"}
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw.includes(",")) {
              const parts = raw.split(",");
              const last = parts.pop() ?? "";
              for (const part of parts) {
                const clean = part.trim();
                if (clean && !selectedLower.has(clean.toLowerCase())) {
                  addItem(clean);
                }
              }
              setQuery(last);
            } else {
              setQuery(raw);
            }
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (canCreateCustom) {
                addItem(trimmedQuery);
              } else if (filteredOptions[0]) {
                addItem(filteredOptions[0]);
              }
            } else if (e.key === "Backspace" && !query && value.length > 0) {
              removeItem(value.length - 1);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder={value.length === 0 ? placeholder : "Add more…"}
          className={styles.input}
        />

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((prev) => !prev);
          }}
          className={`${styles.toggle} ${open ? styles.toggleOpen : ""}`}
          aria-label="Toggle options"
          aria-expanded={open}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>

      {open && (filteredOptions.length > 0 || canCreateCustom) ? (
        <div className={styles.dropdown} role="listbox">
          {canCreateCustom ? (
            <button
              type="button"
              className={`${styles.option} ${styles.optionCustom}`}
              onMouseDown={(e) => {
                e.preventDefault();
                addItem(trimmedQuery);
              }}
            >
              <span>+ Add &ldquo;{trimmedQuery}&rdquo;</span>
            </button>
          ) : null}
          {filteredOptions.map((opt) => (
            <button
              key={opt}
              type="button"
              role="option"
              aria-selected={selectedLower.has(opt.toLowerCase())}
              className={styles.option}
              onMouseDown={(e) => {
                e.preventDefault();
                addItem(opt);
              }}
            >
              <span>{opt}</span>
            </button>
          ))}
        </div>
      ) : null}

      {hint ? <span className={styles.hint}>{hint}</span> : null}
    </div>
  );
}
