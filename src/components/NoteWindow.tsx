import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  createNote,
  deleteNote,
  getNote,
  hideNoteWindow,
  saveBounds,
  setColor,
  subscribeNotesChanged,
  toggleAlwaysOnTop,
  updateNoteTitle,
  updateTodos,
} from "../api";
import { ACCENTS } from "../colors";
import type { Note, NoteColor, TodoItem, TodoStatus } from "../types";
import PaletteRow from "./PaletteRow";
import TodoItemRow from "./TodoItemRow";
import { PaletteIcon, PinIcon, PlusIcon, TrashIcon, XIcon } from "./icons";

interface NoteWindowProps {
  initialNote: Note;
}

const isTauri = "__TAURI_INTERNALS__" in window;

const STATUS_CYCLE: Record<TodoStatus, TodoStatus> = {
  todo: "doing",
  doing: "done",
  done: "todo",
};

function newTodo(title: string): TodoItem {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title,
    content: "",
    status: "todo",
    priority: "medium",
    tags: [],
    startDate: null,
    dueDate: null,
    dueTime: null,
    createdAt: now,
    updatedAt: now,
  };
}

export default function NoteWindow({ initialNote }: NoteWindowProps) {
  const noteId = initialNote.id;
  const [color, setColorState] = useState<NoteColor>(initialNote.color);
  const [todos, setTodos] = useState<TodoItem[]>(initialNote.todos);
  const [alwaysOnTop, setAlwaysOnTop] = useState(initialNote.alwaysOnTop);
  const [title, setTitle] = useState(initialNote.title);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [addText, setAddText] = useState("");

  const saveTimer = useRef<number | undefined>(undefined);
  const addInputRef = useRef<HTMLInputElement>(null);
  /** True while local todo edits are not yet persisted (skip refetch clobber). */
  const dirtyRef = useRef(false);
  const saveSeqRef = useRef(0);
  const editingTitleRef = useRef(false);
  editingTitleRef.current = editingTitle;

  // --- Autosave: debounced updateTodos ---
  const scheduleSave = useCallback(
    (next: TodoItem[]) => {
      dirtyRef.current = true;
      const seq = ++saveSeqRef.current;
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        updateTodos(noteId, next)
          .catch((err) => console.error("updateTodos failed:", err))
          .finally(() => {
            if (saveSeqRef.current === seq) dirtyRef.current = false;
          });
      }, 400);
    },
    [noteId]
  );

  const mutateTodos = useCallback(
    (updater: (prev: TodoItem[]) => TodoItem[]) => {
      setTodos((prev) => {
        const next = updater(prev);
        scheduleSave(next);
        return next;
      });
    },
    [scheduleSave]
  );

  useEffect(() => {
    return () => window.clearTimeout(saveTimer.current);
  }, []);

  // --- Bounds persistence ---
  useEffect(() => {
    if (!isTauri) return;

    let unMoved: (() => void) | undefined;
    let unResized: (() => void) | undefined;
    let boundsTimer: number | undefined;
    let disposed = false;

    (async () => {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const win = getCurrentWindow();

      const persistBounds = () => {
        window.clearTimeout(boundsTimer);
        boundsTimer = window.setTimeout(async () => {
          try {
            const sf = await win.scaleFactor();
            const pos = (await win.outerPosition()).toLogical(sf);
            const size = (await win.innerSize()).toLogical(sf);
            await saveBounds(
              noteId,
              Math.round(pos.x),
              Math.round(pos.y),
              Math.round(size.width),
              Math.round(size.height)
            );
          } catch (err) {
            console.error("saveBounds failed:", err);
          }
        }, 500);
      };

      const offMoved = await win.onMoved(persistBounds);
      const offResized = await win.onResized(persistBounds);

      if (disposed) {
        offMoved();
        offResized();
        return;
      }
      unMoved = offMoved;
      unResized = offResized;
    })();

    return () => {
      disposed = true;
      window.clearTimeout(boundsTimer);
      unMoved?.();
      unResized?.();
    };
  }, [noteId]);

  // --- Live refresh: reflect external changes (hub edits, renames, ...) ---
  useEffect(() => {
    const unsubscribe = subscribeNotesChanged(() => {
      getNote(noteId)
        .then((n) => {
          setColorState(n.color);
          setAlwaysOnTop(n.alwaysOnTop);
          if (!editingTitleRef.current) setTitle(n.title);
          if (!dirtyRef.current) setTodos(n.todos);
        })
        .catch(() => {
          // Note deleted — the backend closes this window itself.
        });
    });
    return unsubscribe;
  }, [noteId]);

  // --- Header actions ---
  const handleCreate = () => {
    createNote(true).catch((err) => console.error("createNote failed:", err));
  };

  const handleHide = () => {
    hideNoteWindow(noteId).catch((err) =>
      console.error("hideNoteWindow failed:", err)
    );
  };

  const startEditTitle = () => {
    setTitleDraft(title);
    setEditingTitle(true);
  };

  const commitTitle = () => {
    if (!editingTitleRef.current) return;
    setEditingTitle(false);
    const next = titleDraft.trim();
    if (next === title) return;
    setTitle(next);
    updateNoteTitle(noteId, next).catch((err) =>
      console.error("updateNoteTitle failed:", err)
    );
  };

  const handlePickColor = (next: NoteColor) => {
    setColorState(next);
    setPaletteOpen(false);
    setColor(noteId, next).catch((err) =>
      console.error("setColor failed:", err)
    );
  };

  const handleTogglePin = async () => {
    try {
      const next = await toggleAlwaysOnTop(noteId);
      setAlwaysOnTop(next);
    } catch (err) {
      console.error("toggleAlwaysOnTop failed:", err);
    }
  };

  const handleConfirmDelete = () => {
    deleteNote(noteId).catch((err) =>
      console.error("deleteNote failed:", err)
    );
  };

  // --- Dismiss delete confirmation with Escape ---
  useEffect(() => {
    if (!confirmOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirmOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmOpen]);

  // --- Todo actions ---
  const handlePatch = (id: string, patch: Partial<TodoItem>) => {
    mutateTodos((prev) =>
      prev.map((t) =>
        t.id === id
          ? { ...t, ...patch, updatedAt: new Date().toISOString() }
          : t
      )
    );
  };

  const handleCycleStatus = (id: string) => {
    const current = todos.find((t) => t.id === id);
    if (!current) return;
    handlePatch(id, { status: STATUS_CYCLE[current.status] });
  };

  const handleRemove = (id: string) => {
    mutateTodos((prev) => prev.filter((t) => t.id !== id));
  };

  const handleAdd = () => {
    const title = addText.trim();
    if (!title) return;
    mutateTodos((prev) => [...prev, newTodo(title)]);
    setAddText("");
    addInputRef.current?.focus();
  };

  const accent = ACCENTS[color];

  return (
    <div
      className="note"
      style={
        {
          "--accent": accent.accent,
          "--accent-soft": accent.soft,
        } as CSSProperties
      }
    >
      <div className="accent-strip" aria-hidden />

      <header className="note-header" data-tauri-drag-region>
        <button
          type="button"
          className="header-btn"
          onClick={handleCreate}
          title="Ghi chú mới"
          aria-label="Ghi chú mới"
        >
          <PlusIcon />
        </button>

        {editingTitle ? (
          <input
            className="note-title-input"
            type="text"
            value={titleDraft}
            placeholder="Tiêu đề..."
            autoFocus
            onChange={(e) => setTitleDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitTitle();
              if (e.key === "Escape") setEditingTitle(false);
            }}
            onBlur={commitTitle}
          />
        ) : (
          <div
            className={`note-title ${title ? "" : "note-title--placeholder"}`}
            onClick={startEditTitle}
            title="Bấm để đổi tên"
          >
            {title || "Ghi chú chưa đặt tên"}
          </div>
        )}

        <div className="header-actions">
          <button
            type="button"
            className={`header-btn ${paletteOpen ? "header-btn--active" : ""}`}
            onClick={() => setPaletteOpen((open) => !open)}
            title="Đổi màu"
            aria-label="Đổi màu"
          >
            <PaletteIcon />
          </button>
          <button
            type="button"
            className={`header-btn ${alwaysOnTop ? "header-btn--pinned" : ""}`}
            onClick={handleTogglePin}
            title={alwaysOnTop ? "Bỏ ghim" : "Ghim lên trên"}
            aria-label={alwaysOnTop ? "Bỏ ghim" : "Ghim lên trên"}
          >
            <PinIcon />
          </button>
          <button
            type="button"
            className="header-btn header-btn--danger"
            onClick={() => setConfirmOpen(true)}
            title="Xoá ghi chú"
            aria-label="Xoá ghi chú"
          >
            <TrashIcon />
          </button>
          <button
            type="button"
            className="header-btn"
            onClick={handleHide}
            title="Ẩn cửa sổ (ghi chú vẫn còn)"
            aria-label="Ẩn cửa sổ"
          >
            <XIcon />
          </button>
        </div>
      </header>

      {paletteOpen && <PaletteRow current={color} onPick={handlePickColor} />}

      <div className="todo-list">
        {todos.length === 0 ? (
          <div className="todo-empty">Chưa có việc nào</div>
        ) : (
          todos.map((todo) => (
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

      <div className="add-row">
        <input
          ref={addInputRef}
          className="add-input"
          type="text"
          placeholder="＋ Thêm việc mới..."
          value={addText}
          onChange={(e) => setAddText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleAdd();
          }}
        />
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
                onClick={handleConfirmDelete}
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
