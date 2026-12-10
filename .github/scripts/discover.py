"""List the tools under tools/ by language, for the CI matrix.

A folder is a Go tool if it has go.mod, a PowerShell tool if it has a *.ps1 or
*.psd1 file, and a Python tool if it has any *.py file (single-file tools
included). SQL tools are tested from Python with the standard sqlite3 module,
so a folder with *.sql files and Python tests is a Python tool too. A folder
that matches none of these fails the run, so no tool can skip CI unnoticed.

Prints GitHub Actions outputs: go, python, powershell (JSON lists of folder
paths) and codeql (JSON list of CodeQL languages to analyze).
"""

import json
import os
import sys
from pathlib import Path


def classify(folder: Path) -> str | None:
    if (folder / "go.mod").is_file():
        return "go"
    if any(folder.glob("*.ps1")) or any(folder.glob("*.psd1")):
        return "powershell"
    if any(folder.rglob("*.py")):
        return "python"
    return None


def main() -> int:
    found: dict[str, list[str]] = {"go": [], "python": [], "powershell": []}
    tools = Path("tools")
    unknown: list[str] = []
    folders = sorted(p for p in tools.iterdir() if p.is_dir()) if tools.is_dir() else []
    for folder in folders:
        language = classify(folder)
        if language is None:
            unknown.append(folder.as_posix())
        else:
            found[language].append(folder.as_posix())
    codeql = ["javascript-typescript", "actions"]
    codeql += [name for name in ("go", "python") if found[name]]
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a", encoding="utf-8") as out:
        for language, paths in found.items():
            out.write(f"{language}={json.dumps(paths)}\n")
        out.write(f"codeql={json.dumps(codeql)}\n")
    print(json.dumps({**found, "codeql": codeql}, indent=2))
    if unknown:
        print(f"No test setup recognized in: {', '.join(unknown)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
