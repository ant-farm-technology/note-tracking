import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  createNote,
  deleteNote,
  getSettings,
  listFocusSessions,
  listNotes,
  setColor,
  setHubPinned,
  setSettings as apiSetSettings,
  subscribeNotesChanged,
  updateNoteMeta,
  updateTodos,
} from "../../api";
import { ACCENTS } from "../../colors";
import { newTodo } from "../../todos";
import type {
  AppSettings,
  FocusSession,
  Note,
  NoteColor,
  TodoItem,
} from "../../types";
import { PlannerTab } from "../tabs/PlannerTab";
import { SettingsTab } from "../tabs/SettingsTab";
import {
  CalendarIcon,
  CheckCircleIcon,
  GearIcon,
  MinusIcon,
  NoteIcon,
  PinIcon,
  PlusIcon,
  XIcon,
} from "../icons";
import TasksTab from "./TasksTab";
import NotesTab from "./NotesTab";
import NoteDetail from "./NoteDetail";
import FocusScreen from "./FocusScreen";
import PinnedView from "./PinnedView";

type HubTab = "tasks" | "notes" | "planner" | "settings";

const isTauri = "__TAURI_INTERNALS__" in window;

const NAV_ITEMS: { id: HubTab; label: string }[] = [
  { id: "tasks", label: "Nhiệm vụ" },
  { id: "notes", label: "Ghi chú" },
  { id: "planner", label: "Lịch" },
  { id: "settings", label: "Cài đặt" },
];

function navIcon(tab: HubTab) {
  const size = { width: 18, height: 18 };
  switch (tab) {
    case "tasks":
      return <CheckCircleIcon {...size} />;
    case "notes":
      return <NoteIcon {...size} />;
    case "planner":
      return <CalendarIcon {...size} />;
    case "settings":
      return <GearIcon {...size} />;
  }
}

interface PendingSave {
  timer: number;
  todos: TodoItem[];
}

