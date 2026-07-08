pub mod application;
pub mod commands;
pub mod domain;

use std::collections::HashSet;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use application::focus_store::FocusStore;
use application::settings_store::SettingsStore;
use application::store::NoteStore;
use domain::note::{Note, TodoStatus};

/// Show a system notification, ignoring failures (e.g. notifications
/// disabled at the OS level).
pub(crate) fn notify(app: &AppHandle, title: &str, body: &str) {
    use tauri_plugin_notification::NotificationExt;
    let _ = app
        .notification()
        .builder()
        .title(title)
        .body(body)
        .show();
}

/// Acrylic window effects shared by the hub and floating note windows.
fn acrylic_effects() -> tauri::utils::config::WindowEffectsConfig {
    tauri::utils::config::WindowEffectsConfig {
        effects: vec![tauri::window::Effect::Acrylic],
        state: None,
        radius: None,
        color: None,
    }
}

/// Open (or focus, if it already exists) the main hub dashboard window.
///
/// The hub uses `index.html` WITHOUT an `id` query parameter — the frontend
/// routes to the hub UI when no id is present.
pub(crate) fn open_main_window(app: &AppHandle) {
    if let Some(existing) = app.get_webview_window("main") {
        let _ = existing.set_focus();
        return;
    }

    // Honor the persisted pin preference: pinned hubs open compact and
    // always-on-top. The SettingsStore is managed before any window opens.
    let pinned = app
        .try_state::<SettingsStore>()
        .map(|s| s.get().hub_pinned)
        .unwrap_or(false);
    let (width, height, min_width, min_height) = if pinned {
        (340.0, 480.0, 300.0, 380.0)
    } else {
        (405.0, 720.0, 360.0, 640.0)
    };

    let result = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("StickyTodo")
        .decorations(false)
        .transparent(true)
        .effects(acrylic_effects())
        .always_on_top(pinned)
        .inner_size(width, height)
        .min_inner_size(min_width, min_height)
        .center()
        .skip_taskbar(false)
        .build();

    if let Err(err) = result {
        eprintln!("failed to open main window: {err}");
    }
}

/// Open (or focus, if it already exists) the floating webview window for a note.
///
/// Window labels follow the `note-<id>` convention shared with the frontend.
pub(crate) fn open_note_window(app: &AppHandle, note: &Note) {
    let label = format!("note-{}", note.id);

    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.set_focus();
        return;
    }

    let url = WebviewUrl::App(format!("index.html?id={}", note.id).into());
    let result = WebviewWindowBuilder::new(app, &label, url)
        .title("StickyTodo")
        .decorations(false)
        .transparent(true)
        .effects(acrylic_effects())
        .always_on_top(note.always_on_top)
        .inner_size(note.width, note.height)
        .position(note.x, note.y)
        .min_inner_size(220.0, 180.0)
        .skip_taskbar(false)
        .build();

    if let Err(err) = result {
        eprintln!("failed to open window {label}: {err}");
    }
}

/// One pass of the reminder loop. Never panics — all fallible operations
/// degrade to "do nothing this tick".
///
/// `fired` remembers which reminders already went off, keyed by
/// `"<date>:daily"` (daily summary) or `"<date>:<todo id>"` (per-todo),
/// so each fires at most once per day.
fn reminder_tick(app: &AppHandle, fired: &mut HashSet<String>) {
    let Some(settings_store) = app.try_state::<SettingsStore>() else {
        return;
    };
    let settings = settings_store.get();
    if !settings.reminders_enabled {
        return;
    }
    let Some(note_store) = app.try_state::<NoteStore>() else {
        return;
    };

    let now = chrono::Local::now();
    let today = now.format("%Y-%m-%d").to_string();
    let now_hm = now.format("%H:%M").to_string();

    // Keep the set small: drop keys from previous days.
    fired.retain(|key| key.starts_with(&today));

    let notes = note_store.list();

    // Daily summary: fires at most once per day, at/after the configured
    // time. The key is inserted even when there is nothing due, so we don't
    // re-check (or notify late) for the rest of the day.
    let daily_key = format!("{today}:daily");
    if now_hm.as_str() >= settings.daily_reminder_time.as_str() && !fired.contains(&daily_key) {
        let n = notes
            .iter()
            .flat_map(|note| note.todos.iter())
            .filter(|todo| {
                todo.due_date.as_deref() == Some(today.as_str()) && todo.status != TodoStatus::Done
            })
            .count();
        if n > 0 {
            notify(
                app,
                "StickyTodo",
                &format!("Hôm nay bạn có {n} việc đến hạn"),
            );
        }
        fired.insert(daily_key);
    }

    // Per-todo reminders: fire once when the todo's due time is reached.
    for note in &notes {
        for todo in &note.todos {
            if todo.status == TodoStatus::Done {
                continue;
            }
            if todo.due_date.as_deref() != Some(today.as_str()) {
                continue;
            }
            let Some(due_time) = todo.due_time.as_deref() else {
                continue;
            };
            if now_hm.as_str() < due_time {
                continue;
            }
            let key = format!("{today}:{}", todo.id);
            if fired.contains(&key) {
                continue;
            }
            let body = if note.title.is_empty() {
                todo.title.clone()
            } else {
                format!("{} — {}", todo.title, note.title)
            };
            notify(app, "Đến hạn", &body);
            fired.insert(key);
        }
    }
}

/// Spawn the background reminder loop: one tick every 60 seconds for the
/// lifetime of the app.
fn spawn_reminder_loop(app: AppHandle) {
    std::thread::spawn(move || {
        let mut fired: HashSet<String> = HashSet::new();
        loop {
            std::thread::sleep(std::time::Duration::from_secs(60));
            reminder_tick(&app, &mut fired);
        }
    });
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
            commands::list_notes,
            commands::get_note,
            commands::create_note,
            commands::update_todos,
            commands::set_color,
            commands::update_note_title,
            commands::update_note_meta,
            commands::toggle_always_on_top,
            commands::save_bounds,
            commands::delete_note,
            commands::open_note_window,
            commands::hide_note_window,
            commands::get_settings,
            commands::set_settings,
            commands::set_hub_pinned,
            commands::send_notification,
            commands::add_focus_session,
            commands::list_focus_sessions,
        ])
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;

            let store = NoteStore::load(data_dir.join("notes.json"));
            let notes = store.list();
            app.manage(store);

            let settings = SettingsStore::load(data_dir.join("settings.json"));
            app.manage(settings);

            let focus = FocusStore::load(data_dir.join("focus.json"));
            app.manage(focus);

            let handle = app.handle();
            open_main_window(handle);
            for note in notes.iter().filter(|n| n.popped) {
                open_note_window(handle, note);
            }

            spawn_reminder_loop(handle.clone());

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
