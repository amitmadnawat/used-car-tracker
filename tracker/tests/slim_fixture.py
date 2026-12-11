"""
Turn a full saved marketplace page into a small test fixture.

Test fixtures keep only the embedded listing data the readers use (the same
JSON the page carries), wrapped in a minimal page, so the repository doesn't
store copies of whole marketplace pages.

    python -m tracker.tests.slim_fixture cars24 full_page.html tracker/tests/fixtures/name.html
    python -m tracker.tests.slim_fixture carwale full_page.html tracker/tests/fixtures/name.html
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from tracker.pagedata import flight_text, iter_objects_with_key, json_after

KEEP_CARWALE = ("stocks", "totalCount", "pageNumber", "nextPageUrl")


def wrap(text: str) -> str:
    """Embed text the way Next.js pages do, so the readers see a normal page."""
    chunk = json.dumps(text)[1:-1]
    return f'<!doctype html><html><body><script>self.__next_f.push([1,"{chunk}"])</script></body></html>\n'


def slim_cars24(html: str) -> str:
    data = flight_text(html)
    cars, seen = [], set()
    for obj in iter_objects_with_key(data, '"appointmentId":"'):
        cid = obj.get("appointmentId")
        if cid and cid not in seen and "listingPrice" in obj:
            seen.add(cid)
            cars.append(obj)
    m = re.search(r'"totalCars":(\d+),"totalPages":(\d+)', data)
    counts = f',"totalCars":{m.group(1)},"totalPages":{m.group(2)}' if m else ""
    return wrap('{"content":' + json.dumps(cars, ensure_ascii=False, separators=(",", ":")) + counts + "}")


def slim_carwale(html: str) -> str:
    found = json_after(flight_text(html), '"usedSearch":')
    search = found[0] if found else {}
    small = {k: search[k] for k in KEEP_CARWALE if k in search}
    return wrap('{"usedSearch":' + json.dumps(small, ensure_ascii=False, separators=(",", ":")) + "}")


if __name__ == "__main__":
    kind, src, dst = sys.argv[1:4]
    html = Path(src).read_text(encoding="utf-8")
    out = slim_cars24(html) if kind == "cars24" else slim_carwale(html)
    Path(dst).write_text(out, encoding="utf-8")
    print(f"{dst}: {len(out):,} bytes (from {len(html):,})")
