# Blank

A quiet place to write.

One page. One text field. No accounts, no sync, no cloud. It saves to your
device and waits for you to come back.

## Why

Every notes app starts simple and grows folders, tags, prompts, streaks,
templates. Blank removes the system so you can just write. It is a diary
with the features taken out.

The archive keeps what you wrote, dated, read-only. You can reread it. You
cannot rewrite it. That is the only rule.

## The machine

Blank's page is a typewriter — but its own machine, not a costume.
The rail is fixed and the paper scrolls beneath it, so the line you are
writing always sits just above the capsule. The capsule glides to the
caret with a spring, the hammer flicks up on every letter that truly
lands, a faint ghost of the glyph settles into the sheet, and a bell
rings once per line as the carriage nears the margin. Three indicator
lamps on the capsule do real work: **green** is the save state (solid
when saved, pulsing while a stroke is unsaved, blinking red if storage
fails), **red** is the margin bell (glowing in the bell zone), and
**warm** means sound is live.

Everything about the machine lives in the **machine** panel — ribbon,
paper, sound, corrections, and nothing else:

- **Ribbon** — five ink hands: Worn (distressed typewriter), Office
  (clean courier), Elegant (Cutive Mono), Letterpress (IM Fell English)
  and Hand (Caveat); Fresh, Seasoned, Worn or Clean ink with a darkness
  slider. Letters land with a ghost imprint, a hammer flick and a
  three-layer strike sound.
- **Capsule finish** — Bone, Ink or Brass. Three finishes; the machine
  is the same.
- **Paper** — Diary Cream, Ruled or Night Draft; narrow, normal or
  wide margins; type size.
- **Dusk** — dims the sheet and quietens every paragraph but the one
  you are writing. Toggle it with the moon button or by pressing and
  holding the capsule.
- **Corrections** — erase cleanly, or cross letters out like
  overtyping on the real machine.
- **Signature** — sign your pages in a script hand; it sits beside the
  date seal on closed pages, in the app and in the downloaded image.
- **Typewriter keys** (phones, opt-in) — an on-screen board that types
  through the same machine, so the phone keyboard never appears.
  The capsule itself is draggable: scrub the caret through a line, or
  flick it left at a line start for a carriage return.

**Done for today** presses a date seal into the foot of the sheet.
Kept pages reread in the setup they were written with, seal and all.

The history view is the **box**: search every page, pages grouped by
month, named dividers with flower tabs, a trash for discarded pages,
and a full **backup** (pages, trash, dividers and settings in one JSON
file) with restore.

### How it differs from Platen and Snailmate

The physics (fixed rail, scrolling paper, mirror metrics) follows
Snailmate's proven engine; the identity is Blank's. There is no
customization shop — no shapes, colours, charms, packs or garden
paper — and no character cap: the corner counts words and characters
without refusing you mid-thought. `DESIGN_NOTES.md` records the full
study and what was deliberately left out.

## Running it

**Locally.** Open `index.html` in a browser. It works from the filesystem.

**As an app.** Serve the folder from any static host:

```
npx serve .
```

Then open the URL and use **Install** in your browser. The icon appears on
your home screen and works offline.

**Free hosting.** Drop the folder on Netlify Drop, Cloudflare Pages,
Vercel, or GitHub Pages. No build step. No configuration. No environment
variables.

## Files

```
index.html      the app
styles.css      all styling (tokens, stage, rail, capsule, machine panel)
app.js          all behavior (diary, machine, studio, box, export)
sound.js        synthesized sounds: breath, paper, thud, layered typebar strikes
manifest.json   PWA metadata
sw.js           service worker (offline)
icon.svg        app icon — the word, the rail, the capsule
DESIGN_NOTES.md the study: Snailmate engine, Blank identity, what was cut
```

No framework. No bundler. No dependencies. Plain HTML, CSS, and JavaScript.

## Data

Everything lives in `localStorage` on the device.

```
blank_entry_YYYY-MM-DD    { html, createdAt, updatedAt, settings, dividerId, closedAt }
blank_trash_*             discarded pages, restorable from the box
blank_settings            the machine's current setup (studio)
blank_dividers            named box dividers
blank_theme               "light" or "dark"
blank_sound               "on" or "off"
blank_sound_voice         "classic", "soft" or "wooden"
```

Nothing leaves the device. Clearing browser data deletes everything. For a
portable copy use **export** (Markdown), **pdf**, or **backup** in the
history view.

## Keyboard

```
⌘/Ctrl + I     italic
⌘/Ctrl + B     bold
Enter          new paragraph
Shift + Enter  line break inside the current paragraph
```

## Sound

All synthesized with the Web Audio API. No audio files.

- **open** — a soft breath. Returning to today.
- **page** — a paper turn. Any view change.
- **close** — a thud. "Done for today presses the seal."
- **key / space / back** — layered typebar strikes (click + body + thunk),
  each slightly pitch-drifted, fired only when a letter truly lands.
- **bell** — the margin bell, once per line near the right edge.
- **carriage** — on Enter: zip, ratchet ticks, then the bell.

Off by default. Toggle with the speaker in the topbar; the warm capsule lamp on the right shows when sound is live.

## Export

Two formats, both from the history view:

- **export** — a `.md` file with every entry, dated and formatted.
  Preserves italics, bold, headings, links, lists.
- **pdf** — opens a print-optimized document and triggers your browser's
  Save-as-PDF dialog. Each entry is one page, in A4, US Letter or A5,
  typed on the machine face. Honors your current theme.
- **backup** — one JSON file with every page, the trash, dividers and
  settings. **restore** reads it back.
- **image** — the page pressed as a PNG in its own ribbon font and ink,
  with ruled lines, grain, the date seal and your signature.

## Not included

Accounts. Sync. Sharing. Prompts. Streaks. Notifications. Themes beyond
light and dark. AI. Anything that would turn writing into maintenance.

## License

MIT.
