//! The app on a USB stick. When there's an "Ambren Data" folder next to the app, everything it
//! keeps goes in there instead of on the computer it runs on.

use crate::store::{Store, KEPT};
use std::{
    fs, io,
    path::{Path, PathBuf},
};

const DATA: &str = "Ambren Data";
const APP: &str = "Ambren.exe";
/// What they were called up to 2.0. A stick from then keeps its folders.
const OLD_DATA: &str = "Prompt Vault Data";
const OLD_APP: &str = "Prompt Vault.exe";

fn data_in(folder: &Path) -> Option<PathBuf> {
    [DATA, OLD_DATA].iter().map(|name| folder.join(name)).find(|d| d.is_dir())
}

/// The data folder next to the app, if it travels.
pub fn dir() -> Option<PathBuf> {
    data_in(std::env::current_exe().ok()?.parent()?)
}

/// Puts a copy of the app and the library in a new folder in `place`. A library that's already
/// there stays, since it may have changed on the way; then this only renews the app. Returns the
/// folder, and whether the library was copied.
pub fn pack(app: &Path, library: &Store, place: &Path) -> io::Result<(PathBuf, bool)> {
    // Someone may choose the folder that's already there, instead of the stick itself.
    let there = [place.to_path_buf(), place.join("Ambren"), place.join("Prompt Vault")].into_iter().find(|f| data_in(f).is_some());
    let to = there.unwrap_or_else(|| place.join("Ambren"));
    let data = Store::new(data_in(&to).unwrap_or_else(|| to.join(DATA)));
    fs::create_dir_all(&data.dir)?;
    fs::copy(app, to.join(APP))?;
    if app != to.join(OLD_APP) {
        let _ = fs::remove_file(to.join(OLD_APP));
    }
    let new = !data.file().exists() && library.file().exists();
    if new {
        fs::copy(library.file(), data.file())?;
        for (from, to) in KEPT.iter().filter_map(|name| library.kept(name).zip(data.kept(name))) {
            if from.exists() {
                fs::copy(from, to)?;
            }
        }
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
        fs::write(home.kept("history").unwrap(), "before").unwrap();
        let app = base.join("app");
        fs::write(&app, "v1").unwrap();
        let (to, new) = pack(&app, &home, &stick).unwrap();
        assert!(new && to == stick.join("Ambren"));
        assert_eq!(fs::read_to_string(to.join(DATA).join("history.json")).unwrap(), "before");

        fs::write(home.file(), "two").unwrap();
        fs::write(&app, "v2").unwrap();
        assert_eq!(pack(&app, &home, &stick).unwrap(), (to.clone(), false));
        assert_eq!(pack(&app, &home, &to).unwrap(), (to.clone(), false), "the folder itself");
        assert_eq!(fs::read_to_string(to.join(DATA).join("library.json")).unwrap(), "one");
        assert_eq!(fs::read_to_string(to.join(APP)).unwrap(), "v2");

        // A stick from when the app was called Prompt Vault.
        let old = base.join("old").join("Prompt Vault");
        fs::create_dir_all(old.join(OLD_DATA)).unwrap();
        fs::write(old.join(OLD_DATA).join("library.json"), "mine").unwrap();
        fs::write(old.join(OLD_APP), "v0").unwrap();
        assert_eq!(pack(&app, &home, &base.join("old")).unwrap(), (old.clone(), false));
        assert_eq!(fs::read_to_string(old.join(OLD_DATA).join("library.json")).unwrap(), "mine");
        assert!(old.join(APP).exists() && !old.join(OLD_APP).exists() && !old.join(DATA).exists());
        fs::remove_dir_all(base).unwrap();
    }
}
