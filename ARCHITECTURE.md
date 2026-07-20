# StickyTodo — Architecture

StickyTodo is a desktop sticky-notes/todo app built on **Tauri v2** with a **React 18 + TypeScript** frontend and a **Rust** backend (`src-tauri/`). An optional **.NET 10** DDD-style HTTP server (`server/`) provides multi-device account sync over JWT auth.

---

## 1. Process / window topology

A single Tauri process hosts a **variable number of native OS windows**, all of which load the *same* compiled Vite bundle (`dist/index.html`). Which UI renders is decided purely by a `?id=` query parameter, read once in `src/App.tsx`:

- No `id` in the URL → `HubApp` renders (the dashboard).
- `id=<uuid>` present → the app calls `getNote(id)` (with 3 retries, 300ms apart) and renders `NoteWindow` for that note.

```
src/App.tsx
  const noteId = new URLSearchParams(location.search).get("id");
  if (!noteId) return <HubApp />;
  ...
  return <NoteWindow initialNote={note} />;
```

### Windows

| Window | Label | Created by | Size | Notes |
|---|---|---|---|---|
| Hub dashboard | `"main"` | `open_main_window` (`src-tauri/src/lib.rs:135`) | 405×720 (9:16) normal, or 340×480 compact when pinned | Login-gated: `HubApp` shows `LoginScreen` until a sync session exists (`sync.email` is null) |
| Floating note | `note-<uuid>` | `open_note_window` (`src-tauri/src/lib.rs:174`) | per-note `width`/`height`, persisted | Always-on-top per note's `alwaysOnTop` field; opened for every note where `popped == true` |

Both window kinds share the same builder shape: `decorations(false)`, `transparent(true)`, `.effects(acrylic_effects())` (Windows Acrylic), and Windows-only DWM tuning via `tune_window_frame` (`src-tauri/src/lib.rs:87`) which pins `DWMWA_WINDOW_CORNER_PREFERENCE` to `DWMWCP_ROUND` and clears the system border color — see design decision §6.5.

**Pin mode**: `set_hub_pinned` (`src-tauri/src/commands.rs:257`) toggles the hub between the full 405×720 layout and a 340×480 compact "widget" layout (`always_on_top(true)`, smaller min size), rendered by `HubApp` as `PinnedView` (`src/components/hub/PinnedView.tsx`).

