import type { TodoItem, TodoStatus } from "./types";

/** todo → doing → done → todo */
export const STATUS_CYCLE: Record<TodoStatus, TodoStatus> = {
  todo: "doing",
  doing: "done",
  done: "todo",
};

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
