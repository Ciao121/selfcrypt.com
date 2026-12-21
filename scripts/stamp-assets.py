#!/usr/bin/env python3
"""Add a deployment version to local static asset URLs."""

import re
import sys
from pathlib import Path


VERSION_PATTERN = re.compile(r"[0-9]+-[0-9a-f]{7,40}")
ASSET_URL_PATTERN = re.compile(
    r"(?P<url>(?:\.\.?/)+[A-Za-z0-9_./-]+\.(?:css|mjs|js))(?=[\"'])"
)


def stamp_file(path: Path, version: str) -> None:
    source = path.read_text(encoding="utf-8")
    stamped = ASSET_URL_PATTERN.sub(
        lambda match: f"{match.group('url')}?v={version}", source
    )
    path.write_text(stamped, encoding="utf-8")


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: stamp-assets.py <timestamp-commit-id> <site-root>", file=sys.stderr)
        return 2

    version, root_value = sys.argv[1:]
    if VERSION_PATTERN.fullmatch(version) is None:
        print("Invalid asset version.", file=sys.stderr)
        return 2

    root = Path(root_value)
    files = [root / "index.html"]
    for folder in (root / "src", root / "vendor"):
        if folder.is_dir():
            files.extend(sorted(folder.glob("*.js")))
            files.extend(sorted(folder.glob("*.mjs")))

    for path in files:
        if path.is_file():
            stamp_file(path, version)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
