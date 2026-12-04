"use client";

import { useEffect, useId, useRef, useState } from "react";

export type ComboOption = { value: string; label: string; group?: string; hint?: string };

const MAX_SHOWN = 100; // long lists render the first matches; typing narrows them down
const POPOVER_HEIGHT = 340;

// Searchable select: a button that opens a search box over a grouped list. Every word typed must
// appear in the label, group or hint. Arrow keys move, Enter picks, Escape closes. The list is
// positioned on the viewport (position: fixed) so tables with overflow don't clip it.
export function Combobox({
  options,
  onSelect,
  placeholder,
  value,
  clearLabel,
  searchPlaceholder = "Search…",
  emptyText = "No matches.",
  minWidth = 0,
  small = false,
}: {
  options: ComboOption[];
  onSelect: (value: string) => void;
  placeholder: string;
  value?: string;
  clearLabel?: string; // shown as the first item when something is selected; picks ""
  searchPlaceholder?: string;
  emptyText?: string;
  minWidth?: number;
  small?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<React.CSSProperties>({});
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = options.filter((o) => {
    const text = `${o.label} ${o.group ?? ""} ${o.hint ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
  const clear = value && clearLabel && !query ? [{ value: "", label: clearLabel }] : [];
  const filtered: ComboOption[] = [...clear, ...matches.slice(0, MAX_SHOWN)];
  const selected = value ? options.find((o) => o.value === value) : undefined;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    // The list is fixed to the viewport, so keep it under its button as the page scrolls or resizes.
    const follow = () => setBox(placement());
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- placement only reads the DOM and the fixed minWidth prop
  }, [open]);

  function placement(): React.CSSProperties {
    const r = rootRef.current!.getBoundingClientRect();
    const width = Math.min(Math.max(r.width, minWidth), window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    const above = r.bottom + POPOVER_HEIGHT > window.innerHeight && r.top > POPOVER_HEIGHT;
    return above ? { left, width, bottom: window.innerHeight - r.top + 4 } : { left, width, top: r.bottom + 4 };
  }

  function openList() {
    setBox(placement());
    setOpen(true);
  }

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function close() {
    setOpen(false);
    setQuery("");
    setActive(0);
  }
  function choose(o: ComboOption | undefined) {
    if (!o) return;
    onSelect(o.value);
    close();
  }

  return (
    <div ref={rootRef} style={{ position: "relative" }}>
      <button
        type="button"
        className="input"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close() : openList())}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: ".5rem",
          cursor: "pointer",
          textAlign: "left",
          color: selected ? "var(--sand-80)" : "var(--sand-50)",
          ...(small && { height: "var(--input-height-sm)", fontSize: "var(--font-size-xs)" }),
        }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {selected ? selected.label : placeholder}
        </span>
        <svg width="12" height="12" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">
          <path d="M181.66,170.34a8,8,0,0,1,0,11.32l-48,48a8,8,0,0,1-11.32,0l-48-48a8,8,0,0,1,11.32-11.32L128,212.69l42.34-42.35A8,8,0,0,1,181.66,170.34Zm-96-84.68L128,43.31l42.34,42.35a8,8,0,0,0,11.32-11.32l-48-48a8,8,0,0,0-11.32,0l-48,48A8,8,0,0,0,85.66,85.66Z" />
        </svg>
      </button>

      {open && (
        <div
          style={{
            position: "fixed",
            zIndex: 50,
            ...box,
            background: "var(--sand-0)",
            border: "1px solid var(--sand-20)",
            borderRadius: "var(--radius-md)",
            boxShadow: "var(--shadow-lg)",
            overflow: "hidden",
          }}
        >
          <input
            autoFocus
            className="input"
            role="combobox"
            aria-controls={listId}
            aria-expanded
            aria-activedescendant={filtered[active] ? `${listId}-${active}` : undefined}
            placeholder={searchPlaceholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, filtered.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault(); // never submit the surrounding form
                choose(filtered[active]);
              } else if (e.key === "Escape") {
                e.preventDefault();
                close();
              }
            }}
            style={{ border: "none", borderBottom: "1px solid var(--sand-20)", borderRadius: 0 }}
          />
          <div ref={listRef} id={listId} role="listbox" style={{ maxHeight: "18rem", overflowY: "auto", padding: ".25rem" }}>
            {filtered.length === 0 && <div className="body-small" style={{ padding: ".75rem" }}>{emptyText}</div>}
            {matches.length > MAX_SHOWN && (
              <div className="body-small" style={{ padding: ".5rem" }}>
                Showing {MAX_SHOWN} of {matches.length}. Keep typing to narrow it down.
              </div>
            )}
            {filtered.map((o, i) => (
              <div key={o.value}>
                {o.group && o.group !== filtered[i - 1]?.group && (
                  <div className="overline" style={{ padding: ".5rem .5rem .25rem" }}>
                    {o.group}
                  </div>
                )}
                <div
                  id={`${listId}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(o);
                  }}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: ".75rem",
                    padding: ".5rem",
                    borderRadius: "var(--radius-sm)",
                    cursor: "pointer",
                    fontSize: "var(--font-size-sm)",
                    color: "var(--sand-80)",
                    background: i === active ? "var(--sand-10)" : undefined,
                  }}
                >
                  <span>{o.label}</span>
                  {o.hint && <span className="body-small" style={{ whiteSpace: "nowrap" }}>{o.hint}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
