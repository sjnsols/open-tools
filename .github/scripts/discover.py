"""List the tools under tools/ by language, for the CI matrix.

A folder is a Go tool if it has go.mod, a Python tool if it has pyproject.toml,
and a PowerShell tool if it has a *.psd1 or *.ps1 file. Prints GitHub Actions
outputs: go, python and powershell (JSON lists of folder paths).
"""

import json
import os
from pathlib import Path


def main() -> None:
    found: dict[str, list[str]] = {"go": [], "python": [], "powershell": []}
    tools = Path("tools")
    for folder in sorted(p for p in tools.iterdir() if p.is_dir()) if tools.is_dir() else []:
        if (folder / "go.mod").is_file():
            found["go"].append(folder.as_posix())
        elif (folder / "pyproject.toml").is_file():
            found["python"].append(folder.as_posix())
        elif any(folder.glob("*.ps1")) or any(folder.glob("*.psd1")):
            found["powershell"].append(folder.as_posix())
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a", encoding="utf-8") as out:
        for language, folders in found.items():
            out.write(f"{language}={json.dumps(folders)}\n")
    print(json.dumps(found, indent=2))


if __name__ == "__main__":
    main()
