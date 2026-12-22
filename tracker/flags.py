"""
Matching and scoring: does a listing interest a watch, and how good a deal is it?

These rules mirror web/src/lib/flags.ts, which the website uses in preview
mode. Keep the two in step when changing either.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date

from . import cities


def rupees(n: int) -> str:
    """1234567 -> '₹12,34,567' (Indian digit grouping)."""
    s = str(abs(int(n)))
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        groups = []
        while len(head) > 2:
            groups.insert(0, head[-2:])
            head = head[:-2]
        if head:
            groups.insert(0, head)
        s = ",".join(groups) + "," + tail
    return ("-" if n < 0 else "") + "₹" + s


def lakh(n: int) -> str:
    """1077000 -> '₹10.77 L'."""
    return f"₹{n / 100_000:.2f}".rstrip("0").rstrip(".") + " L"


@dataclass
class Flag:
    watch_id: str
    listing_id: str
    kind: str  # 'in_range' or 'close'
    reasons: list[str] = field(default_factory=list)
    score: int = 50


def matches_filters(w: dict, item: dict) -> bool:
    """Does the listing (a DB row) satisfy the watch's filters, ignoring price?"""
    if (item.get("make") or "").lower() != w["make"].lower():
        return False
    if (item.get("model") or "").lower() != w["model"].lower():
        return False
    city = (item.get("city") or "").lower()
    if city and city not in {c.lower() for c in cities.watch_cities(w)}:
        return False
    year = item.get("year")
    if year is not None and not w["year_from"] <= year <= w["year_to"]:
        return False
    variant = (item.get("variant") or "").lower()
    if w.get("variants") and not any(v.lower() in variant for v in w["variants"]):
        return False
    if w.get("fuels") and item.get("fuel") not in w["fuels"]:
        return False
    if w.get("transmissions") and item.get("transmission") not in w["transmissions"]:
        return False
    if w.get("km_max") is not None and item.get("km") is not None and item["km"] > w["km_max"]:
        return False
    if w.get("owners_max") is not None and item.get("owners") is not None and item["owners"] > w["owners_max"]:
        return False
    if w.get("seller_types") and item.get("seller_type") and item["seller_type"] not in w["seller_types"]:
        return False
    if item.get("status") in ("sold", "removed"):
        return False
    return True


def close_limit(w: dict) -> int:
    """The highest price that still counts as 'close' for this watch."""
    return round(w["alert_price"] * (1 + float(w["close_band_pct"]) / 100))


def score_listing(w: dict, item: dict) -> tuple[int, list[str]]:
    """Score from 0 to 100 (higher = better deal), plus notes explaining it."""
    score = 50.0
    notes: list[str] = []
    price = item.get("price")
    if price:
        score += max(-15, min(25, (w["alert_price"] - price) / w["alert_price"] * 100))
    market = item.get("market_price")
    if market and price:
        diff = (market - price) / market
        if diff > 0.03:
            score += 8
            notes.append(f"{rupees(market - price)} below the site's market price")
        elif diff < -0.05:
            score -= 8
            notes.append(f"{rupees(price - market)} above the site's market price")
    year, km = item.get("year"), item.get("km")
    if year and km is not None:
        age = max(1, date.today().year - year)
        per_year = km / age
        if per_year > 15000:
            score -= 8
            notes.append("High kilometres for its age")
        elif per_year < 8000:
            score += 5
    owners = item.get("owners")
    if owners == 1:
        score += 5
    elif owners is not None and owners >= 2:
        score -= 5 * (owners - 1)
        notes.append("2nd owner" if owners == 2 else f"{owners}th owner")
    if item.get("seller_type") == "platform":
        score += 3
    if item.get("status") == "reserved":
        score -= 10
    return max(0, min(100, round(score))), notes


def flag_for(w: dict, item: dict, previous_price: int | None, is_new: bool) -> Flag | None:
    """Build the flag for one listing against one watch, or None if it doesn't qualify."""
    price = item.get("price")
    if not matches_filters(w, item) or price is None or price > close_limit(w):
        return None
    kind = "in_range" if price <= w["alert_price"] else "close"
    reasons: list[str] = []
    if is_new:
        reasons.append("New listing")
    if previous_price and previous_price > price:
        reasons.append(f"Price dropped {rupees(previous_price - price)}")
    if kind == "in_range":
        reasons.append(f"{rupees(w['alert_price'] - price)} under your alert price")
    else:
        reasons.append(f"{rupees(price - w['alert_price'])} above your alert price")
    if item.get("status") == "reserved":
        reasons.append("Reserved by another buyer right now")
    score, notes = score_listing(w, item)
    return Flag(watch_id=w["id"], listing_id=item["id"], kind=kind, reasons=reasons + notes, score=score)


def needs_alert(flag: Flag, item: dict, last_alert_price: int | None, notified: bool) -> bool:
    """
    Should this flag produce an alert now?

    Alert once when a car first qualifies, and again only if its price falls
    further. Reserved cars are not alerted (they can't be bought right now).
    """
    if item.get("status") == "reserved":
        return False
    if not notified or last_alert_price is None:
        return True
    return item["price"] < last_alert_price
