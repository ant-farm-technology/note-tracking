import { useMemo, useState, type RefObject } from "react";
import { STATUS_CYCLE } from "../../todos";
import type { Note, TodoItem, TodoPriority } from "../../types";
import TodoEditor from "../TodoEditor";
import { CheckCircleIcon, CheckIcon } from "../icons";

interface TasksTabProps {
  notes: Note[];
  quickAddRef: RefObject<HTMLInputElement>;
  onMutateTodos: (
    noteId: string,
    updater: (prev: TodoItem[]) => TodoItem[]
  ) => void;
  onQuickAdd: (noteId: string | null, title: string) => void;
  /** Total seconds focused today (sum of today's FocusSession durations). */
  focusTodaySec: number;
  onOpenFocus: () => void;
}

/** "Xh Ym hôm nay" from a seconds total. */
function formatFocusToday(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (h > 0) return `${h}h ${m}m hôm nay`;
  return `${m}m hôm nay`;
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

const PRIORITY_PILLS: Record<TodoPriority, { label: string; cls: string }> = {
  high: { label: "CAO", cls: "pill--high" },
  medium: { label: "VỪA", cls: "pill--medium" },
  low: { label: "THẤP", cls: "pill--low" },
};

function TaskCard({
  entry,
  today,
  expanded,
  onToggleExpanded,
  onMutateTodos,
}: {
  entry: Entry;
  today: string;
  expanded: boolean;
  onToggleExpanded: (expanded: boolean) => void;
  onMutateTodos: TasksTabProps["onMutateTodos"];
}) {
  const { note, todo } = entry;
  const done = todo.status === "done";
  const overdue = !done && todo.dueDate !== null && todo.dueDate < today;
  const pill = PRIORITY_PILLS[todo.priority];
  const firstTag = todo.tags[0];

  const patch = (p: Partial<TodoItem>) => {
    onMutateTodos(note.id, (prev) =>
      prev.map((t) =>
        t.id === todo.id
          ? { ...t, ...p, updatedAt: new Date().toISOString() }
          : t
      )
    );
  };

  const remove = () => {
    onMutateTodos(note.id, (prev) => prev.filter((t) => t.id !== todo.id));
  };

  return (
    <div
      className={`todo-card ${done ? "todo-card--done" : ""} ${
        expanded ? "todo-card--expanded" : ""
      }`}
    >
      <div
        className="task-card-row"
        onClick={() => {
          if (!expanded) onToggleExpanded(true);
        }}
      >
        <button
          type="button"
          className={`status-ctrl status-ctrl--${todo.status}`}
          onClick={(e) => {
            e.stopPropagation();
            patch({ status: STATUS_CYCLE[todo.status] });
          }}
          title="Đổi trạng thái"
          aria-label="Đổi trạng thái"
        >
          {todo.status === "done" && (
            <CheckIcon width={11} height={11} strokeWidth={2.5} />
          )}
          {todo.status === "doing" && <span className="status-dot" />}
        </button>

        <div className="task-body">
          <div className={`task-title ${done ? "task-title--done" : ""}`}>
            {todo.title || "(Chưa có tiêu đề)"}
          </div>
          <div className="task-meta">
            <span className={`pill ${pill.cls}`}>{pill.label}</span>
            {todo.dueDate && (
              <span
                className={`task-due ${overdue ? "task-due--overdue" : ""}`}
              >
                <span aria-hidden>🕐</span>
                {formatDayMonth(todo.dueDate)}
                {todo.dueTime ? ` ${todo.dueTime}` : ""}
              </span>
            )}
            {firstTag && <span className="task-tag">#{firstTag}</span>}
          </div>
        </div>
      </div>

      {expanded && (
        <TodoEditor
          todo={todo}
          onChange={patch}
          onRemove={remove}
          onClose={() => onToggleExpanded(false)}
        />
      )}
    </div>
  );
}

export default function TasksTab({
  notes,
  quickAddRef,
  onMutateTodos,
  onQuickAdd,
  focusTodaySec,
  onOpenFocus,
}: TasksTabProps) {
  const today = todayKey();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [addText, setAddText] = useState("");
  const [targetNoteId, setTargetNoteId] = useState<string>("");

  const entries = useMemo<Entry[]>(
    () => notes.flatMap((note) => note.todos.map((todo) => ({ note, todo }))),
    [notes]
  );

  const totalCount = entries.length;
  const doneEntries = entries.filter((e) => e.todo.status === "done");
  const doneCount = doneEntries.length;
  const highPending = entries.filter(
    (e) => e.todo.priority === "high" && e.todo.status !== "done"
  ).length;

  const pending = entries.filter((e) => e.todo.status !== "done");
  const overdue = pending.filter(
    (e) => e.todo.dueDate !== null && e.todo.dueDate < today
  );
  const dueToday = pending.filter((e) => e.todo.dueDate === today);
  const upcoming = pending.filter(
    (e) => e.todo.dueDate !== null && e.todo.dueDate > today
  );
  const noDue = pending.filter((e) => e.todo.dueDate === null);

  const groups: {
    key: string;
    label: string;
    danger?: boolean;
    items: Entry[];
  }[] = [
    { key: "overdue", label: "Quá hạn", danger: true, items: overdue },
    { key: "today", label: "Hôm nay", items: dueToday },
    { key: "upcoming", label: "Sắp tới", items: upcoming },
    { key: "nodue", label: "Không có hạn", items: noDue },
  ];

  /** Default view: max 6 undone, in group-priority order. */
  const preview = groups.flatMap((g) => g.items).slice(0, 6);

  // Default quick-add target = most recently updated note.
  const mostRecentNoteId = useMemo(() => {
    let best: Note | null = null;
    for (const n of notes) {
      if (!best || n.updatedAt > best.updatedAt) best = n;
    }
    return best?.id ?? "";
  }, [notes]);

  const effectiveTarget = notes.some((n) => n.id === targetNoteId)
    ? targetNoteId
    : mostRecentNoteId;

  const submitQuickAdd = () => {
    const title = addText.trim();
    if (!title) return;
    onQuickAdd(effectiveTarget || null, title);
    setAddText("");
    quickAddRef.current?.focus();
  };

  const dateLabel = new Date().toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const renderCard = (entry: Entry) => (
    <TaskCard
      key={entry.todo.id}
      entry={entry}
      today={today}
      expanded={expandedId === entry.todo.id}
      onToggleExpanded={(open) => setExpandedId(open ? entry.todo.id : null)}
      onMutateTodos={onMutateTodos}
    />
  );

  return (
    <div className="hub-tasks">
      <div className="hub-tasks-scroll">
        <div className="hub-tasks-header">
          <div className="hub-eyebrow">Tổng quan</div>
          <h1 className="hub-tasks-title">Việc hôm nay</h1>
          <div className="hub-tasks-date">
            <span aria-hidden>📅</span>
            <span className="hub-tasks-date-text">{dateLabel}</span>
          </div>
        </div>

        <div className="hub-stats">
          <div className="stat-card">
            <span className="stat-icon stat-icon--accent" aria-hidden>
              <CheckCircleIcon width={19} height={19} />
            </span>
            <span className="stat-body">
              <span className="stat-value">
                {doneCount} / {totalCount}
              </span>
              <span className="stat-label">Việc hoàn thành</span>
            </span>
          </div>

          <div className="stat-card">
            <span className="stat-icon stat-icon--danger" aria-hidden>
              !
            </span>
            <span className="stat-body">
              <span className="stat-value stat-value--danger">
                {highPending}
              </span>
              <span className="stat-label">Ưu tiên cao đang chờ</span>
            </span>
          </div>

          <button
            type="button"
            className="stat-card stat-card--focus"
            onClick={onOpenFocus}
            title="Mở chế độ tập trung"
          >
            <span className="stat-icon stat-icon--accent" aria-hidden>
              ⚡
            </span>
            <span className="stat-body">
              <span className="stat-title">Chế độ tập trung</span>
              <span className="stat-sub">
                {focusTodaySec > 0
                  ? formatFocusToday(focusTodaySec)
                  : "Chưa có phiên nào hôm nay"}
              </span>
            </span>
          </button>
        </div>

        <div className="hub-section-row">
          <span className="hub-section-title">Việc sắp tới</span>
          <button
            type="button"
            className="hub-section-link"
            onClick={() => setShowAll((s) => !s)}
            aria-expanded={showAll}
          >
            {showAll ? "Thu gọn" : "Xem tất cả"}
          </button>
        </div>

        {pending.length === 0 && doneEntries.length === 0 && (
          <div className="hub-tasks-empty">Chưa có việc nào</div>
        )}

        {!showAll ? (
          preview.length > 0 && (
            <div className="hub-group-list">{preview.map(renderCard)}</div>
          )
        ) : (
          groups.map(
            (group) =>
              group.items.length > 0 && (
                <section key={group.key} className="hub-group">
                  <div
                    className={`hub-group-header ${
                      group.danger ? "hub-group-header--danger" : ""
                    }`}
                  >
                    {group.label}
                    <span className="hub-group-count">
                      {group.items.length}
                    </span>
                  </div>
                  <div className="hub-group-list">
                    {group.items.map(renderCard)}
                  </div>
                </section>
              )
          )
        )}

        {doneEntries.length > 0 && (
          <section className="hub-group">
            <button
              type="button"
              className="hub-done-toggle"
              onClick={() => setShowDone((s) => !s)}
              aria-expanded={showDone}
            >
              <span
                className={`hub-done-chevron ${
                  showDone ? "hub-done-chevron--open" : ""
                }`}
                aria-hidden
              >
                ›
              </span>
              Đã xong ({doneEntries.length})
            </button>
            {showDone && (
              <div className="hub-group-list">{doneEntries.map(renderCard)}</div>
            )}
          </section>
        )}
      </div>

      <div className="hub-quickadd">
        <select
          className="hub-quickadd-select"
          value={effectiveTarget}
          onChange={(e) => setTargetNoteId(e.target.value)}
          aria-label="Chọn ghi chú"
          disabled={notes.length === 0}
        >
          {notes.length === 0 ? (
            <option value="">Ghi chú mới</option>
          ) : (
            notes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title || "Ghi chú chưa đặt tên"}
              </option>
            ))
          )}
        </select>
        <input
          ref={quickAddRef}
          className="hub-quickadd-input"
          type="text"
          placeholder="Thêm việc nhanh..."
          value={addText}
          onChange={(e) => setAddText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submitQuickAdd();
          }}
        />
      </div>
    </div>
  );
}
