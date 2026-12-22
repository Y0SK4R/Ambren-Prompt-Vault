//! Reads the text files someone wants to bring into the app.

use serde::Serialize;
use std::{fs, path::Path};

pub const KINDS: [&str; 5] = ["txt", "md", "markdown", "text", "prompt"];
const MOST: usize = 300;
const LARGEST: u64 = 2 * 1024 * 1024;

#[derive(Serialize)]
pub struct Text {
    name: String,
    text: String,
}

/// Notepad has saved files in several ways over the years.
fn decode(bytes: &[u8]) -> String {
    let (encoding, _) = encoding_rs::Encoding::for_bom(bytes).unwrap_or(match std::str::from_utf8(bytes) {
        Ok(_) => (encoding_rs::UTF_8, 0),
        Err(_) => (encoding_rs::WINDOWS_1252, 0),
    });
    encoding.decode(bytes).0.into_owned()
}

/// The texts, and how many files couldn't be used.
pub fn read(files: &[impl AsRef<Path>]) -> (Vec<Text>, usize) {
    let one = |file: &Path| {
        let small = fs::metadata(file).ok()?.len() <= LARGEST;
        let bytes = small.then(|| fs::read(file).ok()).flatten()?;
        let text = decode(&bytes);
        (!text.contains('\0')).then(|| Text { name: file.file_name().unwrap_or_default().to_string_lossy().into_owned(), text })
    };
    let texts: Vec<_> = files.iter().take(MOST).filter_map(|f| one(f.as_ref())).collect();
    let left = files.len() - texts.len();
    (texts, left)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn understands_the_ways_notepad_saves() {
        assert_eq!(decode("één".as_bytes()), "één");
        assert_eq!(decode(b"\xEF\xBB\xBFhi"), "hi");
        assert_eq!(decode(b"\xFF\xFEh\0i\0"), "hi");
        assert_eq!(decode(b"\xE9\xE9n \x93x\x94"), "één “x”");
    }

    #[test]
    fn leaves_out_what_is_not_text() {
        let dir = std::env::temp_dir().join(format!("pv-texts-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("a.txt"), "hello").unwrap();
        fs::write(dir.join("b.txt"), b"PK\0\0").unwrap();
        let (texts, left) = read(&[dir.join("a.txt"), dir.join("b.txt"), dir.join("gone.txt")]);
        fs::remove_dir_all(dir).unwrap();
        assert_eq!((texts.len(), texts[0].name.as_str(), left), (1, "a.txt", 2));
    }
}
