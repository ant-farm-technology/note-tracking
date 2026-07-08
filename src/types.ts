export type NoteColor =
  | "yellow"
  | "green"
  | "pink"
  | "purple"
  | "blue"
  | "charcoal";

export type TodoStatus = "todo" | "doing" | "done";

export type TodoPriority = "low" | "medium" | "high";

export interface TodoItem {
  id: string;
  title: string;
  content: string;
  status: TodoStatus;
  priority: TodoPriority;
  tags: string[];
  startDate: string | null; // "YYYY-MM-DD"
  dueDate: string | null; // "YYYY-MM-DD"
  dueTime: string | null; // "HH:mm"
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  color: NoteColor;
  popped: boolean;
  todos: TodoItem[];
  x: number;
  y: number;
  width: number;
  height: number;
  alwaysOnTop: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  defaultColor: NoteColor;
  autostart: boolean;
  hubPinned: boolean;
  remindersEnabled: boolean;
  dailyReminderTime: string; // "HH:mm"
}

export interface FocusSession {
  id: string;
  todoId: string | null;
  noteId: string | null;
  todoTitle: string;
  startedAt: string; // ISO
  durationSec: number;
  completed: boolean;
}
