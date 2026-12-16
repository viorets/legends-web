---
name: LEGENDS
description: Party planner for the LEGENDS guild; each war board is a set of party roster cards grouped by zone.
colors:
  ink: "#111"
  paper: "#ededed"
  card: "#fff"
  line: "#d9d9d9"
  line-2: "#808080"
  muted: "#565656"
  orange: "#f26a1b"
  orange-ink: "#a8440a"
  orange-tint: "#fff1e6"
  gold: "#c9a227"
  gold-ink: "#9a7300"
  danger: "#a8261c"
  ok: "#1d6b34"
typography:
  wordmark:
    fontFamily: "'Montserrat', sans-serif"
    fontSize: "26px"
    fontWeight: 900
    fontStyle: italic
    lineHeight: 1
    letterSpacing: "0"
  title:
    fontFamily: "'Noto Sans', 'Noto Sans Thai', sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.2
  zone:
    fontFamily: "'Noto Sans', 'Noto Sans Thai', sans-serif"
    fontSize: "21px"
    fontWeight: 700
    lineHeight: 1.2
  party:
    fontFamily: "'Noto Sans', 'Noto Sans Thai', sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.2
  assignment:
    fontFamily: "'Noto Sans', 'Noto Sans Thai', sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "'Noto Sans', 'Noto Sans Thai', 'Segoe UI Symbol', 'Yu Gothic UI', 'Malgun Gothic', 'Microsoft YaHei', sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
  control:
    fontFamily: "'Noto Sans', 'Noto Sans Thai', sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1
  meta:
    fontFamily: "'Noto Sans', 'Noto Sans Thai', sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  none: "0px"
  tag: "4px"
  card: "12px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  dialog: "18px"
  page: "24px"
components:
  top-bar:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.card}"
    height: "64px"
    padding: "0 24px"
  tab-active:
    backgroundColor: "{colors.orange}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    padding: "10px 14px"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.card}"
    rounded: "{rounded.none}"
    padding: "9px 14px"
  button-gold:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "9px 14px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "9px 14px"
  party-card:
    backgroundColor: "{colors.card}"
    rounded: "{rounded.card}"
    minWidth: "228px"
  slot:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    height: "36px"
    padding: "0 12px"
  slot-hover:
    backgroundColor: "{colors.orange-tint}"
  rail:
    backgroundColor: "{colors.card}"
    width: "300px"
    padding: "16px 20px"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "8px 10px"
---

# Design System: LEGENDS

## Overview

**Creative North Star: "The Roster Card"**

Each war board is a stack of zones, and each party is one white roster card: a header tinted with its zone's export colour, the party number on the left and the filled count ("5 / 6") on the right, the WoC assignment on its own line, then six numbered rows. An officer should find a party, read its assignment, see all six positions and spot an opening at a glance. Cards sit on light grey paper under a black top bar.

Orange is the live colour: current tab, focus, hover, drop targets, and what changed since the last post. Gold is the publishing colour: the Review for Discord action, and the preferred-class stars and E/C markers in the picker and Members.

The exported party image is a separate surface with its own pastel look, copied from the guild's existing Discord images. The app's world never enters it.

**Design Read:** a party-planning tool for Thai and English guild officers, desktop first and usable on a phone, as roster cards grouped by zone. Dial: ENERGY 2 / RHYTHM 1 / MOTION 1.
- ENERGY 2: the banner-gradient bar, orange live state and zone-tinted card headers give the guild its voice; the cards stay calm enough to scan 100+ names.
- RHYTHM 1: every board uses the same cards on purpose, laid out per zone the way the posted image is, so officers find Party 12 in the same place every week.
- MOTION 1: hover and pressed states plus one short toast rise; nothing moves on its own, and reduced motion turns that off too.

