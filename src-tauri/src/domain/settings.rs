use serde::{Deserialize, Serialize};

use crate::domain::note::NoteColor;

/// App-wide user settings. Serialized in camelCase
/// (`defaultColor` / `autostart` / …) — this contract is shared with the frontend.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    /// Color assigned to newly created notes. Defaults to yellow.
    #[serde(default)]
    pub default_color: NoteColor,
    /// Launch the app when the user logs in. Defaults to off.
    #[serde(default)]
    pub autostart: bool,
    /// Keep the hub window always-on-top in its compact size. Defaults to off.
    #[serde(default)]
    pub hub_pinned: bool,
    /// Master switch for due-date reminder notifications. Defaults to off.
    #[serde(default)]
    pub reminders_enabled: bool,
    /// `"HH:mm"` (24-hour local time) at which the daily summary fires.
    #[serde(default = "default_reminder_time")]
    pub daily_reminder_time: String,
    /// Window translucency: `"solid"` | `"medium"` | `"clear"`.
    /// Plain string by design — the value is only interpreted by the frontend.
    #[serde(default = "default_glass_level")]
    pub glass_level: String,
    /// `"YYYY-MM-DD"` of the last day the daily briefing was shown;
    /// `""` means never.
    #[serde(default)]
    pub last_briefing_date: String,
    /// Base URL of the account-sync server (serialized as `serverUrl`).
    #[serde(default = "default_server_url")]
    pub server_url: String,
}

/// serde default for `daily_reminder_time` (files written by older versions).
fn default_reminder_time() -> String {
    "09:00".to_string()
}

/// serde default for `glass_level` (files written by older versions).
fn default_glass_level() -> String {
    "medium".to_string()
}

/// serde default for `server_url` (files written by older versions).
fn default_server_url() -> String {
    "https://stickytodo.volcanion.vn".to_string()
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            default_color: NoteColor::default(),
            autostart: false,
            hub_pinned: false,
            reminders_enabled: false,
            daily_reminder_time: default_reminder_time(),
            glass_level: default_glass_level(),
            last_briefing_date: String::new(),
            server_url: default_server_url(),
        }
    }
}
