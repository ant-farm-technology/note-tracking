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
  resetLocalData,
  sendNotification,
  setColor,
  setHubPinned,
  setSettings as apiSetSettings,
  subscribeNotesChanged,
  updateNoteMeta,
  updateTodos,
} from "../../api";
import { ACCENTS } from "../../colors";
import { addDaysKey, todayKey } from "../../dates";
import { glassClass, glassStyle } from "../../glass";
import {
  clearLastSyncAt,
  getAuth,
  getLastAccountEmail,
  getLastSyncAt,
  isApplying,
  login as syncLogin,
  logout as syncLogout,
  register as syncRegister,
  setLastAccountEmail,
  syncNow,
} from "../../sync";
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
import LoginScreen, { type AuthMode } from "./LoginScreen";
import PinnedView from "./PinnedView";
import DailyBriefing from "./DailyBriefing";
import useFocusSession from "./useFocusSession";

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

interface SyncUiState {
  email: string | null;
  syncing: boolean;
  lastSyncAt: string | null;
  error: string | null;
}

export default function HubApp() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [settings, setSettingsState] = useState<AppSettings | null>(null);
  const [tab, setTab] = useState<HubTab>("tasks");
  const [detailNoteId, setDetailNoteId] = useState<string | null>(null);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [focusOpen, setFocusOpen] = useState(false);
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [briefTick, setBriefTick] = useState(0);
  /** One-shot request: expand + scroll this todo in the Tasks tab. */
  const [focusTodoId, setFocusTodoId] = useState<string | null>(null);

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
        setNotesLoaded(true);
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

  // --- Account sync (hub window only) ---
  const [sync, setSync] = useState<SyncUiState>(() => ({
    email: getAuth()?.email ?? null,
    syncing: false,
    lastSyncAt: getLastSyncAt(),
    error: null,
  }));

  /** Latest settings for callbacks that must not re-subscribe on change. */
  const settingsRef = useRef<AppSettings | null>(null);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const runSync = useCallback(async () => {
    if (!getAuth()) return;
    const serverUrl = settingsRef.current?.serverUrl;
    if (!serverUrl) return;
    setSync((s) => ({ ...s, syncing: true }));
    const result = await syncNow(serverUrl);
    setSync((s) => ({
      ...s,
      email: getAuth()?.email ?? null,
      syncing: false,
      lastSyncAt: getLastSyncAt(),
      error: result.ok ? null : result.error ?? null,
    }));
  }, []);

  // Initial sync: once, as soon as settings (→ serverUrl) are available.
  const initialSyncDone = useRef(false);
  useEffect(() => {
    if (!settings || initialSyncDone.current) return;
    initialSyncDone.current = true;
    if (getAuth()) void runSync();
  }, [settings, runSync]);

  // Sync 3s after the last notes-changed — unless a sync itself caused it.
  useEffect(() => {
    let timer: number | undefined;
    const unsubscribe = subscribeNotesChanged(() => {
      if (isApplying() || !getAuth()) return;
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = undefined;
        void runSync();
      }, 3000);
    });
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      unsubscribe();
    };
  }, [runSync]);

  // Periodic sync every 5 minutes.
  useEffect(() => {
    const id = window.setInterval(() => {
      if (getAuth()) void runSync();
    }, 5 * 60_000);
    return () => window.clearInterval(id);
  }, [runSync]);

  /**
   * Shared login/register flow (LoginScreen + Settings card):
   * 1. authenticate against the server,
   * 2. account-switching safety — if a DIFFERENT account synced on this
   *    machine before, wipe the local notes + tombstones and forget the
   *    sync cursor BEFORE the first sync, so one account's data never gets
   *    pushed into another (first-ever login keeps local data so it uploads),
   * 3. remember the account and run a full sync, then show the hub.
   * Resolves to an error message on failure, null on success.
   */
  const handleAuth = useCallback(
    async (
      mode: AuthMode,
      identifier: string,
      password: string
    ): Promise<string | null> => {
      const serverUrl = settingsRef.current?.serverUrl;
      if (!serverUrl) return "Chưa tải được cài đặt máy chủ";
      const result =
        mode === "login"
          ? await syncLogin(serverUrl, identifier, password)
          : await syncRegister(serverUrl, identifier, password);
      if (!result.ok) return result.error ?? "Đăng nhập thất bại";

      const newEmail = getAuth()?.email ?? identifier;
      const previous = getLastAccountEmail();
      if (previous !== null && previous !== newEmail) {
        try {
          await resetLocalData();
        } catch (err) {
          // Without the wipe, syncing would push the previous account's
          // data into this one — abort; retrying logs in again.
          console.error("resetLocalData failed:", err);
          return "Không xoá được dữ liệu cục bộ — thử lại";
        }
        clearLastSyncAt();
      }
      setLastAccountEmail(newEmail);

      // Full pull/push before showing the hub (runSync's setSync flips
      // sync.email, which switches the UI from LoginScreen to the hub).
      await runSync();
      setSync((s) => ({ ...s, email: getAuth()?.email ?? newEmail }));
      return null;
    },
    [runSync]
  );

  const handleLogin = useCallback(
    async (email: string, password: string) => {
      const error = await handleAuth("login", email, password);
      if (error !== null) setSync((s) => ({ ...s, error }));
    },
    [handleAuth]
  );

  const handleRegister = useCallback(
    async (email: string, password: string) => {
      const error = await handleAuth("register", email, password);
      if (error !== null) setSync((s) => ({ ...s, error }));
    },
    [handleAuth]
  );

  const handleLogout = useCallback(() => {
    syncLogout();
    // Back to the login gate with the hub state reset (local data on disk
    // stays intact — only the session is dropped).
    setTab("tasks");
    setDetailNoteId(null);
    setFocusOpen(false);
    setBriefingOpen(false);
    setSync({ email: null, syncing: false, lastSyncAt: null, error: null });
  }, []);

  const handleSyncNow = useCallback(() => {
    void runSync();
  }, [runSync]);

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

  // --- Focus mode (session state lives here — survives navigation & pin) ---
  const focus = useFocusSession(refetchSessions);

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

  // --- Daily briefing ("Điểm tin đầu ngày") ---
  // Re-check every 5 minutes (app left running overnight).
  useEffect(() => {
    const id = window.setInterval(() => setBriefTick((t) => t + 1), 5 * 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!settings || settings.hubPinned || !notesLoaded) return;
    if (settings.lastBriefingDate === todayKey()) return;
    const limit = addDaysKey(3);
    const hasRelevant = notes.some((n) =>
      n.todos.some(
        (t) => t.status !== "done" && t.dueDate !== null && t.dueDate <= limit
      )
    );
    if (hasRelevant) setBriefingOpen(true);
  }, [settings, notes, notesLoaded, briefTick]);

  const dismissBriefing = useCallback(() => {
    setBriefingOpen(false);
    handleSettingsChange({ lastBriefingDate: todayKey() });
  }, [handleSettingsChange]);

  const handleBriefingOpenTodo = useCallback(
    (todoId: string) => {
      dismissBriefing();
      setFocusOpen(false);
      setTab("tasks");
      setFocusTodoId(todoId);
    },
    [dismissBriefing]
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
  // FAB only lives on the Notes list: Tasks already has its quick-add bar.
  const fabVisible = tab === "notes" && !detailNote;

  const handleFab = async () => {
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
  const rootStyle = {
    "--accent": accent.accent,
    "--accent-soft": accent.soft,
    ...glassStyle(settings?.glassLevel),
  } as CSSProperties;
  const rootGlassClass = glassClass(settings?.glassLevel);

  // Wait for settings before choosing pinned vs. normal shell (Tauri only —
  // in the browser preview settings never resolve, so keep the normal shell).
  if (isTauri && !settings) {
    return (
      <div className="hub-root" style={rootStyle}>
        <header className="hub-topbar" data-tauri-drag-region>
          <span className="hub-topbar-title">StickyTodo</span>
        </header>
        <div className="hub-loading">Đang tải...</div>
      </div>
    );
  }

  // --- Logged-out gate: login screen instead of the hub (pinned or not).
  // The window keeps its current size — the screen fits both layouts.
  if (!sync.email) {
    return (
      <div className={`hub-root${rootGlassClass}`} style={rootStyle}>
        <header className="hub-topbar" data-tauri-drag-region>
          <span className="hub-topbar-title">StickyTodo</span>
          <div className="hub-win-controls">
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
        <LoginScreen
          serverUrl={settings?.serverUrl ?? ""}
          onServerUrlChange={(serverUrl) =>
            handleSettingsChange({ serverUrl })
          }
          onSubmit={handleAuth}
        />
      </div>
    );
  }

  // --- Pinned compact widget ---
  if (settings?.hubPinned) {
    return (
      <div
        className={`hub-root hub-root--pinned${rootGlassClass}`}
        style={rootStyle}
      >
        <PinnedView
          notes={notes}
          focus={focus}
          onUnpin={handleUnpin}
          onClose={handleClose}
          onMutateTodos={mutateNoteTodos}
          onQuickAdd={handleQuickAdd}
        />
      </div>
    );
  }

  return (
    <div className={`hub-root${rootGlassClass}`} style={rootStyle}>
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
            focusRemainingSec={
              focus.phase === "running" || focus.phase === "paused"
                ? focus.remainingSec
                : null
            }
            onOpenFocus={() => setFocusOpen(true)}
            focusTodoId={focusTodoId}
            onFocusTodoHandled={() => setFocusTodoId(null)}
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
                sync={sync}
                onLogin={handleLogin}
                onRegister={handleRegister}
                onLogout={handleLogout}
                onSyncNow={handleSyncNow}
                onChange={handleSettingsChange}
                onTestNotification={() =>
                  sendNotification(
                    "StickyTodo",
                    "Thông báo thử — mọi thứ hoạt động tốt 🎉"
                  ).catch(console.error)
                }
              />
            </div>
          ) : (
            <div className="hub-loading">Đang tải...</div>
          ))}
      </main>

      {focusOpen && (
        <FocusScreen
          notes={notes}
          session={focus}
          onBack={() => setFocusOpen(false)}
          onPin={handlePin}
          onMarkTodoDone={handleMarkTodoDone}
        />
      )}

      {briefingOpen && (
        <DailyBriefing
          notes={notes}
          onMutateTodos={mutateNoteTodos}
          onOpenTodo={handleBriefingOpenTodo}
          onDismiss={dismissBriefing}
        />
      )}

      {fabVisible && !focusOpen && !briefingOpen && (
        <button
          type="button"
          className="hub-fab"
          onClick={handleFab}
          title="Tạo ghi chú mới"
          aria-label="Tạo ghi chú mới"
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
