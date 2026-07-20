import { useMemo, useState } from "react";
import { ACCENTS } from "../../colors";
import { addDaysKey, todayKey } from "../../dates";
import { toggleActive } from "../../todos";
import type { Note, TodoItem } from "../../types";
import ConfirmDialog from "../ConfirmDialog";
import { CheckIcon } from "../icons";

interface DailyBriefingProps {
  notes: Note[];
  onMutateTodos: (
    noteId: string,
    updater: (prev: TodoItem[]) => TodoItem[]
  ) => void;
  /** Row text clicked: close briefing + reveal the todo in the Tasks tab. */
  onOpenTodo: (todoId: string) => void;
  /** "Bắt đầu ngày mới 🚀" / dismissal. */
  onDismiss: () => void;
}

interface Entry {
  note: Note;
  todo: TodoItem;
}

function formatDayMonth(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export default function DailyBriefing({
  notes,
  onMutateTodos,
  onOpenTodo,
  onDismiss,
}: DailyBriefingProps) {
  const today = todayKey();
  const tomorrow = addDaysKey(1);
  const limit = addDaysKey(3);
  /** Pending "Đánh dấu hoàn thành?" confirmation (quick ✓ on a row). */
  const [confirm, setConfirm] = useState<Entry | null>(null);

  const { overdue, dueToday, dueTomorrow, dueSoon } = useMemo(() => {
    const pending: Entry[] = notes.flatMap((note) =>
      note.todos
        .filter((t) => t.status !== "done" && t.dueDate !== null)
        .map((todo) => ({ note, todo }))
    );
    return {
      overdue: pending.filter((e) => (e.todo.dueDate as string) < today),
      dueToday: pending.filter((e) => e.todo.dueDate === today),
      dueTomorrow: pending.filter((e) => e.todo.dueDate === tomorrow),
      dueSoon: pending.filter(
        (e) =>
          (e.todo.dueDate as string) > tomorrow &&
          (e.todo.dueDate as string) <= limit
      ),
    };
  }, [notes, today, tomorrow, limit]);

  const dateLabel = new Date().toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const patchStatus = (entry: Entry, status: TodoItem["status"]) => {
    onMutateTodos(entry.note.id, (prev) =>
      prev.map((t) =>
        t.id === entry.todo.id
          ? { ...t, status, updatedAt: new Date().toISOString() }
          : t
      )
    );
  };

  const renderRow = (entry: Entry) => {
    const { note, todo } = entry;
    return (
      <div key={todo.id} className="briefing-row">
        <button
          type="button"
          className={`status-ctrl status-ctrl--${todo.status}`}
          onClick={(e) => {
            e.stopPropagation();
            patchStatus(entry, toggleActive(todo.status));
          }}
          title="Đổi trạng thái"
          aria-label="Đổi trạng thái"
        >
          {todo.status === "done" && (
            <CheckIcon width={11} height={11} strokeWidth={2.5} />
          )}
          {todo.status === "doing" && <span className="status-dot" />}
        </button>
        <span
          className="briefing-row-title"
          onClick={() => onOpenTodo(todo.id)}
        >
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
        <span
          className="briefing-accent-dot"
          style={{ background: ACCENTS[note.color].accent }}
          title={note.title || "Ghi chú chưa đặt tên"}
          aria-hidden
        />
        <button
          type="button"
          className="todo-complete-ghost"
          onClick={(e) => {
            e.stopPropagation();
            setConfirm(entry);
          }}
          title="Đánh dấu hoàn thành"
          aria-label="Đánh dấu hoàn thành"
        >
          <CheckIcon width={12} height={12} strokeWidth={2.5} />
        </button>
      </div>
    );
  };

  const subGroups: { key: string; label: string; items: Entry[] }[] = [
    { key: "today", label: "Hôm nay", items: dueToday },
    { key: "tomorrow", label: "Ngày mai", items: dueTomorrow },
    { key: "soon", label: "2–3 ngày tới", items: dueSoon },
  ];
  const hasUpcoming = subGroups.some((g) => g.items.length > 0);

  return (
    <div className="briefing-screen">
      <div className="briefing-header" data-tauri-drag-region>
        <div className="briefing-title">🌅 Chào ngày mới</div>
        <div className="briefing-date">{dateLabel}</div>
      </div>

      <div className="briefing-body">
        {overdue.length > 0 && (
          <section className="briefing-section">
            <div className="briefing-section-header briefing-section-header--danger">
              <span aria-hidden>🔥</span>
              Tồn đọng từ trước
              <span className="briefing-count-pill">{overdue.length}</span>
            </div>
            <div className="briefing-rows">{overdue.map(renderRow)}</div>
          </section>
        )}

        {hasUpcoming && (
          <section className="briefing-section">
            <div className="briefing-section-header">
              <span aria-hidden>📅</span>
              Sắp đến hạn
            </div>
            {subGroups.map(
              (group) =>
                group.items.length > 0 && (
                  <div key={group.key} className="briefing-subgroup">
                    <div className="briefing-subgroup-label">
                      {group.label}
                    </div>
                    <div className="briefing-rows">
                      {group.items.map(renderRow)}
                    </div>
                  </div>
                )
            )}
          </section>
        )}

        {overdue.length === 0 && !hasUpcoming && (
          <div className="briefing-empty">
            Không có việc nào cần chú ý — tuyệt vời! 🎉
          </div>
        )}
      </div>

      <div className="briefing-footer">
        <button
          type="button"
          className="briefing-start-btn"
          onClick={onDismiss}
        >
          Bắt đầu ngày mới 🚀
        </button>
      </div>

      {confirm && (
        <ConfirmDialog
          title="Đánh dấu hoàn thành?"
          detail={confirm.todo.title || "(Chưa có tiêu đề)"}
          confirmLabel="Hoàn thành"
          confirmTone="success"
          onConfirm={() => {
            patchStatus(confirm, "done");
            setConfirm(null);
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}
