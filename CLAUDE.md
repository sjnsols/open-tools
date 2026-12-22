# Working in this repo

Public, MIT-licensed tools by SJN Solutions. This code is part of the company's image as developers: it must be clean, secure, tested and easy to run. Pushing to `main` publishes: Cloudflare Pages deploys `site/` to https://labs.sjnsols.com. Work on a branch and open a pull request; merge only when every CI check is green.

## What belongs here

Every tool is a small, useful free version of a problem SJN Solutions works on (see https://sjnsols.com): connecting tools so they talk to each other, automating manual work, custom web and mobile apps, moving off old systems, or keeping systems running. Each README ends by pointing to the adapted, paid version (free 30-minute call). No prices anywhere. No grant-application tools.

## Layout

- `site/`: the only published folder. The hub page, plus one folder per browser tool: `site/<tool>/` (index.html, small JS and CSS, README.md).
- `tools/<tool>/`: every other tool, one folder each, in the standard layout of its language, with README.md, `samples/` and tests.
- `tests/`: Playwright tests for everything under `site/`.

## Pick the language that fits the tool (Serge, 2026-12-10)

Choose per tool, and say why in one line in the pull request.

| The tool is…                                                                                                      | Language                                                                                                                 | Why                                                                                  |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Used in a browser, nothing to install (forms, calculators, viewers, small apps)                                   | Modern JavaScript (ES2022, loaded as ES modules) with JSDoc types checked by TypeScript (`tsc --checkJs`), no build step | Opens on any device; typed without a build                                           |
| A program people download and run on their own files (exporters, converters, legacy data readers, bulk file jobs) | Go, standard library first                                                                                               | One small binary for Windows, macOS and Linux; nothing to install                    |
| A data or text script for technical users (CSV clean-up, report generation)                                       | Python 3.12+, standard library only at runtime                                                                           | One installer from python.org on Windows and macOS; most Linux distributions ship it |
| Microsoft 365, Exchange or Windows admin automation                                                               | PowerShell 7.4+ (Microsoft's own Graph or ExchangeOnlineManagement module when the tool needs one)                       | The admin's own tool; PowerShell 7 also runs on macOS and Linux                      |
| Database work (queries, migrations, checks)                                                                       | SQL, tested from Python's built-in `sqlite3` in CI                                                                       | Portable, readable                                                                   |

Don't pick a language for novelty. If two fit, take the one with the simpler setup for the user.

## Minimal setup, every platform

- A user runs every tool on **Windows, macOS and Linux** with at most one download or one install of a mainstream runtime. The README gives the exact steps for each of the three.
- Browser tools: open the page; nothing else.
- Go tools: download the binary for your system from GitHub Releases (built by `.github/workflows/release.yml` for windows/darwin/linux × amd64/arm64, with SHA-256 checksums). No runtime needed.
- Python tools: one file or one folder, standard library only, no `pip install` for users. PowerShell tools: standard modules only, except Microsoft's own Graph or ExchangeOnlineManagement module where Microsoft 365 needs it (one `Install-Module` line in the README); their tests mock those modules so they run on every OS.
- CI finds every folder under `tools/` (`.github/scripts/discover.py`: `go.mod` = Go, `*.ps1` = PowerShell, any `*.py` = Python, SQL tools included through their Python tests) and fails on a folder it can't classify. Every tool's tests, and the browser tests, run on `ubuntu-latest`, `macos-latest` and `windows-latest`. Use the language's path and file APIs, never hard-coded `/` or `\`, and handle CRLF, UTF-8 with or without BOM, and accented names (Québec data).

## Design (Serge, 2026-12-22: use the design skills, be ambitious)

A tool page is a sample of our work. One that only works is not finished.

- Load `anthropic-skills:frontend-design` and `21st_MCP:21st` before building a page, and `dataviz` for any number, bar or chart. Take structure from examples, never another company's look or copy. If a skill won't load, follow this section and say so in the pull request.
- Start from `site/hub.css` and `site/revenue-leak-finder/`: top bar, tinted opening band with a drawing, the tool right after it. Same colours, type (Schibsted Grotesk) and drawing style as sjnsols.com: dashed is what people have today, solid teal is what they get, amber is the main result or button and nothing else.
- Every tool gets its own drawing, used on its page and on the hub. Its text is in both languages.
- Clear to someone who has never heard of the tool (Serge, 2026-12-22): the heading says what they get, not the tool's name. Before asking for anything, the page says when it's useful, the steps, exactly what each input must contain (with a small sample), which formats it takes, and where to find the file. One click shows a finished example, labelled as an example. If people keep the data in Excel, the tool reads Excel.
- Show the answer: one large result, a picture of the comparison, then the table. Large drop areas for files, never the browser's bare file button. Sample data so the result is visible before anyone uploads a file. Design the empty, error and finished states.
- Hairlines and space instead of boxes in boxes. No grey shadows, gradients, all-caps labels or arrows on links.
- After changing any CSS or JS under `site/`, run `npm run stamp`: browsers keep these files for hours, and the version it adds to their address is what makes returning visitors get the new ones. It covers the files a page links to, not the modules those scripts import (`csv.js`, `match.js`): when an imported module changes, rename it or keep it compatible with the previous version.
- Before the pull request, take screenshots at 1280 and 390 px, in English and French, light and dark, look at them, and fix what looks cramped, empty or like a default. Passing tests say nothing about how a page looks.

## Quality gate (must pass before merge)

| Language                | Format and lint                                 | Types / static checks                            | Tests                                                                               | Security               |
| ----------------------- | ----------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------- | ---------------------- |
| JavaScript / HTML / CSS | Prettier, ESLint, html-validate with a11y rules | `tsc --noEmit --checkJs`                         | Playwright at 360 px, phone and 1280 px (EN and FR, no console errors, no overflow) | CodeQL                 |
| Go                      | `gofmt`, `go vet`                               | `staticcheck`                                    | `go test -race` on 3 OSes                                                           | `govulncheck`, CodeQL  |
| Python                  | `ruff format --check`, `ruff check`             | `mypy --strict`                                  | `python -m unittest` on 3 OSes                                                      | CodeQL                 |
| PowerShell              | PSScriptAnalyzer (no warnings)                  | `Set-StrictMode -Version Latest` in every script | Pester on 3 OSes                                                                    | No `Invoke-Expression` |

- Every tool has tests for its main flow and for bad input (empty file, wrong encoding, huge file, hostile values). Every bug fix adds a test that would have caught it.
- Small, readable code: functions do one thing, names say what they hold, comments explain why. No dead code, no commented-out code.

## Dependencies

- Runtime dependencies: none unless the tool can't reasonably exist without one; then justify it in the README.
- Development tools: the latest stable version at the time of the change, pinned exactly: npm packages in `package.json` with `package-lock.json` committed, Go modules in `go.mod`/`go.sum` (a Go tool with no dependencies has no `go.sum`), the Go version in each tool's `go.mod`, and the CI linters (staticcheck, govulncheck, ruff, mypy, Pester, PSScriptAnalyzer) in the `env` block of `.github/workflows/ci.yml`. Dependabot opens weekly updates for npm and GitHub Actions; when a Go or Python tool lands, add its folder to `.github/dependabot.yml` in the same pull request. Merge updates once CI is green.

## Security

- Data never leaves the user's machine: tools make no network calls and use no accounts or external CDNs. The only outside script the site allows is Cloudflare Web Analytics, which Cloudflare injects to count page views without cookies (Serge, 2026-12-10); a tool never loads or calls anything else. Browser pages are bound by the Content-Security-Policy in `site/_headers`.
- Treat every input file as hostile: validate it, cap sizes, never evaluate it, never build HTML from it (use `textContent`), and neutralize spreadsheet formulas in CSV output (`=`, `+`, `-`, `@`).
- No secrets in the repo, ever. Releases carry checksums.

## Content

- Written from scratch for this repo. No code, data or names from any client.
- Each tool folder has a bilingual README.md (English, then French): what it does, what makes it different, how to run it on Windows, macOS and Linux, limits, then the free-call link with UTM tags (`?utm_source=github&utm_medium=readme&utm_campaign=<tool>`; on pages, `utm_source=labs&utm_medium=tool`).
- Plain English and clean standard Québec French. No hype.
- When adding a tool, add it to the table in README.md, to the list in `site/index.html` and to `site/sitemap.xml` (its page URL and date), and add a CHANGELOG entry. `site/robots.txt` points search engines to the sitemap; keep both (Serge, 2026-12-14: the tools must be findable).

## Maintenance

Tools stay current after launch. Once a month, the most-used tools (by GitHub traffic and labs.sjnsols.com visits; if those numbers can't be read, the three tools maintained longest ago) get a maintenance pass, including the pinned CI tool versions above: update dependencies and CI actions to their latest stable versions, re-run the full gate on the current runtimes, fix open issues, and refresh the README if anything changed.
