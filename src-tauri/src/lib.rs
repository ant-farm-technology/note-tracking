pub mod application;
pub mod commands;
pub mod domain;

use std::collections::HashSet;

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

use application::focus_store::FocusStore;
use application::settings_store::SettingsStore;
use application::store::NoteStore;
use application::tombstone_store::TombstoneStore;
use domain::note::{Note, TodoStatus};

/// Show a system notification, logging the attempt and the real outcome.
///
/// On Windows this calls `notify_rust` directly instead of going through
/// tauri-plugin-notification: the plugin's `show()` spawns the actual toast
/// call onto the async runtime and discards its result (`let _ =`), so it
/// returns `Ok` before the toast is even attempted and failures are
/// invisible. Calling the same backend synchronously surfaces the real
/// WinRT error.
///
/// Dev-mode note (mirrors the plugin's own handling): an unpackaged build
/// running from `target\debug` has no AppUserModelID registered for the
/// exe, so no `app_id` is set and notify_rust falls back to the built-in
/// Windows PowerShell app id — the toast shows as coming from "Windows
/// PowerShell". If `show()` logs Ok but nothing appears, check Windows
/// Settings > System > Notifications for the "Windows PowerShell" entry
/// (and Focus Assist / Do Not Disturb).
pub(crate) fn notify(app: &AppHandle, title: &str, body: &str) {
    eprintln!("[notify] attempting: title={title:?} body={body:?}");

    #[cfg(windows)]
    {
        let mut notification = notify_rust::Notification::new();
        notification.summary(title).body(body).auto_icon();

        // Only a packaged/installed app has its identifier registered as an
        // AppUserModelID; setting one for an unpackaged dev build makes the
        // toast silently vanish. Same check the plugin uses.
        let unpackaged = std::env::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(|dir| dir.display().to_string()))
            .is_some_and(|dir| {
                dir.ends_with("\\target\\debug") || dir.ends_with("\\target\\release")
            });
        if !unpackaged {
            notification.app_id(&app.config().identifier);
        }

        match notification.show() {
            Ok(_) => eprintln!("[notify] show() -> Ok"),
            Err(e) => eprintln!("[notify] show() -> Err: {e}"),
        }
    }

    #[cfg(not(windows))]
    {
        use tauri_plugin_notification::NotificationExt;
        match app.notification().builder().title(title).body(body).show() {
            Ok(()) => eprintln!("[notify] show() -> Ok (queued by plugin)"),
            Err(e) => eprintln!("[notify] show() -> Err: {e}"),
        }
    }
}

/// Best-effort DWM frame tuning for the frameless glass windows (Windows).
///
/// Two DWM behaviors poke out past the CSS glass card on Windows 11:
///
/// 1. The acrylic backdrop ([`acrylic_effects`]) fills the whole rectangular
///    window surface — CSS transparency cannot clip it — while DWM clips the
///    window at its own ~8px corner radius. Any CSS radius larger than the
///    DWM one therefore shows an acrylic wedge outside the card at every
///    corner (and DWMWCP_DONOTROUND would show fully square acrylic
///    corners). So we pin the clip to DWMWCP_ROUND instead of relying on
///    the DEFAULT heuristic, and the CSS window radius matches it
///    (`--lg-radius-window: 8px` in src/styles.css).
/// 2. Windows 11 draws a 1px system border just outside the client area;
///    the card already has its own 1px CSS border, so the system one reads
///    as a stray hairline around the window. DWMWA_COLOR_NONE removes it.
///
/// Purely cosmetic — errors are ignored (Windows 10 returns E_INVALIDARG
/// for these attributes and simply keeps its default square frame).
#[cfg(windows)]
fn tune_window_frame(window: &tauri::WebviewWindow) {
    use windows_sys::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE,
        DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
    };

    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let hwnd = hwnd.0 as *mut core::ffi::c_void;

    let corner = DWMWCP_ROUND;
    let border = DWMWA_COLOR_NONE;
    unsafe {
        // The DWMWA_* constants are typed DWMWINDOWATTRIBUTE (i32) but the
        // function takes the attribute as u32.
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE as u32,
            &corner as *const _ as *const _,
            std::mem::size_of_val(&corner) as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR as u32,
            &border as *const _ as *const _,
            std::mem::size_of_val(&border) as u32,
        );
    }
}

#[cfg(not(windows))]
fn tune_window_frame(_window: &tauri::WebviewWindow) {}

/// Acrylic window effects shared by the hub and floating note windows (desktop).
#[cfg(desktop)]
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

    #[cfg(desktop)]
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

    #[cfg(mobile)]
    let result = {
        let _ = (pinned, width, height, min_width, min_height);
        WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
            .title("StickyTodo")
            .build()
    };

    match result {
        Ok(window) => tune_window_frame(&window),
        Err(err) => eprintln!("failed to open main window: {err}"),
    }
}

