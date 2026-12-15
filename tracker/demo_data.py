"""
Build the sample data that the website shows in demo mode.

The demo uses real pages saved from the marketplaces (tracker/tests/fixtures),
read with the same source readers the live tracker uses. Earlier price notes
from reference/price-notes.json are attached as "imported" history, but only
to the exact listing they were recorded for (same site, same listing id).

Usage:
    python -m tracker.demo_data --fixtures tracker/tests/fixtures --out web/public/demo
"""

from __future__ import annotations

import argparse
import json
from datetime import date
from pathlib import Path

from tracker.reference import resolve_transmission
from tracker.sources import cars24, carwale

ROOT = Path(__file__).resolve().parent.parent

# Saved search pages and the reader that understands each one.
PAGES = [
    ("cars24", "cars24_sonet_blr.html"),
    ("cars24", "cars24_sonet_2022_blr.html"),
    ("carwale", "carwale_sonet_blr.html"),
]


def to_web(listing, seen: str) -> dict:
    """Convert a tracker Listing into the camelCase shape the website uses."""
    d = listing.to_dict()
    return {
        "id": f"{d['source']}:{d['source_id']}",
        "source": d["source"],
        "sourceId": d["source_id"],
        "url": d["url"],
        "make": d["make"],
        "model": d["model"],
        "variant": d["variant"] or "",
        "year": d["year"],
        "price": d["price"],
        "originalPrice": d["original_price"],
        "km": d["km"],
        "fuel": d["fuel"],
        "transmission": d["transmission"],
        "owners": d["owners"],
        "area": d["area"],
        "sellerType": d["seller_type"],
        "sellerName": d["seller_name"],
        "status": d["status"] or "available",
        "imageUrl": d["image_url"],
        "marketPrice": d["market_price"],
        "newPrice": d["new_price"],
        "features": d["features"] or [],
        "firstSeen": seen,
        "lastSeen": seen,
        "history": [{"date": seen, "price": d["price"], "origin": "live"}] if d["price"] else [],
    }


def imported_history(seed: dict) -> dict[str, list[dict]]:
    """Map "<source>:<listing id>" to the price points recorded in the notes."""
    out: dict[str, list[dict]] = {}
    for item in seed.get("listings", []):
        if item.get("source") not in ("cars24", "carwale") or not item.get("listing_id"):
            continue
        points = [
            {"date": p["date"], "price": p["price"], "origin": "imported"}
            for p in item.get("price_history", [])
            if p.get("price")
        ]
        if points:
            out[f"{item['source']}:{item['listing_id']}"] = points
    return out


def build(fixtures: Path, seed_path: Path, seen: str) -> list[dict]:
    readers = {"cars24": cars24.parse_search, "carwale": carwale.parse_search}
    by_id: dict[str, dict] = {}
    for source, name in PAGES:
        page = readers[source]((fixtures / name).read_text(encoding="utf-8"), "Kia", "Sonet")
        for listing in page.listings:
            item = to_web(resolve_transmission(listing), seen)
            by_id.setdefault(item["id"], item)

    seed = json.loads(seed_path.read_text(encoding="utf-8")) if seed_path.exists() else {}
    for key, points in imported_history(seed).items():
        if key in by_id:
            item = by_id[key]
            # Older notes first, then today's live price (skip a duplicate same-day point).
            earlier = [p for p in points if p["date"] < seen]
            item["history"] = sorted(earlier, key=lambda p: p["date"]) + item["history"]
            if earlier:
                item["firstSeen"] = earlier[0]["date"]
    return sorted(by_id.values(), key=lambda x: (x["price"] or 0))


def default_watches(seen: str) -> list[dict]:
    """One example watch, based on the default buyer profile."""
    return [
        {
            "id": "demo-sonet",
            "name": "Second car: Kia Sonet diesel automatic",
            "active": True,
            "priority": "high",
            "city": "Bangalore",
            "make": "Kia",
            "model": "Sonet",
            "variants": [],
            "yearFrom": 2021,
            "yearTo": 2024,
            "fuels": ["Diesel"],
            "transmissions": ["TC_AT"],
            "bodyTypes": [],
            "kmMax": 65000,
            "ownersMax": 2,
            "sellerTypes": [],
            "colours": [],
            "mustHave": [],
            "priceMin": 800000,
            "priceMax": 1400000,
            "alertPrice": 1000000,
            "closeBandPct": 10,
            "createdAt": seen,
        }
    ]


def add_live_details(out: Path, listings: list[dict], count: int) -> None:
    """
    Optional (--live): open a few demo cars' own pages and the model's trim
    features right now, so the preview's detail window has photos, features
    and the variant comparison. Needs internet; the rest of the demo doesn't.
    """
    from .details import read_detail
    from .features import read_model
    from .fetch import Fetcher

    f = Fetcher()
    for item in listings[:count]:
        row = {"id": item["id"], "source": item["source"], "source_id": item["sourceId"], "url": item["url"]}
        d = read_detail(f, row)
        if d and d.status != "removed":
            item.update(images=d.images[:24], details={"features": d.features, "facts": d.facts}, checkedAt=f"{date.today().isoformat()}T09:00:00Z")
    versions = read_model(f, "Kia", "sonet")
    (out / "model_features.json").write_text(json.dumps({"Kia|Sonet": versions}, indent=1), encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--fixtures", type=Path, default=ROOT / "tracker" / "tests" / "fixtures")
    ap.add_argument("--seed", type=Path, default=ROOT / "reference" / "price-notes.json")
    ap.add_argument("--out", type=Path, default=ROOT / "web" / "public" / "demo")
    ap.add_argument("--date", default=date.today().isoformat(), help="Date the pages were saved")
    ap.add_argument("--live", type=int, default=0, metavar="N", help="also read N cars' own pages and the trim features live")
    args = ap.parse_args()

    args.out.mkdir(parents=True, exist_ok=True)
    listings = build(args.fixtures, args.seed, args.date)
    if args.live:
        add_live_details(args.out, listings, args.live)
    (args.out / "listings.json").write_text(json.dumps(listings, indent=1), encoding="utf-8")
    (args.out / "watches.json").write_text(json.dumps(default_watches(args.date), indent=1), encoding="utf-8")
    print(f"Wrote {len(listings)} listings to {args.out}")


if __name__ == "__main__":
    main()
