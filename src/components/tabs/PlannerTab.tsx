import { useMemo, useState } from "react";
import type { Note, NoteColor, TodoItem, TodoPriority, TodoStatus } from "../../types";
import { ACCENTS } from "../../colors";
import "./PlannerTab.css";

const WEEKDAY_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

/** Indexed by Date#getDay() (0 = Sunday). */
const WEEKDAY_NAMES = [
  "Chủ Nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
];

const NEXT_STATUS: Record<TodoStatus, TodoStatus> = {
  todo: "doing",
  doing: "done",
  done: "todo",
};

const STATUS_LABELS: Record<TodoStatus, string> = {
  todo: "Chưa làm",
  doing: "Đang làm",
  done: "Hoàn thành",
};

const PRIORITY_META: Record<TodoPriority, { label: string; bg: string; fg: string }> = {
  high: { label: "CAO", bg: "rgba(248, 113, 113, 0.18)", fg: "#F87171" },
  medium: { label: "VỪA", bg: "rgba(251, 191, 36, 0.18)", fg: "#FBBF24" },
  low: { label: "THẤP", bg: "rgba(255, 255, 255, 0.10)", fg: "var(--lg-muted)" },
};

const RED = "#F87171";

/** "YYYY-MM-DD" from LOCAL date parts (never toISOString — timezone shifts). */
function toDateKey(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

function todayKey(): string {
  const now = new Date();
  return toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
}

/** "24/10" from "2026-10-24". */
function shortDate(key: string): string {
  return `${key.slice(8, 10)}/${key.slice(5, 7)}`;
}

interface DueEntry {
  noteId: string;
  noteColor: NoteColor;
  todo: TodoItem;
}

interface DayCell {
  key: string;
  day: number;
  inMonth: boolean;
}

/** 6 weeks x 7 days, weeks starting Monday. */
function buildGrid(year: number, monthIndex: number): DayCell[] {
  const first = new Date(year, monthIndex, 1);
  // getDay(): 0=Sun..6=Sat -> offset from Monday
  const offset = (first.getDay() + 6) % 7;
  const cells: DayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(year, monthIndex, 1 - offset + i);
    cells.push({
      key: toDateKey(d.getFullYear(), d.getMonth(), d.getDate()),
      day: d.getDate(),
      inMonth: d.getMonth() === monthIndex,
    });
  }
  return cells;
}

function StatusButton({
  status,
  onClick,
}: {
  status: TodoStatus;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`plnr-status plnr-status--${status}`}
      aria-label={`Trạng thái: ${STATUS_LABELS[status]}. Bấm để chuyển.`}
      title={STATUS_LABELS[status]}
      onClick={onClick}
    >
      {status === "doing" && <span className="plnr-status-dot" />}
      {status === "done" && (
        <svg
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      )}
    </button>
  );
}

function PriorityPill({ priority }: { priority: TodoPriority }) {
  const meta = PRIORITY_META[priority];
  return (
    <span
      className="plnr-pill"
      style={{ background: meta.bg, color: meta.fg }}
    >
      {meta.label}
    </span>
  );
}

function TimeChip({ time, overdue }: { time: string; overdue: boolean }) {
  return (
    <span
      className={overdue ? "plnr-time plnr-time--overdue" : "plnr-time"}
      title={`Đến hạn lúc ${time}`}
    >
      <svg
        width="10"
        height="10"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
      {time}
    </span>
  );
}