/// Open (or focus, if it already exists) the floating webview window for a note.
///
/// Window labels follow the `note-<id>` convention shared with the frontend.
/// On mobile, multi-window sticky notes are not supported — opens/focuses hub instead.
pub(crate) fn open_note_window(app: &AppHandle, note: &Note) {
    #[cfg(mobile)]
    {
        let _ = note;
        open_main_window(app);
        return;
    }

    #[cfg(desktop)]
    {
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

        match result {
            Ok(window) => tune_window_frame(&window),
            Err(err) => eprintln!("failed to open window {label}: {err}"),
        }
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
    let Some(note_store) = app.try_state::<NoteStore>() else {
        return;
    };

    let now = chrono::Local::now();
    let today = now.format("%Y-%m-%d").to_string();
    let now_hm = now.format("%H:%M").to_string();

    // Keep the set small: drop keys from previous days.
    fired.retain(|key| key.starts_with(&today));

    let notes = note_store.list();

    // Undone todos due today / left over from previous days. Dates are
    // "YYYY-MM-DD" so plain string comparison orders correctly; trim
    // defensively in case the frontend ever stores stray whitespace.
    let due_today = notes
        .iter()
        .flat_map(|note| note.todos.iter())
        .filter(|todo| {
            todo.status != TodoStatus::Done
                && todo.due_date.as_deref().map(str::trim) == Some(today.as_str())
        })
        .count();
    let overdue = notes
        .iter()
        .flat_map(|note| note.todos.iter())
        .filter(|todo| {
            todo.status != TodoStatus::Done
                && todo
                    .due_date
                    .as_deref()
                    .map(str::trim)
                    .is_some_and(|d| !d.is_empty() && d < today.as_str())
        })
        .count();

    if cfg!(debug_assertions) {
        eprintln!(
            "[reminder] tick now={now_hm} enabled={} due_today={due_today} fired_keys={}",
            settings.reminders_enabled,
            fired.len()
        );
    }

    if !settings.reminders_enabled {
        return;
    }

    // Daily summary: fires at most once per day, at/after the configured
    // time, and covers both today's workload and the overdue backlog (the
    // backlog gets no per-todo reminder, so this is its only surface). The
    // key is inserted even when there is nothing due, so we don't re-check
    // (or notify late) for the rest of the day.
    let daily_key = format!("{today}:daily");
    if now_hm.as_str() >= settings.daily_reminder_time.trim() && !fired.contains(&daily_key) {
        if due_today + overdue > 0 {
            notify(
                app,
                "StickyTodo",
                &format!("Hôm nay: {due_today} việc đến hạn · Tồn đọng: {overdue} việc quá hạn"),
            );
        }
        fired.insert(daily_key);
    }

    // Per-todo reminders: fire once when the todo's due time is reached.
    // Conditions: due today, has a due time, not done, now >= due time,
    // not already fired. Times are zero-padded "HH:MM" on both sides
    // (chrono `%H:%M` here, `HH:mm` from the frontend) so lexicographic
    // comparison is chronological; trim defensively anyway.
    for note in &notes {
        for todo in &note.todos {
            if todo.status == TodoStatus::Done {
                continue;
            }
            if todo.due_date.as_deref().map(str::trim) != Some(today.as_str()) {
                continue;
            }
            let Some(due_time) = todo.due_time.as_deref().map(str::trim) else {
                continue;
            };
            if due_time.is_empty() || now_hm.as_str() < due_time {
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

/// Spawn the background reminder loop: one tick every 30 seconds for the
/// lifetime of the app.
fn spawn_reminder_loop(app: AppHandle) {
    std::thread::spawn(move || {
        let mut fired: HashSet<String> = HashSet::new();
        loop {
            std::thread::sleep(std::time::Duration::from_secs(30));
            reminder_tick(&app, &mut fired);
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    let mut builder = tauri::Builder::default();
    #[cfg(mobile)]
    let builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        builder = builder.plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ));
    }

    builder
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
            commands::list_tombstones,
            commands::apply_sync,
            commands::clear_synced_tombstones,
            commands::reset_local_data,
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

            let tombstones = TombstoneStore::load(data_dir.join("deleted.json"));
            app.manage(tombstones);

            let handle = app.handle();
            open_main_window(handle);

            #[cfg(desktop)]
            for note in notes.iter().filter(|n| n.popped) {
                open_note_window(handle, note);
            }
            #[cfg(mobile)]
            let _ = notes;

            spawn_reminder_loop(handle.clone());

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
