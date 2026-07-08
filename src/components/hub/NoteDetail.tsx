import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { openNoteWindow } from "../../api";
import { ACCENTS } from "../../colors";
import { newTodo, STATUS_CYCLE } from "../../todos";
import type { Note, NoteColor, TodoItem } from "../../types";
import PaletteRow from "../PaletteRow";
import TodoItemRow from "../TodoItemRow";
import {
  ArrowLeftIcon,
  ExternalIcon,
  KebabIcon,
  PaletteIcon,
  TrashIcon,
  XIcon,
} from "../icons";

interface NoteDetailProps {
  note: Note;
  onBack: () => void;
  onSetColor: (color: NoteColor) => void;
  /** Persist title + content + tags together (single updateNoteMeta call). */
  onUpdateMeta: (
    noteId: string,
    title: string,
    content: string,
    tags: string[]
  ) => void;
  onDelete: () => void;
  onMutateTodos: (updater: (prev: TodoItem[]) => TodoItem[]) => void;
}

interface MetaDraft {
  id: string;
  title: string;
  content: string;
  tags: string[];
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i]);
}

function formatUpdatedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const date = d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const time = d.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${date} · ${time}`;
}

export default function NoteDetail({
  note,
  onBack,
  onSetColor,
  onUpdateMeta,
  onDelete,
  onMutateTodos,
}: NoteDetailProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [titleDraft, setTitleDraft] = useState(note.title);
  const [contentDraft, setContentDraft] = useState(note.content ?? "");
  const [tagsDraft, setTagsDraft] = useState<string[]>(note.tags ?? []);
  const [tagInputOpen, setTagInputOpen] = useState(false);
  const [tagInput, setTagInput] = useState("");
  const [addText, setAddText] = useState("");

  const menuAnchorRef = useRef<HTMLDivElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);

  // --- Debounced (500ms) combined autosave for title/content/tags ---
  const metaTimer = useRef<number | undefined>(undefined);
  const draftRef = useRef<MetaDraft>({
    id: note.id,
    title: note.title,
    content: note.content ?? "",
    tags: note.tags ?? [],
  });
  const savedRef = useRef<MetaDraft>(draftRef.current);
  const onUpdateMetaRef = useRef(onUpdateMeta);
  onUpdateMetaRef.current = onUpdateMeta;

  const flushMeta = useCallback(() => {
    window.clearTimeout(metaTimer.current);
    const d = draftRef.current;
    const s = savedRef.current;
    if (
      d.id === s.id &&
      d.title === s.title &&
      d.content === s.content &&
      sameTags(d.tags, s.tags)
    ) {
      return;
    }
    savedRef.current = d;
    onUpdateMetaRef.current(d.id, d.title, d.content, d.tags);
  }, []);

  const scheduleMeta = useCallback(
    (patch: Partial<Omit<MetaDraft, "id">>) => {
      draftRef.current = { ...draftRef.current, ...patch };
      window.clearTimeout(metaTimer.current);
      metaTimer.current = window.setTimeout(flushMeta, 500);
    },
    [flushMeta]
  );

  // Reset drafts when switching to another note; flush pending edits first.
  useEffect(() => {
    const init: MetaDraft = {
      id: note.id,
      title: note.title,
      content: note.content ?? "",
      tags: note.tags ?? [],
    };
    setTitleDraft(init.title);
    setContentDraft(init.content);
    setTagsDraft(init.tags);
    setTagInputOpen(false);
    setTagInput("");
    draftRef.current = init;
    savedRef.current = init;
    return flushMeta; // flush on unmount / before switching notes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.id]);

  // --- Field handlers ---
  const handleTitleChange = (value: string) => {
    setTitleDraft(value);
    scheduleMeta({ title: value });
  };

  const handleContentChange = (value: string) => {
    setContentDraft(value);
    scheduleMeta({ content: value });
  };

  const addNoteTag = () => {
    const tag = tagInput.trim();
    setTagInput("");
    if (!tag) {
      setTagInputOpen(false);
      return;
    }
    if (!tagsDraft.includes(tag)) {
      const next = [...tagsDraft, tag];
      setTagsDraft(next);
      scheduleMeta({ tags: next });
    }
  };

  const removeNoteTag = (tag: string) => {
    const next = tagsDraft.filter((t) => t !== tag);
    setTagsDraft(next);
    scheduleMeta({ tags: next });
  };

  // Auto-grow description textarea.
  useEffect(() => {
    const el = descRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [contentDraft]);

  const handleBack = () => {
    flushMeta();
    onBack();
  };

  // --- Kebab menu: close on outside click ---
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!menuAnchorRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [menuOpen]);

  // --- Dismiss delete confirmation with Escape ---
  useEffect(() => {
    if (!confirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmOpen]);

  // --- Todo handlers (same conventions as NoteWindow) ---
  const handlePatch = (id: string, patch: Partial<TodoItem>) => {
    onMutateTodos((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, ...patch, updatedAt: new Date().toISOString() }
          : t
      )
    );
  };

  const handleCycleStatus = (id: string) => {
    const current = note.todos.find((t) => t.id === id);
    if (!current) return;
    handlePatch(id, { status: STATUS_CYCLE[current.status] });
  };

  const handleRemove = (id: string) => {
    onMutateTodos((prev) => prev.filter((t) => t.id !== id));
  };

  const handleAdd = () => {
    const title = addText.trim();
    if (!title) return;
    onMutateTodos((prev) => [...prev, newTodo(title)]);
    setAddText("");
  };

  const accent = ACCENTS[note.color];
  const todosCount = note.todos.length;
  const doneCount = note.todos.filter((t) => t.status === "done").length;

  return (
    <div
      className="hub-detail"
      style={
        {
          "--accent": accent.accent,
          "--accent-soft": accent.soft,
        } as CSSProperties
      }
    >
      <div className="hub-detail-header">
        <button
          type="button"
          className="header-btn"
          onClick={handleBack}
          title="Quay lại"
          aria-label="Quay lại"
        >
          <ArrowLeftIcon />
        </button>

        <div className="hub-detail-menu-anchor" ref={menuAnchorRef}>
          <button
            type="button"
            className={`header-btn ${menuOpen ? "header-btn--active" : ""}`}
            onClick={() => setMenuOpen((open) => !open)}
            title="Tuỳ chọn"
            aria-label="Tuỳ chọn"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <KebabIcon />
          </button>

          {menuOpen && (
            <div className="menu-pop" role="menu">
              <button
                type="button"
                className="menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  openNoteWindow(note.id).catch((err) =>
                    console.error("openNoteWindow failed:", err)
                  );
                }}
              >
                <ExternalIcon width={14} height={14} />
                Mở cửa sổ nổi
              </button>
              <button
                type="button"
                className="menu-item"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setPaletteOpen((open) => !open);
                }}
              >
                <PaletteIcon width={14} height={14} />
                Đổi màu
              </button>
              <button
                type="button"
                className="menu-item menu-item--danger"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmOpen(true);
                }}
              >
                <TrashIcon width={14} height={14} />
                Xoá ghi chú
              </button>
            </div>
          )}
        </div>
      </div>

      {paletteOpen && (
        <PaletteRow
          current={note.color}
          onPick={(c) => {
            onSetColor(c);
            setPaletteOpen(false);
          }}
        />
      )}

      <div className="hub-detail-scroll">
        <input
          className="hub-detail-title"
          type="text"
          placeholder="Tiêu đề..."
          value={titleDraft}
          onChange={(e) => handleTitleChange(e.target.value)}
          onBlur={flushMeta}
          aria-label="Tiêu đề ghi chú"
        />

        <div className="note-tags-row">
          {tagsDraft.map((tag) => (
            <span key={tag} className="note-tag-chip">
              {tag}
              <button
                type="button"
                className="tag-remove"
                onClick={() => removeNoteTag(tag)}
                title={`Xoá thẻ ${tag}`}
                aria-label={`Xoá thẻ ${tag}`}
              >
                <XIcon width={10} height={10} />
              </button>
            </span>
          ))}
          {tagInputOpen ? (
            <input
              className="tag-ghost-input"
              type="text"
              value={tagInput}
              placeholder="Tên thẻ..."
              autoFocus
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addNoteTag();
                }
                if (e.key === "Escape") {
                  setTagInput("");
                  setTagInputOpen(false);
                }
              }}
              onBlur={addNoteTag}
              aria-label="Thêm thẻ"
            />
          ) : (
            <button
              type="button"
              className="tag-ghost-chip"
              onClick={() => setTagInputOpen(true)}
            >
              + Thêm thẻ
            </button>
          )}
        </div>

        <div className="detail-block">
          <span className="detail-section-label">Mô tả</span>
          <textarea
            ref={descRef}
            className="detail-desc"
            value={contentDraft}
            placeholder="Thêm mô tả cho ghi chú..."
            rows={2}
            onChange={(e) => handleContentChange(e.target.value)}
            onBlur={flushMeta}
            aria-label="Mô tả ghi chú"
          />
        </div>

        <div className="detail-block">
          <span className="detail-section-label">Danh sách việc</span>
          <div className="hub-detail-todos">
            {note.todos.length === 0 ? (
              <div className="todo-empty">Chưa có việc nào</div>
            ) : (
              note.todos.map((todo) => (
                <TodoItemRow
                  key={todo.id}
                  todo={todo}
                  onCycleStatus={() => handleCycleStatus(todo.id)}
                  onChange={(patch) => handlePatch(todo.id, patch)}
                  onRemove={() => handleRemove(todo.id)}
                />
              ))
            )}
          </div>
          <input
            className="detail-add-input"
            type="text"
            placeholder="＋ Thêm việc..."
            value={addText}
            onChange={(e) => setAddText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAdd();
            }}
          />
        </div>

        <div className="meta-card">
          <span className="meta-label">Cập nhật lần cuối</span>
          <span className="meta-value">{formatUpdatedAt(note.updatedAt)}</span>
        </div>

        <div className="meta-grid">
          <div className="meta-card">
            <span className="meta-label">Số việc</span>
            <span className="meta-big">{todosCount}</span>
          </div>
          <div className="meta-card">
            <span className="meta-label">Hoàn thành</span>
            <span className="meta-big">{doneCount}</span>
          </div>
        </div>
      </div>

      {confirmOpen && (
        <div
          className="confirm-scrim"
          onClick={() => setConfirmOpen(false)}
          role="presentation"
        >
          <div
            className="confirm-card"
            role="alertdialog"
            aria-label="Xoá ghi chú này?"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="confirm-text">Xoá ghi chú này?</div>
            <div className="confirm-actions">
              <button
                type="button"
                className="confirm-btn confirm-btn--danger"
                onClick={onDelete}
              >
                Xoá
              </button>
              <button
                type="button"
                className="confirm-btn confirm-btn--neutral"
                onClick={() => setConfirmOpen(false)}
                autoFocus
              >
                Huỷ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
