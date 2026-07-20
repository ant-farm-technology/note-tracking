use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

/// Record of a deleted note, kept so account sync can propagate deletions
/// to other devices. Serialized in camelCase (`deletedAt`) — this contract
/// is shared with the frontend and the sync server.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tombstone {
    pub id: String,
    /// ISO-8601 UTC timestamp of the deletion (same format as `now_iso()`).
    pub deleted_at: String,
}

/// Thread-safe tombstone collection backed by a JSON file (deleted.json).
/// Every mutation persists immediately.
pub struct TombstoneStore {
    tombstones: Mutex<Vec<Tombstone>>,
    path: PathBuf,
}

impl TombstoneStore {
    /// Load the store from `path`. A missing or unreadable/corrupt file
    /// yields an empty store rather than an error.
    pub fn load(path: PathBuf) -> Self {
        let tombstones = fs::read_to_string(&path)
            .ok()
            .and_then(|contents| serde_json::from_str::<Vec<Tombstone>>(&contents).ok())
            .unwrap_or_default();
        Self {
            tombstones: Mutex::new(tombstones),
            path,
        }
    }

    pub fn list(&self) -> Vec<Tombstone> {
        self.lock().map(|t| t.clone()).unwrap_or_default()
    }

    /// Record a deletion and persist. An entry for the same id is replaced
    /// (the newest deletion timestamp wins).
    pub fn add(&self, tombstone: Tombstone) -> Result<(), String> {
        self.mutate_all(|list| {
            list.retain(|t| t.id != tombstone.id);
            list.push(tombstone);
        })
    }

    /// Lock, apply `mutate` to the full tombstone list, persist once.
    pub fn mutate_all<F>(&self, mutate: F) -> Result<(), String>
    where
        F: FnOnce(&mut Vec<Tombstone>),
    {
        let mut tombstones = self.lock()?;
        mutate(&mut tombstones);
        self.persist(&tombstones)
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Vec<Tombstone>>, String> {
        self.tombstones
            .lock()
            .map_err(|_| "tombstone store lock poisoned".to_string())
    }

    /// Write all tombstones to disk atomically-ish (write temp file, then rename).
    fn persist(&self, tombstones: &[Tombstone]) -> Result<(), String> {
        let json = serde_json::to_string_pretty(tombstones)
            .map_err(|e| format!("failed to serialize tombstones: {e}"))?;

        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("failed to create data dir: {e}"))?;
        }

        let tmp = self.path.with_extension("json.tmp");
        fs::write(&tmp, json).map_err(|e| format!("failed to write tombstones file: {e}"))?;
        fs::rename(&tmp, &self.path)
            .map_err(|e| format!("failed to replace tombstones file: {e}"))?;
        Ok(())
    }
}
