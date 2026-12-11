"""
Attach prices recorded by hand before the tracker existed to the matching
listings. The notes are personal, so they are not stored in the repository:
they are read from reference/price-notes.json if present locally, or from the
PRICE_NOTES_JSON environment variable (a GitHub Actions secret).

A note is used only for the exact listing it was written about (same site and
same listing id), and only once the tracker has seen that listing live. Notes
never create listings and never stand in for a live price.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

NOTES = Path(__file__).resolve().parent.parent / "reference" / "price-notes.json"


def import_price_notes(store, path: Path | None = None) -> int:
    path = path or NOTES
    if path.exists():
        raw = path.read_text(encoding="utf-8")
    elif os.environ.get("PRICE_NOTES_JSON"):
        raw = os.environ["PRICE_NOTES_JSON"]
    else:
        return 0
    notes = json.loads(raw).get("listings", [])
    wanted = {f"{n['source']}:{n['listing_id']}": n for n in notes}
    history = store.price_history(list(wanted))
    rows = []
    for lid, note in wanted.items():
        points = history.get(lid)
        if not points:  # not seen live yet
            continue
        if any(p.get("origin") == "imported" for p in points):  # already imported
            continue
        first_live = min(p["seen_at"] for p in points)
        for p in note.get("price_history", []):
            if p["date"] < first_live[:10]:
                rows.append({"listing_id": lid, "price": p["price"], "seen_at": f"{p['date']}T12:00:00+05:30", "origin": "imported"})
    store.add_prices(rows)
    return len(rows)
