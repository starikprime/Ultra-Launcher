//! Ultra ships as a matched local bundle. No remote release provider is configured.
//! The IPC response types are retained for compatibility with the launcher UI.
use std::{fs::File, io::Read, path::Path};

use serde::Serialize;

mod history;
mod install;

pub use install::begin_close;
pub(crate) use install::begin_file_transaction;

pub const CURRENT_VERSION: &str = env!("CARGO_PKG_VERSION");
const MAX_RELEASE_MEMBER: u64 = 128 * 1024 * 1024;

/// Read the release stamp without executing the configured runtime.
pub(crate) fn installed_build_id(path: &Path) -> Option<String> {
    let file = File::open(path).ok()?;
    let meta = file.metadata().ok()?;
    if !meta.is_file() || meta.len() > MAX_RELEASE_MEMBER {
        return None;
    }
    let mut bytes = Vec::new();
    file.take(MAX_RELEASE_MEMBER + 1).read_to_end(&mut bytes).ok()?;
    if bytes.len() as u64 != meta.len() {
        return None;
    }
    let stamp = history::build_stamp(&bytes).ok()?;
    Some(std::str::from_utf8(stamp).ok()?.trim_end_matches(';').to_owned())
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_name: String,
    pub release_url: String,
    pub notes: String,
    pub asset_url: Option<String>,
    pub asset_size: Option<u64>,
    pub checksums_url: Option<String>,
    pub source: String,
}

#[cfg(test)]
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub stage: String,
    pub message: String,
    pub bytes: u64,
    pub total: Option<u64>,
}
