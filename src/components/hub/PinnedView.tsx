import { useMemo, useState } from "react";
import { STATUS_CYCLE } from "../../todos";
import type { Note, TodoItem } from "../../types";
import TodoEditor from "../TodoEditor";
import { ArrowLeftIcon, CheckIcon, PinOffIcon, XIcon } from "../icons";

interface PinnedViewProps {
  notes: Note[];
  onUnpin: () => void;
  onClose: () => void;
  onMutateTodos: (
    noteId: string,
    updater: (prev: TodoItem[]) => TodoItem[]
  ) => void;
  /** Same contract as the hub quick-add: null noteId = create a note first. */
  onQuickAdd: (noteId: string | null, title: string) => void;
}

interface Entry {
  note: Note;
  todo: TodoItem;
}

/** "YYYY-MM-DD" from LOCAL date parts — never toISOString (timezone shifts). */
function todayKey(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function formatDayMonth(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export default function PinnedView({
  notes,
  onUnpin,
  onClose,
  onMutateTodos,
  onQuickAdd,
}: PinnedViewProps) {
  const today = todayKey();
  const [selected, setSelected] = useState<{
    noteId: string;
    todoId: string;
  } | null>(null);
  const [addText, setAddText] = useState("");

  const pending = useMemo<Entry[]>(
    () =>
      notes.flatMap((note) =>
        note.todos
          .filter((t) => t.status !== "done")
          .map((todo) => ({ note, todo }))
      ),
    [notes]
  );

  const groups: { key: string; label: string; danger?: boolean; items: Entry[] }[] =
    [
      {
        key: "overdue",
        label: "Quá hạn",
        danger: true,
        items: pending.filter(
          (e) => e.todo.dueDate !== null && e.todo.dueDate < today
        ),
      },
      {
        key: "today",
        label: "Hôm nay",
        items: pending.filter((e) => e.todo.dueDate === today),
      },
      {
        key: "upcoming",
        label: "Sắp tới",
        items: pending.filter(
          (e) => e.todo.dueDate !== null && e.todo.dueDate > today
        ),
      },
      {
        key: "nodue",
        label: "Không hạn",
        items: pending.filter((e) => e.todo.dueDate === null),
      },
    ];

  // Quick-add target = most recently updated note (create one if none).
  const mostRecentNoteId = useMemo(() => {
    let best: Note | null = null;
    for (const n of notes) {
      if (!best || n.updatedAt > best.updatedAt) best = n;
    }
    return best?.id ?? null;
  }, [notes]);

  const submitQuickAdd = () => {
    const title = addText.trim();
    if (!title) return;
    onQuickAdd(mostRecentNoteId, title);
    setAddText("");
  };

  const patchTodo = (noteId: string, todoId: string, patch: Partial<TodoItem>) => {
    onMutateTodos(noteId, (prev) =>
      prev.map((t) =>
        t.id === todoId
          ? { ...t, ...patch, updatedAt: new Date().toISOString() }
          : t
      )
    );
  };

  const removeTodo = (noteId: string, todoId: string) => {
    onMutateTodos(noteId, (prev) => prev.filter((t) => t.id !== todoId));
  };

  // Live lookup of the selected todo — falls back to the list when gone.
  const detail = (() => {
    if (!selected) return null;
    const note = notes.find((n) => n.id === selected.noteId);
    const todo = note?.todos.find((t) => t.id === selected.todoId);
    return note && todo ? { note, todo } : null;
  })();

  return (
    <div className="pinned-root">
      <header className="pinned-topbar" data-tauri-drag-region>
        <span className="pinned-title">StickyTodo</span>
        <div className="hub-win-controls">
          <button
            type="button"
            className="pinned-unpin"
            onClick={onUnpin}
            title="Gỡ ghim"
            aria-label="Gỡ ghim"
          >
            <PinOffIcon width={14} height={14} />
          </button>
          <button
            type="button"
            className="hub-win-btn hub-win-btn--close"
            onClick={onClose}
            title="Đóng"
            aria-label="Đóng"
          >
            <XIcon />
          </button>
        </div>
      </header>

      {detail ? (
        <div className="pinned-detail">
          <div className="pinned-detail-header">
            <button
              type="button"
              className="header-btn"
              onClick={() => setSelected(null)}
              title="Quay lại"
              aria-label="Quay lại"
            >
              <ArrowLeftIcon />
            </button>
            <span className="pinned-note-name">
              {detail.note.title || "Ghi chú chưa đặt tên"}
            </span>
          </div>
          <div className="pinned-detail-scroll">
            <input
              className="pinned-detail-title"
              type="text"
              value={detail.todo.title}
              placeholder="Tiêu đề..."
              onChange={(e) =>
                patchTodo(detail.note.id, detail.todo.id, {
                  title: e.target.value,
                })
              }
              aria-label="Tiêu đề việc"
            />
            <TodoEditor
              todo={detail.todo}
              onChange={(patch) =>
                patchTodo(detail.note.id, detail.todo.id, patch)
              }
              onRemove={() => {
                removeTodo(detail.note.id, detail.todo.id);
                setSelected(null);
              }}
              onClose={() => setSelected(null)}
            />
          </div>
        </div>
      ) : (
        <>
          <div className="pinned-list">
            {pending.length === 0 ? (
              <div className="pinned-empty">Không còn việc nào 🎉</div>
            ) : (
              groups.map(
                (group) =>
                  group.items.length > 0 && (
                    <section key={group.key} className="pinned-group">
                      <div
                        className={`pinned-group-label ${
                          group.danger ? "pinned-group-label--danger" : ""
                        }`}
                      >
                        {group.label}
                      </div>
                      {group.items.map(({ note, todo }) => (
                        <div
                          key={todo.id}
                          className="pinned-row"
                          onClick={() =>
                            setSelected({ noteId: note.id, todoId: todo.id })
                          }
                        >
                          <button
                            type="button"
                            className={`status-ctrl status-ctrl--${todo.status}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              patchTodo(note.id, todo.id, {
                                status: STATUS_CYCLE[todo.status],
                              });
                            }}
                            title="Đổi trạng thái"
                            aria-label="Đổi trạng thái"
                          >
                            {todo.status === "done" && (
                              <CheckIcon
                                width={11}
                                height={11}
                                strokeWidth={2.5}
                              />
                            )}
                            {todo.status === "doing" && (
                              <span className="status-dot" />
                            )}
                          </button>
                          <span className="pinned-row-title">
                            {todo.title || "(Chưa có tiêu đề)"}
                          </span>
                          {todo.dueDate && (
                            <span
                              className={`due-badge ${
                                todo.dueDate < today
                                  ? "due-badge--overdue"
                                  : todo.dueDate === today
                                  ? "due-badge--today"
                                  : ""
                              }`}
                            >
                              {formatDayMonth(todo.dueDate)}
                              {todo.dueTime ? ` ${todo.dueTime}` : ""}
                            </span>
                          )}
                        </div>
                      ))}
                    </section>
                  )
              )
            )}
          </div>

          <div className="pinned-quickadd">
            <input
              className="pinned-quickadd-input"
              type="text"
              placeholder="Thêm việc nhanh..."
              value={addText}
              onChange={(e) => setAddText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submitQuickAdd();
              }}
              aria-label="Thêm việc nhanh"
            />
          </div>
        </>
      )}
    </div>
  );
}
