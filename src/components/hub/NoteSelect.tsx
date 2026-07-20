import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { ACCENTS } from "../../colors";
import type { Note } from "../../types";
import { CheckIcon, ChevronDownIcon } from "../icons";

interface NoteSelectProps {
  notes: Note[];
  /**
   * Selected note id ("" when nothing is selectable), or the sentinel
   * "all" when `includeAll` is set.
   */
  value: string;
  onChange: (noteId: string) => void;
  disabled?: boolean;
  /** Render a leading "Tất cả ghi chú" row that selects the sentinel "all". */
  includeAll?: boolean;
}

/**
 * Custom glass note picker for the quick-add bar: a compact pill trigger
 * that opens an upward glass popover (it sits at the bottom of the window).
 */
export default function NoteSelect({
  notes,
  value,
  onChange,
  disabled = false,
  includeAll = false,
}: NoteSelectProps) {
  const [open, setOpen] = useState(false);
  /** Keyboard-highlighted row index (-1 = none), over `optionIds`. */
  const [activeIdx, setActiveIdx] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);

  const isAll = includeAll && value === "all";
  const selected = notes.find((n) => n.id === value) ?? null;
  /** Flat option order for keyboard nav ("all" row first when enabled). */
  const optionIds = includeAll
    ? ["all", ...notes.map((n) => n.id)]
    : notes.map((n) => n.id);

  // Outside click / Escape close.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const root = rootRef.current;
      if (root && e.target instanceof Node && !root.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // On open: highlight the selected row and reveal it in the scroll list.
  // Deps are [open] on purpose — this is an "opening" snapshot, not a sync.
  useEffect(() => {
    if (!open) return;
    setActiveIdx(optionIds.indexOf(value));
    const raf = requestAnimationFrame(() => {
      rootRef.current
        ?.querySelector(".note-select-option--selected")
        ?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const select = (noteId: string) => {
    onChange(noteId);
    setOpen(false);
  };

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      // Enter/Space already toggle via the native button click.
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const dir = e.key === "ArrowDown" ? 1 : -1;
      setActiveIdx((i) => {
        const n = optionIds.length;
        if (n === 0) return -1;
        return i < 0 ? (dir === 1 ? 0 : n - 1) : (i + dir + n) % n;
      });
    } else if (e.key === "Enter" || e.key === " ") {
      const active = optionIds[activeIdx];
      if (active) {
        e.preventDefault();
        select(active);
      }
    }
  };

  const triggerLabel = isAll
    ? "Tất cả ghi chú"
    : notes.length === 0
    ? "Ghi chú mới"
    : selected
    ? selected.title || "Chưa đặt tên"
    : "Chọn ghi chú";

  const totalTodos = notes.reduce((sum, n) => sum + n.todos.length, 0);

  return (
    <div
      ref={rootRef}
      className={`note-select ${open ? "note-select--open" : ""}`}
    >
      <button
        type="button"
        className="note-select-trigger"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={onTriggerKeyDown}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Chọn ghi chú"
        title={triggerLabel}
      >
        {isAll ? (
          <span className="note-select-all-glyph" aria-hidden>
            📋
          </span>
        ) : (
          selected && (
            <span
              className="note-select-dot"
              style={{ background: ACCENTS[selected.color].accent }}
              aria-hidden
            />
          )
        )}
        <span className="note-select-label">{triggerLabel}</span>
        <ChevronDownIcon
          className={`note-select-chevron ${
            open ? "note-select-chevron--open" : ""
          }`}
          width={12}
          height={12}
          strokeWidth={2}
        />
      </button>

      {open && (
        <div className="note-select-pop" role="listbox" aria-label="Ghi chú">
          {includeAll && (
            <button
              type="button"
              role="option"
              aria-selected={isAll}
              className={`note-select-option ${
                isAll ? "note-select-option--selected" : ""
              } ${activeIdx === 0 ? "note-select-option--active" : ""}`}
              onClick={() => select("all")}
              onPointerMove={() => setActiveIdx(0)}
            >
              <span className="note-select-all-glyph" aria-hidden>
                📋
              </span>
              <span className="note-select-option-title">Tất cả ghi chú</span>
              <span className="note-select-option-count">
                {totalTodos} việc
              </span>
              {isAll && (
                <CheckIcon
                  className="note-select-option-check"
                  width={12}
                  height={12}
                  strokeWidth={2.5}
                />
              )}
            </button>
          )}
          {notes.map((note, i) => {
            const idx = includeAll ? i + 1 : i;
            const isSelected = note.id === value;
            const theme = ACCENTS[note.color];
            return (
              <button
                key={note.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`note-select-option ${
                  isSelected ? "note-select-option--selected" : ""
                } ${idx === activeIdx ? "note-select-option--active" : ""}`}
                style={
                  isSelected
                    ? ({ "--opt-accent": theme.accent } as CSSProperties)
                    : undefined
                }
                onClick={() => select(note.id)}
                onPointerMove={() => setActiveIdx(idx)}
              >
                <span
                  className="note-select-dot"
                  style={{ background: theme.accent }}
                  aria-hidden
                />
                <span className="note-select-option-title">
                  {note.title || "Chưa đặt tên"}
                </span>
                <span className="note-select-option-count">
                  {note.todos.length} việc
                </span>
                {isSelected && (
                  <CheckIcon
                    className="note-select-option-check"
                    width={12}
                    height={12}
                    strokeWidth={2.5}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
