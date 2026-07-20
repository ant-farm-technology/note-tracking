import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ACCENTS } from "../../colors";
import { smoothScrollToCard } from "../../scroll";
import { toggleActive } from "../../todos";
import type { Note, TodoItem, TodoPriority } from "../../types";
import Collapsible from "../Collapsible";
import ConfirmDialog from "../ConfirmDialog";
import TodoEditor from "../TodoEditor";
import { CheckCircleIcon, CheckIcon } from "../icons";
import NoteSelect from "./NoteSelect";
import { formatClock } from "./useFocusSession";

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
  /** Remaining seconds of a live (running/paused) focus session, else null. */
  focusRemainingSec: number | null;
  onOpenFocus: () => void;
  /** One-shot request: expand this todo, scroll it to top, then report done. */
  focusTodoId: string | null;
  onFocusTodoHandled: () => void;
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

interface Group {
  key: string;
  label: string;
  danger?: boolean;
  items: Entry[];
}

/** Split undone entries into the due-date groups, in display order. */
function buildGroups(entries: Entry[], today: string): Group[] {
  const pending = entries.filter((e) => e.todo.status !== "done");
  return [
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
      label: "Không có hạn",
      items: pending.filter((e) => e.todo.dueDate === null),
    },
  ];
}

/** Default (collapsed) view: max 6 undone entries in group-priority order. */
function buildPreview(groups: Group[]): Entry[] {
  return groups.flatMap((g) => g.items).slice(0, 6);
}

