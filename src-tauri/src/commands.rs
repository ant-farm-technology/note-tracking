use tauri::{AppHandle, Emitter, Manager, State};

use crate::application::focus_store::FocusStore;
use crate::application::settings_store::SettingsStore;
use crate::application::store::NoteStore;
use crate::application::tombstone_store::{Tombstone, TombstoneStore};
use crate::domain::focus::FocusSession;
use crate::domain::note::{now_iso, Note, NoteColor, TodoItem};
use crate::domain::settings::AppSettings;
use crate::{notify, open_main_window, open_note_window as open_note_window_impl};

fn window_label(id: &str) -> String {
    format!("note-{id}")
}

/// Notify every window that note/settings data changed so they can refresh.
fn emit_changed(app: &AppHandle) {
    let _ = app.emit("notes-changed", ());
}

#[tauri::command]
pub fn list_notes(state: State<'_, NoteStore>) -> Result<Vec<Note>, String> {
    Ok(state.list())
}

#[tauri::command]
pub fn get_note(state: State<'_, NoteStore>, id: String) -> Result<Note, String> {
    state.get(&id).ok_or_else(|| format!("note {id} not found"))
}

// Window creation must happen off the main thread on Windows: sync commands
// run on the main thread and `WebviewWindowBuilder::build` deadlocks there.
#[tauri::command]
pub async fn create_note(
    app: AppHandle,
    state: State<'_, NoteStore>,
    settings_state: State<'_, SettingsStore>,
    pop_out: Option<bool>,
) -> Result<Note, String> {
    let mut note = Note::new(state.count());
    note.color = settings_state.get().default_color;
    note.popped = pop_out == Some(true);
    state.insert(note.clone())?;

    if note.popped {
        open_note_window_impl(&app, &note);
    }

    emit_changed(&app);
    Ok(note)
}

#[tauri::command]
pub fn update_todos(
    app: AppHandle,
    state: State<'_, NoteStore>,
    id: String,
    todos: Vec<TodoItem>,
) -> Result<Note, String> {
    let updated = state.update(&id, |note| note.todos = todos)?;
    emit_changed(&app);
    Ok(updated)
}

#[tauri::command]
pub fn set_color(
    app: AppHandle,
    state: State<'_, NoteStore>,
    id: String,
    color: NoteColor,
) -> Result<Note, String> {
    let updated = state.update(&id, |note| note.color = color)?;
    emit_changed(&app);
    Ok(updated)
}

#[tauri::command]
pub fn update_note_title(
    app: AppHandle,
    state: State<'_, NoteStore>,
    id: String,
    title: String,
) -> Result<Note, String> {
    let updated = state.update(&id, |note| note.title = title)?;
    emit_changed(&app);
    Ok(updated)
}

/// Update the note's title, description and tags in one call. Floating
/// windows still use `update_note_title` for title-only edits.
#[tauri::command]
pub fn update_note_meta(
    app: AppHandle,
    state: State<'_, NoteStore>,
    id: String,
    title: String,
    content: String,
    tags: Vec<String>,
) -> Result<Note, String> {
    let updated = state.update(&id, |note| {
        note.title = title;
        note.content = content;
        note.tags = tags;
    })?;
    emit_changed(&app);
    Ok(updated)
}

#[tauri::command]
pub fn toggle_always_on_top(
    app: AppHandle,
    state: State<'_, NoteStore>,
    id: String,
) -> Result<bool, String> {
    let updated = state.update(&id, |note| note.always_on_top = !note.always_on_top)?;

    #[cfg(desktop)]
    if let Some(window) = app.get_webview_window(&window_label(&id)) {
        window
            .set_always_on_top(updated.always_on_top)
            .map_err(|e| e.to_string())?;
    }
    #[cfg(mobile)]
    let _ = app;

    emit_changed(&app);
    Ok(updated.always_on_top)
}

#[tauri::command]
pub fn save_bounds(
    state: State<'_, NoteStore>,
    id: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    state.update(&id, |note| {
        note.x = x;
        note.y = y;
        note.width = width;
        note.height = height;
    })?;
    Ok(())
}

// Async for the same reason as `create_note` — may open the main window.
#[tauri::command]
pub async fn delete_note(
    app: AppHandle,
    state: State<'_, NoteStore>,
    tomb_state: State<'_, TombstoneStore>,
    id: String,
) -> Result<(), String> {
    state.remove(&id)?;

    // Record a tombstone so account sync can propagate the deletion.
    tomb_state.add(Tombstone {
        id: id.clone(),
        deleted_at: now_iso(),
    })?;

    if let Some(window) = app.get_webview_window(&window_label(&id)) {
        // The app must never drop to zero windows (Tauri would exit), so if
        // closing this window would leave none, open the main hub first.
        if app.webview_windows().len() <= 1 {
            open_main_window(&app);
        }
        window.close().map_err(|e| e.to_string())?;
    }

    emit_changed(&app);
    Ok(())
}

