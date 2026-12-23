//! Voice typing. Speech becomes text on this computer, with whisper.cpp. The speech model is
//! downloaded once, when the user asks for it, and can be deleted in Settings.

use crate::fetch;
use serde_json::{json, Value};
use std::{
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering},
        Arc, Mutex,
    },
    thread,
    time::Duration,
};
use whisper_rs::{whisper_rs_sys, FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

pub struct Model {
    /// What it's called in the settings.
    id: &'static str,
    file: &'static str,
    url: &'static str,
    size: u64,
    sha256: &'static str,
}

/// Whisper "small" and "base": about a hundred languages, and small enough for an ordinary computer.
/// The addresses name one exact version, and the files have to match their fingerprints.
const MODELS: [Model; 2] = [
    Model {
    id: "accurate",
    file: "ggml-small-q5_1.bin",
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small-q5_1.bin",
    size: 190_085_487,
    sha256: "ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb",
    },
    Model {
        id: "fast",
        file: "ggml-base-q5_1.bin",
        url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base-q5_1.bin",
        size: 59_707_625,
        sha256: "422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898",
    },
];

const RATE: usize = 16_000;
/// The model is let go after this long without speech, since it takes a few hundred MB of memory.
const KEEP_LOADED: Duration = Duration::from_secs(90);

pub struct Voice {
    dir: PathBuf,
    /// Which of the models is used.
    chosen: AtomicUsize,
    context: Mutex<Option<Arc<WhisperContext>>>,
    used: AtomicU64,
    /// Counts what there is to write down, so that a look in between gives way to it.
    asked: AtomicU64,
    downloading: AtomicBool,
    cancel: AtomicBool,
}

/// Can this processor run the speech engine? Nearly every PC since 2015 can.
fn supported() -> bool {
    #[cfg(target_arch = "x86_64")]
    return is_x86_feature_detected!("avx2") && is_x86_feature_detected!("fma") && is_x86_feature_detected!("f16c") && is_x86_feature_detected!("bmi2");
    #[cfg(not(target_arch = "x86_64"))]
    true
}

impl Voice {
    pub fn new(dir: PathBuf) -> Self {
        whisper_rs::install_logging_hooks(); // without a logger this keeps whisper.cpp quiet
        Voice { dir, chosen: AtomicUsize::new(0), context: Mutex::default(), used: AtomicU64::new(0), asked: AtomicU64::new(0), downloading: AtomicBool::new(false), cancel: AtomicBool::new(false) }
    }

    /// Changes to another model, by its id.
    pub fn choose(&self, id: &str) {
        let Some(i) = MODELS.iter().position(|m| m.id == id) else { return };
        if self.chosen.swap(i, Ordering::SeqCst) != i {
            *self.context.lock().unwrap() = None;
        }
    }

    fn model(&self) -> &'static Model {
        &MODELS[self.chosen.load(Ordering::SeqCst)]
    }

    fn file(&self) -> PathBuf {
        self.dir.join(self.model().file)
    }

    fn has(&self, model: &Model) -> bool {
        fs::metadata(self.dir.join(model.file)).is_ok_and(|m| m.len() == model.size)
    }

    fn installed(&self) -> bool {
        self.has(self.model())
    }

    /// `size` is that of the chosen model, `used` what all of them take on the disk.
    pub fn status(&self) -> Value {
        let used: u64 = MODELS.iter().filter(|m| self.has(m)).map(|m| m.size).sum();
        json!({ "supported": supported(), "installed": self.installed(), "downloading": self.downloading.load(Ordering::SeqCst), "size": self.model().size, "used": used })
    }

    /// `progress` gets a number from 0 to 1. Ok(false) when it was cancelled.
    pub async fn download(&self, progress: impl Fn(f64)) -> Result<bool, String> {
        let model = self.model();
        if self.has(model) {
            return Ok(true);
        }
        if self.downloading.swap(true, Ordering::SeqCst) {
            return Err("The download is already running.".into());
        }
        self.cancel.store(false, Ordering::SeqCst);
        let result = fetch::save(model.url, model.size, model.sha256, &self.dir.join(model.file), "speech model", &self.cancel, progress).await;
        self.downloading.store(false, Ordering::SeqCst);
        result
    }

    pub fn cancel_download(&self) {
        self.cancel.store(true, Ordering::SeqCst);
    }

    /// Deletes every model there is.
    pub fn delete(&self) -> Result<(), String> {
        self.cancel_download();
        *self.context.lock().unwrap() = None;
        match fs::remove_dir_all(&self.dir) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        }
    }

    /// Loads the model, or keeps it if it's there. Called when someone starts to speak, so it's ready when they stop.
    pub fn prepare(self: &Arc<Self>) -> Result<Arc<WhisperContext>, String> {
        if !supported() {
            return Err("This computer’s processor is too old for voice typing.".into());
        }
        if !self.installed() {
            return Err("The speech model isn’t downloaded yet.".into());
        }
        stoppable::watch();
        let mut slot = self.context.lock().unwrap();
        let context = match &*slot {
            Some(c) => c.clone(),
            None => {
                let c = WhisperContext::new_with_params(self.file(), WhisperContextParameters::default()).map_err(|e| e.to_string())?;
                slot.insert(Arc::new(c)).clone()
            }
        };
        drop(slot);
        let turn = self.used.fetch_add(1, Ordering::SeqCst) + 1;
        let me = self.clone();
        thread::spawn(move || {
            thread::sleep(KEEP_LOADED);
            if me.used.load(Ordering::SeqCst) == turn {
                *me.context.lock().unwrap() = None;
            }
        });
        Ok(context)
    }

    /// `sound` is 16-bit mono at 16 kHz. `language` is a code such as "en", or "auto".
    /// `live` is a look while someone still speaks: it stops as soon as there's another sound.
    /// Gives the text and the language it's in.
    pub fn transcribe(self: &Arc<Self>, sound: &[u8], language: &str, live: bool) -> Result<(String, String), String> {
        let turn = self.asked.fetch_add(1, Ordering::SeqCst) + 1;
        let samples: Vec<f32> = sound.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32768.0).collect();
        if is_silent(&samples) {
            return Ok(Default::default());
        }
        let context = self.prepare()?;
        write_down(&context, samples, language, live.then_some(&Turn { asked: &self.asked, turn }))
    }
}

