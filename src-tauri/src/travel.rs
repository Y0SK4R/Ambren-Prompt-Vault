//! The app on a USB stick. When there's a "Prompt Vault Data" folder next to the app, everything it
//! keeps goes in there instead of on the computer it runs on.

use crate::store::Store;
use std::{
    fs, io,
    path::{Path, PathBuf},
};

const DATA: &str = "Prompt Vault Data";
const APP: &str = "Prompt Vault.exe";

/// The data folder next to the app, if it travels.
pub fn dir() -> Option<PathBuf> {
    Some(std::env::current_exe().ok()?.with_file_name(DATA)).filter(|d| d.is_dir())
}

/// Puts a copy of the app and the library in a new folder in `place`. A library that's already
/// there stays, since it may have changed on the way; then this only renews the app. Returns the
/// folder, and whether the library was copied.
pub fn pack(app: &Path, library: &Store, place: &Path) -> io::Result<(PathBuf, bool)> {
    // Someone may choose the folder that's already there, instead of the stick itself.
    let to = if place.join(DATA).is_dir() { place.to_path_buf() } else { place.join("Prompt Vault") };
    let data = Store::new(to.join(DATA));
    fs::create_dir_all(&data.dir)?;
    fs::copy(app, to.join(APP))?;
    let new = !data.file().exists() && library.file().exists();
    if new {
        fs::copy(library.file(), data.file())?;
    }
    Ok((to, new))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn packs_the_app_and_keeps_a_library_that_is_there() {
        let base = std::env::temp_dir().join(format!("pv-travel-{}", std::process::id()));
        let (home, stick) = (Store::new(base.join("home")), base.join("stick"));
        fs::create_dir_all(&home.dir).unwrap();
        fs::create_dir_all(&stick).unwrap();
        fs::write(home.file(), "one").unwrap();
        let app = base.join("app");
        fs::write(&app, "v1").unwrap();
        let (to, new) = pack(&app, &home, &stick).unwrap();
        assert!(new && to == stick.join("Prompt Vault"));

        fs::write(home.file(), "two").unwrap();
        fs::write(&app, "v2").unwrap();
        assert_eq!(pack(&app, &home, &stick).unwrap(), (to.clone(), false));
        assert_eq!(pack(&app, &home, &to).unwrap(), (to.clone(), false), "the folder itself");
        assert_eq!(fs::read_to_string(to.join(DATA).join("library.json")).unwrap(), "one");
        assert_eq!(fs::read_to_string(to.join(APP)).unwrap(), "v2");
        fs::remove_dir_all(base).unwrap();
    }
}