export function PlannerTab({
  notes,
  onUpdateTodo,
}: {
  notes: Note[];
  onUpdateTodo: (noteId: string, todo: TodoItem) => void;
}) {
  const today = todayKey();
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState(today);

  /** Every todo with a dueDate, grouped by "YYYY-MM-DD". */
  const dueByDate = useMemo(() => {
    const map = new Map<string, DueEntry[]>();
    for (const note of notes) {
      for (const todo of note.todos) {
        if (!todo.dueDate) continue;
        const entry: DueEntry = { noteId: note.id, noteColor: note.color, todo };
        const list = map.get(todo.dueDate);
        if (list) {
          list.push(entry);
        } else {
          map.set(todo.dueDate, [entry]);
        }
      }
    }
    return map;
  }, [notes]);

  /** All UNDONE todos with any dueDate, soonest first (independent of selection). */
  const dueEntries = useMemo(() => {
    const list: DueEntry[] = [];
    for (const note of notes) {
      for (const todo of note.todos) {
        if (todo.dueDate && todo.status !== "done") {
          list.push({ noteId: note.id, noteColor: note.color, todo });
        }
      }
    }
    list.sort((a, b) =>
      (a.todo.dueDate ?? "").localeCompare(b.todo.dueDate ?? "")
    );
    return list;
  }, [notes]);

  const grid = useMemo(() => buildGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const selectedEntries = dueByDate.get(selectedDate) ?? [];

  const selectedLabel = useMemo(() => {
    const y = Number(selectedDate.slice(0, 4));
    const m = Number(selectedDate.slice(5, 7));
    const d = Number(selectedDate.slice(8, 10));
    const date = new Date(y, m - 1, d);
    const weekday = WEEKDAY_NAMES[date.getDay()] ?? "";
    return `${weekday}, ${shortDate(selectedDate)}`;
  }, [selectedDate]);

  function goMonth(delta: number) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }

  function cycleStatus(entry: DueEntry) {
    onUpdateTodo(entry.noteId, {
      ...entry.todo,
      status: NEXT_STATUS[entry.todo.status],
      updatedAt: new Date().toISOString(),
    });
  }

  /** Calendar dot color: red when high priority or overdue-undone, else note accent. */
  function dotColor(dayKey: string, entry: DueEntry): string {
    if (entry.todo.priority === "high") return RED;
    if (dayKey < today && entry.todo.status !== "done") return RED;
    return ACCENTS[entry.noteColor].accent;
  }

  const remaining = dueEntries.length;
  const visibleDue = dueEntries.slice(0, 8);
  const hiddenDue = remaining - visibleDue.length;

  return (
    <div className="plnr-root">
      {/* ---- Calendar ---- */}
      <section className="plnr-card plnr-calendar">
        <div className="plnr-cal-header">
          <button
            type="button"
            className="plnr-nav-btn"
            aria-label="Tháng trước"
            onClick={() => goMonth(-1)}
          >
            ‹
          </button>
          <div className="plnr-cal-title">
            Tháng {viewMonth + 1} {viewYear}
          </div>
          <button
            type="button"
            className="plnr-nav-btn"
            aria-label="Tháng sau"
            onClick={() => goMonth(1)}
          >
            ›
          </button>
        </div>

        <div className="plnr-weekdays">
          {WEEKDAY_HEADERS.map((w) => (
            <div key={w} className="plnr-weekday">
              {w}
            </div>
          ))}
        </div>

        <div className="plnr-grid">
          {grid.map((cell) => {
            const entries = dueByDate.get(cell.key) ?? [];
            const isToday = cell.key === today;
            const isSelected = cell.key === selectedDate;
            const cls = [
              "plnr-day",
              cell.inMonth ? "" : "plnr-day--dim",
              isToday ? "plnr-day--today" : "",
              isSelected ? "plnr-day--selected" : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <button
                key={cell.key}
                type="button"
                className={cls}
                onClick={() => setSelectedDate(cell.key)}
              >
                <span className="plnr-day-num">{cell.day}</span>
                {entries.length > 0 && (
                  <span className="plnr-dots" aria-hidden>
                    {entries.slice(0, 3).map((entry) => (
                      <span
                        key={entry.todo.id}
                        className="plnr-dot"
                        style={{ background: dotColor(cell.key, entry) }}
                      />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* ---- Day agenda ---- */}
      <div className="plnr-section-head">
        <h2 className="plnr-section-title">📆 Việc trong ngày</h2>
        <span className="plnr-section-sub">{selectedLabel}</span>
      </div>

      {selectedEntries.length === 0 ? (
        <div className="plnr-empty">Không có việc nào trong ngày này</div>
      ) : (
        <div className="plnr-events">
          {selectedEntries.map((entry) => {
            const done = entry.todo.status === "done";
            const accent = ACCENTS[entry.noteColor].accent;
            const due = entry.todo.dueDate ?? selectedDate;
            const firstTag = entry.todo.tags[0];
            const dueTime = entry.todo.dueTime ?? null;
            const overdue = due < today && !done;
            return (
              <article
                key={entry.todo.id}
                className={done ? "plnr-card plnr-event plnr-event--done" : "plnr-card plnr-event"}
              >
                <div className="plnr-event-date" style={{ color: accent }}>
                  <span className="plnr-event-day">{Number(due.slice(8, 10))}</span>
                  <span className="plnr-event-month">TH{Number(due.slice(5, 7))}</span>
                </div>
                <div className="plnr-event-divider" />
                <div className="plnr-event-body">
                  <div
                    className={
                      done ? "plnr-event-title plnr-event-title--done" : "plnr-event-title"
                    }
                  >
                    {entry.todo.title}
                  </div>
                  <div className="plnr-event-meta">
                    <PriorityPill priority={entry.todo.priority} />
                    {dueTime ? (
                      <TimeChip time={dueTime} overdue={overdue} />
                    ) : null}
                    {firstTag ? (
                      <span className="plnr-event-tag">#{firstTag}</span>
                    ) : null}
                  </div>
                </div>
                <StatusButton
                  status={entry.todo.status}
                  onClick={() => cycleStatus(entry)}
                />
              </article>
            );
          })}
        </div>
      )}

      {/* ---- Upcoming / overdue ---- */}
      <div className="plnr-section-head">
        <h2 className="plnr-section-title">⚠ Việc đến hạn</h2>
        {remaining === 0 ? (
          <span className="plnr-count-pill plnr-count-pill--green">Xong hết</span>
        ) : (
          <span className="plnr-count-pill plnr-count-pill--red">
            {remaining} còn lại
          </span>
        )}
      </div>

      {remaining === 0 ? (
        <div className="plnr-empty">Không có việc nào đến hạn</div>
      ) : (
        <div className="plnr-card plnr-due-card">
          {visibleDue.map((entry) => {
            const due = entry.todo.dueDate ?? "";
            const overdue = due !== "" && due < today;
            const dueTime = entry.todo.dueTime ?? null;
            return (
              <div key={entry.todo.id} className="plnr-due-row">
                <StatusButton
                  status={entry.todo.status}
                  onClick={() => cycleStatus(entry)}
                />
                <span className="plnr-due-title">{entry.todo.title}</span>
                {dueTime ? <TimeChip time={dueTime} overdue={overdue} /> : null}
                <PriorityPill priority={entry.todo.priority} />
                <span
                  className={
                    overdue ? "plnr-due-date plnr-due-date--overdue" : "plnr-due-date"
                  }
                >
                  {shortDate(due)}
                </span>
              </div>
            );
          })}
          {hiddenDue > 0 && (
            <div className="plnr-due-more">+{hiddenDue} việc khác</div>
          )}
        </div>
      )}
    </div>
  );
}
