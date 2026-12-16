# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Static HTML/CSS/JS, no build step, Firebase JS SDK 11 ES modules from gstatic (same pattern as the user's bpf-v222 project). Firebase Hosting + Firestore + Google Auth on the Spark plan (no Cloud Storage, no Cloud Functions). GitHub repo with GitHub Actions for deploy and, in Phase 2, the Discord import cron.

## Users

Officers of the LEGENDS guild (a Ragnarok Origin guild with Thai players numbered 1-100, English players 101+, and mercenaries `M{n}`). They build WoE (Thursday) and WoC (Sunday) parties after the LEAVE BOT absent list lands at 17:00 GMT+7, then post the party image to Discord. Mostly on desktop; phone is for checking. Access is by allowlisted Google account with a username; everyone allowed can edit parties and add or drop members; admins manage access.

## Product Purpose

Replace the party-planning Google Sheet. Members, their available and preferred classes, the WoE/WoC boards, the 2K party image and the Discord post live in one place. Success: a party board built and posted to Discord in minutes, with nobody missing and nobody placed in a class they cannot play.

## Positioning

Built around this guild's real ritual: class choice happens on the board itself (only the member's available classes, preferred ones starred), the "not in a party" check is live, and the export matches the image the guild already reads in Discord.

## Operating Context

- Source data: Google Sheet "[ROM] LEGENDS Party" and "LEGENDS Class Update Form (Responses)" (UID is the join key).
- WoE board: 3 zones (A, B, C), parties of 6. WoC board: 5 zones (A, B, C, FREE, D), parties of 6 with a sub-label (A1, Free+A1, MVP-...). Slot 1 carries a blue attention mark.
- Discord channels: LEAVE BOT absent list (Thu and Sun 17:00 GMT+7), attendance-report, screenshot-report, consumable-report. Party images go to a channel through a webhook.
- 25 classes (Jörmungandr, Liu Mao Xing, Saint, Himmelmez, ...), each with a coloured round icon.

## Capabilities and Constraints

- Member names contain Thai, Chinese, Japanese, Korean, enclosed letters and symbols; every font stack must render them.
- Exported image: 2K (2560 px wide), no outer border, posted to Discord; sending must not silently fail.
- Mercenaries cannot join WoC.
- Pictures (equipment, runes, frostcore per class) are stored inside Firestore because the Spark plan has no Storage.
- Phase 2 (undecided details): Discord report import and analysis; message formats not yet seen.

## Brand Commitments

- Name: LEGENDS.
- Logo: `C:\Download\LEGENDS GUILD 6-6.png` (orange-to-maroon ring with a silver "L" blade).
- Colours required by the user: orange, black, white, gold.
- Interface language: English only.

## Evidence on Hand

- Reference exports: `C:\Download\WoE_2026-12-16_16.29.png`, `C:\Download\WoC_2026-12-16_16.29.png`.
- Real member and class data in the two Google Sheets. No testimonials or metrics exist; do not invent any.

## Product Principles

1. The board is the workspace: every decision about a war happens on it, with no detour to another page.
2. Never lose a post: if Discord refuses the image, the officer still has it in hand.
3. Show only valid choices: a member's available classes, nobody twice, no mercenary in WoC.
4. Data stays the guild's: numbering and names exactly as the guild uses them.

## Accessibility & Inclusion

Keyboard use for slot, member and class picking; visible focus; text contrast on orange and gold surfaces at WCAG AA.
