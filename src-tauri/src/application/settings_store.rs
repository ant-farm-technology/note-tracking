use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use crate::domain::settings::AppSettings;

/// Thread-safe app settings backed by a JSON file (settings.json).
/// Every mutation persists immediately.
pub struct SettingsStore {
    settings: Mutex<AppSettings>,
    path: PathBuf,
}

impl SettingsStore {
    /// Load the settings from `path`. A missing or unreadable/corrupt file
    /// yields default settings rather than an error.
    pub fn load(path: PathBuf) -> Self {
        let settings = fs::read_to_string(&path)
            .ok()
            .and_then(|contents| serde_json::from_str::<AppSettings>(&contents).ok())
            .unwrap_or_default();
        Self {
            settings: Mutex::new(settings),
            path,
        }
    }

    pub fn get(&self) -> AppSettings {
        self.lock().map(|s| s.clone()).unwrap_or_default()
    }

    /// Replace the settings and persist. Returns the stored settings.
    pub fn set(&self, new: AppSettings) -> Result<AppSettings, String> {
        let mut settings = self.lock()?;
        *settings = new;
        self.persist(&settings)?;
        Ok(settings.clone())
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, AppSettings>, String> {
        self.settings
            .lock()
            .map_err(|_| "settings store lock poisoned".to_string())
    }

    /// Write the settings to disk atomically-ish (write temp file, then rename).
    fn persist(&self, settings: &AppSettings) -> Result<(), String> {
        let json = serde_json::to_string_pretty(settings)
            .map_err(|e| format!("failed to serialize settings: {e}"))?;

        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("failed to create data dir: {e}"))?;
        }

        let tmp = self.path.with_extension("json.tmp");
        fs::write(&tmp, json).map_err(|e| format!("failed to write settings file: {e}"))?;
        fs::rename(&tmp, &self.path)
            .map_err(|e| format!("failed to replace settings file: {e}"))?;
        Ok(())
    }
}
