use serde::{Deserialize, Serialize};

/// A completed (or abandoned) focus/pomodoro session, recorded by the
/// frontend when the timer stops. Serialized in camelCase — this contract
/// is shared with the frontend.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusSession {
    pub id: String,
    /// Id of the todo the session was focused on, if any.
    #[serde(default)]
    pub todo_id: Option<String>,
    /// Id of the note that todo belongs to, if any.
    #[serde(default)]
    pub note_id: Option<String>,
    /// Snapshot of the todo title at session time (survives todo deletion).
    pub todo_title: String,
    /// ISO-8601 timestamp of when the session started.
    pub started_at: String,
    /// Elapsed focus time in seconds.
    pub duration_sec: u64,
    /// Whether the session ran to completion (vs. cancelled early).
    pub completed: bool,
}
