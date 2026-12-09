# Working in this repo

Public, MIT-licensed tools by SJN Solutions. Pushing to `main` publishes: Cloudflare Pages deploys this repo to https://labs.sjnsols.com. Work on a branch and open a pull request; a maintainer merges.

## What belongs here

Every tool is a small, useful free version of a problem SJN Solutions works on (see https://sjnsols.com): connecting tools so they talk to each other, automating manual work, custom web and mobile apps, moving off old systems, or keeping systems running. Each README ends by pointing to the adapted, paid version (free 30-minute call). No prices anywhere. No grant-application tools.

## Rules

- One folder per tool: `<tool>/index.html` (+ small JS/CSS) for browser tools, or `<tool>/<script>.py` using only the Python standard library. Each folder has a bilingual README.md (English, then French).
- Data never leaves the user's machine: no network calls, no analytics, no accounts, no external CDNs.
- Written from scratch for this repo. No code, data or names from any client.
- Plain English and clean standard Québec French. No hype.
- Before a pull request: open each browser tool in Chromium at 360 and 1280 px wide, in both languages, with no console errors and no horizontal overflow; run each script against the sample files in `<tool>/samples/`.
- When adding a tool, add it to the table in README.md and to the list in index.html.
