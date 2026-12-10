# Contributing

Thanks for helping. Each tool is small, runs on Windows, macOS and Linux with minimal setup, and keeps data on the user's machine. The full rules (layout, which language fits which tool, the quality gate, security) are in [CLAUDE.md](CLAUDE.md); they apply to people and AI agents alike.

## Set up

- Web (hub and browser tools): Node.js 26+ and Python 3. `npm ci`, `npx playwright install chromium`, then `npm run check`.
- Go tools: Go (stable). In the tool's folder: `go vet ./... && go test ./...`.
- Python tools: Python 3.12+. In the tool's folder: `python -m unittest discover`.
- PowerShell tools: PowerShell 7.4+ with Pester and PSScriptAnalyzer.

CI runs the same checks on all three operating systems; a pull request merges only when they're green.
