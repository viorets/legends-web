---
version: 2
slug: "public-index-html"
primary_target: "public/index.html"
related_targets: []
---

# Surface: LEGENDS app (public/index.html)

Mode: Operate. Audience: LEGENDS guild officers, desktop first and checking on phones, building WoE/WoC parties and posting to Discord. Task: place every active member into a party with a valid class, see who is unassigned, review and send the 2K image. Constraints: English UI; names and assignments in Thai, CJK, enclosed letters and symbols; Firebase Spark; the exported party image must reproduce the reference images C:\Download\WoE_2026-12-16_16.29.png and WoC_2026-12-16_16.29.png exactly (pastel zones, box layout, numbering, icons, blue !), minus the outer border; the app world never enters it.

## Direction contract

THESIS: Each war board is a stack of zones of party roster cards, judged by two tasks: find WoC Party 6 and its open slot; read Party 20's full Thai assignment without opening anything. Refuses the generic dark esports dashboard and the SaaS kanban. (Replaced "The Sticker Album" on 16 Dec 2026 after the GPT design brief.)

OWN-WORLD: Light grey #ededed paper, top bar in the guild banner's plum-to-ember gradient with a gold-to-orange italic LEGENDS wordmark, one white 12px-radius card per party with a header tinted in the zone's export pastel, square controls. Noto Sans + Noto Sans Thai at 400 to 700, sentence case, no tracking; Montserrat Black italic for the LEGENDS wordmark only. Orange owns live state; gold owns the Discord actions and preference markers.

STORY: The officer opens WoC, sees last war's parties, opens Unassigned, drags or picks members into open slots (the picker shows classes with gold stars and inheritance skills), checks the Alt / Not listed / Twice / Absent tags, opens Review for Discord, fixes what it lists, sends, and the change count clears.

FIRST VIEWPORT: 64px banner-gradient bar (Admin can switch it to black) (logo, WoE/WoC/Members/Admin, Download PNG, gold Review for Discord, account). Board bar: "WoC · Sun 20 Dec", placed / unassigned / absent / changes, Paste absences, Unassigned (n). Zones with a 2px ink rule and Edit zone menu; party cards in the zone's own parties-per-row (WoC A: 3 + 3).

FORM: The Roster Card.

SIGNATURE: Card header in the zone's export pastel with "n / 6"; only exceptions are tagged; the blue ! sits beside slot 1 as in the posted image.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