export default function HubApp() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [settings, setSettingsState] = useState<AppSettings | null>(null);
  const [tab, setTab] = useState<HubTab>("tasks");
  const [detailNoteId, setDetailNoteId] = useState<string | null>(null);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [focusOpen, setFocusOpen] = useState(false);

  const quickAddRef = useRef<HTMLInputElement>(null);
  /** Notes with a debounced updateTodos still in flight — refetch keeps their local todos. */
  const pendingSavesRef = useRef(new Map<string, PendingSave>());

  const refetchSessions = useCallback(() => {
    listFocusSessions()
      .then(setFocusSessions)
      .catch((err) => console.error("listFocusSessions failed:", err));
  }, []);

  // --- Data loading + live refresh ---
  const refetch = useCallback(() => {
    listNotes()
      .then((fetched) => {
        setNotes((prev) =>
          fetched.map((fn) => {
            if (!pendingSavesRef.current.has(fn.id)) return fn;
            const local = prev.find((p) => p.id === fn.id);
            return local ? { ...fn, todos: local.todos } : fn;
          })
        );
      })
      .catch((err) => console.error("listNotes failed:", err));
    getSettings()
      .then(setSettingsState)
      .catch((err) => console.error("getSettings failed:", err));
    refetchSessions();
  }, [refetchSessions]);

  useEffect(() => {
    refetch();
    const unsubscribe = subscribeNotesChanged(refetch);
    return unsubscribe;
  }, [refetch]);

  useEffect(() => {
    const map = pendingSavesRef.current;
    return () => {
      for (const { timer } of map.values()) window.clearTimeout(timer);
      map.clear();
    };
  }, []);

  // --- Todo mutation (optimistic + debounced save) ---
  const queueSave = useCallback((noteId: string, todos: TodoItem[]) => {
    const map = pendingSavesRef.current;
    const prev = map.get(noteId);
    if (prev) window.clearTimeout(prev.timer);
    const timer = window.setTimeout(() => {
      updateTodos(noteId, todos)
        .catch((err) => console.error("updateTodos failed:", err))
        .finally(() => {
          const cur = map.get(noteId);
          if (cur && cur.todos === todos) map.delete(noteId);
        });
    }, 400);
    map.set(noteId, { timer, todos });
  }, []);

  const mutateNoteTodos = useCallback(
    (noteId: string, updater: (prev: TodoItem[]) => TodoItem[]) => {
      setNotes((prev) => {
        const note = prev.find((n) => n.id === noteId);
        if (!note) return prev;
        const nextTodos = updater(note.todos);
        queueSave(noteId, nextTodos);
        return prev.map((n) =>
          n.id === noteId ? { ...n, todos: nextTodos } : n
        );
      });
    },
    [queueSave]
  );

  /** Replace one todo (by id) inside a note. Contract used by PlannerTab. */
  const patchTodoInNote = useCallback(
    (noteId: string, todo: TodoItem) => {
      mutateNoteTodos(noteId, (prev) =>
        prev.map((t) => (t.id === todo.id ? todo : t))
      );
    },
    [mutateNoteTodos]
  );

  // --- Quick add (Tasks tab) ---
  const handleQuickAdd = useCallback(
    async (noteId: string | null, title: string) => {
      if (noteId) {
        mutateNoteTodos(noteId, (prev) => [...prev, newTodo(title)]);
        return;
      }
      try {
        const created = await createNote(false);
        await updateTodos(created.id, [newTodo(title)]);
      } catch (err) {
        console.error("quick add failed:", err);
      }
    },
    [mutateNoteTodos]
  );

  // --- Note-level actions (detail view) ---
  const handleSetColor = useCallback((noteId: string, color: NoteColor) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, color } : n))
    );
    setColor(noteId, color).catch((err) =>
      console.error("setColor failed:", err)
    );
  }, []);

  const handleUpdateMeta = useCallback(
    (noteId: string, title: string, content: string, tags: string[]) => {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === noteId ? { ...n, title, content, tags } : n
        )
      );
      updateNoteMeta(noteId, title, content, tags).catch((err) =>
        console.error("updateNoteMeta failed:", err)
      );
    },
    []
  );

  const handleDelete = useCallback((noteId: string) => {
    const pending = pendingSavesRef.current.get(noteId);
    if (pending) {
      window.clearTimeout(pending.timer);
      pendingSavesRef.current.delete(noteId);
    }
    setDetailNoteId(null);
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    deleteNote(noteId).catch((err) => console.error("deleteNote failed:", err));
  }, []);

  // --- Settings ---
  const handleSettingsChange = useCallback(
    (patch: Partial<AppSettings>) => {
      if (!settings) return;
      const merged = { ...settings, ...patch };
      setSettingsState(merged);
      apiSetSettings(merged).catch((err) => {
        // autostart toggling can fail — surface + resync from backend
        console.error("setSettings failed:", err);
        getSettings()
          .then(setSettingsState)
          .catch((e) => console.error("getSettings failed:", e));
      });
    },
    [settings]
  );

  // --- Pin mode ---
  const handlePin = useCallback(() => {
    setHubPinned(true)
      .then(setSettingsState)
      .catch((err) => console.error("setHubPinned failed:", err));
  }, []);

  const handleUnpin = useCallback(() => {
    setHubPinned(false)
      .then(setSettingsState)
      .catch((err) => console.error("setHubPinned failed:", err));
  }, []);

  // --- Focus mode ---
  const focusTodaySec = useMemo(() => {
    const now = new Date();
    let sum = 0;
    for (const s of focusSessions) {
      const t = new Date(s.startedAt);
      if (
        !Number.isNaN(t.getTime()) &&
        t.getFullYear() === now.getFullYear() &&
        t.getMonth() === now.getMonth() &&
        t.getDate() === now.getDate()
      ) {
        sum += s.durationSec;
      }
    }
    return sum;
  }, [focusSessions]);

  const handleMarkTodoDone = useCallback(
    (noteId: string, todoId: string) => {
      mutateNoteTodos(noteId, (prev) =>
        prev.map((t) =>
          t.id === todoId
            ? { ...t, status: "done", updatedAt: new Date().toISOString() }
            : t
        )
      );
    },
    [mutateNoteTodos]
  );

  // --- Window controls ---
  const handleMinimize = async () => {
    if (!isTauri) return;
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().minimize();
    } catch (err) {
      console.error("minimize failed:", err);
    }
  };

  const handleClose = async () => {
    if (!isTauri) return;
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
    } catch (err) {
      console.error("close failed:", err);
    }
  };

  // --- FAB ---
  const detailNote =
    detailNoteId !== null
      ? notes.find((n) => n.id === detailNoteId) ?? null
      : null;
  const fabVisible = tab === "tasks" || (tab === "notes" && !detailNote);

  const handleFab = async () => {
    if (tab === "tasks") {
      quickAddRef.current?.focus();
      return;
    }
    try {
      const created = await createNote(false);
      setNotes((prev) =>
        prev.some((n) => n.id === created.id) ? prev : [...prev, created]
      );
      setDetailNoteId(created.id);
    } catch (err) {
      console.error("createNote failed:", err);
    }
  };

  const todosCount = notes.reduce((sum, n) => sum + n.todos.length, 0);
  const doneCount = notes.reduce(
    (sum, n) => sum + n.todos.filter((t) => t.status === "done").length,
    0
  );
  const accent = ACCENTS[settings?.defaultColor ?? "yellow"];
  const accentVars = {
    "--accent": accent.accent,
    "--accent-soft": accent.soft,
  } as CSSProperties;

  // Wait for settings before choosing pinned vs. normal shell (Tauri only —
  // in the browser preview settings never resolve, so keep the normal shell).
  if (isTauri && !settings) {
    return (
      <div className="hub-root" style={accentVars}>
        <header className="hub-topbar" data-tauri-drag-region>
          <span className="hub-topbar-title">StickyTodo</span>
        </header>
        <div className="hub-loading">Đang tải...</div>
      </div>
    );
  }

  // --- Pinned compact widget ---
  if (settings?.hubPinned) {
    return (
      <div className="hub-root hub-root--pinned" style={accentVars}>
        <PinnedView
          notes={notes}
          onUnpin={handleUnpin}
          onClose={handleClose}
          onMutateTodos={mutateNoteTodos}
          onQuickAdd={handleQuickAdd}
        />
      </div>
    );
  }

  return (
    <div className="hub-root" style={accentVars}>
      <header className="hub-topbar" data-tauri-drag-region>
        <span className="hub-topbar-title">StickyTodo</span>
        <div className="hub-win-controls">
          <button
            type="button"
            className="hub-win-btn"
            onClick={handlePin}
            title="Ghim thu nhỏ"
            aria-label="Ghim thu nhỏ"
          >
            <PinIcon width={14} height={14} />
          </button>
          <button
            type="button"
            className="hub-win-btn"
            onClick={handleMinimize}
            title="Thu nhỏ"
            aria-label="Thu nhỏ"
          >
            <MinusIcon />
          </button>
          <button
            type="button"
            className="hub-win-btn hub-win-btn--close"
            onClick={handleClose}
            title="Đóng"
            aria-label="Đóng"
          >
            <XIcon />
          </button>
        </div>
      </header>

      <main className="hub-content">
        {tab === "tasks" && (
          <TasksTab
            notes={notes}
            quickAddRef={quickAddRef}
            onMutateTodos={mutateNoteTodos}
            onQuickAdd={handleQuickAdd}
            focusTodaySec={focusTodaySec}
            onOpenFocus={() => setFocusOpen(true)}
          />
        )}

        {tab === "notes" &&
          (detailNote ? (
            <NoteDetail
              note={detailNote}
              onBack={() => setDetailNoteId(null)}
              onSetColor={(c) => handleSetColor(detailNote.id, c)}
              onUpdateMeta={handleUpdateMeta}
              onDelete={() => handleDelete(detailNote.id)}
              onMutateTodos={(updater) =>
                mutateNoteTodos(detailNote.id, updater)
              }
            />
          ) : (
            <NotesTab notes={notes} onOpen={setDetailNoteId} />
          ))}

        {tab === "planner" && (
          <div className="hub-scroll">
            <PlannerTab notes={notes} onUpdateTodo={patchTodoInNote} />
          </div>
        )}

        {tab === "settings" &&
          (settings ? (
            <div className="hub-scroll">
              <SettingsTab
                settings={settings}
                notesCount={notes.length}
                todosCount={todosCount}
                doneCount={doneCount}
                onChange={handleSettingsChange}
              />
            </div>
          ) : (
            <div className="hub-loading">Đang tải...</div>
          ))}
      </main>

      {focusOpen && (
        <FocusScreen
          notes={notes}
          onBack={() => setFocusOpen(false)}
          onSessionLogged={refetchSessions}
          onMarkTodoDone={handleMarkTodoDone}
        />
      )}

      {fabVisible && !focusOpen && (
        <button
          type="button"
          className="hub-fab"
          onClick={handleFab}
          title={tab === "tasks" ? "Thêm việc nhanh" : "Tạo ghi chú mới"}
          aria-label={tab === "tasks" ? "Thêm việc nhanh" : "Tạo ghi chú mới"}
        >
          <PlusIcon width={20} height={20} strokeWidth={2} />
        </button>
      )}

      <nav className="hub-nav">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`hub-nav-item ${
              tab === item.id ? "hub-nav-item--active" : ""
            }`}
            onClick={() => setTab(item.id)}
            aria-current={tab === item.id ? "page" : undefined}
          >
            {navIcon(item.id)}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
