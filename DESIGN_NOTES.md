# Blank, typed — design notes

Blank grew a typewriter, then stepped back from the first version.
This file records the two studies behind the machine, what was kept,
what was cut, and why — so the reasoning survives the code.

## Study 1: Platen — Paper & Ink (the look)

Platen's App Store listing and screenshots (iPhone/iPad/icon) taught us
the vocabulary: a dark rail across the sheet, a pill capsule riding it
to the caret, a T-hammer striking each letter, textured paper,
distressed typewriter ink, a lamp cone at night, and a "Capsule & rail"
studio with shapes, colours, charms, seasonal packs and garden paper.

The first Blank build copied that vocabulary almost whole. It worked,
and it was too close — a customization shop wearing a diary's clothes.

## Study 2: Snailmate (the physics)

Snailmate's engine (`useTypewriterEngine.ts`, `Desk.tsx`, `styles.css`,
`lib/sound.ts`) is where the *motion* lessons came from. Its machine
feels right for structural reasons, not styling:

- **The rail never moves; the paper scrolls.** A fixed rail-wrap sits
  at a set offset in the stage; the textarea scrolls internally
  (210ms ease-out) so the caret line always parks just above the rail.
- **The capsule grammatically glides.** Transform-only movement with a
  spring curve (`.18s cubic-bezier(.3,1.35,.45,1)`), `will-change` —
  no layout properties on the hot path.
- **The hammer flicks up and back** (`rotate(-9deg)`, 100ms, origin at
  its base) like a typebar rebounding — never down into the glyph.
- **Strikes fire from the input delta**, when a character truly lands,
  with a 3-layer sound (click + body + thunk) and a **margin bell**
  that rings once per line near the right edge.
- **Caret metrics come from a hidden mirror** sharing the editor's
  exact font metrics — direct DOM writes, no measurement APIs fighting
  the layout engine.
- Corrections are a plain-text edit (combining stroke), which survives
  mobile browsers that swallow `execCommand`.

One bug worth remembering: the scroll target is unreachable unless the
editor's bottom padding is large enough (Snailmate uses 560px). With
320px the browser clamps `scrollTop` below the target and the rail
appears to "cross" lines. Ours uses 640px against a 620px-max stage.

## Blank's own machine

