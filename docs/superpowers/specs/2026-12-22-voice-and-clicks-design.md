# Prompt Vault 1.6: voice and clicks

**Why.** The app's owner found the click sounds too digital, the change between prompts distracting and Settings too hidden, and wanted voice typing and typing sounds.

## Decisions
- **Clicks** are made like real ones: a puff of noise and a few resonances that fade within milliseconds, instead of tones. Down and up each have their own. Three flavors, because taste in clicks differs: soft, crisp, deep. Four variants of each and small random changes keep them from sounding mechanical.
- **Typing sounds** are a separate switch, off by default. Two mechanical keyboards, tight and full, modelled on measurements of two recordings the owner picked: how much of the sound each band of pitches carries and how fast it fades. The recordings themselves aren't in the app. Earlier versions, made of a few tones, felt too smooth.
- **Changing prompts** no longer moves anything: a 130 ms fade from half to full.
- **Settings** is a button in the dock and no longer in the ⋯ menu.
- **Voice typing** runs whisper.cpp inside the app with the "small" model (190 MB, downloaded on request, exact version and fingerprint in the code). "base" made too many mistakes in Dutch and German. Windows' own dictation sends speech to Microsoft, so it was rejected.
- The recording stays in memory. Silence never reaches the model, since it invents words then. The model leaves memory after 90 seconds.
- Speech is written down after you stop, not while you talk: that is more accurate and works on slower computers.

## Limits
Needs AVX2. At most five minutes at a time. The library file only gains settings (`clickFeel`, `typeSounds`, `keyFeel`, `voiceLanguage`).
