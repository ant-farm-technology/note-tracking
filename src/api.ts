import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type {
  AppSettings,
  FocusSession,
  Note,
  NoteColor,
  TodoItem,
  Tombstone,
} from "./types";

export function listNotes(): Promise<Note[]> {
  return invoke("list_notes");
}

export function getNote(id: string): Promise<Note> {
  return invoke("get_note", { id });
}

export function createNote(popOut = false): Promise<Note> {
  return invoke("create_note", { popOut });
}

export function updateTodos(id: string, todos: TodoItem[]): Promise<Note> {
  return invoke("update_todos", { id, todos });
}

export function updateNoteTitle(id: string, title: string): Promise<Note> {
  return invoke("update_note_title", { id, title });
}

export function updateNoteMeta(
  id: string,
  title: string,
  content: string,
  tags: string[]
): Promise<Note> {
  return invoke("update_note_meta", { id, title, content, tags });
}

export function setColor(id: string, color: NoteColor): Promise<Note> {
  return invoke("set_color", { id, color });
}

export function toggleAlwaysOnTop(id: string): Promise<boolean> {
  return invoke("toggle_always_on_top", { id });
}

export function saveBounds(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number
): Promise<void> {
  return invoke("save_bounds", { id, x, y, width, height });
}

export function deleteNote(id: string): Promise<void> {
  return invoke("delete_note", { id });
}

export function openNoteWindow(id: string): Promise<void> {
  return invoke("open_note_window", { id });
}

export function hideNoteWindow(id: string): Promise<void> {
  return invoke("hide_note_window", { id });
}

export function getSettings(): Promise<AppSettings> {
  return invoke("get_settings");
}

export function setSettings(s: AppSettings): Promise<AppSettings> {
  return invoke("set_settings", { settings: s });
}

/** Pin/unpin the hub as a compact always-on-top widget (backend resizes the window). */
export function setHubPinned(pinned: boolean): Promise<AppSettings> {
  return invoke("set_hub_pinned", { pinned });
}

export function addFocusSession(session: FocusSession): Promise<void> {
  return invoke("add_focus_session", { session });
}

export function listFocusSessions(): Promise<FocusSession[]> {
  return invoke("list_focus_sessions");
}

export function sendNotification(title: string, body: string): Promise<void> {
  return invoke("send_notification", { title, body });
}

// ---- Account sync ----

export function listTombstones(): Promise<Tombstone[]> {
  return invoke("list_tombstones");
}

/** Merge a pulled sync snapshot into the local stores (last-write-wins). */
export function applySync(notes: Note[], deleted: Tombstone[]): Promise<void> {
  return invoke("apply_sync", { notes, deleted });
}

/** Prune tombstones the sync server has acknowledged. */
export function clearSyncedTombstones(ids: string[]): Promise<void> {
  return invoke("clear_synced_tombstones", { ids });
}

/**
 * Wipe all local notes + tombstones (persisted empty) and close every
 * floating note window. Used when signing into a different account.
 */
export function resetLocalData(): Promise<void> {
  return invoke("reset_local_data");
}

/**
 * Subscribe to the backend "notes-changed" event.
 * No-op outside Tauri. Returns an unsubscribe function.
 */
export function subscribeNotesChanged(cb: () => void): () => void {
  if (!("__TAURI_INTERNALS__" in window)) {
    return () => {};
  }

  let unlisten: (() => void) | undefined;
  let disposed = false;

  listen("notes-changed", () => cb())
    .then((un) => {
      if (disposed) {
        un();
      } else {
        unlisten = un;
      }
    })
    .catch((err) => console.error("listen(notes-changed) failed:", err));

  return () => {
    disposed = true;
    unlisten?.();
    unlisten = undefined;
  };
}