**Why these choices, one line each:**
- Colour: orange, black, white and gold are the guild's colours from the brief; orange marks live state, gold marks publishing and preference.
- Zone tint on card headers: the same pastel the posted image uses, so the board and the image read as the same map; the zone name stays visible so colour is never the only cue.
- Type: Noto Sans with Noto Sans Thai for everything a player reads, at weights up to 700 (the loaded ones), so Thai never gets synthetic bold; Montserrat Black italic is kept for the LEGENDS wordmark only.
- No forced uppercase or tracking: names, zones and assignments mix Thai, English and symbols, and WoE / WoC keep their mixed case.
- Cards with a 12px radius: one boundary per six-player party, so adjacent parties never blend; controls stay square so they read as controls, not containers.
- Columns per zone: each zone's parties-per-row from the export layout is the maximum, so WoC Zone A shows A1 parties 1 to 3 together and A2 parties 4 to 6 together.
- Icons: the class icons are the game's own emblems; the blue "!" is the guild's own attention mark, shown beside slot 1 like in the image.
- Only exceptions are tagged on the board: almost every placement is a preferred class, so "Alt" marks the few that are not.
- Light theme only: the brief's palette is white with black and orange, and the exported image is white.

**Key Characteristics:**
- Grey paper, white rounded party cards, a top bar in the guild banner's plum-to-ember gradient.
- Zone heading with a 2px ink rule; card headers tinted with the zone colour.
- Noto Sans and Noto Sans Thai throughout, sentence case, weights 400 to 700.
- Orange owns live state; gold owns publishing and preference.
- Flat surfaces; state shown inside the card (tint, inset bar, tags, strike-through), not lift.

## Colors

A neutral grey-and-white page with one hot accent (orange), one publishing accent (gold), and the export's zone pastels on card headers.

### Primary
- **Signal Orange** (orange): focus ring on the top bar, changed-slot inset bar, changed-party header underline, drop-target ring, selected class ring, checkbox accent.
- **Burnt Orange Ink** (orange-ink): the text-safe orange on white and on paper (5.1:1): change count, rail counts, text links, focus ring on light surfaces.
- **Orange Wash** (orange-tint): hover fill for slots, assignments, menu items and picker rows; the picker's current-slot strip.

### Secondary
- **Trophy Gold** (gold): fill of the Review for Discord and Send to Discord buttons; background of the E / C preference markers in Members.
- **Gold Ink** (gold-ink): fill of the preferred-class star in the picker and member editor.

### Zone pastels (from the export)
Sky #C5EFFF, butter #FFF2CC, mint #E1FFD2, salmon #FFCFC9, lilac #F7E9FF. Used on party card headers and the 16px zone swatch only. Graphite text holds at least 5.2:1 on all five; Burnt Orange Ink does not (4.3:1 on salmon), so the partly filled count uses bold ink instead.

### Neutral
- **Album Black** (ink): text, primary button, zone rule, dialog border, toast.
- **Album Paper** (paper): page background behind cards.
- **Card White** (card): party cards, rail, dialogs, inputs.
- **Hairline** (line): header and assignment dividers, job-tile borders, dialog dividers; #ececec between slot rows.
- **Pencil Line** (line-2): card border, idle (empty) card dashes, input and ghost-button borders; 3.4:1 on paper so edges meet non-text contrast.
- **Graphite** (muted): secondary text, slot numbers, counts, Alt tag.
- **Error Red** (danger) and **Done Green** (ok): status text, problem tags (Not listed, Twice, Absent, Deleted), danger buttons, error toast.

### Named Rules
**The Orange Is Live Rule.** Orange marks something happening now: where you are, what has focus, what changed since the last post, where a drag can land. It is never decoration.

**The Gold Is Publishing Rule.** Gold appears on the Discord actions and on preference markers only.

**The Two Worlds Rule.** The export image's pastels may appear in the app on card headers and zone swatches. App orange, black and gold never enter the export.

## Typography

