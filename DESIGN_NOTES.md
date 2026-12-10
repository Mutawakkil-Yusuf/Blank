# Blank × Platen — design notes

Blank grew a typewriter. This file records what was studied, what was
recreated, and what was deliberately left behind, so the "why" survives
the code.

## The study

Source: **Platen — Paper & Ink** on the App Store (by Jerry Munyoka
Nkongolo / Rafikki Studio, released 17 Sep 2026, v1.3.17 at study time),
its store description and its eight promotional screenshots (iPhone and
iPad). No Platen code, binary, artwork or copy was used — every feature
below was reimplemented in Blank's own vanilla HTML/CSS/JS.

What the screenshots show, precisely:

- **The machine.** A dark horizontal rail spans the sheet edge to edge.
  A pill-shaped **capsule** rides the rail, centred on the current caret.
  A small T-shaped **hammer** rises from the capsule top to the letter
  being written. The capsule carries a red ribbon window and three
  indicator dots. On the app icon the word "platen" is typed above the
  rail, ending right where the hammer points.
- **The sheet.** Textured cream paper with strongly rounded top corners,
  like a sheet fed into the machine. Type is a distressed monospace.
  The current line sits just above the rail.
- **Night.** A lamp beam cones upward from the hammer point, lighting
  the current line and the lines above; everything else falls dark.
  Sliders read *Intensity 150% · Spread 112° · Reach 120%*.
- **Capsule & rail studio.** Shape grid (Classic, Voxel, Volcanic rock,
  Sea glass, Meteor, Saddle leather…), a colour row (cream, orange,
  terracotta, sage, blue, charcoal, mustard, burgundy, plum, teal, pink,
  lime), seasonal and "Crafts of the World" finishes (Halloween,
  Día de Muertos, Japan, Italy, Peru), tabs for Capsule / Rail / Paper,
  and a Day/Night preview toggle.
- **Around the writing.** A character count (`62 / 3 000`), a lamp
  button at the sheet's lower right, a glass quick bar (paper, ribbon,
  lamp, sound), a Box for organising notes with dividers, charms hung
  from the rail, garden-edged paper, and an embossed paper mark.

## Recreated in Blank

| Platen | Blank |
|---|---|
| Textured paper, flat/curved | Sheet texture (generated SVG grain), curved shading toggle |
| Imperfect ink, darkness | Fresh / Seasoned / Worn / Clean presets + darkness slider |
| Capsule follows words | Caret-tracked capsule + hammer strike animation, carriage-return glide on Enter |
| Mechanical sounds | Synthesized typebar strikes (pitch-drifted), space thump, backspace click, bell + carriage zip; three voices (Typebar / Soft / Wooden) |
| Crossed-out or clean corrections | Setting; crossed-out strikes letters instead of deleting |
| Long-press capsule → lamp | Hold the capsule (or lamp buttons); warmth / intensity / spread / reach sliders, beam from the hammer |
| Search, monthly groups, Recently Deleted | History search, month groups, discard → Recently Deleted → restore |
| Export a backup | Full JSON backup (pages, trash, dividers, settings) + restore |
| Box with named dividers / flower tabs | Dividers with flower-dot chips; file today's page while writing; filter the box |
| Glass quick bar | Fixed frosted bar: paper · ribbon · lamp · sound |
| Embossed paper mark | None / embossed wordmark / postmark stamp / flower |
| Charms on the rail, pegboard, chains & cords | Pegboard picker (key, leaf, star, moon, flower, heart), max three, hung from the rail on chain or cord |
| Rail finishes & ends, painted margins, gardens | Iron/brass/copper rails, ball/acorn/flower ends, painted margin stripes, Meadow/Autumn/Night garden edges |
| Capsule shapes & colours incl. packs | 15 shapes and 15 colours, packs included for free |
| Find any setting with search | Studio settings search filters sections |
| Print sheets A4 / Letter / A5 | PDF export page-size choice |
| 3,000-character sheet | Enforced, with the `n / 3 000` count on the sheet |

## Deliberately not copied

- **Purchases.** Platen Studio, packs, tips and commissioned charms are
  paid; Blank is free, so every finish here is simply included. There
  is no commission flow (the maker is you).
- **iCloud sync.** Blank has no account and no server. The equivalent
  is the portable backup file.
- **Assets.** No Platen artwork, screenshots, sounds or text were
  copied. The typewriter look is CSS and synthesized audio, drawn from
  the study's facts, not its files.

## Kept from Blank, unchanged

- One page a day; yesterday is read-only forever.
- Everything in `localStorage` on the device; nothing leaves it.
  Clearing browser data deletes everything (export, or back up first).
- `⌘/Ctrl+B/I`, Enter = new paragraph, markdown + PDF export, PWA.
- No framework, no build step, no dependencies beyond the fonts.

## Rules for this surface (the deliberate exception)

Blank's flat-token look is suspended *only* on the sheet, because the
machine is the product here. Colour still flows through the sheet
tokens (`--sheet`, `--sheet-ink`, `--cap-c1/c2`). Texture is generated
SVG noise, never a photographed asset. Motion stays under 300 ms
except the carriage return (300 ms, the one allowed mechanical
gesture), and `prefers-reduced-motion` stills the hammer, capsule
glide and arrival. The dark theme dims the sheet rather than
recolouring the machine.