function TaskCard({
  entry,
  today,
  expanded,
  onToggleExpanded,
  onMutateTodos,
  cardRef,
}: {
  entry: Entry;
  today: string;
  expanded: boolean;
  onToggleExpanded: (expanded: boolean) => void;
  onMutateTodos: TasksTabProps["onMutateTodos"];
  cardRef: (el: HTMLDivElement | null) => void;
}) {
  const { note, todo } = entry;
  const [confirm, setConfirm] = useState<"complete" | "reopen" | null>(null);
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
      ref={cardRef}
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
            if (done) setConfirm("reopen");
            else patch({ status: toggleActive(todo.status) });
          }}
          title={done ? "Đã xong — bấm để mở lại" : "Đổi trạng thái"}
          aria-label={done ? "Đã xong — bấm để mở lại" : "Đổi trạng thái"}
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

        {!done && (
          <button
            type="button"
            className="todo-complete-ghost"
            onClick={(e) => {
              e.stopPropagation();
              setConfirm("complete");
            }}
            title="Đánh dấu hoàn thành"
            aria-label="Đánh dấu hoàn thành"
          >
            <CheckIcon width={12} height={12} strokeWidth={2.5} />
          </button>
        )}
      </div>

      <Collapsible open={expanded}>
        <TodoEditor
          todo={todo}
          onChange={patch}
          onRemove={remove}
          onClose={() => onToggleExpanded(false)}
        />
      </Collapsible>

      {confirm && (
        <ConfirmDialog
          title={
            confirm === "complete" ? "Đánh dấu hoàn thành?" : "Mở lại việc này?"
          }
          detail={todo.title || "(Chưa có tiêu đề)"}
          confirmLabel={confirm === "complete" ? "Hoàn thành" : "Mở lại"}
          confirmTone={confirm === "complete" ? "success" : "accent"}
          onConfirm={() => {
            setConfirm(null);
            patch({ status: confirm === "complete" ? "done" : "todo" });
          }}
          onCancel={() => setConfirm(null)}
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
  focusRemainingSec,
  onOpenFocus,
  focusTodoId,
  onFocusTodoHandled,
}: TasksTabProps) {
  const today = todayKey();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [addText, setAddText] = useState("");
  /** Note filter for the list + quick-add target ("all" = no filter). */
  const [filterNoteId, setFilterNoteId] = useState<string>("all");
  /** Rendered card DOM nodes by todo id (for scroll-on-expand). */
  const cardRefs = useRef(new Map<string, HTMLDivElement>());

  const allEntries = useMemo<Entry[]>(
    () => notes.flatMap((note) => note.todos.map((todo) => ({ note, todo }))),
    [notes]
  );

  // The filtered note, or null when "all" / the note no longer exists.
  const filterNote =
    filterNoteId !== "all"
      ? notes.find((n) => n.id === filterNoteId) ?? null
      : null;

  // If the filtered note gets deleted, fall back to "all" (filterNote above
  // already guards the in-between render).
  useEffect(() => {
    if (filterNoteId !== "all" && !notes.some((n) => n.id === filterNoteId)) {
      setFilterNoteId("all");
    }
  }, [notes, filterNoteId]);

  // Stat cards stay GLOBAL (they're the "Tổng quan") — never filtered.
  const totalCount = allEntries.length;
  const doneCount = allEntries.filter((e) => e.todo.status === "done").length;
  const highPending = allEntries.filter(
    (e) => e.todo.priority === "high" && e.todo.status !== "done"
  ).length;

  // Everything below (groups, preview, done section) honors the filter.
  const entries = filterNote
    ? allEntries.filter((e) => e.note.id === filterNote.id)
    : allEntries;
  const doneEntries = entries.filter((e) => e.todo.status === "done");
  const pending = entries.filter((e) => e.todo.status !== "done");

  const groups = buildGroups(entries, today);
  const preview = buildPreview(groups);

  // Honor a one-shot "reveal this todo" request (e.g. from the daily
  // briefing): expand it, switch to "Xem tất cả" if it's not in the default
  // visible slice, then let the scroll effect below bring it to the top.
  // If the note filter hides the target, drop back to "all" first.
  useEffect(() => {
    if (!focusTodoId) return;
    const entry = allEntries.find((e) => e.todo.id === focusTodoId);
    if (entry) {
      const hiddenByFilter =
        filterNote !== null && entry.note.id !== filterNote.id;
      if (hiddenByFilter) setFilterNoteId("all");
      if (entry.todo.status === "done") {
        setShowDone(true);
      } else {
        // Check against the preview that will actually be on screen.
        const visiblePreview = hiddenByFilter
          ? buildPreview(buildGroups(allEntries, today))
          : preview;
        if (!visiblePreview.some((e) => e.todo.id === focusTodoId)) {
          setShowAll(true);
        }
      }
      setExpandedId(focusTodoId);
    }
    onFocusTodoHandled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTodoId]);

  // After a row expands, scroll its card so the title lands at the top.
  // smoothScrollToCard waits for the editor's layout to settle first.
  useEffect(() => {
    if (!expandedId) return;
    const card = cardRefs.current.get(expandedId);
    if (!card) return;
    return smoothScrollToCard(card);
  }, [expandedId]);

  // Quick-add target: the filtered note, else the most recently updated one.
  const mostRecentNoteId = useMemo(() => {
    let best: Note | null = null;
    for (const n of notes) {
      if (!best || n.updatedAt > best.updatedAt) best = n;
    }
    return best?.id ?? "";
  }, [notes]);

  const effectiveTarget = filterNote ? filterNote.id : mostRecentNoteId;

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
      cardRef={(el) => {
        if (el) cardRefs.current.set(entry.todo.id, el);
        else cardRefs.current.delete(entry.todo.id);
      }}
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
                {focusRemainingSec !== null
                  ? `Đang tập trung — ${formatClock(focusRemainingSec)}`
                  : focusTodaySec > 0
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

        {filterNote && (
          <button
            type="button"
            className="hub-filter-chip"
            onClick={() => setFilterNoteId("all")}
            title="Bỏ lọc — hiện tất cả ghi chú"
            aria-label={`Đang lọc theo "${
              filterNote.title || "Chưa đặt tên"
            }" — bấm để bỏ lọc`}
          >
            <span
              className="note-select-dot"
              style={{ background: ACCENTS[filterNote.color].accent }}
              aria-hidden
            />
            <span className="hub-filter-chip-title">
              {filterNote.title || "Chưa đặt tên"}
            </span>
            <span className="hub-filter-chip-x" aria-hidden>
              ✕
            </span>
          </button>
        )}

        {pending.length === 0 && doneEntries.length === 0 && (
          <div className="hub-tasks-empty">
            {filterNote ? "Ghi chú này chưa có việc nào" : "Chưa có việc nào"}
          </div>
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
        <NoteSelect
          notes={notes}
          value={filterNote ? filterNote.id : "all"}
          onChange={setFilterNoteId}
          disabled={notes.length === 0}
          includeAll
        />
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
