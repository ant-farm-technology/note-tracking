# Changelog

All notable changes to StickyTodo are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [Unreleased]

### Added
- Account authentication: login-first gate with register/login/logout by
  username or email; account switching safely wipes local data.
- Multi-device sync engine backed by a new .NET 10 DDD server
  (`server/`, EF Core + PostgreSQL): push-on-change with a 3s debounce,
  pull on startup and every 5 minutes, last-write-wins conflict resolution
  by `updatedAt`, tombstones for deletions, and token refresh.
- Focus mode (Pomodoro) now survives navigation and pin mode, with a
  compact countdown panel in the pinned widget.
- Reminders hardened: direct toast notifications via `notify-rust` with
  real error logging, a 30s tick loop, a richer daily summary, and a test
  notification button in Settings.
- Daily briefing overlay showing overdue backlog and tasks due in the next
  3 days, with jump-to-todo.
- Note filter on the Tasks tab: a real dropdown ("Tat ca ghi chu" + per-note
  options) with a dismissible filter chip.
- Explicit "Hoan thanh" (complete) flow with confirm dialogs; the status
  circle now only toggles between todo/doing.
- Glass transparency levels (solid/medium/clear) for the Liquid Glass UI.
- Animated todo expand/collapse and smooth scroll-to-card behavior.

### Changed
- Window edge rendering fixed: CSS corner radius matched to the DWM 8px
  clip, and the system border color removed for a cleaner frameless look.
- FAB (floating action button) scoped to the Notes tab; note dropdown made
  opaque; various scroll-jank fixes.

## [0.1.0] - 2026-07-09

Initial release.

### Added
- Hub dashboard (9:16, iOS Liquid Glass style) with four tabs: Tasks,
  Notes, Planner, Settings.
- Notes pop out as frameless, always-on-top acrylic windows with persisted
  positions.
- Rich todos: title, content, 3-step status, priority, tags, start/due
  date, and due time.
- Pin mode: the hub collapses into a compact always-on-top widget
  (list -> detail -> back navigation).
- Focus mode: Pomodoro sessions (15/25/45/60 min) with a countdown ring,
  session log, and stats.
- Reminders: daily summary plus per-todo due-time notifications via a
  background Rust loop.
- Settings: default accent color (6 fixed options), autostart, reminder
  schedule.
- Cross-window realtime sync via `notes-changed` events, with JSON
  persistence in the app data directory.
