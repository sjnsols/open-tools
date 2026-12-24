# Changelog

## 2026-12-24, QuickBooks to Wave converter

- New tool: QuickBooks to Wave converter (De QuickBooks à Wave). Turns three exports of QuickBooks Online into what Wave takes: the customer list in the 11 columns Wave's import asks for, with addresses and phones taken apart; products and services; and the trial balance as an opening journal entry, checked to the cent. Tried with real exports of December 2026 and Wave's import preview.

## 2026-12-23

- Fixed: on screens wider than about 1,150 px, the hub's list of tools sat against the left edge instead of under its heading.
- The hub's heading says what the tools are for.
- A link can open any page in a language (`?lang=fr`), so visitors coming from the French side of sjnsols.com land in French.
- Revenue leak finder: amounts now show the dollar sign, as in the other tools.

## 2026-12-22, Bank CSV converter

- New tool: Bank CSV converter (Convertisseur de fichiers bancaires). Turns the CSV or Excel file of a Canadian bank into the file QuickBooks Online or Wave accepts: one file per account, the right columns, dates and signs, and parts of 1,000 lines for QuickBooks. When the bank gives balances, every amount is checked against them.

## 2026-12-22, E-transfer payment matcher

- New tool: E-transfer payment matcher (Virements Interac et factures). Give it a bank file and a list of unpaid invoices; it reads who sent each Interac e-Transfer and shows the invoices it pays to the cent, one transfer for several invoices included. Sure matches are kept apart from those to check, with the reason for each. Downloads as CSV.
- Reads the bank files of Desjardins, RBC, TD, CIBC, BMO and Scotiabank as they are, including those without column names, and any file with named columns in English or French.
- Fixed in every tool that reads Excel: the figures of QuickBooks Online reports, which are saved as formulas, no longer risk being read as empty or 0.

## 2026-12-22

- New look for labs.sjnsols.com, matching sjnsols.com: same type and colours, a drawing for each tool, light and dark.
- Revenue leak finder: large drop areas for the two files, and the unbilled total shown first with the share of jobs it covers.
- Revenue leak finder, reworked so anyone can use it without help: what it is for, three steps, what each list must contain with a sample of it, where to export it, and an example result in one click.
- It now reads Excel files (.xlsx, several sheets included) and pasted cells as well as CSV, and skips the titles, group headings and totals of report exports such as QuickBooks Online's.
- New checks: jobs billed for less than their amount, a status filter so unfinished jobs are left out, and a warning when the result looks like a wrong column.
- Design rules for new tools in CLAUDE.md.
- Fixed: people who had visited before saw the new pages with the old styles for up to four hours. Pages now ask for the exact version of each stylesheet and script they link to (`npm run stamp`).

## 2026-12-19

- New tool: Revenue leak finder (Travaux non facturés). Compare a jobs export with an invoices export in the browser and list the jobs that were never billed, plus invoices that match no job. Reads English and French exports (semicolons, comma decimals, Windows-1252, UTF-16), downloads the lists as CSV with formulas neutralized. Live at https://labs.sjnsols.com/revenue-leak-finder/
- The security policy test now checks every page under `site/`.

## 2026-12-14

- labs.sjnsols.com has a robots.txt and a sitemap so search engines can find the hub, and its footer links to sjnsols.com.

## 2026-12-10 (later)

- labs.sjnsols.com keeps counting page views: the security policy allows Cloudflare Web Analytics (no cookies) and nothing else from outside.

## 2026-12-10

- Repo standards: one published folder (`site/`), tools in `tools/<tool>/`, a language chosen per tool, setup kept minimal on Windows, macOS and Linux.
- Quality gate in CI: Prettier, ESLint, html-validate, TypeScript checks and Playwright for the web; gofmt, go vet, staticcheck, govulncheck and tests for Go; ruff, mypy and unittest for Python; PSScriptAnalyzer and Pester for PowerShell. Tests run on Linux, macOS and Windows.
- Go release workflow (6 platform builds with checksums), CodeQL, Dependabot.
- Hub page: no inline code, Content-Security-Policy and security headers, booking link tagged.

## 2026-12-09

- Hub page and FieldCheck listing.