**Startup** (`src-tauri/src/lib.rs:355`, `run()`'s `.setup()`): loads all four JSON stores from `app_data_dir()`, opens the main window, then re-opens a floating window for every persisted note with `popped == true`, then spawns the reminder loop.

**Key invariants** (enforced in `src-tauri/src/commands.rs`):
- Window-creating commands (`create_note`, `delete_note`, `open_note_window`, `hide_note_window`, `apply_sync`, `reset_local_data`) are declared `async fn`. Comment at `commands.rs:31`: on Windows, `WebviewWindowBuilder::build` deadlocks if called from a synchronous command handler running on the main thread.
- **Never drop to zero windows** — Tauri exits the process when the last window closes. Every close path (`delete_note`, `hide_note_window`, `apply_sync`'s remote-delete cleanup, `reset_local_data`) checks `app.webview_windows().len() <= 1` and calls `open_main_window` first if needed.
- **Every mutation emits `"notes-changed"`** via `emit_changed(&app)` (`commands.rs:17`), a Tauri event all windows subscribe to (`subscribeNotesChanged` in `src/api.ts:124`) to refetch and stay in sync with each other — this is the *only* cross-window sync mechanism; there is no shared frontend state across windows.

```mermaid
flowchart TB
    subgraph OS["Windows OS process (note-core.exe)"]
        subgraph Backend["Rust backend (src-tauri, single Tauri instance)"]
            Stores["NoteStore / SettingsStore /\nFocusStore / TombstoneStore\n(Mutex + JSON files in app_data_dir)"]
            Cmds["commands.rs — 22 #[tauri::command]s"]
            Reminder["spawn_reminder_loop\n(30s tick thread)"]
            Cmds --> Stores
            Reminder --> Stores
        end

        subgraph WMain["Window: label \"main\""]
            HubBundle["dist/index.html\n(no ?id= param)"]
            Hub["HubApp\n(login gate → tabs / PinnedView)"]
            HubBundle --> Hub
        end

        subgraph W1["Window: label \"note-&lt;uuid1&gt;\""]
            NoteBundle1["dist/index.html?id=uuid1"]
            NW1["NoteWindow"]
            NoteBundle1 --> NW1
        end

        subgraph W2["Window: label \"note-&lt;uuid2&gt;\""]
            NoteBundle2["dist/index.html?id=uuid2"]
            NW2["NoteWindow"]
            NoteBundle2 --> NW2
        end

        Hub -- invoke() --> Cmds
        NW1 -- invoke() --> Cmds
        NW2 -- invoke() --> Cmds
        Cmds -- emit \"notes-changed\" --> Hub
        Cmds -- emit \"notes-changed\" --> NW1
        Cmds -- emit \"notes-changed\" --> NW2
    end
```

---

## 2. Rust backend layering (`src-tauri/src/`)

```
src-tauri/src/
├── main.rs           entry point, calls note_core_lib::run()
├── lib.rs             window builders, acrylic/DWM effects, reminder loop, app bootstrap
├── commands.rs         22 #[tauri::command] handlers (the only surface the frontend calls)
├── domain/
│   ├── note.rs         Note aggregate (+ embedded TodoItem list), NoteColor, TodoStatus,
│   │                   TodoPriority enums, now_iso() (hand-rolled, chrono-free ISO clock)
│   ├── settings.rs      AppSettings
│   ├── focus.rs         FocusSession
│   └── mod.rs
└── application/
    ├── store.rs           NoteStore — Mutex<Vec<Note>>, notes.json
    ├── settings_store.rs   SettingsStore — Mutex<AppSettings>, settings.json
    ├── focus_store.rs       FocusStore — Mutex<Vec<FocusSession>>, focus.json (capped at 500 entries)
    ├── tombstone_store.rs    TombstoneStore — Mutex<Vec<Tombstone>>, deleted.json
    └── mod.rs
```

All four application-layer stores follow the identical pattern: load-or-default at startup (a missing/corrupt file yields an empty/default value, never an error), hold state behind a `std::sync::Mutex`, and persist synchronously on every mutation via **write-temp-then-rename** (`self.path.with_extension("json.tmp")` written, then `fs::rename`'d over the real file) for crash-safe atomicity. `NoteStore::update` also bumps `updated_at` automatically; `NoteStore::mutate_all` (used only by sync merges) deliberately does *not*, so it can preserve timestamps received from a peer.

### Commands (`commands.rs`, 22 total)

Note CRUD: `list_notes`, `get_note`, `create_note` (async), `update_todos`, `set_color`, `update_note_title`, `update_note_meta`, `toggle_always_on_top`, `save_bounds`, `delete_note` (async).
Window control: `open_note_window` (async), `hide_note_window` (async).
Settings: `get_settings`, `set_settings` (also (de)registers OS autostart via `tauri-plugin-autostart` when `autostart` changes — failure there does not fail the settings save), `set_hub_pinned` (async, resizes/retops the hub window).
Notifications: `send_notification`.
Account sync: `list_tombstones`, `apply_sync` (async, merges a pulled snapshot), `clear_synced_tombstones`, `reset_local_data` (async, wipes local notes+tombstones and closes all `note-*` windows — used on account switch).
Focus/Pomodoro: `add_focus_session`, `list_focus_sessions`.

### `lib.rs` responsibilities

- `open_main_window` / `open_note_window` — window builders described in §1.
- `acrylic_effects()` — shared `WindowEffectsConfig` (Acrylic) for both window kinds.
- `tune_window_frame` (Windows-only, via `windows-sys`) — DWM corner/border tuning, see §6.5.
- `notify()` — dual-path notification: on Windows it calls `notify_rust` **directly** rather than through `tauri-plugin-notification`, because the plugin's `show()` spawns the toast call onto the async runtime and discards the `Result` (`let _ = ...`), silently swallowing failures. Calling the same backend synchronously surfaces real WinRT errors. Non-Windows targets still go through the plugin.
- `reminder_tick` / `spawn_reminder_loop` — a detached OS thread (`std::thread::spawn`) ticking every 30s. It computes due-today/overdue todo counts across all notes, fires at most one "daily summary" toast per day (once local time ≥ `settings.daily_reminder_time`) and one per-todo toast per todo per day (once local time ≥ that todo's `dueTime`), tracked via a `HashSet<String>` of `"<date>:daily"` / `"<date>:<todoId>"` keys that gets pruned to the current day each tick. Never panics — every fallible step degrades to "skip this tick".
- `run()` — registers the `tauri-plugin-autostart` and `tauri-plugin-notification` plugins, registers all 22 commands via `generate_handler!`, and in `.setup()` loads the four stores, opens windows, and spawns the reminder loop.

---

## 3. Frontend structure (`src/`)

`HubApp.tsx` (`src/components/hub/HubApp.tsx`) is the single state owner for the hub window: `notes`, `settings`, `focusSessions`, active `tab`, `detailNoteId`, the sync UI state, and the lifted focus/Pomodoro session (`useFocusSession`, so it survives tab switches and pin mode). It debounces todo saves per note (400ms, `pendingSavesRef`) so rapid edits don't spam `update_todos`, and refetches on the `"notes-changed"` event.

```
src/
├── App.tsx                     routes hub vs. note window by ?id=
├── api.ts                      invoke() wrappers for all 22 Tauri commands + event subscription
├── sync.ts                     account-sync engine (see §5)
├── types.ts                    TS mirror of the Rust/C# serde contract
├── colors.ts / glass.ts        design tokens (accents, glass levels)
├── dates.ts / scroll.ts / todos.ts   small pure-function helpers
├── styles.css                   global CSS, --lg-* liquid-glass custom properties
└── components/
    ├── NoteWindow.tsx            floating note UI (title, palette, todo list, autosave, bounds persistence)
    ├── TodoEditor.tsx / TodoItemRow.tsx / PaletteRow.tsx / Collapsible.tsx / ConfirmDialog.tsx
    ├── icons.tsx                  inline SVG icon set
    ├── hub/
    │   ├── HubApp.tsx              state owner (above)
    │   ├── LoginScreen.tsx          login/register gate (shown when signed out)
    │   ├── TasksTab.tsx / NotesTab.tsx / NoteDetail.tsx / NoteSelect.tsx
    │   ├── PinnedView.tsx            compact always-on-top widget UI
    │   ├── FocusScreen.tsx           Pomodoro full-screen UI
    │   ├── useFocusSession.ts        Pomodoro state machine hook
    │   └── DailyBriefing.tsx         "today's briefing" modal (shown once/day)
    └── tabs/
        ├── PlannerTab.tsx/.css       calendar view
        └── SettingsTab.tsx/.css      settings form incl. sync login/logout controls
```

Design tokens: `--lg-*` custom properties in `styles.css` implement the "liquid glass" look (`--lg-radius-window: 8px`, `--lg-radius`, `--lg-radius-sm`, `--lg-radius-lg`, `--lg-bg`, `--lg-card`). `glass.ts` overrides `--lg-bg`/`--lg-card` per glass level (`solid` / `medium` / `clear`, `GlassLevel` in `types.ts`), applied as inline styles on each window's root element. `colors.ts` defines `ACCENTS`, a `NoteColor → {accent, soft}` map consumed as `--accent` / `--accent-soft` CSS variables so each note's UI is tinted by its chosen color.

---

## 4. Data model

Shared verbatim (camelCase on the wire) across Rust (`serde(rename_all = "camelCase")`), TypeScript (`src/types.ts`), and C# (`SyncDtos.cs`, `Note`/`TodoItem` entities).

```ts
interface TodoItem {
  id: string;
  title: string;            // Rust accepts legacy alias "text" on read
  content: string;
  status: "todo" | "doing" | "done";
  priority: "low" | "medium" | "high";
  tags: string[];
  startDate: string | null; // "YYYY-MM-DD"
  dueDate: string | null;   // "YYYY-MM-DD"
  dueTime: string | null;   // "HH:mm", 24h local
  createdAt: string;        // ISO-8601 UTC
  updatedAt: string;        // ISO-8601 UTC
}

interface Note {
  id: string;                // client-generated UUIDv4
  title: string;
  content: string;
  tags: string[];
  color: "yellow" | "green" | "pink" | "purple" | "blue" | "charcoal";
  popped: boolean;           // whether a floating window is open for this note
  todos: TodoItem[];         // embedded — one note owns a whole todo list
  x: number; y: number; width: number; height: number;  // logical pixels
  alwaysOnTop: boolean;
  createdAt: string;
  updatedAt: string;
}
```

All Rust struct fields use `#[serde(default)]` liberally (see `domain/note.rs`) so `notes.json` files written by older app versions still deserialize — new fields (`title`, `content`, `tags`, `popped`) default to empty/false rather than failing to load.

The Rust `now_iso()` (`domain/note.rs:131`) computes the current UTC instant from `SystemTime` and a hand-rolled Howard-Hinnant civil-calendar algorithm, deliberately avoiding a dependency on `chrono` for this one hot path (chrono is still a dependency, used by the reminder loop for local time-of-day).

---

## 5. Sync design (`server/` + `src/sync.ts`)

### Server solution layout (DDD, .NET 10)

```
server/src/
├── StickyTodo.Domain/            entities (Note, TodoItem, User, RefreshToken), IsoTimestamp
├── StickyTodo.Application/       Dtos/, Interfaces/ (repository & service ports), Services/ (AuthService, SyncService)
├── StickyTodo.Infrastructure/    EF Core (AppDbContext, Migrations), Auth/ (BcryptPasswordHasher, JwtTokenService), Repositories/
└── StickyTodo.Api/                Program.cs — minimal-API endpoint mapping only, no logic
```

`Program.cs` maps three auth endpoints and two sync endpoints, then delegates entirely to the Application-layer services — the API project has no business logic of its own.

### Auth

- `POST /api/auth/register`, `POST /api/auth/login` → `{accessToken, refreshToken, email}`.
- `POST /api/auth/refresh` → rotates: the presented refresh token is revoked and a new pair issued (`AuthService.RefreshAsync`, `Services/AuthService.cs:71`).
- JWT: **30-minute access tokens**, **30-day refresh tokens** (`JwtOptions` defaults, `Infrastructure/Auth/JwtOptions.cs`), refresh tokens modeled as an owned `List<RefreshToken>` per `User` (not a single hash) so a user can be signed in from multiple devices and individual tokens can be revoked.
- The `email` field is actually a **username-or-email identifier**: `AuthService` normalizes (trim + lowercase) and validates against `^[a-zA-Z0-9@._-]+$`, 3–64 chars — no `@`/domain is required.
- Passwords hashed with `BcryptPasswordHasher`.

### Sync endpoints

- `GET /api/sync/notes?since=<ISO>` (Bearer) → `{serverTime, notes, deleted}` — all of the user's notes/tombstones newer than `since` (or everything if `since` is omitted).
- `PUT /api/sync/notes` (Bearer) `{notes, deleted}` → `{serverTime, applied}`.

### Conflict resolution: last-write-wins by ISO-string `updatedAt`/`deletedAt`

Both client (Rust `apply_sync`, `commands.rs:307`) and server (`SyncService.PushAsync`, `Services/SyncService.cs:35`) compare raw ISO-8601 strings ordinally rather than parsing to a numeric timestamp — this only works because both sides always emit zero-padded UTC strings. The server additionally normalizes both operands to a canonical UTC form before comparing, as defense-in-depth (`IsoTimestamp.Normalize`, falls back to raw string compare if a value doesn't parse).

**Tombstones + resurrection**: deleting a note records a `Tombstone{id, deletedAt}` locally (`TombstoneStore`, `deleted.json`) instead of just removing the row. On sync:
- An incoming *note* update newer than a local tombstone **resurrects** it (drops the tombstone, restores the note) — both client (`commands.rs:322`) and server (`Note.TryTombstone` / `SyncService.Apply`, which clears `DeletedAt` on any newer update) implement this symmetrically.
- An incoming *tombstone* only deletes a local note if `deletedAt` is newer than the note's `updatedAt`; a newer local edit survives and will be pushed on the next sync cycle, winning server-side too.
- The server persists tombstones as `Note` rows with `DeletedAt` set (not a separate table) — `IsDeleted => DeletedAt is not null`.

**Documented limitation — per-note (not per-todo) conflict granularity**: `update_todos` always replaces a note's *entire* `todos` array in one call, and LWW compares only the note's single `updatedAt`. If two devices edit *different* todos inside the same note while offline, the sync merge picks one device's whole todos array and silently discards the other device's edit — there is no field- or todo-level merge.

### Sync triggers (`src/sync.ts`, driven from `HubApp.tsx`)

- **Pull on start**: once, as soon as `settings.serverUrl` is available and a session exists (`initialSyncDone` ref in `HubApp.tsx:302`).
- **Push on change**: 3 seconds after the last `"notes-changed"` event, *unless* `isApplying()` is true (a flag held for `APPLY_GRACE_MS = 800ms` after a pulled snapshot is applied, so the sync's own `apply_sync` call doesn't schedule another sync — `sync.ts:220`).
- **Periodic**: every 5 minutes (`HubApp.tsx:327`).
- A sync cycle (`syncNow`) always pushes first (everything with `updatedAt`/`deletedAt` > the last sync cursor — full state on first-ever sync since the cursor is `""`), then pulls + applies, then prunes acknowledged tombstones (`clear_synced_tombstones`), then advances the cursor to the server's returned `serverTime`.
- `authedFetch` retries once on 401 by refreshing the token pair; a second 401 logs the user out client-side.

**Account-switch local wipe**: `HubApp.handleAuth` (`HubApp.tsx:344`) remembers the last account email that ever synced on this machine (`getLastAccountEmail`, survives logout by design). If a *different* account logs in, it calls `reset_local_data` (wipes `notes.json`+`deleted.json`, closes all floating note windows) and clears the sync cursor **before** the first sync — otherwise the previous account's local data would get pushed into the new account.

```mermaid
sequenceDiagram
    participant Hub as HubApp (sync.ts)
    participant Rust as Rust commands (NoteStore/TombstoneStore)
    participant Api as StickyTodo.Api (minimal API)
    participant Sync as SyncService
    participant Db as Postgres (notes, users)

    Note over Hub: trigger: 3s after notes-changed,<br/>every 5min, or on login
    Hub->>Rust: listNotes() / listTombstones()
    Rust-->>Hub: local notes + tombstones
    Hub->>Hub: filter updatedAt/deletedAt > lastSyncAt

    alt has local changes
        Hub->>Api: PUT /api/sync/notes {notes, deleted} (Bearer)
        Api->>Sync: PushAsync(userId, request)
        Sync->>Db: load stored notes by id
        Sync->>Sync: LWW: apply if incoming.updatedAt newer<br/>(resurrects tombstones)
        Sync->>Db: upsert / tombstone notes
        Sync-->>Api: {serverTime, applied}
        Api-->>Hub: 200 OK
    end

    Hub->>Api: GET /api/sync/notes?since=lastSyncAt (Bearer)
    Api->>Sync: PullAsync(userId, since)
    Sync->>Db: notes where updatedAt > since (live + deleted)
    Sync-->>Api: {serverTime, notes, deleted}
    Api-->>Hub: 200 OK

    Hub->>Hub: applying = true (grace 800ms)
    Hub->>Rust: apply_sync(notes, deleted)
    Rust->>Rust: LWW merge vs local tombstones/notes<br/>(resurrect / delete / upsert)
    Rust-->>Hub: emit "notes-changed"
    Hub->>Rust: clear_synced_tombstones(ackedIds)
    Hub->>Hub: lastSyncAt = serverTime
```

---

## 6. Design decisions log

1. **Separate OS window per note, not floating `<div>`s in one window.** Notes need real OS-level always-on-top behavior, independent dragging/resizing, and independent position across monitors/virtual desktops — none of which a single window with absolutely-positioned DOM elements can provide on Windows. Each note is a first-class `WebviewWindowBuilder` window (`lib.rs:174`), labeled `note-<id>` so commands and event handlers can address it directly (`window_label()` in `commands.rs:12`).

2. **JSON files, not SQLite, for local storage.** The local dataset is small (one user, at most a few dozen notes) and mutation is always "load whole collection, mutate, persist whole collection" — a schema/migration story would add complexity without a matching benefit. `NoteStore`/`SettingsStore`/`FocusStore`/`TombstoneStore` all use the same write-temp-then-rename pattern for atomic, crash-safe writes, and all tolerate a missing/corrupt file by falling back to empty/default state rather than erroring — appropriate for a config-scale local cache, less so for a system of record (which is why sync exists at all).

3. **Todos stored as a `jsonb` column server-side (`OwnsMany(...).ToJson("todos")`, `AppDbContext.cs:55`), not a normalized child table.** The client always reads/writes a note's entire `todos` array as one unit (`update_todos` takes `Vec<TodoItem>` wholesale; there's no per-todo endpoint anywhere in the stack), and there is no cross-note todo query in the product. Normalizing into a table would add join/migration cost for zero feature benefit, and a jsonb column keeps each note a single-row write — which conveniently matches the note-level LWW conflict granularity (see §5's documented limitation).

4. **Timestamps stored and compared as raw strings, not parsed datetimes.** LWW correctness requires the server's ordering of two timestamps to exactly match the client's. Comparing zero-padded ISO-8601 strings ordinally sidesteps any risk of divergent rounding/precision/parsing behavior between Rust's hand-rolled `now_iso()`, JavaScript's `Date.toISOString()`, and .NET's `DateTimeOffset` — three different runtimes that would otherwise need byte-identical datetime semantics. The server still normalizes to a canonical form before comparing (`IsoTimestamp.Normalize`) as defense-in-depth, but falls back to the raw string on anything that doesn't parse, preserving the "trust the client's ordering" guarantee.

5. **Acrylic effect + `8px` CSS radius, deliberately matched to the DWM corner clip.** Per the comment on `tune_window_frame` (`lib.rs:68`): the Acrylic backdrop fills the entire rectangular window surface — CSS `border-radius`/transparency cannot clip it — while Windows 11's DWM separately clips the window to its own corner radius. If the CSS card's radius were larger than DWM's, acrylic would show as a "wedge" poking out past the rounded card at each corner (and `DWMWCP_DONOTROUND` would show fully square acrylic corners instead). The fix pins `DWMWA_WINDOW_CORNER_PREFERENCE` to `DWMWCP_ROUND` explicitly (rather than trusting the `DEFAULT` heuristic) and sets `--lg-radius-window: 8px` in `styles.css` to match it exactly; `DWMWA_BORDER_COLOR` is also set to `DWMWA_COLOR_NONE` to suppress Windows 11's separate 1px system border, which would otherwise show as a stray hairline outside the card's own 1px CSS border.
