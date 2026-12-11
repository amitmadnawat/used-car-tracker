"""
Reference knowledge the tracker reasons with (never live data).

* reference/transmissions.json resolves vague "AT"/"Automatic" listings into a
  specific gearbox type using what is known about each model.
* reference/features.json lists the equipment known to come with each
  variant, so a watch's must-have features can be checked even when a listing
  doesn't mention them. Matches are marked "verify on the car".
"""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

from .models import Listing

ROOT = Path(__file__).resolve().parent.parent / "reference"


@lru_cache(maxsize=None)
def _load(name: str) -> dict:
    path = ROOT / name
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def _tokens(text: str) -> set[str]:
    return set(re.split(r"[^a-z0-9.+]+", text.lower()))


def resolve_transmission(listing: Listing) -> Listing:
    """
    If a listing's gearbox is only known as a generic automatic, use the
    reference rules to pin it down. Listings with a precise type are left alone.
    """
    if listing.transmission != "AT_UNKNOWN":
        return listing
    variant_tokens = _tokens(listing.variant)
    for rule in _load("transmissions.json").get("rules", []):
        if rule["make"].lower() != listing.make.lower() or rule["model"].lower() != listing.model.lower():
            continue
        if rule.get("fuel") and (listing.fuel or "").lower() != rule["fuel"].lower():
            continue
        if all(word.lower() in variant_tokens for word in rule.get("variant_has", [])):
            listing.transmission = rule["type"]
            listing.extra["transmission_from"] = "reference"
            return listing
    return listing


def known_features(listing: Listing) -> list[str]:
    """Equipment the reference data says this variant has."""
    table = _load("features.json").get("variants", [])
    variant_tokens = _tokens(listing.variant)
    for row in table:
        if row["make"].lower() != listing.make.lower() or row["model"].lower() != listing.model.lower():
            continue
        if row.get("years") and listing.year and not (row["years"][0] <= listing.year <= row["years"][1]):
            continue
        if all(w.lower() in variant_tokens for w in row["variant_has"]):
            return list(row["features"])
    return []
