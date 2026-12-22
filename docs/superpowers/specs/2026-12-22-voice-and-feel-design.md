# Prompt Vault 1.7: voice and feel

**Why.** Ten ideas the app's owner picked: more to do with your voice, more say over sounds, and a more personal look.

## Decisions
- **Spoken commands** are found in the text after the speech model is done (`src/shared/speech.js`). A phrase stays as it is after words like "a" or "every" ("on a new line"). "Period", "colon" and the like are ordinary words too, so those need a pause on both sides. The model reports which language it heard, so "Recognize it" works as well.
- **Finding by voice** uses the ordinary search first. If that finds nothing, it takes the title that looks most like what was heard, since the model may spell a title differently.
- **Sound files** are cut into parts of at most 28 seconds at quiet moments, which is what the model takes at once. That gives honest progress and a Stop that works. The result is a new prompt, and it never takes you away from what you're typing. Progress is shown in the New button, so the dock stays usable.
- **The microphone** is remembered by its id and name. When it isn't connected, the one chosen by Windows is used.
- **New keyboards** (creamy, quiet office, typewriter) use the same method as tight and full, but are designed instead of measured from recordings. The typewriter rings at the end of a line.
- **Your own click** is the first half second of a sound file, kept inside the library file, so it moves along with a backup.
- **Quiet hours** silence everything, the opening included. Sounds you try out in Settings still play.
- **Seasonal looks** are on by default, because the owner asked for snow, but they stay faint, run at 24 frames per second, and stop while you type, in the background and after a minute without the mouse. They fall behind the words: the backgrounds sit below the canvas and the text above it. (Blending did the same but made every movement a third more expensive.) They follow Windows' setting for less motion.
- **The dock** makes the icons grow, not the buttons: nothing shifts under your mouse and nothing leaves the glass.
- **Corners** all follow one number in the stylesheet (`--round`).

## Limits
Commands are known in five languages. The library file only gains settings (`voiceCommands`, `microphone`, `ownClick`, `quiet`, `round`, `glass`, `magnify`, `seasonal`).
