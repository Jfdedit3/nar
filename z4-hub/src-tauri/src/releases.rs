use semver::Version;
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Deserialize)]
struct GitRelease {
    tag_name: String,
    prerelease: bool,
    draft: bool,
    assets: Vec<Asset>,
}
#[derive(Deserialize)]
struct Asset {
    name: String,
    browser_download_url: String,
}
#[derive(Serialize)]
pub struct Release {
    pub tag: String,
    pub version: String,
    pub asset: String,
    pub url: String,
    pub checksum_url: String,
}

pub fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().user_agent("z4-Hub/0.1.0")
        .https_only(true).connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(600)).build().map_err(|e| e.to_string())
}

fn valid_asset_url(url: &str, tag: &str, name: &str) -> bool {
    url == format!("https://github.com/Jfdedit3/nar/releases/download/{tag}/{name}")
}

fn select(releases: Vec<GitRelease>) -> Option<Release> {
    releases.into_iter().filter_map(|r| {
        if r.draft || r.prerelease { return None; }
        let version = Version::parse(r.tag_name.strip_prefix("z4-v")?).ok()?;
        if !version.pre.is_empty() || !version.build.is_empty() { return None; }
        let name = format!("z4-Anime-{version}-windows-setup.exe");
        let sum = format!("{name}.sha256");
        let exe = r.assets.iter().find(|a| a.name == name && valid_asset_url(&a.browser_download_url, &r.tag_name, &name))?;
        let sha = r.assets.iter().find(|a| a.name == sum && valid_asset_url(&a.browser_download_url, &r.tag_name, &sum))?;
        Some((version.clone(), Release { tag: r.tag_name, version: version.to_string(),
            asset: name, url: exe.browser_download_url.clone(), checksum_url: sha.browser_download_url.clone() }))
    }).max_by(|a,b| a.0.cmp(&b.0)).map(|(_, r)| r)
}

pub async fn latest() -> Result<Release, String> {
    let response = client()?.get("https://api.github.com/repos/Jfdedit3/nar/releases?per_page=30")
        .header("Accept", "application/vnd.github+json").send().await.map_err(|e| e.to_string())?
        .error_for_status().map_err(|e| format!("GitHub : {e}"))?;
    let data: Vec<GitRelease> = response.json().await.map_err(|e| e.to_string())?;
    select(data).ok_or("Aucune release stable z4 Anime avec installateur et SHA-256.".into())
}

pub fn parse_checksum(text: &str, name: &str) -> Result<String, String> {
    let mut fields = text.split_whitespace();
    let hash = fields.next().unwrap_or("");
    let filename = fields.next().unwrap_or("").trim_start_matches('*');
    if hash.len() != 64 || !hash.bytes().all(|c| c.is_ascii_hexdigit()) || filename != name {
        return Err("Fichier SHA-256 invalide.".into());
    }
    Ok(hash.to_ascii_lowercase())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn checksum_requires_matching_filename() {
        let hash = "a".repeat(64);
        assert!(parse_checksum(&format!("{hash}  app.exe"), "app.exe").is_ok());
        assert!(parse_checksum(&format!("{hash}  other.exe"), "app.exe").is_err());
        assert!(parse_checksum("bad  app.exe", "app.exe").is_err());
    }
    #[test]
    fn only_expected_release_urls() {
        assert!(valid_asset_url("https://github.com/Jfdedit3/nar/releases/download/z4-v1.2.0/app.exe", "z4-v1.2.0", "app.exe"));
        assert!(!valid_asset_url("https://evil.example/app.exe", "z4-v1.2.0", "app.exe"));
    }
}
