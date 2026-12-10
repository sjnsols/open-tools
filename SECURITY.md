# Security policy

Every tool here works on your own machine: no server, no account, no network calls. Browser tools are bound by a Content-Security-Policy that blocks every outside script and connection except Cloudflare Web Analytics, which counts page views on labs.sjnsols.com without cookies and never sees what you enter; command-line tools only read and write the files you give them.

## Reporting a problem

Please report security issues privately through GitHub's **Report a vulnerability** button on the Security tab of this repository, or by email to info@sjnsols.com. Please don't open a public issue for a security problem. We aim to reply within 5 business days.

## What we check on every change

- Linters, formatters and type checks for each language (see CLAUDE.md)
- Tests on Linux, macOS and Windows, including hostile input
- CodeQL security analysis
- `npm audit` and `govulncheck`; Dependabot keeps dependencies and CI actions up to date
- Go releases ship with SHA-256 checksums (SHA256SUMS.txt)
