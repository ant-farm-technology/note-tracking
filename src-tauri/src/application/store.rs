use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use crate::domain::note::{now_iso, Note};

/// Thread-safe in-memory note collection backed by a JSON file.
/// Every mutation persists immediately.
pub struct NoteStore {
    notes: Mutex<Vec<Note>>,
    path: PathBuf,
}

impl NoteStore {
    /// Load the store from `path`. A missing or unreadable/corrupt file
    /// yields an empty store rather than an error.
    pub fn load(path: PathBuf) -> Self {
        let notes = fs::read_to_string(&path)
            .ok()
            .and_then(|contents| serde_json::from_str::<Vec<Note>>(&contents).ok())
            .unwrap_or_default();
        Self {
            notes: Mutex::new(notes),
            path,
        }
    }

    pub fn count(&self) -> usize {
        self.lock().map(|notes| notes.len()).unwrap_or(0)
    }

    pub fn list(&self) -> Vec<Note> {
        self.lock().map(|notes| notes.clone()).unwrap_or_default()
    }

    pub fn get(&self, id: &str) -> Option<Note> {
        self.lock()
            .ok()
            .and_then(|notes| notes.iter().find(|n| n.id == id).cloned())
    }

    /// Add a note and persist.
    pub fn insert(&self, note: Note) -> Result<(), String> {
        let mut notes = self.lock()?;
        notes.push(note);
        self.persist(&notes)
    }

    /// Apply `mutate` to the note with the given id, bump `updated_at`,
    /// persist, and return the updated note.
    pub fn update<F>(&self, id: &str, mutate: F) -> Result<Note, String>
    where
        F: FnOnce(&mut Note),
    {
        let mut notes = self.lock()?;
        let note = notes
            .iter_mut()
            .find(|n| n.id == id)
            .ok_or_else(|| format!("note {id} not found"))?;
        mutate(note);
        note.updated_at = now_iso();
        let updated = note.clone();
        self.persist(&notes)?;
        Ok(updated)
    }

    /// Lock, apply `mutate` to the entire note list, persist once.
    /// Used by sync merges that touch several notes in one transaction.
    /// Unlike [`NoteStore::update`], `updated_at` is NOT bumped — sync must
    /// preserve the timestamps it received.
    pub fn mutate_all<F>(&self, mutate: F) -> Result<(), String>
    where
        F: FnOnce(&mut Vec<Note>),
    {
        let mut notes = self.lock()?;
        mutate(&mut notes);
        self.persist(&notes)
    }

    /// Remove a note and persist.
    pub fn remove(&self, id: &str) -> Result<(), String> {
        let mut notes = self.lock()?;
        let before = notes.len();
        notes.retain(|n| n.id != id);
        if notes.len() == before {
            return Err(format!("note {id} not found"));
        }
        self.persist(&notes)
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Vec<Note>>, String> {
        self.notes
            .lock()
            .map_err(|_| "note store lock poisoned".to_string())
    }

    /// Write all notes to disk atomically-ish (write temp file, then rename).
    fn persist(&self, notes: &[Note]) -> Result<(), String> {
        let json = serde_json::to_string_pretty(notes)
            .map_err(|e| format!("failed to serialize notes: {e}"))?;

        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("failed to create data dir: {e}"))?;
        }

        let tmp = self.path.with_extension("json.tmp");
        fs::write(&tmp, json).map_err(|e| format!("failed to write notes file: {e}"))?;
        fs::rename(&tmp, &self.path)
            .map_err(|e| format!("failed to replace notes file: {e}"))?;
        Ok(())
    }
}
