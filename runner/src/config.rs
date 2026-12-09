use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, fs, path::PathBuf};

pub const DEFAULT_API_URL: &str = "https://api.khun-phaen.workers.dev/api";

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Config {
    #[serde(default)]
    pub api_url: String,
    #[serde(default)]
    pub api_key: String,
    #[serde(default)]
    pub workspace_id: String,
    /// Values for `{{secret:NAME}}` placeholders in recorded steps (passwords are never recorded).
    #[serde(default)]
    pub secrets: HashMap<String, String>,
}

fn path() -> Result<PathBuf> {
    let dir = dirs::config_dir().context("no config directory on this machine")?;
    Ok(dir.join("khun-phaen-runner").join("config.json"))
}

impl Config {
    pub fn load() -> Config {
        let mut config: Config = path()
            .ok()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        if let Ok(v) = std::env::var("KP_API_URL") {
            config.api_url = v;
        }
        if let Ok(v) = std::env::var("KP_API_KEY") {
            config.api_key = v;
        }
        if let Ok(v) = std::env::var("KP_WORKSPACE") {
            config.workspace_id = v;
        }
        if config.api_url.trim().is_empty() {
            config.api_url = DEFAULT_API_URL.into();
        }
        config
    }

    pub fn save(&self) -> Result<()> {
        let file = path()?;
        fs::create_dir_all(file.parent().context("config path has no parent")?)?;
        fs::write(&file, serde_json::to_string_pretty(self)?)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&file, fs::Permissions::from_mode(0o600))?;
        }
        Ok(())
    }

    pub fn ready(&self) -> bool {
        !self.api_key.trim().is_empty() && !self.workspace_id.trim().is_empty()
    }

    /// Resolves `{{secret:NAME}}` from the config file, then from `KP_SECRET_NAME`.
    pub fn resolve(&self, value: &str) -> Result<String> {
        let Some(name) = value
            .strip_prefix("{{secret:")
            .and_then(|v| v.strip_suffix("}}"))
        else {
            return Ok(value.to_string());
        };
        if let Some(found) = self.secrets.get(name) {
            return Ok(found.clone());
        }
        std::env::var(format!("KP_SECRET_{}", name.to_uppercase())).with_context(|| {
            format!(
                "missing secret \"{name}\": set it in the config file or KP_SECRET_{}",
                name.to_uppercase()
            )
        })
    }
}