**Wordmark:** Montserrat Black italic with a gold-to-orange fill (#ffd447 to #e0741f) and a 2px dark drop, copied from the guild's Canva LEGENDS banner. LEGENDS only (top bar and sign-in gate); the font loads as a 6-letter subset.
**Everything else:** Noto Sans with Noto Sans Thai, then Segoe UI Symbol, Yu Gothic UI, Malgun Gothic, Microsoft YaHei. Loaded weights: 400, 600, 700.

### Hierarchy
- **Title** (700, 30px; 24px on phones): page title ("WoC · Sun 20 Dec").
- **Zone** (700, 21px): zone names.
- **Party** (700, 16px): "Party 6" in the card header.
- **Assignment** (600, 15px, 1.4, wraps): the WoC assignment line ("กันหินสามแยกหน้าบ้าน").
- **Name** (400, 14px desktop, 15px phone, 1.5): player names in rows.
- **Control** (600, 14px): tabs and buttons; small buttons 13px. Dialog titles 700 20px; rail and admin headings 700 18px.
- **Meta** (400, 13px, tabular figures): slot numbers, counts, hints, table headers (600).

### Named Rules
**The Every Script Rule.** Any text that can hold a member name or an assignment uses the body stack, sentence case, no letter spacing; never shorten its fallbacks.

**The Loaded Weight Rule.** Never ask for a weight that is not loaded (above 700 for Noto), or Thai is faux-bolded.

## Layout

Board pages are one column; the Unassigned panel (300px, sticky) joins as a second column when opened. It opens by default only on screens 1500px and wider, and remembers the officer's choice. Below 1180px it opens as a drawer over the board (width min(340px, 92vw)) with a close button and Escape.

The board bar holds the title, the counts ("95 placed · 5 unassigned · 0 absent · n changes since last post"), Paste absences and Unassigned (n). A one-line legend explains Alt and the keyboard keys. Below 900px a row of zone jump buttons appears.

Each zone: swatch, name, "Party 1 to 6", and an Edit zone menu (Rename zone, Add party, Remove last party, Remove zone when empty) over a 2px ink rule. Parties use `repeat(auto-fill, minmax(max(228px, share of the zone's perRow), 1fr))` with 16px gaps: never more columns than the zone's export perRow, and fewer before any card would drop under 228px (the width the longest real name plus an Alt tag needs). Cards use subgrid so the six rows stay level across a row when one assignment wraps.

Phones (720px and narrower) get one card per row; from 1100px down the top bar stays one 64px row with Download PNG, Review for Discord and the account folded into a Menu button.

Dialogs use 18px side padding with a sticky header and a bottom action row. Members and Admin use 24px page padding; admin panels cap at 980px.

## Elevation & Depth

Flat by default. Cards separate from paper by a Pencil Line border. Only overlays lift: dialogs (0 18px 50px rgba(0,0,0,.28)), the Edit zone menu (0 8px 24px rgba(0,0,0,.16)) and the narrow-screen drawer (-12px 0 40px rgba(0,0,0,.25)).

### Named Rules
**The Inset State Rule.** Slot state goes inside the card: Orange Wash for hover, a 3px inset orange bar for changed, an inset 2px ring for drag-over, tags for problems, strike-through for absent.

## Shapes

Party cards 12px; tags 4px; zone swatch 4px. Buttons, inputs, dialogs, class tiles and thumbnails stay square (0px). Idle cards (0 / 6) use a dashed border and an untinted header.

## Components

### Buttons
Square, 1px border, 600 14px Noto, 9px 14px padding; small 5px 9px at 13px.
- **Primary:** Album Black fill, white text; hover #333.
- **Gold:** Trophy Gold fill, ink text; hover #d9b43a. Review for Discord and Send to Discord only.
- **Ghost:** transparent with Pencil Line border; hover border turns ink.
- **Danger:** transparent, red border and text.
- **Disabled:** 45% opacity. Pressed: 1px drop.
- **Text link:** Burnt Orange Ink, underlined at 3px offset.

### Party card (signature)
- Header: zone-tinted, "Party n" left, "n / 6" right (Graphite when full or empty, bold ink when partly filled).
- WoC only: assignment button on its own line, wrapping; "Add assignment" placeholder in Graphite. WoE has no assignment line because its image has none (stored labels are kept).
- Rows: 36px (44px on touch), slot number 12px column right-aligned, 22px class icon, name with ellipsis, then tags. First empty row reads "+ Add member", later empty rows a quiet "+"; each row stays its own button and drop target.
- Tags: **Alt** (Graphite outline): can play it, not their preferred class for this war. **Not listed** (red): class missing from their Members entry. **Twice**, **Absent**, **Deleted** (red).
- Attention mark: the blue ! beside slot 1, as its own toggle button (never inside the slot button); off is greyscale with an ink strike.
- Keyboard: arrows move between slots (up/down in a card, left/right to the same slot in the next party), Enter opens the picker, Delete or Backspace clears with an Undo toast. Focus stays on the same slot after live updates.

### Unassigned panel (Unassigned / Absent)
Header with count in Burnt Orange Ink and a close button. Rows are a 44px number / name / type / action grid; rows drag onto slots. Clear absent list sits at the bottom; Paste absences lives in the board bar.

### Navigation
64px sticky bar in the banner gradient (#12050a, #3d0b14, #7a1a1c, #a8340f, #b8420f left to right; the right end stops darker than the banner so white text keeps 5.5:1). Wordmark (30px) with the 60px logo (54px and logo only at 1100px and below). Admin → Look switches the bar between Ember gradient and Black (#111) and the wordmark between Gold gradient and Pure white, for everyone (config/look, cached in localStorage so the first paint and the sign-in page match). The logo and tab icons are transparent PNGs with a soft plum shadow baked in and no black anywhere; only the iOS home-screen icon sits on white, since iOS fills transparency with black. Tabs 600 14px white; the current tab is a dark plate with a 3px gold (#ffb547) underline. Right side: Download PNG (white-outlined ghost), Review for Discord (gold with a 1px ink ring, since gold alone is 2.3:1 on the orange end), user name and Sign out in white. At 1100px and below these fold into Menu. The sign-in gate is a 12px-radius panel in the dark half of the same gradient.

### Dialogs and class picker
1px ink border, square, dialog lift, max 88vh, sticky header with a 700 20px title and an SVG close cross. The picker shows the current member strip, a labelled search, then rows: number, name, status, and 34px class tiles with Gold Ink stars on preferred classes; placed members are disabled. On phones the tiles wrap under the name line and long names wrap instead of clipping.

### Review for Discord dialog
Title "Review WoE/WoC for Discord". Above the preview: open slots and eligible members not placed, then either a green "No duplicates, absent players or missing classes" or a red "Check before sending (n)" list, one line per problem in party order. Download PNG, Copy image, Send to Discord. A successful send stores a snapshot of slots, labels and marks, so the change count includes removals.

### Members
Class icons carry small gold E and C markers: preferred for WoE and for WoC.

### Toast
Album Black (red for errors), bottom centre, rises 12px over 0.25s. Can carry one action link (#ffc49e, 12.3:1), such as Undo; toasts with an action stay 8s.

### Export sheet (separate, non-brand surface)
The 2K party image reproduces the guild's existing reference images, not the app. Built on a 2296px canvas and rendered at 2560px wide, white background, no outer border. Title 48px bold centred; each zone is a full-width pastel band with a bold 28px centred name; parties are 355px white boxes with a 3px border in the zone's darker shade, "Party n" (and the WoC sub-label) bold 18px centred, and six rows of "(n)", 34px class icon, name at 19px, with the blue ! beside slot 1. Font is Noto Sans plus Thai, JP, KR, Symbols, Math, Armenian, Arabic and Tibetan fallbacks, subset and embedded at render time. Zone palette (background / border): sky #C5EFFF / #8FE0FF, butter #FFF2CC / #FFE599, mint #E1FFD2 / #B6D7A8, salmon #FFCFC9 / #DD7E6B, lilac #F7E9FF / #E6C0FF. Change it only to match the reference images more closely.

## Do's and Don'ts

### Do:
- **Do** give every party one card, with its number, count and (WoC) assignment always visible.
- **Do** cap columns at the zone's perRow and drop columns before cutting names.
- **Do** tag exceptions (Alt, Not listed, Twice, Absent) rather than marking the common case.
- **Do** keep Noto at loaded weights (400, 600, 700), sentence case, zero letter spacing.

### Don't:
- **Don't** use orange text below 18px; use Burnt Orange Ink, and not on the salmon zone tint.
- **Don't** nest a button inside a slot button.
- **Don't** bring orange, black, gold or app styling into the export sheet.
- **Don't** set member names or assignments in the wordmark face or trim the body font fallbacks.
