"""
Quarantine and self-repair.

When a page fails its checks (tracker/validate.py), nothing from it is saved.
Instead the raw page and a short report are written to quarantine/. The
GitHub Actions workflow then:

1. uploads quarantine/ as a run artifact (the saved page is the test case),
2. opens (or updates) a GitHub issue labelled "repair" describing the problem,
3. optionally pings a Claude scheduled task (REPAIR_TRIGGER_URL/TOKEN) so the
   repair starts at once instead of at the next scheduled repair check.

The repair session adds the page's listing data as a test fixture (slimmed
with tracker/tests/slim_fixture.py), fixes the reader
until all tests pass (old pages and the new one), commits, and closes the
issue with a note on what broke and how it was fixed.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path


@dataclass
class Problem:
    source: str
    make: str
    model: str
    problems: list[str]
    pages: list  # collect.PageResult


def _safe(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:60]


def quarantine(items: list[Problem], folder: Path) -> Path:
    folder.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M")
    report = {"created": stamp, "items": []}
    lines = [f"# Tracker quarantine {stamp}", ""]
    for item in items:
        entry = {"source": item.source, "car": f"{item.make} {item.model}", "problems": item.problems, "pages": []}
        lines.append(f"## {item.source}: {item.make} {item.model}")
        lines += [f"- {p}" for p in item.problems]
        for i, page in enumerate(item.pages):
            if not page.body:
                continue
            ext = "json" if page.body.lstrip().startswith("{") else "html"
            name = f"{stamp}-{item.source}-{_safe(item.make + ' ' + item.model)}-{i}.{ext}"
            (folder / name).write_text(page.body, encoding="utf-8")
            entry["pages"].append({"url": page.url, "file": name})
            lines.append(f"- saved page: `{name}` from {page.url}")
        lines.append("")
        report["items"].append(entry)
    (folder / "report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    (folder / "report.md").write_text("\n".join(lines), encoding="utf-8")
    return folder
