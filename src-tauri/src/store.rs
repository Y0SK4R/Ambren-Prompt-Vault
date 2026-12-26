//! Stores the library as JSON in the user's app-data folder.
//! Writes are atomic (temp file + rename) and the previous good copy is kept as a .bak.
//! A file that can't be read is set aside (never overwritten) so nothing is lost.

use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use serde_json::Value;
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

pub struct Store {
    pub dir: PathBuf,
}

/// How prompts were before, the picture behind everything, and the whole of the one next to your name.
pub const KEPT: [&str; 3] = ["history", "backdrop", "portrait"];

enum Read {
    Missing,
    Unreadable,
    Library(Value),
}

fn is_library(v: &Value) -> bool {
    v.get("prompts").is_some_and(Value::is_array)
}

/// Another program (antivirus, backup) may hold the file for a moment, so a failed read is tried again.
fn read_patiently(file: &Path) -> io::Result<Vec<u8>> {
    for _ in 0..5 {
        match fs::read(file) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => thread::sleep(Duration::from_millis(100)),
            done => return done,
        }
    }
    fs::read(file)
}

fn read(file: &Path) -> Read {
    match read_patiently(file) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Read::Missing,
        Err(_) => Read::Unreadable,
        Ok(bytes) => match serde_json::from_slice::<Value>(&bytes) {
            Ok(v) if is_library(&v) => Read::Library(v),
            _ => Read::Unreadable,
        },
    }
}

/// Really on the disk when it returns. Without that, a power cut can leave an empty file under the new name.
fn put(file: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut f = fs::File::create(file)?;
    f.write_all(bytes)?;
    f.sync_all()
}

/// Written completely or not at all.
pub fn replace(file: &Path, bytes: &[u8]) -> io::Result<()> {
    let tmp = file.with_extension("tmp");
    put(&tmp, bytes)?;
    fs::rename(tmp, file)
}

impl Store {
    pub fn new(dir: PathBuf) -> Self {
        Store { dir }
    }

    pub fn file(&self) -> PathBuf {
        self.dir.join("library.json")
    }

    fn backup(&self) -> PathBuf {
        self.dir.join("library.json.bak")
    }

    /// The saved library, or None when there is none yet.
    pub fn load(&self) -> Option<Value> {
        match read(&self.file()) {
            Read::Library(v) => return Some(v),
            Read::Unreadable => self.set_aside(),
            Read::Missing => {}
        }
        match read(&self.backup()) {
            Read::Library(v) => Some(v),
            _ => None,
        }
    }

