use serde::{Deserialize, Serialize};

/// The palette of sticky-note colors. Serialized in lowercase
/// (e.g. `"yellow"`) — this contract is shared with the frontend.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum NoteColor {
    #[default]
    Yellow,
    Green,
    Pink,
    Purple,
    Blue,
    Charcoal,
}

/// Workflow state of a todo item. Serialized in lowercase
/// (e.g. `"doing"`) — this contract is shared with the frontend.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum TodoStatus {
    #[default]
    Todo,
    Doing,
    Done,
}

/// Priority of a todo item. Serialized in lowercase (e.g. `"high"`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum TodoPriority {
    Low,
    #[default]
    Medium,
    High,
}

/// A single todo entry. All fields except `id` and `title` are defaulted
/// on deserialization so notes.json files written by older versions still
/// load (the legacy `text` field maps to `title`; the legacy `done` flag
/// is an unknown field and is ignored).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoItem {
    pub id: String,
    #[serde(alias = "text")]
    pub title: String,
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub status: TodoStatus,
    #[serde(default)]
    pub priority: TodoPriority,
    #[serde(default)]
    pub tags: Vec<String>,
    /// `"YYYY-MM-DD"`, serialized as `startDate`.
    #[serde(default)]
    pub start_date: Option<String>,
    /// `"YYYY-MM-DD"`, serialized as `dueDate`.
    #[serde(default)]
    pub due_date: Option<String>,
    /// `"HH:mm"` (24-hour local time), serialized as `dueTime`.
    #[serde(default)]
    pub due_time: Option<String>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
}

/// A sticky note. All position/size values are in LOGICAL pixels;
/// `width`/`height` describe the window inner size.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    /// Display title of the note. Defaults to empty for notes.json files
    /// written by older versions.
    #[serde(default)]
    pub title: String,
    /// Free-form description of the note. Defaults to empty for notes.json
    /// files written by older versions.
    #[serde(default)]
    pub content: String,
    /// Note-level tags. Defaults to empty for older files.
    #[serde(default)]
    pub tags: Vec<String>,
    /// Whether the user has this note popped out as a floating window.
    /// Persists across restarts; defaults to `false` for older files.
    #[serde(default)]
    pub popped: bool,
    pub color: NoteColor,
    pub todos: Vec<TodoItem>,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub always_on_top: bool,
    pub created_at: String,
    pub updated_at: String,
}

impl Note {
    /// Create a new note with default settings. `existing_count` is used to
    /// stagger the initial position so new notes don't stack exactly on top
    /// of each other.
    pub fn new(existing_count: usize) -> Self {
        let now = now_iso();
        let offset = 120.0 + (existing_count as f64) * 40.0;
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            title: String::new(),
            content: String::new(),
            tags: Vec::new(),
            popped: false,
            color: NoteColor::Yellow,
            todos: Vec::new(),
            x: offset,
            y: offset,
            width: 300.0,
            height: 340.0,
            always_on_top: true,
            created_at: now.clone(),
            updated_at: now,
        }
    }
}

/// Current UTC time as an ISO-8601 string (e.g. `2026-07-08T12:34:56Z`),
/// computed from `SystemTime` without external date dependencies.
pub fn now_iso() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let (hour, min, sec) = (rem / 3600, (rem % 3600) / 60, rem % 60);
    let (year, month, day) = civil_from_days(days);

    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{min:02}:{sec:02}Z")
}

/// Convert days since 1970-01-01 to a (year, month, day) civil date.
/// Algorithm by Howard Hinnant (http://howardhinnant.github.io/date_algorithms.html).
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let year = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let month = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    let year = if month <= 2 { year + 1 } else { year };
    (year, month, day)
}
