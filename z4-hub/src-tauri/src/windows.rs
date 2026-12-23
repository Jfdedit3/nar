use serde::Serialize;
use std::path::PathBuf;

pub struct Installation {
    pub version: Option<String>,
    pub exe: PathBuf,
    pub uninstaller: Option<PathBuf>,
}
#[derive(Serialize)]
pub struct InstalledInfo {
    pub version: Option<String>,
}

#[cfg(windows)]
fn executable_from_command(value: &str) -> Option<PathBuf> {
    let value = value.trim();
    let path = if let Some(rest) = value.strip_prefix('"') {
        rest.split('"').next()?
    } else {
        let end = value.to_ascii_lowercase().find(".exe")? + 4;
        &value[..end]
    };
    let path = PathBuf::from(path);
    (path.is_absolute() && path.is_file()).then_some(path)
}

#[cfg(windows)]
fn from_dir(dir: PathBuf, version: Option<String>, candidate: Option<PathBuf>) -> Option<Installation> {
    let exe = dir.join("z4-anime.exe");
    if !exe.is_file() { return None; }
    let canonical_dir = dir.canonicalize().ok()?;
    let valid_uninstaller = |p: &PathBuf| {
        p.is_file() && p.file_name().and_then(|n| n.to_str())
            .map(|n| n.to_ascii_lowercase().contains("uninstall") && n.to_ascii_lowercase().ends_with(".exe")).unwrap_or(false)
            && p.parent().and_then(|p| p.canonicalize().ok()).as_ref() == Some(&canonical_dir)
    };
    let uninstaller = candidate.filter(valid_uninstaller).or_else(|| {
        std::fs::read_dir(&dir).ok()?.filter_map(Result::ok).map(|e| e.path()).find(valid_uninstaller)
    });
    Some(Installation { version, exe, uninstaller })
}

#[cfg(windows)]
pub fn detect() -> Option<Installation> {
    use winreg::{enums::*, RegKey};
    let roots = [RegKey::predef(HKEY_CURRENT_USER), RegKey::predef(HKEY_LOCAL_MACHINE)];
    for root in roots {
        for flags in [KEY_READ | KEY_WOW64_64KEY, KEY_READ | KEY_WOW64_32KEY] {
            let Ok(base) = root.open_subkey_with_flags(r"Software\Microsoft\Windows\CurrentVersion\Uninstall", flags) else { continue };
            for key in base.enum_keys().filter_map(Result::ok) {
                let Ok(entry) = base.open_subkey_with_flags(&key, flags) else { continue };
                let name: String = entry.get_value("DisplayName").unwrap_or_default();
                if !name.eq_ignore_ascii_case("z4 Anime") { continue; }
                let version: Option<String> = entry.get_value("DisplayVersion").ok();
                let uninstall = entry.get_value::<String, _>("UninstallString").ok()
                    .and_then(|s| executable_from_command(&s));
                let dir = entry.get_value::<String, _>("InstallLocation").ok()
                    .filter(|s| !s.trim().is_empty()).map(PathBuf::from)
                    .or_else(|| uninstall.as_ref()?.parent().map(|p| p.to_path_buf()));
                if let Some(dir) = dir {
                    if let Some(found) = from_dir(dir, version, uninstall) { return Some(found); }
                }
            }
        }
    }
    // Certaines installations NSIS ne renseignent pas InstallLocation.
    let local = PathBuf::from(std::env::var_os("LOCALAPPDATA")?);
    [local.join("z4 Anime"), local.join("Programs").join("z4 Anime")]
        .into_iter().find_map(|dir| from_dir(dir, None, None))
}

#[cfg(not(windows))]
pub fn detect() -> Option<Installation> { None }