    fn set_aside(&self) {
        let ms = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis());
        // If this fails the file stays where it is, and the first save copies it to the backup.
        let _ = fs::rename(self.file(), self.dir.join(format!("library.unreadable-{ms}.json")));
    }

    pub fn save(&self, data: &Value) -> Result<(), String> {
        if !is_library(data) {
            return Err("Refusing to save an invalid library".into());
        }
        let json = serde_json::to_vec_pretty(data).map_err(|e| e.to_string())?;
        self.write(&json).map_err(|e| e.to_string())
    }

    /// What's kept next to the library because it's large or rarely needed: one of KEPT.
    pub fn kept(&self, name: &str) -> Option<PathBuf> {
        KEPT.contains(&name).then(|| self.dir.join(format!("{name}.json")))
    }

    /// Null when there's nothing, or when it can't be read.
    pub fn load_kept(&self, name: &str) -> Value {
        self.kept(name).and_then(|f| read_patiently(&f).ok()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null)
    }

    /// Null takes it away.
    pub fn save_kept(&self, name: &str, value: &Value) -> io::Result<()> {
        let file = self.kept(name).ok_or(io::ErrorKind::InvalidInput)?;
        if value.is_null() {
            return fs::remove_file(file).or_else(|e| if e.kind() == io::ErrorKind::NotFound { Ok(()) } else { Err(e) });
        }
        fs::create_dir_all(&self.dir)?;
        replace(&file, &serde_json::to_vec(value)?)
    }

    fn peer(&self, id: &str) -> Option<PathBuf> {
        let fine = (1..=40).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
        fine.then(|| self.dir.join("devices").join(format!("{id}.gz")))
    }

    /// What was the same here and on another device after they last spoke. It's as large as the library, so it's zipped.
    pub fn load_peer(&self, id: &str) -> Value {
        let read = |file| serde_json::from_reader(io::BufReader::new(GzDecoder::new(fs::File::open(file).ok()?))).ok();
        self.peer(id).and_then(read).unwrap_or(Value::Null)
    }

    /// Null takes it away.
    pub fn save_peer(&self, id: &str, value: &Value) -> io::Result<()> {
        let file = self.peer(id).ok_or(io::ErrorKind::InvalidInput)?;
        if value.is_null() {
            return fs::remove_file(file).or_else(|e| if e.kind() == io::ErrorKind::NotFound { Ok(()) } else { Err(e) });
        }
        fs::create_dir_all(self.dir.join("devices"))?;
        let mut zip = GzEncoder::new(Vec::new(), Compression::default());
        serde_json::to_writer(&mut zip, value)?;
        replace(&file, &zip.finish()?)
    }

    /// Everything this app wrote here: the library, versions, backups and what it knows of other devices.
    #[cfg(any(target_os = "android", test))]
    pub fn erase(&self) {
        for name in ["backups", "devices"] {
            let _ = fs::remove_dir_all(self.dir.join(name));
        }
        for file in fs::read_dir(&self.dir).into_iter().flatten().flatten() {
            let name = file.file_name().to_string_lossy().into_owned();
            if ["library.", "history.", "backdrop.", "portrait."].iter().any(|n| name.starts_with(n)) {
                let _ = fs::remove_file(file.path());
            }
        }
    }

    fn write(&self, json: &[u8]) -> io::Result<()> {
        let (file, tmp) = (self.file(), self.dir.join("library.json.tmp"));
        fs::create_dir_all(&self.dir)?;
        put(&tmp, json)?;
        if file.exists() {
            let _ = fs::copy(&file, self.backup()); // best effort
        }
        if fs::rename(&tmp, &file).is_err() {
            // Another program may briefly lock the file; write to it directly instead.
            put(&file, json)?;
            let _ = fs::remove_file(&tmp);
        }
        Ok(())
    }

    /// Versions up to 1.2.0 left browser caches next to the library. They're of no use any more.
    pub fn remove_old_caches(&self) {
        const CACHES: [&str; 8] = [
            "Cache",
            "Code Cache",
            "GPUCache",
            "DawnCache",
            "DawnGraphiteCache",
            "DawnWebGPUCache",
            "blob_storage",
            "Shared Dictionary",
        ];
        for name in CACHES {
            let _ = fs::remove_dir_all(self.dir.join(name));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::atomic::{AtomicU32, Ordering};

    fn store() -> Store {
        static N: AtomicU32 = AtomicU32::new(0);
        let dir = std::env::temp_dir().join(format!("pv-store-{}-{}", std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
        let _ = fs::remove_dir_all(&dir);
        Store::new(dir)
    }

    fn set_aside_files(s: &Store) -> Vec<PathBuf> {
        fs::read_dir(&s.dir)
            .unwrap()
            .map(|e| e.unwrap().path())
            .filter(|p| p.file_name().unwrap().to_string_lossy().starts_with("library.unreadable-"))
            .collect()
    }

    #[test]
    fn nothing_saved_yet() {
        assert!(store().load().is_none());
    }

    #[test]
    fn round_trips_and_keeps_a_backup() {
        let s = store();
        let (a, b) = (json!({"prompts": [{"id": "1", "title": "Café ✨"}]}), json!({"prompts": [{"id": "2"}]}));
        s.save(&a).unwrap();
        s.save(&b).unwrap();
        assert_eq!(s.load().unwrap(), b);
        assert_eq!(serde_json::from_slice::<Value>(&fs::read(s.backup()).unwrap()).unwrap(), a);
        assert!(!s.dir.join("library.json.tmp").exists());
    }

    #[test]
    fn keeps_things_next_to_the_library() {
        let s = store();
        assert_eq!(s.load_kept("history"), Value::Null);
        s.save_kept("history", &Value::Null).unwrap();
        s.save_kept("history", &json!({"a": 1})).unwrap();
        assert_eq!(s.load_kept("history"), json!({"a": 1}));
        s.save_kept("history", &Value::Null).unwrap();
        assert_eq!(s.load_kept("history"), Value::Null);
        assert!(s.save_kept("../library", &json!(1)).is_err());
        assert_eq!(s.load_kept("library"), Value::Null);
    }

    #[test]
    fn refuses_invalid_data() {
        for bad in [json!(null), json!([]), json!({"prompts": "x"})] {
            assert!(store().save(&bad).is_err());
        }
    }

    #[test]
    fn a_corrupt_file_is_set_aside_and_the_backup_used() {
        let s = store();
        s.save(&json!({"prompts": [{"id": "good"}]})).unwrap();
        s.save(&json!({"prompts": [{"id": "newer"}]})).unwrap();
        fs::write(s.file(), "{ this is not json").unwrap();
        assert_eq!(s.load().unwrap(), json!({"prompts": [{"id": "good"}]}));
        let aside = set_aside_files(&s);
        assert_eq!(aside.len(), 1);
        assert_eq!(fs::read_to_string(&aside[0]).unwrap(), "{ this is not json");
    }

    #[test]
    fn the_wrong_shape_counts_as_unreadable() {
        let s = store();
        fs::create_dir_all(&s.dir).unwrap();
        fs::write(s.file(), r#"{"hello":"world"}"#).unwrap();
        assert!(s.load().is_none());
        assert!(!s.file().exists());
        assert_eq!(set_aside_files(&s).len(), 1);
    }

    #[test]
    fn clearing_old_caches_leaves_the_library() {
        let s = store();
        s.save(&json!({"prompts": []})).unwrap();
        fs::create_dir_all(s.dir.join("Code Cache/js")).unwrap();
        s.remove_old_caches();
        assert!(!s.dir.join("Code Cache").exists());
        assert!(s.load().is_some());
    }

    #[test]
    fn erasing_leaves_nothing_of_the_library() {
        let dir = std::env::temp_dir().join(format!("ambren-erase-{}", std::process::id()));
        for name in ["library.json", "library.json.bak", "history.json", "backdrop.json", "other.txt", "backups/a.ambren", "devices/x.json"] {
            let file = dir.join(name);
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(file, "secret").unwrap();
        }
        Store::new(dir.clone()).erase();
        let left: Vec<_> = fs::read_dir(&dir).unwrap().flatten().map(|f| f.file_name()).collect();
        assert_eq!(left, ["other.txt"]);
        fs::remove_dir_all(dir).unwrap();
    }
}
