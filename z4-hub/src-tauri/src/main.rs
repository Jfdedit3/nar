#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod releases;
mod windows;

use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{Emitter, Manager, State};
use tokio::io::AsyncWriteExt;

struct Tasks(AtomicBool);
struct Busy<'a>(&'a AtomicBool);
impl Drop for Busy<'_> {
    fn drop(&mut self) { self.0.store(false, Ordering::Release); }
}
fn acquire(tasks: &Tasks) -> Result<Busy<'_>, String> {
    tasks.0.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .map_err(|_| "Une opération est déjà en cours.".to_string())?;
    Ok(Busy(&tasks.0))
}

#[tauri::command]
fn installed() -> Option<windows::InstalledInfo> {
    windows::detect().map(|i| windows::InstalledInfo { version: i.version })
}

#[tauri::command]
async fn latest() -> Result<releases::Release, String> {
    releases::latest().await
}

#[tauri::command]
fn launch() -> Result<(), String> {
    let install = windows::detect().ok_or("z4 Anime n’est pas installé.")?;
    std::process::Command::new(install.exe).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn install(app: tauri::AppHandle, tasks: State<'_, Tasks>, tag: String) -> Result<(), String> {
    let _busy = acquire(&tasks)?;
    // Recharger les métadonnées côté natif. Le WebView ne fournit aucune URL à exécuter.
    let release = releases::latest().await?;
    if release.tag != tag { return Err("La release a changé. Actualise la bibliothèque.".into()); }
    let client = releases::client()?;
    let checksum = client.get(&release.checksum_url).send().await.map_err(|e| e.to_string())?
        .error_for_status().map_err(|e| e.to_string())?.text().await.map_err(|e| e.to_string())?;
    let expected = releases::parse_checksum(&checksum, &release.asset)?;
    let dir = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("installers");
    tokio::fs::create_dir_all(&dir).await.map_err(|e| e.to_string())?;
    let file = dir.join(&release.asset);
    let result: Result<(), String> = async {
        let response = client.get(&release.url).send().await.map_err(|e| e.to_string())?
            .error_for_status().map_err(|e| e.to_string())?;
        let length = response.content_length().unwrap_or(0);
        const LIMIT: u64 = 200 * 1024 * 1024;
        if length > LIMIT { return Err("Installateur trop volumineux.".into()); }
        let mut output = tokio::fs::File::create(&file).await.map_err(|e| e.to_string())?;
        let mut stream = response.bytes_stream();
        let mut hash = Sha256::new();
        let mut received = 0u64;
        while let Some(chunk) = stream.next().await {
            let bytes = chunk.map_err(|e| e.to_string())?;
            received += bytes.len() as u64;
            if received > LIMIT { return Err("Installateur trop volumineux.".into()); }
            hash.update(&bytes);
            output.write_all(&bytes).await.map_err(|e| e.to_string())?;
            if length > 0 { let _ = app.emit("install-progress", ((received * 100 / length).min(100)) as u8); }
        }
        output.flush().await.map_err(|e| e.to_string())?;
        drop(output);
        let actual = format!("{:x}", hash.finalize());
        if actual != expected { return Err("SHA-256 incorrect. Installation annulée.".into()); }
        let path = file.clone();
        let status = tokio::task::spawn_blocking(move || std::process::Command::new(path).status())
            .await.map_err(|e| e.to_string())?.map_err(|e| e.to_string())?;
        if !status.success() { return Err("Installation annulée ou échouée.".into()); }
        Ok(())
    }.await;
    let _ = tokio::fs::remove_file(file).await;
    result
}

#[tauri::command]
async fn uninstall(tasks: State<'_, Tasks>) -> Result<(), String> {
    let _busy = acquire(&tasks)?;
    let install = windows::detect().ok_or("z4 Anime n’est pas installé.")?;
    let uninstaller = install.uninstaller.ok_or("Programme de désinstallation introuvable.")?;
    let status = tokio::task::spawn_blocking(move || std::process::Command::new(uninstaller).status())
        .await.map_err(|e| e.to_string())?.map_err(|e| e.to_string())?;
    if !status.success() { return Err("Désinstallation annulée ou échouée.".into()); }
    Ok(())
}

fn main() {
    tauri::Builder::default().manage(Tasks(AtomicBool::new(false)))
        .invoke_handler(tauri::generate_handler![installed, latest, install, launch, uninstall])
        .run(tauri::generate_context!()).expect("Impossible de démarrer z4 Hub");
}