/// Whisper makes things up when it hears nothing, so silence never reaches it.
fn is_silent(samples: &[f32]) -> bool {
    let loud = |part: &[f32]| (part.iter().map(|s| s * s).sum::<f32>() / part.len() as f32).sqrt() > 0.004;
    samples.len() < RATE / 4 || samples.chunks(RATE / 20).filter(|p| loud(p)).count() < 3
}

fn threads() -> i32 {
    let n = thread::available_parallelism().map_or(4, |n| n.get());
    (if n > 4 { n / 2 } else { n }).clamp(1, 8) as i32
}

unsafe extern "C" fn stop_here(_: *mut whisper_rs_sys::whisper_context, _: *mut whisper_rs_sys::whisper_state, _: *mut std::ffi::c_void) -> bool {
    false
}

struct Turn<'a> {
    asked: &'a AtomicU64,
    turn: u64,
}

unsafe extern "C" fn no_longer_needed(turn: *mut std::ffi::c_void) -> bool {
    let turn = &*(turn as *const Turn);
    turn.asked.load(Ordering::Relaxed) != turn.turn
}

thread_local! {
    /// What the state that was made last on this thread calculates with.
    static LAST_BACKEND: std::cell::Cell<Option<whisper_rs_sys::ggml_backend_t>> = const { std::cell::Cell::new(None) };
}

/// Whisper only looks whether it should stop once it has listened to everything, which takes seconds.
/// The library under it can stop at any moment, but whisper.cpp doesn't give access to that. So this
/// takes note of what whisper.cpp asks it for. A test below fails if a new version changes this.
mod stoppable {
    use super::{whisper_rs_sys::*, LAST_BACKEND};
    use std::{ffi::c_char, sync::OnceLock};

