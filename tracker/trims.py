"""
Order each model's variants (trims) from the entry trim to the top trim.

CarWale's new-car page for a model (e.g. https://www.carwale.com/kia-cars/sonet/)
lists the current trims in the maker's own order, plus every version with its
ex-showroom price. We use that order, and the lowest version price as the
trim's "from" price.

Trims sold in earlier years (no longer on the new-car page) are placed next
to the closest current trim by name (e.g. "HTK" just before "HTK (O)"), or, if
nothing matches, in a final group of older and special editions.

    python -m tracker.trims --catalogue catalogue/catalogue.json
"""

from __future__ import annotations

import argparse
import json
import logging
import re
from pathlib import Path

from .fetch import Fetcher
from .pagedata import enclosing_object

log = logging.getLogger(__name__)
BASE = "https://www.carwale.com"


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def new_car_url(make: str, carwale_slug: str) -> str:
    make_slug = slugify(make)
    model_slug = carwale_slug[len(make_slug) + 1 :] if carwale_slug.startswith(make_slug + "-") else carwale_slug
    return f"{BASE}/{make_slug}-cars/{model_slug}/"


# Words in a CarWale version name ("HTK (O) Diesel 1.5L Turbo Automatic (TC)")
# that tell us the fuel and the gearbox. Values match the catalogue filters.
_FUELS = {"petrol": "Petrol", "diesel": "Diesel", "cng": "CNG", "lpg": "LPG", "hybrid": "Hybrid", "electric": "Electric"}
_GEARBOX = [  # first match wins, so the specific ones come first
    (r"\((?:dct|dsg)\)|dual.clutch", "DCT"),
    (r"\((?:cvt|ivt|e-?cvt)\)", "CVT"),
    (r"\(amt\)|\bamt\b|ags", "AMT"),
    (r"\(imt\)|clutchless", "IMT"),
    (r"\(tc\)|automatic|\bat\b", "TC_AT"),
    (r"manual|\bmt\b", "MT"),
]


def version_combo(version_name: str) -> tuple[str, str] | None:
    """'HTX Diesel 1.5L Automatic (TC)' -> ('Diesel', 'TC_AT'); None if unclear."""
    low = version_name.lower()
    fuel = next((v for k, v in _FUELS.items() if re.search(rf"\b{k}\b", low)), None)
    if fuel is None and re.search(r"\bkwh\b", low):  # EV versions name the battery instead
        fuel = "Electric"
    if fuel == "Electric":
        return ("Electric", "EV")  # electric cars have a single-speed automatic
    gear = next((g for pat, g in _GEARBOX if re.search(pat, low)), None)
    if fuel == "Hybrid" and gear is None:
        gear = "CVT"
    return (fuel, gear) if fuel and gear else None


def parse_trims(html: str) -> list[dict]:
    """
    Return current trims as [{"name", "order", "from", "combos"}], entry trim first.
    "combos" lists the [fuel, gearbox] pairs that trim is sold with.
    """
    order: dict[str, int] = {}
    price: dict[str, int] = {}
    combos: dict[str, set] = {}
    for m in re.finditer(r'"trimName":"([^"]*)"', html):
        try:
            obj = enclosing_object(html, m.start())
        except (ValueError, json.JSONDecodeError):
            continue
        name = (obj.get("trimName") or "").strip()
        if not name:
            continue
        p = (obj.get("priceOverview") or {}).get("price") or 0
        if obj.get("versionName"):  # one version (engine/gearbox) of a trim
            if p and (name not in price or p < price[name]):
                price[name] = p
            if (c := version_combo(obj["versionName"])) is not None:
                combos.setdefault(name, set()).add(c)
        elif isinstance(obj.get("sortOrder"), int):  # the trim list itself
            order.setdefault(name, obj["sortOrder"])
    if not order:  # fall back to price order
        order = {n: i for i, n in enumerate(sorted(price, key=price.get))}
    return [
        {"name": n, "order": o, "from": price.get(n), "combos": sorted([list(c) for c in combos.get(n, ())])}
        for n, o in sorted(order.items(), key=lambda kv: kv[1])
    ]


def _base(name: str) -> str:
    """'HTK Plus (O)' -> 'htk plus'; used to match older trims to current ones."""
    return re.sub(r"\s*\([^)]*\)", "", name).strip().lower()


