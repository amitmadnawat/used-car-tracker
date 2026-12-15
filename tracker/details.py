"""
Re-check single listings on their own pages.

Search pages already give price and status for every car, but a car's own page
adds the full photo set, its features and a few facts, and is the quickest way
to confirm "booked" or "sold" when someone presses Refresh on one car.

Used for: brand-new cars and matched cars that were never opened (a few per
run), and on demand from the website's Refresh buttons.
"""

from __future__ import annotations

import logging
from typing import Iterable

from .fetch import Fetcher
from .models import Detail
from .sources import cars24, carwale
from .store import now_iso

log = logging.getLogger(__name__)

PARSERS = {"cars24": cars24.parse_detail, "carwale": carwale.parse_detail}


def read_detail(fetcher: Fetcher, row: dict) -> Detail | None:
    """Fetch and read one listing's page. None when the page could not be read."""
    parse = PARSERS.get(row.get("source", ""))
    if not parse:
        return None
    try:
        resp = fetcher.get(row["url"])
    except Exception as exc:  # network trouble: try again next time
        log.warning("detail %s: %s", row["id"], exc)
        return None
    if resp.status_code in (404, 410):
        return Detail(status="removed")
    if resp.status_code != 200:
        log.warning("detail %s: HTTP %s", row["id"], resp.status_code)
        return None
    try:
        detail = parse(resp.text, row["source_id"])
    except Exception as exc:  # a changed page must not stop the run
        log.warning("detail %s: could not read page (%s)", row["id"], exc)
        return None
    if detail is None:
        # Sites send sold cars' links elsewhere (usually back to search). Only
        # a real redirect counts as "gone"; an unreadable page changes nothing,
        # so a site redesign can never mark every car as sold.
        final = getattr(resp, "url", row["url"]) or row["url"]
        if _path(final) != _path(row["url"]):
            return Detail(status="removed")
        log.warning("detail %s: page not recognised", row["id"])
    return detail


def _path(url: str) -> str:
    return url.split("?", 1)[0].split("://", 1)[-1].split("/", 1)[-1].rstrip("/")


def check_listings(store, fetcher: Fetcher, rows: Iterable[dict]) -> tuple[int, int, int]:
    """
    Read each listing's page and save what changed (price, status, photos,
    features), adding to the price and status history.
    Returns (checked, price changes, status changes).
    """
    checked = price_changes = status_changes = 0
    updates, prices, statuses = [], [], []
    for row in rows:
        d = read_detail(fetcher, row)
        if d is None:
            continue
        when = now_iso()
        checked += 1
        update: dict = {"id": row["id"], "checked_at": when, "status": d.status}
        if d.status != "removed":
            update["last_seen"] = when
            update["missing_runs"] = 0
            if d.images:
                update["images"] = d.images[:40]
            update["details"] = {"features": d.features, "facts": d.facts}
            if d.price and d.price != row.get("price"):
                update["price"] = d.price
                prices.append({"listing_id": row["id"], "price": d.price, "seen_at": when})
                price_changes += 1
        if d.status != row.get("status"):
            statuses.append({"listing_id": row["id"], "status": d.status, "seen_at": when})
            status_changes += 1
        updates.append(update)
    store.upsert_listings(updates)
    store.add_prices(prices)
    store.add_status(statuses)
    return checked, price_changes, status_changes