    type Init = unsafe extern "C" fn(ggml_backend_dev_t, *const c_char) -> ggml_backend_t;
    static ORIGINAL: OnceLock<Init> = OnceLock::new();
    /// Where `init_backend` is in the functions of `ggml_backend_device_i`.
    const INIT: usize = 5;

    unsafe extern "C" fn noted(device: ggml_backend_dev_t, params: *const c_char) -> ggml_backend_t {
        let backend = ORIGINAL.get().map_or(std::ptr::null_mut(), |init| init(device, params));
        LAST_BACKEND.set((!backend.is_null()).then_some(backend));
        backend
    }

    pub fn watch() {
        ORIGINAL.get_or_init(|| unsafe {
            let functions = ggml_backend_dev_by_type(ggml_backend_dev_type_GGML_BACKEND_DEVICE_TYPE_CPU) as *mut Init;
            // Threads that get here at the same time wait, so nobody uses it in between.
            let init = functions.add(INIT).read();
            functions.add(INIT).write(noted);
            init
        });
    }
}

fn write_down(context: &WhisperContext, mut samples: Vec<f32>, language: &str, live: Option<&Turn>) -> Result<(String, String), String> {
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_n_threads(threads());
    params.set_language(Some(language));
    params.set_translate(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_special(false);
    params.set_print_timestamps(false);
    params.set_suppress_nst(true);
    params.set_no_context(true);
    if let Some(turn) = live {
        // Safe: `turn` outlives the run below.
        unsafe {
            params.set_abort_callback(Some(no_longer_needed));
            params.set_abort_callback_user_data(turn as *const Turn as *mut std::ffi::c_void);
        }
    }
    // It normally listens to 30 seconds, however short the sound is. Less is faster, but with under
    // 8 seconds to spare it starts to repeat itself.
    let seconds = samples.len() as f32 / RATE as f32 + 8.0;
    if seconds < 30.0 {
        params.set_audio_ctx((seconds * 50.0) as i32);
    }
    samples.resize(samples.len().max(RATE + RATE / 10), 0.0); // it ignores anything under a second
    let _ = LAST_BACKEND.take();
    let mut state = context.create_state().map_err(|e| e.to_string())?;
    if let (Some(turn), Some(backend)) = (live, LAST_BACKEND.take()) {
        // Safe: the backend belongs to `state`, and `turn` outlives it.
        unsafe { whisper_rs_sys::ggml_backend_cpu_set_abort_callback(backend, Some(no_longer_needed), turn as *const Turn as *mut std::ffi::c_void) };
    }
    if language == "auto" {
        // Ten seconds are enough to recognize the language, and take a third of the time. Whisper only
        // listens to less if an earlier run said so, so this starts a run that stops right away.
        let mut first = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
        first.set_language(Some("en"));
        first.set_audio_ctx(500);
        unsafe { first.set_start_encoder_callback(Some(stop_here)) };
        let _ = state.full(first, &samples);
    }
    state.full(params, &samples).map_err(|e| e.to_string())?;
    let parts: Vec<String> = state
        .as_iter()
        .filter(|s| s.no_speech_probability() < 0.8)
        .filter_map(|s| s.to_str_lossy().ok().map(|t| t.into_owned()))
        .collect();
    let heard = whisper_rs::get_lang_str(state.full_lang_id_from_state()).unwrap_or(language);
    Ok((tidy(&parts.concat()), heard.into()))
}

/// Without notes such as "[BLANK_AUDIO]" or "(music)", and with single spaces.
fn tidy(text: &str) -> String {
    let t = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let aside = |a: char, b: char| t.starts_with(a) && t.ends_with(b) && t.matches(a).count() == 1;
    if aside('[', ']') || aside('(', ')') || aside('*', '*') || !t.chars().any(char::is_alphanumeric) {
        return String::new();
    }
    t.strip_suffix(" ...").map(String::from).unwrap_or(t)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn silence_is_recognized() {
        assert!(is_silent(&[]));
        assert!(is_silent(&vec![0.001; RATE * 3]));
        let mut one_click = vec![0.0; RATE * 2];
        one_click[500..600].fill(0.9);
        assert!(is_silent(&one_click));
        let speech: Vec<f32> = (0..RATE).map(|i| (i as f32 * 0.1).sin() * 0.1).collect();
        assert!(!is_silent(&speech));
    }

    #[test]
    fn sounds_that_are_not_words_are_left_out() {
        assert_eq!(tidy(" [BLANK_AUDIO]"), "");
        assert_eq!(tidy(" (music playing) "), "");
        assert_eq!(tidy(" ... "), "");
        assert_eq!(tidy(" Hello  there,\n world. "), "Hello there, world.");
        assert_eq!(tidy("Done. ..."), "Done.");
        assert_eq!(tidy("(a) one (b)"), "(a) one (b)");
    }

    #[test]
    fn a_missing_model_is_reported() {
        let v = Arc::new(Voice::new(std::env::temp_dir().join("pv-no-voice")));
        assert!(!v.installed());
        assert!(v.transcribe(&[0; 64_000], "auto", false).unwrap().0.is_empty());
        assert!(v.prepare().is_err());
        assert!(v.delete().is_ok());
    }

    #[test]
    fn there_is_a_choice_of_models() {
        let dir = std::env::temp_dir().join(format!("pv-models-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::File::create(dir.join("ggml-base-q5_1.bin")).unwrap().set_len(59_707_625).unwrap();
        let v = Voice::new(dir);
        assert_eq!((v.model().id, v.installed()), ("accurate", false));
        v.choose("fast");
        assert!(v.installed());
        assert_eq!(v.status()["used"], v.status()["size"]);
        v.choose("something else");
        assert_eq!(v.model().id, "fast");
        v.delete().unwrap();
        assert!(!v.installed());
    }

    #[test]
    fn a_look_can_be_stopped() {
        use whisper_rs::whisper_rs_sys::*;
        stoppable::watch();
        stoppable::watch();
        unsafe {
            let device = ggml_backend_dev_by_type(ggml_backend_dev_type_GGML_BACKEND_DEVICE_TYPE_CPU);
            let backend = ggml_backend_dev_init(device, std::ptr::null());
            assert_eq!(LAST_BACKEND.take(), Some(backend));
            assert!(ggml_backend_is_cpu(backend));
            ggml_backend_free(backend);
        }
    }

    /// Needs the model: PV_VOICE_MODEL=<folder> PV_VOICE_SOUND=<16 kHz wav> cargo test --release -- --ignored --nocapture speech
    #[test]
    #[ignore]
    fn speech_becomes_text() {
        let voice = Arc::new(Voice::new(std::env::var("PV_VOICE_MODEL").unwrap().into()));
        for file in std::env::var("PV_VOICE_SOUND").unwrap().split(',') {
            let sound = fs::read(file).unwrap();
            let start = std::time::Instant::now();
            voice.prepare().unwrap();
            let loaded = start.elapsed();
            let (text, language) = voice.transcribe(&sound[44..], &std::env::var("PV_VOICE_LANG").unwrap_or("auto".into()), false).unwrap();
            println!("{file}: loaded in {loaded:?}, done in {:?}: ({language}) {text}", start.elapsed());
        }
    }

    /// How long the last text takes while a look in between still runs. Same variables as above.
    #[test]
    #[ignore]
    fn speech_after_a_look() {
        let sound = fs::read(std::env::var("PV_VOICE_SOUND").unwrap()).unwrap();
        for id in ["accurate", "fast"] {
            let voice = Arc::new(Voice::new(std::env::var("PV_VOICE_MODEL").unwrap().into()));
            voice.choose(id);
            voice.prepare().unwrap();
            for (look, last) in [(None, "auto"), (Some("auto"), "auto"), (Some("en"), "en"), (None, "en")] {
                if let Some(language) = look {
                    let (voice, sound) = (voice.clone(), sound.clone());
                    thread::spawn(move || voice.transcribe(&sound[44..], language, true));
                    thread::sleep(Duration::from_millis(150));
                }
                let start = std::time::Instant::now();
                let (text, _) = voice.transcribe(&sound[44..], last, false).unwrap();
                println!("{id}, look {look:?}, then {last}: {:?}: {text}", start.elapsed());
                thread::sleep(Duration::from_secs(3));
            }
        }
    }
}