// Async because it opens a window (see `create_note`).
#[tauri::command]
pub async fn open_note_window(
    app: AppHandle,
    state: State<'_, NoteStore>,
    id: String,
) -> Result<(), String> {
    let note = state.update(&id, |note| note.popped = true)?;
    open_note_window_impl(&app, &note);
    emit_changed(&app);
    Ok(())
}

// Async because it may open the main window (see `create_note`).
#[tauri::command]
pub async fn hide_note_window(
    app: AppHandle,
    state: State<'_, NoteStore>,
    id: String,
) -> Result<(), String> {
    state.update(&id, |note| note.popped = false)?;

    if let Some(window) = app.get_webview_window(&window_label(&id)) {
        // Never drop to zero windows: if this is the last one, open the hub
        // before closing it.
        if app.webview_windows().len() <= 1 {
            open_main_window(&app);
        }
        window.close().map_err(|e| e.to_string())?;
    }

    emit_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn get_settings(settings_state: State<'_, SettingsStore>) -> Result<AppSettings, String> {
    Ok(settings_state.get())
}

#[tauri::command]
pub fn set_settings(
    app: AppHandle,
    settings_state: State<'_, SettingsStore>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    // Persist first so the rest of the settings survive an autostart failure.
    let previous = settings_state.get();
    let saved = settings_state.set(settings)?;

    // Autostart is desktop-only (login items / startup apps).
    #[cfg(desktop)]
    {
        use tauri_plugin_autostart::ManagerExt;

        // Only touch the autolaunch registration when the value actually changed,
        // and never let its failure fail the save: an autostart problem must not
        // break unrelated settings (reminders, glass level, ...).
        if saved.autostart != previous.autostart {
            let al = app.autolaunch();
            let autostart_result = if saved.autostart {
                al.enable()
            } else {
                al.disable()
            };
            if let Err(e) = autostart_result {
                eprintln!(
                    "[settings] settings saved, but {} autostart failed: {e}",
                    if saved.autostart {
                        "enabling"
                    } else {
                        "disabling"
                    }
                );
            }
        }
    }
    #[cfg(mobile)]
    let _ = previous;

    emit_changed(&app);
    Ok(saved)
}

/// Pin/unpin the hub window: persist the preference and, if the hub is open,
/// switch it between the compact always-on-top layout and the full layout.
///
/// Async because it touches a window (see `create_note`).
#[tauri::command]
pub async fn set_hub_pinned(
    app: AppHandle,
    settings_state: State<'_, SettingsStore>,
    pinned: bool,
) -> Result<AppSettings, String> {
    let mut settings = settings_state.get();
    settings.hub_pinned = pinned;
    let saved = settings_state.set(settings)?;

    if let Some(window) = app.get_webview_window("main") {
        let (width, height, min_width, min_height) = if pinned {
            (340.0, 480.0, 300.0, 380.0)
        } else {
            (405.0, 720.0, 360.0, 640.0)
        };
        #[cfg(desktop)]
        window.set_always_on_top(pinned).map_err(|e| e.to_string())?;
        // Relax/raise the minimum before resizing so the new size isn't clamped.
        window
            .set_min_size(Some(tauri::LogicalSize::new(min_width, min_height)))
            .map_err(|e| e.to_string())?;
        window
            .set_size(tauri::LogicalSize::new(width, height))
            .map_err(|e| e.to_string())?;
    }

    emit_changed(&app);
    Ok(saved)
}

/// Show a system notification. Used by the frontend (e.g. focus completion).
#[tauri::command]
pub fn send_notification(app: AppHandle, title: String, body: String) -> Result<(), String> {
    notify(&app, &title, &body);
    Ok(())
}

// ---- Account sync ----

#[tauri::command]
pub fn list_tombstones(state: State<'_, TombstoneStore>) -> Result<Vec<Tombstone>, String> {
    Ok(state.list())
}

/// Merge a pulled sync snapshot into the local stores.
///
/// Conflict rule in both directions: last-write-wins by ISO-string
/// comparison (`updatedAt` for edits, `deletedAt` for deletions).
///
/// Async because it may close floating windows of remotely deleted notes.
#[tauri::command]
pub async fn apply_sync(
    app: AppHandle,
    note_state: State<'_, NoteStore>,
    tomb_state: State<'_, TombstoneStore>,
    notes: Vec<Note>,
    deleted: Vec<Tombstone>,
) -> Result<(), String> {
    let local_tombstones = tomb_state.list();
    let local_notes = note_state.list();

    // Incoming notes: keep only those not shadowed by a NEWER local
    // tombstone. A note edited remotely after a local deletion resurrects —
    // its (older) tombstone is dropped.
    let mut to_upsert: Vec<Note> = Vec::new();
    let mut resurrect_ids: Vec<String> = Vec::new();
    for incoming in notes {
        if let Some(t) = local_tombstones.iter().find(|t| t.id == incoming.id) {
            if t.deleted_at >= incoming.updated_at {
                continue; // local deletion is newer — it wins
            }
            resurrect_ids.push(incoming.id.clone());
        }
        to_upsert.push(incoming);
    }

    // Incoming tombstones: delete the local note only if the deletion is
    // newer than the local copy; a newer local edit survives (and will be
    // pushed on the next sync, winning server-side). Deletions that apply —
    // or target notes we don't have — are recorded locally so they keep
    // winning over stale data.
    let mut delete_ids: Vec<String> = Vec::new();
    let mut record_tombstones: Vec<Tombstone> = Vec::new();
    for t in deleted {
        match local_notes.iter().find(|n| n.id == t.id) {
            Some(local) if local.updated_at >= t.deleted_at => {}
            found => {
                if found.is_some() {
                    delete_ids.push(t.id.clone());
                }
                record_tombstones.push(t);
            }
        }
    }

    // Apply everything with one persist per store.
    note_state.mutate_all(|list| {
        list.retain(|n| !delete_ids.contains(&n.id));
        for incoming in to_upsert {
            match list.iter_mut().find(|n| n.id == incoming.id) {
                Some(existing) => {
                    if incoming.updated_at > existing.updated_at {
                        *existing = incoming;
                    }
                }
                None => list.push(incoming),
            }
        }
    })?;

    tomb_state.mutate_all(|list| {
        list.retain(|t| !resurrect_ids.contains(&t.id));
        for t in record_tombstones {
            match list.iter_mut().find(|x| x.id == t.id) {
                Some(existing) => {
                    if t.deleted_at > existing.deleted_at {
                        existing.deleted_at = t.deleted_at;
                    }
                }
                None => list.push(t),
            }
        }
    })?;

    // Close floating windows of remotely deleted notes (best effort).
    for id in &delete_ids {
        if let Some(window) = app.get_webview_window(&window_label(id)) {
            // Never drop to zero windows (Tauri would exit).
            if app.webview_windows().len() <= 1 {
                open_main_window(&app);
            }
            let _ = window.close();
        }
    }

    emit_changed(&app);
    Ok(())
}

/// Wipe all local note data (notes + tombstones) and persist the empty
/// stores. Used when signing into a DIFFERENT sync account, so one account's
/// data never gets pushed into another.
///
/// Async because it touches windows (see `create_note`).
#[tauri::command]
pub async fn reset_local_data(
    app: AppHandle,
    note_state: State<'_, NoteStore>,
    tomb_state: State<'_, TombstoneStore>,
) -> Result<(), String> {
    // Close every floating note window. The app must never drop to zero
    // windows (Tauri would exit), so make sure the main hub exists first.
    if app.get_webview_window("main").is_none() {
        open_main_window(&app);
    }
    for (label, window) in app.webview_windows() {
        if label.starts_with("note-") {
            let _ = window.close();
        }
    }

    note_state.mutate_all(|list| list.clear())?;
    tomb_state.mutate_all(|list| list.clear())?;

    emit_changed(&app);
    Ok(())
}

/// Prune tombstones the sync server has acknowledged.
#[tauri::command]
pub fn clear_synced_tombstones(
    tomb_state: State<'_, TombstoneStore>,
    ids: Vec<String>,
) -> Result<(), String> {
    tomb_state.mutate_all(|list| list.retain(|t| !ids.contains(&t.id)))
}

#[tauri::command]
pub fn add_focus_session(
    app: AppHandle,
    focus_state: State<'_, FocusStore>,
    session: FocusSession,
) -> Result<(), String> {
    focus_state.add(session)?;
    emit_changed(&app);
    Ok(())
}

#[tauri::command]
pub fn list_focus_sessions(
    focus_state: State<'_, FocusStore>,
) -> Result<Vec<FocusSession>, String> {
    Ok(focus_state.list())
}
