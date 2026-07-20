import type { TodoItem, TodoStatus } from "./types";

/** todo → doing → done → todo (legacy full cycle, kept for compat). */
export const STATUS_CYCLE: Record<TodoStatus, TodoStatus> = {
  todo: "doing",
  doing: "done",
  done: "todo",
};

/**
 * Status-circle click: only toggles between the two ACTIVE states
 * (todo ↔ doing) so a stray click can never mark a todo done.
 * Completing goes through the explicit "Hoàn thành" confirm flow, and
 * reopening a done todo goes through its own confirm — callers intercept
 * "done" before calling this. If called with "done" anyway, it returns
 * "todo" (the confirmed reopen target).
 */
export function toggleActive(status: TodoStatus): TodoStatus {
  return status === "todo" ? "doing" : "todo";
}

/** New todo with the app-wide defaults (same as the note window quick-add). */
export function newTodo(title: string): TodoItem {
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
