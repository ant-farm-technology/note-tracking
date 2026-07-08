use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use crate::domain::focus::FocusSession;

/// Maximum number of sessions kept on disk; older entries are dropped.
const MAX_SESSIONS: usize = 500;

/// Thread-safe focus session history backed by a JSON file (focus.json).
/// Every mutation persists immediately.
pub struct FocusStore {
    sessions: Mutex<Vec<FocusSession>>,
    path: PathBuf,
}

impl FocusStore {
    /// Load the store from `path`. A missing or unreadable/corrupt file
    /// yields an empty store rather than an error.
    pub fn load(path: PathBuf) -> Self {
        let sessions = fs::read_to_string(&path)
            .ok()
            .and_then(|contents| serde_json::from_str::<Vec<FocusSession>>(&contents).ok())
            .unwrap_or_default();
        Self {
            sessions: Mutex::new(sessions),
            path,
        }
    }

    pub fn list(&self) -> Vec<FocusSession> {
        self.lock().map(|s| s.clone()).unwrap_or_default()
    }

    /// Append a session (keeping only the most recent `MAX_SESSIONS`) and persist.
    pub fn add(&self, session: FocusSession) -> Result<(), String> {
        let mut sessions = self.lock()?;
        sessions.push(session);
        if sessions.len() > MAX_SESSIONS {
            let drop = sessions.len() - MAX_SESSIONS;
            sessions.drain(..drop);
        }
        self.persist(&sessions)
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Vec<FocusSession>>, String> {
        self.sessions
            .lock()
            .map_err(|_| "focus store lock poisoned".to_string())
    }

    /// Write all sessions to disk atomically-ish (write temp file, then rename).
    fn persist(&self, sessions: &[FocusSession]) -> Result<(), String> {
        let json = serde_json::to_string_pretty(sessions)
            .map_err(|e| format!("failed to serialize focus sessions: {e}"))?;

        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("failed to create data dir: {e}"))?;
        }

        let tmp = self.path.with_extension("json.tmp");
        fs::write(&tmp, json).map_err(|e| format!("failed to write focus file: {e}"))?;
        fs::rename(&tmp, &self.path)
            .map_err(|e| format!("failed to replace focus file: {e}"))?;
        Ok(())
    }
}
