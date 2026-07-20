# Contributing to StickyTodo

Thanks for taking a look at StickyTodo. This document covers what you need to
get the project running locally, how the code is organized, the conventions
we follow, and how to submit changes.

## Prerequisites

- **Node.js 18+** and npm (frontend + Tauri CLI)
- **Rust (stable toolchain)** — install via [rustup](https://rustup.rs)
- Optional, only if you're touching the sync server:
  - **.NET 10 SDK**
  - **PostgreSQL 16+**

### Windows tip: cargo not found

If `cargo`/`tauri` commands fail with "command not found" in PowerShell,
`~/.cargo/bin` probably isn't on `PATH` for the current session. Prepend it
before running any Rust/Tauri command:

```powershell
$env:PATH = "$env:USERPROFILE\.cargo\bin;$env:PATH"
```

## Repo layout

```
src/            React + TypeScript frontend (hub UI, floating note windows,
                planner, settings, sync client)
src-tauri/      Rust backend (Tauri v2 commands, domain/application layers,
                window management, notifications, autostart)
server/         Optional .NET 10 DDD sync server (StickyTodo.sln)
                — Domain / Application / Infrastructure / Api projects,
                EF Core + PostgreSQL, JWT auth
```

## Getting set up

### Client (Tauri app)

```bash
npm install
npm run tauri dev
```

This launches the Rust backend and the Vite dev server together with hot
reload for the frontend.

### Sync server (optional)

Only needed if you want to exercise multi-device sync / account auth
locally. Requires a running PostgreSQL 16+ instance reachable per the
connection string in `server/src/StickyTodo.Api/appsettings.Development.json`.

```bash
dotnet run --project server/src/StickyTodo.Api
```

The API listens on a fixed port (5199) with CORS configured for the Tauri
dev origin, and Swagger is enabled in Development.

## Code conventions

- **TypeScript**: strict mode, no `any`. Prefer precise types from
  `src/types.ts` over widening.
- **Rust**: keep the `domain/` (plain data + business rules) and
  `application/` (stores, persistence, orchestration) layers separated, the
  way the rest of `src-tauri/src` already does. Commands in `commands.rs`
  stay thin — they call into `application`/`domain`, not the other way
  around.
- **Wire contract**: models are serialized as camelCase JSON
  (`#[serde(rename_all = "camelCase")]` on the Rust side) and this same
  shape is shared across the frontend, the Rust backend, and the .NET
  server's DTOs. If you add or rename a field on a shared model, update it
  in all three places together:
  - `src/types.ts`
  - the Rust domain type (`src-tauri/src/domain/...`)
  - the corresponding server DTO (`server/src/StickyTodo.Application/Dtos/...`)

  A change that only touches one side will compile but break sync/runtime
  behavior, so treat these as one atomic edit.
- **UI strings**: user-facing text is in Vietnamese. Keep new strings
  consistent with the existing tone found in the components you're editing.
- **Liquid Glass styling**: shared visual tokens live in `src/styles.css` as
  CSS custom properties prefixed `--lg-*` (e.g. `--lg-card`, `--lg-stroke`,
  `--lg-radius`). Component-scoped classes use a short prefix per surface —
  `hub-` for the hub dashboard, `plnr-` for the planner tab, `stg-` for
  settings. Follow the existing prefix for whichever surface you're working
  in rather than introducing bare class names.

## Verification before submitting

Run whichever of these apply to your change:

```bash
npm run build                          # TypeScript check + frontend build
cd src-tauri && cargo check             # Rust compiles cleanly
dotnet build server/StickyTodo.sln      # .NET server compiles (if touched)
```

## Commit style

Imperative subject line, optional body with bullet points grouped by area
(see `git log` for examples from this repo — e.g. subjects like "Add account
sync, focus/pin/reminders, liquid glass polish, and .NET server" with a body
broken into "Client" / "Server" bullet sections). Keep the subject under
~70 characters and explain *why* in the body when the change isn't
self-evident from the diff.

## Pull requests

- Keep PRs focused on one concern where practical; large cross-cutting
  changes (e.g. adding a field to a synced model) are fine as one PR but
  should touch client, backend, and server together as described above.
- Note any manual testing you did (e.g. "ran two note windows, confirmed
  cross-window sync") since a lot of this app's correctness is about
  window/event behavior that isn't covered by automated tests.
- Mention if your change affects the sync wire contract, window lifecycle,
  or notification behavior — these are the areas most likely to have
  subtle regressions (see gotchas below).

## Important gotchas

- **Window-creating Tauri commands must be `async` on Windows.** Building a
  `WebviewWindowBuilder` from a synchronous command handler can deadlock the
  main thread on Windows. Every command in `src-tauri/src/commands.rs` that
  opens or manipulates a window (`create_note`, `open_note_window`,
  `hide_note_window`, `delete_note`, `apply_sync`, `reset_local_data`, etc.)
  is declared `async fn` — keep new ones the same way.
- **Never let the window count hit zero** while the app should still be
  running. Hiding the last note window or closing the hub needs to fall
  back to reopening the main hub window (see the `open_main_window(&app)`
  calls in `commands.rs`) rather than letting the app have no windows,
  which can leave it in an unrecoverable background state.
- **Emit `notes-changed` after any data mutation.** Cross-window realtime
  sync depends on the `notes-changed` event (see `commands.rs`) being
  emitted whenever notes/todos are created, updated, or deleted, so every
  open window picks up the change. Forgetting this emit is the most common
  way to introduce "note window is out of sync with the hub" bugs.
