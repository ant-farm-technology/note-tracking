# StickyTodo

An always-on-top, glass-styled todo & notes app for Windows — quick-capture sticky notes that live on your desktop, backed by a hub for planning your day and (optionally) syncing across devices.

- 📌 **Floating sticky notes** — frameless, always-on-top glass windows you can pin anywhere on screen
- 🗂️ **Hub with 4 tabs** — Tasks, Notes, Planner, and Settings in one window
- 🎯 **Focus / Pomodoro mode** — timed focus sessions tied to a task, tracked as a session log
- 🔔 **Reminders** — native Windows toast notifications for due todos and a daily summary
- ☀️ **Daily briefing** — an at-a-glance rundown of what's due today
- 🎨 **6 accent colors** — yellow, green, pink, purple, blue, charcoal
- 🧊 **3 glass levels** — solid, medium, clear transparency, iOS "Liquid Glass" inspired
- 🔄 **Optional account sync** — last-write-wins sync engine with tombstones across devices
- 🇻🇳 **Vietnamese UI** — interface language is Vietnamese (this README is in English)

## Screenshots

_TBD — screenshots will live in `docs/screenshots/`. None have been added yet; this section is a placeholder until real captures are added._

## Tech stack

### Client (desktop app)

| Layer | Technology |
| --- | --- |
| Shell | Tauri v2 (Rust) |
| Frontend | React 18 + TypeScript, Vite |
| Backend crate | Rust, `domain` / `application` layering (`src-tauri/src`) |
| Windows integration | `tauri-plugin-autostart`, `tauri-plugin-notification`, `notify-rust` (native toast fallback), `windows-sys` (DWM frame tuning) |
| Local storage | JSON files on disk (no embedded DB) |

### Server (optional sync backend)

| Layer | Technology |
| --- | --- |
| Runtime | .NET 10 |
| API | ASP.NET Core minimal API (`StickyTodo.Api`) |
| Architecture | DDD-ish layering: `StickyTodo.Domain`, `StickyTodo.Application`, `StickyTodo.Infrastructure`, `StickyTodo.Api` |
| Persistence | EF Core + PostgreSQL |
| Auth | JWT (access + refresh tokens) |

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) 18+
- Rust toolchain (`rustup`, stable) — required by Tauri
- Optional, only for the sync server: [.NET 10 SDK](https://dotnet.microsoft.com/) and a running PostgreSQL instance

> **Windows cargo PATH tip:** if `cargo`/`tauri` isn't found in a fresh shell, prepend it to `PATH` for the session:
> ```powershell
> $env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
> ```

### Run the desktop app

```powershell
npm install
npm run tauri dev
```

This runs the Vite dev server (`http://localhost:1420`) and launches the Tauri shell around it.

### Production build

```powershell
npm run tauri build
```

Produces the installer/bundle under `src-tauri/target/release`.

### Run the sync server (optional)

```powershell
dotnet run --project server/src/StickyTodo.Api
```

The API listens on `http://localhost:5199` (see `server/src/StickyTodo.Api/Properties/launchSettings.json`). Configure the database connection string in `server/src/StickyTodo.Api/appsettings.Development.json` (defaults to a local PostgreSQL instance: `Host=localhost;Port=5432;Database=stickytodo`). EF Core migrations live under `server/src/StickyTodo.Infrastructure/Migrations`.

#### Docker (API + PostgreSQL)

```powershell
cd server
cp .env.example .env   # set POSTGRES_PASSWORD and JWT_KEY
docker compose up -d --build
curl http://localhost:5199/health
```

### Jenkins CI/CD (Harbor)

Repo includes a root [`Jenkinsfile`](Jenkinsfile) that builds the sync API image, pushes to Harbor (`harbor.volcanion.vn/myorg/stickytodo-api`), deploys via `server/docker-compose.yml`, and smoke-tests `/health`.

Full Jenkins + Harbor setup checklist: **[docs/JENKINS.md](docs/JENKINS.md)**.

## Data & sync

- All notes/todos are stored locally as JSON files under `%APPDATA%\vn.quandh.stickytodo` (Tauri's app data directory, keyed by the `vn.quandh.stickytodo` identifier).
- The app is **offline-first**: it works fully without an account or network connection.
- Signing in to an account enables sync against the optional .NET server. Conflicts are resolved with **last-write-wins** (by ISO timestamp), and deletes propagate as **tombstones** so a delete on one device is honored on every other device instead of resurrecting the note.

## Project layout

```
note-core/
├── src/                        # React + TypeScript frontend
│   ├── components/
│   │   ├── hub/                 # Hub window: HubApp, TasksTab, NotesTab, PlannerTab wiring,
│   │   │                        # FocusScreen, DailyBriefing, LoginScreen, PinnedView, ...
│   │   ├── tabs/                # PlannerTab, SettingsTab
│   │   ├── NoteWindow.tsx        # Floating sticky-note window
│   │   ├── TodoEditor.tsx, TodoItemRow.tsx
│   │   └── icons.tsx
│   ├── api.ts                   # Tauri command bindings
│   ├── sync.ts                  # LWW + tombstone sync engine
│   ├── colors.ts, glass.ts       # Accent themes / glass transparency presets
│   ├── todos.ts, dates.ts, scroll.ts, types.ts
│   └── styles.css
├── src-tauri/                   # Rust backend (Tauri v2)
│   ├── src/
│   │   ├── domain/               # note.rs, focus.rs, settings.rs
│   │   ├── application/          # store.rs, settings_store.rs, focus_store.rs, tombstone_store.rs
│   │   ├── commands.rs           # Tauri command handlers exposed to the frontend
│   │   ├── lib.rs                # window management, reminder loop, notifications
│   │   └── main.rs
│   └── tauri.conf.json
├── server/                      # Optional .NET 10 DDD sync server
│   ├── StickyTodo.sln
│   └── src/
│       ├── StickyTodo.Domain/         # Entities: Note, TodoItem, User, RefreshToken
│       ├── StickyTodo.Application/    # Dtos, Interfaces, Services (Auth, Sync)
│       ├── StickyTodo.Infrastructure/ # EF Core DbContext, migrations, repositories, JWT
│       └── StickyTodo.Api/            # ASP.NET Core minimal API host
└── package.json
```

## More documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — system design, domain/application layering, sync protocol
- [CONTRIBUTING.md](CONTRIBUTING.md) — how to contribute
- [CHANGELOG.md](CHANGELOG.md) — release history
- [docs/JENKINS.md](docs/JENKINS.md) — Jenkins + Harbor CI/CD for the sync server

## License

Dual-licensed under either of:

- MIT license ([LICENSE-MIT](LICENSE-MIT))
- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))

at your option.

Copyright © 2026 QuanDH
