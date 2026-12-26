//! New versions of the app. They come from the project's releases on GitHub: this asks what the
//! latest one is, downloads its installer, compares it with the fingerprint GitHub gives for it, and
//! starts it. Nothing about the user or the library is sent.

use crate::fetch;
use serde::Serialize;
use serde_json::Value;
use std::{fs, path::PathBuf, sync::atomic::AtomicBool};

const LATEST: &str = "https://api.github.com/repos/Y0SK4R/prompt-vault/releases/latest";
/// Every name the project has had on GitHub, or may get. GitHub answers with the one it has now.
const PROJECT: [&str; 3] =
    ["https://github.com/Y0SK4R/prompt-vault/releases/", "https://github.com/Y0SK4R/ambren/releases/", "https://github.com/Y0SK4R/Ambren-Prompt-Vault/releases/"];

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Release {
    pub version: String,
    /// The release's own page, with what's new.
    pub page: String,
    /// The installer, or on a phone the app itself.
    url: String,
    size: u64,
    sha256: String,
}

/// "v1.10.2" as numbers that can be compared. None for anything else, such as "2.0-beta".
fn numbers(version: &str) -> Option<[u32; 3]> {
    let parts: Vec<u32> = version.trim_start_matches('v').split('.').map(|n| n.parse().ok()).collect::<Option<_>>()?;
    parts.try_into().ok()
}

/// What GitHub says, as long as it's a complete release of this project with an installer.
fn parse(found: &Value, file_name: impl Fn(&str) -> String) -> Option<Release> {
    let version = found["tag_name"].as_str()?.trim_start_matches('v').to_string();
    numbers(&version)?;
    if found["draft"] == true || found["prerelease"] == true {
        return None;
    }
    let name = file_name(&version);
    let file = found["assets"].as_array()?.iter().find(|a| a["name"] == name.as_str())?;
    let url = file["browser_download_url"].as_str()?.to_string();
    let sha256 = file["digest"].as_str()?.strip_prefix("sha256:")?.to_ascii_lowercase();
    let page = found["html_url"].as_str()?.to_string();
    let ours = PROJECT.iter().any(|p| url.starts_with(&format!("{p}download/")) && page.starts_with(p)) && sha256.len() == 64;
    ours.then_some(Release { version, page, url, size: file["size"].as_u64()?, sha256 })
}

fn file_name(version: &str) -> String {
    if cfg!(target_os = "android") {
        format!("Ambren-{version}.apk")
    } else {
        format!("Ambren-Setup-{version}.exe")
    }
}

/// The latest version, if it's newer than this one.
pub async fn check(current: &str) -> Result<Option<Release>, String> {
    let offline = "Couldn’t look for updates. Check your internet connection and try again.";
    let answer = fetch::download(LATEST).await.ok_or(offline)?;
    let (bytes, _) = fetch::body(answer, 1024 * 1024).await.ok_or(offline)?;
    let found = serde_json::from_slice::<Value>(&bytes).ok().as_ref().and_then(|r| parse(r, file_name));
    Ok(found.filter(|r| numbers(&r.version) > numbers(current)))
}

/// Downloads it into a folder that has nothing else.
pub async fn download(release: &Release, dir: PathBuf, progress: impl Fn(f64)) -> Result<PathBuf, String> {
    let file = dir.join(file_name(&release.version));
    let _ = fs::remove_dir_all(&dir); // what's left of an earlier one
    fetch::save(&release.url, release.size, &release.sha256, &file, "update", &AtomicBool::new(false), progress).await?;
    Ok(file)
}

/// Starts the installer, which waits for the app to end and opens it again. `hidden` shows nothing,
/// and the app comes back in the tray.
#[cfg(not(target_os = "android"))]
pub fn install(file: &std::path::Path, hidden: bool) -> std::io::Result<()> {
    let mut setup = std::process::Command::new(file);
    setup.args([if hidden { "/S" } else { "/P" }, "/UPDATE", "/R"]);
    if hidden {
        setup.args(["/ARGS", "--hidden"]);
    }
    setup.spawn().map(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn release() -> Value {
        json!({ "tag_name": "v2.1.0", "html_url": "https://github.com/Y0SK4R/prompt-vault/releases/tag/v2.1.0", "assets": [
            { "name": "Ambren-2.1.0-Portable.exe" },
            { "name": "Ambren-Setup-2.1.0.exe", "size": 9, "digest": format!("sha256:{}", "Ab".repeat(32)),
              "browser_download_url": "https://github.com/Y0SK4R/prompt-vault/releases/download/v2.1.0/Ambren-Setup-2.1.0.exe" }
        ] })
    }

    #[test]
    fn finds_the_installer_of_a_release() {
        let r = parse(&release(), file_name).unwrap();
        assert_eq!((r.version.as_str(), r.size, r.sha256), ("2.1.0", 9, "ab".repeat(32)));
    }

    #[test]
    fn refuses_anything_incomplete_or_from_elsewhere() {
        let with = |path: &str, v: Value| {
            let mut r = release();
            *r.pointer_mut(path).unwrap() = v;
            parse(&r, file_name)
        };
        assert_eq!(with("/tag_name", json!("nightly")), None);
        assert_eq!(with("/assets/1/digest", Value::Null), None);
        assert_eq!(with("/assets/1/name", json!("Ambren-Setup-2.0.0.exe")), None);
        assert_eq!(with("/assets/1/browser_download_url", json!("https://example.com/Ambren-Setup-2.1.0.exe")), None);
        assert_eq!(with("/html_url", json!("https://github.com/someone/ambren/releases/tag/v2.1.0")), None);
        assert_eq!(with("/html_url", json!("file:///c:/")), None);
        let mut beta = release();
        beta["prerelease"] = json!(true);
        assert_eq!(parse(&beta, file_name), None);
        assert_eq!(parse(&json!({ "message": "Not Found" }), file_name), None);
    }

    #[test]
    fn still_works_when_the_project_is_renamed() {
        for (name, ours) in [("Y0SK4R/ambren", true), ("Y0SK4R/Ambren-Prompt-Vault", true), ("someone/ambren", false)] {
            let text = release().to_string().replace("Y0SK4R/prompt-vault", name);
            assert_eq!(parse(&serde_json::from_str(&text).unwrap(), file_name).is_some(), ours, "{name}");
        }
    }

    #[test]
    fn versions_are_compared_as_numbers() {
        assert!(numbers("v1.10.0") > numbers("1.9.9") && numbers("2.0.0") > numbers("1.99.99"));
        assert!(numbers("2.0.0") <= numbers("2.0.0"));
        assert_eq!(numbers("2.0"), None);
    }

    /// Goes online. To run it: cargo test --release -- --ignored
    #[tokio::test]
    #[ignore]
    async fn the_real_releases_can_be_read_and_downloaded() {
        let r = check("1.0.0").await.unwrap().expect("a release");
        assert_eq!(check(&r.version).await.unwrap(), None);
        let file = download(&r, std::env::temp_dir().join("Ambren Update Test"), |_| ()).await.unwrap();
        assert_eq!(fs::metadata(file).unwrap().len(), r.size);
    }
}
