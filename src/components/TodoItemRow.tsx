import { useState } from "react";
import type { TodoItem } from "../types";
import { CheckIcon } from "./icons";
import TodoEditor from "./TodoEditor";

interface TodoItemRowProps {
  todo: TodoItem;
  onCycleStatus: () => void;
  onChange: (patch: Partial<TodoItem>) => void;
  onRemove: () => void;
}

function todayLocal(): string {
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

const STATUS_TITLES: Record<TodoItem["status"], string> = {
  todo: "Chưa làm — bấm để chuyển sang Đang làm",
  doing: "Đang làm — bấm để chuyển sang Đã xong",
  done: "Đã xong — bấm để chuyển về Chưa làm",
};

const PRIORITY_TITLES: Record<TodoItem["priority"], string> = {
  low: "Ưu tiên thấp",
  medium: "Ưu tiên vừa",
  high: "Ưu tiên cao",
};

function DueBadge({ todo }: { todo: TodoItem }) {
  if (!todo.dueDate) return null;

  const today = todayLocal();
  if (todo.status !== "done") {
    if (todo.dueDate < today) {
      return <span className="due-badge due-badge--overdue">Quá hạn</span>;
    }
    if (todo.dueDate === today) {
      return <span className="due-badge due-badge--today">Hôm nay</span>;
    }
  }
  return (
    <span className="due-badge">
      {formatDayMonth(todo.dueDate)}
      {todo.dueTime ? ` ${todo.dueTime}` : ""}
    </span>
  );
}

export default function TodoItemRow({
  todo,
  onCycleStatus,
  onChange,
  onRemove,
}: TodoItemRowProps) {
  const [expanded, setExpanded] = useState(false);

  const done = todo.status === "done";

  return (
    <div
      className={`todo-card ${done ? "todo-card--done" : ""} ${
        expanded ? "todo-card--expanded" : ""
      }`}
    >
      <div
        className="todo-row"
        onClick={() => {
          if (!expanded) setExpanded(true);
        }}
      >
        <button
          type="button"
          className={`status-ctrl status-ctrl--${todo.status}`}
          onClick={(e) => {
            e.stopPropagation();
            onCycleStatus();
          }}
          title={STATUS_TITLES[todo.status]}
          aria-label={STATUS_TITLES[todo.status]}
        >
          {todo.status === "done" && <CheckIcon width={11} height={11} strokeWidth={2.5} />}
          {todo.status === "doing" && <span className="status-dot" />}
        </button>

        <span className={`todo-title ${done ? "todo-title--done" : ""}`}>
          {todo.title || "(Chưa có tiêu đề)"}
        </span>

        <span className="todo-meta">
          <span
            className={`priority-dot priority-dot--${todo.priority}`}
            title={PRIORITY_TITLES[todo.priority]}
            aria-label={PRIORITY_TITLES[todo.priority]}
          />
          <DueBadge todo={todo} />
        </span>
      </div>

      {expanded && (
        <TodoEditor
          todo={todo}
          onChange={onChange}
          onRemove={onRemove}
          onClose={() => setExpanded(false)}
        />
      )}
    </div>
  );
}