Physics converges (that's how typewriters work); identity must not.
Platen is a customization toy. Snailmate is a postal ritual (seals,
postmarks, scheduled letters, navy "S" capsule). Blank is a **quiet
diary machine**, and everything visible was re-decided on those terms:

- **Fixed rail, scrolling paper**, capsule springing along it — the
  Snailmate stage, rebuilt in vanilla JS around Blank's contenteditable
  (rich text, markdown export and print all preserved). The mirror is
  a live clone of the editor's HTML, so bold/italic/lists measure the
  same as they render.
- **Ghost imprints** — an improvement over both studies: each landed
  letter leaves a brief ink bloom that settles (scale/rotate/blur →
  crisp, pooled spans, gone in 160ms). The glyph *arrives*; it doesn't
  pop.
- **Three finishes only** — Bone, Ink, Brass. Materials, not a shop.
- **Three papers** — Diary Cream (Blank's original `#faf5ec`), Ruled,
  Night Draft.
- **Dusk instead of a lamp cone** — the sheet dims and every paragraph
  except the caret's falls quiet. Focus behaviour, not a spotlight.
  Toggle with the moon button or by pressing and holding the capsule.
- **Indicator lamps with jobs** (no stagnant decoration):
  - *Green* — save state: solid when saved, pulsing while a stroke is
    unsaved, blinking red when storage fails.
  - *Red* — margin bell: glowing inside the bell zone, flashing as
    the bell rings.
  - *Warm* — sound live pilot.
  A legend in the machine panel names them. The ribbon window also
  deepens with the ink-darkness setting.
- **The closing seal** — "done for today" presses a circular date
  stamp into the foot of the sheet (overshoot scale-in + thud). It
  stays on kept pages. Blank's own ritual, where Snailmate has
  postmarks and Platen has nothing.
- **Five ribbons, honestly measured** — Worn, Office, Elegant,
  Letterpress and Hand. Each carries its own size/leading scale so the
  mirror (and therefore the capsule) stays truthful in every hand;
  the downloaded image is drawn per-glyph with seeded unevenness in
  the page's own ribbon and ink preset.
- **The seal is ink, not a dashed circle** — an SVG ring-and-arc-text
  stamp, displacement-distressed so edges wobble like real ink on
  paper, blue-black with multiply blending. The signature (three
  hands) is pressed beside it on closed pages, in the app and in the
  exported PNG.
- **Native-feel mobile** — fixed app shell with an internal stage
  scroll, bottom-sheet machine panel, custom menus/segmented
  controls (no native `<select>` anywhere), custom range thumbs, no
  tap highlights or blue selection, 16px inputs so nothing zooms,
  hidden scrollbars, and an opt-in on-screen typewriter board that
  types through the same engine with the phone keyboard suppressed.
- **The carriage is grabbable** — drag the capsule to scrub the
  caret through the current line (hammer ticking past each letter);
  flick left at a line start for a carriage return. Hold still for
  Dusk, as before.

- **No character cap.** Platen's 3,000-character sheet is a notes-app
  constraint; a diary counts words and characters and keeps going.
- **The slug guide is the cursor.** The native caret steps aside
  (once the machine is live) in favour of one connected indicator:
  a soft ink column rising from the hammer head through the writing
  line, breathing when idle, steady while typing. The hammer aims
  itself at the exact caret column even when the capsule body clamps
  at the rail ends. Pointer behaviour is part of the machine:
  click/tap jumps snap home instantly, the carriage throw on Enter
  keeps its spring, and hovering (mouse, while focused and idle)
  leans the capsule toward your pointer — it settles back on the
  next keystroke. Caret coordinates are block-segmented, so Enter,
  Home and line-start clicks land on the right line (plain
  concatenated indices cannot tell "end of previous line" from
  "start of the empty next one" — the bug that stranded the capsule
  after Enter in the first build). The rail offset now parks even the
  first line at the hammer (one leading of headroom, rail moved up to
  match) so the carriage engages from the first character, and
  soft-wrap boundaries resolve downstream — the following character's
  line — so Home on a wrapped line lands at its start, not the
  previous line's end.
- **Tactile nostalgia, in small mechanics:** the hammer winds up on
  keydown before the letter lands, the ribbon window inches along
  with every strike, paper-feed ticks sound as lines roll through
  during scroll-to-rail, and crossed-out corrections never strike
  across a paragraph boundary.

### Cut after the first version

Capsule shapes (15) and colours (15), charms/pegboard, garden edges,
painted margins, embossed/postmark/flower sheet marks, lamp beam +
its four sliders, the glass quick bar, settings search, Day/Night
studio preview, and part names borrowed from Platen ("Studio",
"Capsule & rail"). The panel is now just **The machine**: Ribbon,
Capsule finish, Paper, Dusk, Sound, Corrections.

### Deliberately never copied

Platen's code, artwork, screenshots, sounds or copy — and its
commerce (Studio, packs, tips, commissioned charms); iCloud-style
sync (Blank's answer remains the portable backup file). Snailmate's
engine was studied as a *pattern* and rewritten for a different
editor model; no code was lifted.

## Kept from Blank, unchanged

One page a day; yesterday read-only forever; everything in
`localStorage`; markdown + print export (A4/Letter/A5); PWA; no
framework, no build step. Per-page settings snapshots mean kept
pages reread in their original ribbon, paper and finish — legacy
Platen-era snapshots migrate (volcanic/charcoal → Ink, mustard/brass
rails → Brass, sky paper → Diary Cream, lamp → Dusk).

## Rules for this surface (the deliberate exception)

The machine's skeuomorphism is a documented exception to Blank's
flat-token look, confined to the sheet. Colour still flows through
tokens (`--sheet`, `--sheet-ink`); texture is generated SVG grain,
never a photograph. Interface motion stays under 300ms; the capsule
spring (180ms), hammer flick (110ms) and scroll (210ms) are
mechanical, not decorative. `prefers-reduced-motion` stills the
spring, hammer, ghost and scroll animation. The reading view hides
the machine entirely — a kept page is paper, not a stage.
