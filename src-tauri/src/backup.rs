//! Backups: everything the user has in one compressed file a day. The speech model isn't in it,
//! since that can be downloaded again.

use flate2::{read::GzDecoder, write::GzEncoder, Compression};
use serde_json::{json, Value};
use std::{
    fs, io,
    io::{Read, Write},
    path::Path,
};

pub const KIND: &str = "ambren";
const DAYS: usize = 7;
const BEFORE_RESTORING: usize = 3;
const BEFORE: &str = " before restoring";
/// More than this comes out of no real backup.
const MOST: u64 = 1 << 30;

/// The day in "Ambren 2026-12-23.ambren", or in "Ambren 2026-12-23 14.05 before restoring.ambren".
fn day(name: &str) -> Option<&str> {
    let day = name.strip_prefix("Ambren ")?.get(..10)?;
    let shape = day.bytes().enumerate().all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() });
    (shape && name.ends_with(".ambren")).then_some(day)
}

/// A backup's own name, never a way to another folder.
pub fn is_name(name: &str) -> bool {
    day(name).is_some() && !name.contains(['/', '\\', ':'])
}

/// Those that can go: all but the last seven, the first of each month, and the last few from before restoring.
pub fn extra(names: &[String]) -> Vec<&String> {
    let (mut before, mut daily): (Vec<_>, Vec<_>) = names.iter().filter(|n| is_name(n)).partition(|n| n.contains(BEFORE));
    before.sort();
    daily.sort();
    let recent = daily.len().saturating_sub(DAYS);
    let month = |n: &str| day(n).unwrap()[..7].to_string();
    let old = (0..recent).filter(|&i| i > 0 && month(daily[i - 1]) == month(daily[i])).map(|i| daily[i]);
    let restored = before.len().saturating_sub(BEFORE_RESTORING);
    old.chain(before[..restored].iter().copied()).collect()
}

fn names(folder: &Path) -> Vec<String> {
    let files = fs::read_dir(folder).into_iter().flatten().flatten();
    files.filter_map(|f| f.file_name().into_string().ok()).filter(|n| is_name(n)).collect()
}

/// What's there, newest first.
pub fn list(folder: &Path) -> Value {
    let mut all = names(folder);
    all.sort_by(|a, b| b.cmp(a));
    all.iter().map(|n| json!({ "name": n, "size": fs::metadata(folder.join(n)).map_or(0, |m| m.len()) })).collect()
}

fn is_backup(data: &Value) -> bool {
    data["library"]["prompts"].is_array()
}

/// Writes a backup, looks whether it can be read back, and only then clears up older ones.
pub fn make(folder: &Path, name: &str, data: &Value) -> Result<u64, String> {
    if !is_name(name) || !is_backup(data) {
        return Err("That isn’t a backup.".into());
    }
    let write = || -> io::Result<u64> {
        fs::create_dir_all(folder)?;
        let mut zip = GzEncoder::new(Vec::new(), Compression::best());
        serde_json::to_writer(&mut zip, data)?;
        let bytes = zip.finish()?;
        let tmp = folder.join("Ambren.tmp");
        let mut file = fs::File::create(&tmp)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&tmp, folder.join(name))?;
        Ok(bytes.len() as u64)
    };
    let size = write().map_err(|e| e.to_string())?;
    read(&folder.join(name))?;
    for old in extra(&names(folder)) {
        let _ = fs::remove_file(folder.join(old));
    }
    Ok(size)
}

pub fn read(file: &Path) -> Result<Value, String> {
    let mut json = Vec::new();
    let file = fs::File::open(file).map_err(|e| e.to_string())?;
    GzDecoder::new(file).take(MOST).read_to_end(&mut json).map_err(|_| "That file isn’t a backup from Ambren, or it’s damaged.")?;
    match serde_json::from_slice::<Value>(&json) {
        Ok(data) if is_backup(&data) => Ok(data),
        _ => Err("That file isn’t a backup from Ambren, or it’s damaged.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn folder(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("pv-backup-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn everything_comes_back_from_a_small_file() {
        let dir = folder("round").join("not there yet");
        let text = "Write a friendly summary of this. ".repeat(3000);
        let data = json!({ "library": { "prompts": [{ "content": text, "title": "Café ✨" }] }, "history": { "a": 1 } });
        let size = make(&dir, "Ambren 2026-12-23.ambren", &data).unwrap();
        assert!(size < text.len() as u64 / 50, "{size}");
        assert_eq!(read(&dir.join("Ambren 2026-12-23.ambren")).unwrap(), data);
        assert_eq!(list(&dir), json!([{ "name": "Ambren 2026-12-23.ambren", "size": size }]));
        assert!(!dir.join("Ambren.tmp").exists());
        fs::remove_dir_all(dir.parent().unwrap()).unwrap();
    }

    #[test]
    fn only_backups_are_written_and_read() {
        let dir = folder("bad");
        let good = json!({ "library": { "prompts": [] } });
        assert!(make(&dir, "../Ambren 2026-12-23.ambren", &good).is_err());
        assert!(make(&dir, "Ambren 2026-12-23/../x.ambren", &good).is_err());
        assert!(make(&dir, "library.json", &good).is_err());
        assert!(make(&dir, "Ambren 2026-12-23.ambren", &json!({ "library": 1 })).is_err());
        make(&dir, "Ambren 2026-12-23.ambren", &good).unwrap();
        let file = dir.join("Ambren 2026-12-23.ambren");
        let bytes = fs::read(&file).unwrap();
        fs::write(&file, &bytes[..bytes.len() / 2]).unwrap();
        assert!(read(&file).is_err(), "half a file");
        fs::write(&file, "hello").unwrap();
        assert!(read(&file).is_err());
        assert_eq!(list(&dir.join("nowhere")), json!([]));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn a_week_and_one_a_month_stay() {
        let mut all: Vec<String> = Vec::new();
        for (month, days) in [("10", 1..=31), ("11", 5..=30), ("12", 1..=23)] {
            for d in days {
                all.push(format!("Ambren 2026-{month}-{d:02}.ambren"));
                let gone: Vec<_> = extra(&all).into_iter().cloned().collect();
                all.retain(|n| !gone.contains(n));
            }
        }
        let days: Vec<_> = all.iter().map(|n| day(n).unwrap()).collect();
        assert_eq!(days, ["2026-10-01", "2026-11-05", "2026-12-01", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"]);

        let before: Vec<_> = (1..=5).map(|h| format!("Ambren 2026-12-23 0{h}.00 before restoring.ambren")).collect();
        assert_eq!(extra(&before), [&before[0], &before[1]]);
        assert!(extra(&["my own file.ambren".into(), "Ambren.tmp".into()]).is_empty());
    }
}
