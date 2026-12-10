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

Blank's page grew a typewriter — recreated from a close study of the
Platen — Paper & Ink app (see `DESIGN_NOTES.md` for the full mapping).
A rail crosses the sheet and a capsule rides it, following your words,
hammer striking each letter. Everything about the machine can be tuned
in the **studio**:

- **Paper** — cream, ivory, sky or blush; flat or curved; typewriter or
  serif type; narrow, normal or wide margins; a garden edge, a painted
  margin, an embossed mark or postmark pressed into the sheet.
- **Ink** — Fresh, Seasoned, Worn or Clean, plus a darkness slider.
- **Capsule & rail** — 15 shapes (Classic to Sugar calavera to Peruvian
  weave), 15 colours, iron/brass/copper rails with ball, acorn or
  flower ends, and little charms hanging from the rail on a chain or cord.
- **Lamp** — hold the capsule (or tap the lamp) for lamplight: adjust
  warmth, intensity, spread and reach while you write by night.
- **Corrections** — erase cleanly, or cross letters out like overtyping.
- **Sound** — synthesized typebar strikes, space thump, and a bell with
  a carriage zip on Enter. Three voices: Typebar, Soft, Wooden.

Each sheet allows 3,000 characters, counted at its corner. Settings are
saved on this device and travel with the page they were written on, so
kept pages reread in their original ink.

The history view is the **box**: search every page, pages grouped by
month, named dividers with flower tabs to file pages under, a trash for
discarded pages, and a full **backup** (pages, trash, dividers and
settings in one JSON file) with restore.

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
styles.css      all styling (tokens, sheet, rail, capsule, lamp, studio)
app.js          all behavior (diary, machine, studio, box, export)
sound.js        synthesized sounds: breath, paper, thud, typebar strikes
manifest.json   PWA metadata
sw.js           service worker (offline)
icon.svg        app icon — the word, the rail, the capsule
DESIGN_NOTES.md the Platen study: what was recreated, what was left out
```

No framework. No bundler. No dependencies. Plain HTML, CSS, and JavaScript.

## Data

Everything lives in `localStorage` on the device.

```
blank_entry_YYYY-MM-DD    { html, createdAt, updatedAt, settings, dividerId }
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
- **close** — a thud. "Done for today."
- **key / space / back** — typebar strikes, each slightly pitch-drifted.
- **return** — a bell, then the carriage zips home.

Off by default. Toggle with the speaker in the topbar or the quick bar.

## Export

Two formats, both from the history view:

- **export** — a `.md` file with every entry, dated and formatted.
  Preserves italics, bold, headings, links, lists.
- **pdf** — opens a print-optimized document and triggers your browser's
  Save-as-PDF dialog. Each entry is one page, in A4, US Letter or A5,
  typed on the machine face. Honors your current theme.
- **backup** — one JSON file with every page, the trash, dividers and
  settings. **restore** reads it back.

## Not included

Accounts. Sync. Sharing. Prompts. Streaks. Notifications. Themes beyond
light and dark. AI. Anything that would turn writing into maintenance.

## License

MIT.