def _sibling_rank(name: str, current: list[dict]) -> float | None:
    """
    Two common naming patterns for trims that are no longer sold:
    * numbered ladders: "MX3" sits between "MX2" and "MX4" (same letters);
    * diesel twins: "VDi" / "ZDi Plus" sit just after "VXi" / "ZXi Plus"
      (same first letter, same length, rest of the name identical).
    """
    words = _base(name).split()
    if not words:
        return None
    m = re.fullmatch(r"([a-z]+)(\d+)", words[0])
    if m:
        letters, num = m.group(1), int(m.group(2))
        same = []
        for t in current:
            tm = re.fullmatch(r"([a-z]+)(\d+)", (_base(t["name"]).split() or [""])[0])
            if tm and tm.group(1) == letters:
                same.append((int(tm.group(2)), float(t["order"])))
        if same:
            lower = [o for n, o in same if n < num]
            higher = [o for n, o in same if n > num]
            if lower:
                return max(lower) + 0.4
            if higher:
                return min(higher) - 0.4
            # same number as a current trim (e.g. "S1 Pro" vs "S1 Air"): no ladder signal
    for t in current:
        tw = _base(t["name"]).split()
        if len(tw) == len(words) and tw[1:] == words[1:] and len(tw[0]) == len(words[0]) and tw[0][0] == words[0][0] and tw[0] != words[0]:
            return float(t["order"]) + 0.2
    return None


def order_variants(variants: list[str], current: list[dict]) -> tuple[list[str], dict]:
    """Sort a model's variants and build per-variant info for the website."""
    rank = {t["name"].lower(): float(t["order"]) for t in current}
    info: dict[str, dict] = {}
    keyed = []
    for v in variants:
        low = v.lower()
        meta = next((t for t in current if t["name"].lower() == low), None)
        if meta:
            keyed.append((0, rank[low], v))
            info[v] = {"from": meta["from"], "current": True}
            if meta.get("combos"):
                info[v]["combos"] = meta["combos"]
            continue
        # An older trim: place it next to the closest current trim by name.
        # Same base or a shorter name ("HTK" vs "HTK (O)", "GTX" vs "GTX Plus")
        # goes just before it; a longer name ("HTX Plus" vs "HTX") just after.
        vb = _base(v)
        before = [float(t["order"]) for t in current if _base(t["name"]).startswith(vb)]
        after = [float(t["order"]) for t in current if vb.startswith(_base(t["name"])) and _base(t["name"]) != vb]
        if before:
            keyed.append((0, min(before) - 0.3, v))
            info[v] = {"from": None, "current": False}
        elif after:
            keyed.append((0, max(after) + 0.3, v))
            info[v] = {"from": None, "current": False}
        elif (pos := _sibling_rank(v, current)) is not None:
            keyed.append((0, pos, v))
            info[v] = {"from": None, "current": False}
        else:
            keyed.append((1, 0.0, v))  # unknown: older or special edition
            info[v] = {"from": None, "current": False, "other": True}
    # Current trims that the used market hasn't listed yet are left out on purpose:
    # the dropdown only offers variants that actually appear for sale.
    keyed.sort(key=lambda k: (k[0], k[1], k[2]))
    return [k[2] for k in keyed], info


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--catalogue", type=Path, default=Path("catalogue/catalogue.json"))
    ap.add_argument("--cache", type=Path, help="optional JSON file to reuse trims already read")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    cat = json.loads(args.catalogue.read_text(encoding="utf-8"))
    f = Fetcher()
    cache = json.loads(args.cache.read_text()) if args.cache and args.cache.exists() else {}
    done = failed = 0
    for brand in cat["brands"]:
        for model in brand["models"]:
            slug = model["slugs"].get("carwale")
            if not slug or len(model["variants"]) < 2:
                continue
            url = new_car_url(brand["name"], slug)
            if url in cache:
                current = cache[url]
            else:
                try:
                    resp = f.get(url)
                    current = parse_trims(resp.text) if resp.status_code == 200 else []
                except Exception as exc:  # one model failing must not stop the rest
                    log.warning("%s %s: %s", brand["name"], model["name"], exc)
                    current = []
                cache[url] = current
                if args.cache:
                    args.cache.write_text(json.dumps(cache))
            if not current:
                failed += 1
            model["variants"], model["variant_info"] = order_variants(model["variants"], current)
            done += 1
    args.catalogue.write_text(json.dumps(cat, indent=1, ensure_ascii=False), encoding="utf-8")
    log.info("ordered variants for %d models (%d without a current new-car page)", done, failed)


if __name__ == "__main__":
    main()
