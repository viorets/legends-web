# LEGENDS

Party planner for the LEGENDS guild: members and their classes, WoE/WoC boards, a 2K party image posted to Discord.
Static site (no build step) on Firebase Hosting + Firestore + Google sign-in, Spark plan.

## Run locally

Needs Node 20+ and Java 21 (for the emulators).

```
npm install
npm run dev            # emulators: http://127.0.0.1:5000
npm run test:rules     # Firestore rules tests
```

Locally the app talks to the emulators with the `demo-legends` project, so nothing touches real data.

## Data

- `members/{no}`: `1`–`100` Thai, `101`+ English, `M1`… mercenaries (never on WoC). `inherit` lists inheritance skills as `"White Barrier II"` (or no tier when unknown); `inheritNote` keeps form text that matched no skill.
- `boards/woe`, `boards/woc`: zones, labels, `slots` (`"<party>_<slot>": {no, job}`, one field per slot so two officers never overwrite each other), `absent`, `lastPost`.
- `pictures/{no}_{class}_{kind}`: 240 px WebP thumbnail (about 10 KB), the only thing the member dialog loads.
  `pictureFull/{same id}`: the full WebP under 700 KB, fetched only when a picture is opened. (Spark has no Cloud Storage.)
- `users/{email}`: `{username, role}`. `minimint4321@gmail.com` is always admin (see `firestore.rules`).
- `config/discord`: webhook URL.
- `lineups/{war}_{date}`: `{jobs: {no: class}}`, who played which class, written by Confirm Party.
- `stats/{war}_{date}`: a war's result from the game's CSV (Statistics page): `cols: [{key, label}]` as the file's header lists
  them (WoE and WoC files differ), `rows: [{rank, name, no, job, v: {key: number or null}}]`, `warDay`.
  The file must be named `woe_YYYY-MM-DD.csv` or `woc_YYYY-MM-DD.csv`; player name is the key. Each name is matched to a member,
  and the class is looked up by member number for the war day on or before the file's date (a WoC file dated Monday uses
  Sunday's party): the lineup saved by Confirm Party, else the board while it still holds that war (confirmed, or posted to
  Discord, after the previous war day; or the coming war), else the member's preferred class (marked "guess" to check before
  saving). Officers upload or replace; only admins delete.
  The pages show only some columns (`SHOWN_COLS` in `js/logic.js`: WoE Kill, Death, Resurrect, Expel; WoC Kill, Death,
  Resurrect, Emperium Dmg; the Dashboard's All the WoE four); every column of the file is still saved.
  Statistics → Dashboard (`#/stats/all`) adds them all up, one row per player across wars (joined by member number), with
  a Period of All time, one month or one war (listed for the chosen All / WoE / WoC), summary tiles, top-5 cards, Totals or Per war, and each player's war-by-war history.
- `config/classes`: `{list: [{name, icon?}]}`, edited in Admin → Classes. Without it the 25 built-in classes in `js/data.js` apply;
  `icon` is a 64 px data URL for classes added in Admin, built-ins use `public/icons/`.

Seed from the Google Sheets: download "[ROM] LEGENDS Party" and "LEGENDS Class Update Form (Responses)" as .xlsx, then
`python -I tools/sheet_to_seed.py party.xlsx form.xlsx` and upload `tools/out/seed.json` in Admin → Data.
The logo and tab icons are built from the guild logo on white: `python tools/make_icons.py "LEGENDS GUILD 6-6 (1).png"` (needs Pillow, numpy, scipy) rewrites `public/logo.png`, `icon-16/32/180.png` and `favicon.ico`.

Inheritance skills and their icons come from romhb.de/inheritance: `python tools/fetch_skills.py` rewrites `public/js/skills.js` and `public/icons/skills/`. Rerun it when the game adds skills.

## Party image

`public/js/export.js` + `public/css/export.css` redraw the reference sheets (`WoE_/WoC_2026-12-16_16.29.png`) at 2560 px wide.
Fonts are Google's Noto families, fetched as a subset of only the characters on the sheet. If Discord refuses the post,
the PNG is downloaded and copied so it can be posted by hand.

## Bot access (latest party image)

An admin creates a bot key in Admin → Bot access. From then on, every time an officer downloads, copies or posts a party
image, the app also saves that PNG to `botExports/{key}_{woe|woc}` (metadata: `parts`, `fileName`, `bytes`, `at`) plus
`botExports/{key}_{war}_{0..parts-1}` (`data`: base64 slices, under Firestore's 1 MiB doc limit). Anyone with the key can
`get` those docs with the public web API key and no login; nobody can list them, and nothing else in the database is readable.
Replacing the key deletes the old copies. Reference client: `python tools/fetch_party.py <key> woe out.png`.
Poll `{key}_woe` (one read) and fetch the parts only when `at` changes: the Spark plan allows 50,000 reads a day.

## Absences

Every change to a board's absent list is also saved to `absences/{war}_{date of the coming war}`. The Absences page shows a
month per war (red when absent more than once) and downloads it as a PNG. `tools/absence-report` is a Google Apps Script
(runs as the Firebase owner, pushed with `npx @google/clasp push`) that:

- mails the month's report on its last day at 22:00 Bangkok;
- Thursday and Sunday around 17:05-17:35 (retry around 18:00) reads new LEAVE BOT summaries from Discord through `tools/leave-proxy` (a Cloudflare Worker, because Discord blocks Apps Script with error 40333) and adds those members to the day's absence record, and to
  the board when the summary is from today. Needs Script properties `LEAVE_PROXY_URL` and `LEAVE_PROXY_KEY` (run `newProxyKey()`); the Worker holds `DISCORD_BOT_TOKEN`, `LEAVE_CHANNEL_ID` and the same key as `PROXY_KEY`.

- every Monday around 04:00 Bangkok backs up the whole database to Google Drive (below).

Run `install()` once in the script editor after changing triggers.

## Screenshot reader

Statistics → **Upload screenshots** reads the in-game battle report pictures (about 10, scrolled top to bottom) instead of a
CSV. Each picture goes to Gemini (`gemini-flash-lite-latest`, free tier, about 3 seconds a picture) through
`tools/stats-reader`, a Cloudflare Worker that holds the API key and serves only signed-in officers: it asks Firestore for
the caller's own `users/{email}` with their Firebase ID token, which `firestore.rules` allow only to people on the access list.
Gemini also gets the Members list (number, in-game and normalised name) and answers each player's member number. The app
takes that number only when the names agree once decoration and look-alike letters are removed (`sameName` in
`js/logic.js`); otherwise the officer sees Gemini's pick as a suggestion. Overlapping pictures and the pinned own row become
one row per player (`mergeShots`), ranked by Kill; the class comes from that war's party as for a CSV. Every cell can be
fixed on the check-before-saving page; cells Gemini could not read are outlined in red. Free-tier requests may be used by
Google to improve its products; only in-game names, member numbers and the pictures are sent.

Setup, once (needs a Cloudflare account and a key from https://aistudio.google.com/apikey):

```
cd tools/stats-reader
npx wrangler deploy
npx wrangler secret put GEMINI_API_KEY
```

then paste the Worker's address in Admin → Screenshot reader. Clearing it there hides the button.

## Backup

`weeklyBackup()` in `tools/absence-report` (run `backupNow()` to test) saves a dated folder in the guild's Drive backup
folder (`BACKUP_FOLDER_ID` in Code.js; the account running the script must be able to edit it):
`data.json` holds every collection, read from Firestore so new collections are included, each document in Firestore's own
REST JSON (types kept); the full-size pictures go in `pictures-1.json`, `pictures-2.json`… of about 20 MB each. The 12 newest
weekly folders are kept, older ones go to the Drive trash. `botExports` and `confirmed` are left out: they are copies of
party images the app makes again, and confirmed images are already in Drive. The folder holds the members' and officers'
details and the bot key, so share it with nobody. Admin → Data → Download backup is a quick hand copy of members, boards,
classes and users only.


## Deploy

GitHub Actions (`.github/workflows/deploy.yml`): rules tests on every push; `main` → live.
Repository variable `FIREBASE_PROJECT` (`legends-guild-party`) turns deploys on. There is no key: GitHub signs in to Google keylessly (Workload Identity Federation, pool `github`, only `viorets/legends-web` accepted) as `github-deploy@legends-guild-party.iam.gserviceaccount.com`, which may publish hosting and rules but cannot read or write data.
By hand: `npx firebase deploy --only hosting,firestore:rules --project live` (`.firebaserc` alias).

Test site: https://legends-guild-party-test.web.app, a separate Firebase project (`legends-guild-party-test`, Spark) with
its own database, so nothing done there touches live data. Deploy with
`npx firebase deploy --only hosting,firestore:rules --project test`. Confirm Party there sends nothing to Drive, and the
leave import does not write there. Data is a copy of live taken at setup. Delete the whole project in the Firebase console
(Project settings → Delete project) when it is no longer needed.

Firebase project `legends-guild-party` (Spark), Firestore in `asia-southeast1`. Members is the master list: board names
not found in Members are skipped by the seed.
