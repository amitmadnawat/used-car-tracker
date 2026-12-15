"""
Spot the same car listed more than once: on two marketplaces, or relisted
on one under a new ID.

There is no shared ID between sites, so two listings count as the same car
only when everything we know about them agrees and nothing disagrees:

* Must match: make, model, year, fuel, gearbox and trim (e.g. "GTX Plus").
* Kilometres must be within 0.3% (or 150 km, whichever is more),
  because both ads describe the same odometer.
* Must not clash, when both sides know it: owners, colour, registration
  month ("Reg. year"), and the RTO series (e.g. "KA03").
* A round odometer reading (like 28,000) is weak evidence, as sellers often
  round. Then at least one of colour, registration month or RTO must be
  known on both sides and agree.

Price is deliberately not compared: the same car often costs more on one
site than another, which is exactly what grouping should reveal.

Each group is named after its earliest-seen listing, so the group of a car
does not change when another copy of it shows up later.
"""

from __future__ import annotations

import re
from typing import Iterable

# Words in a variant name that describe the engine or gearbox, not the trim.
_NOT_TRIM = {
    "petrol", "diesel", "cng", "lpg", "electric", "ev", "hybrid", "turbo", "gdi", "crdi", "tgdi",
    "mt", "at", "amt", "dct", "dsg", "cvt", "ivt", "imt", "tc", "automatic", "manual",
    "dual", "tone", "dt", "bsvi", "bs6", "bs4",
}

# Tolerances for the odometer.
KM_MIN_GAP = 150
KM_SHARE = 0.003

_AUTOMATIC = {"TC_AT", "DCT", "CVT", "AMT", "EV", "AT_UNKNOWN"}


def trim_of(variant: str | None) -> str:
    """'HTX 1.0 Turbo Petrol DCT [2024-2025]' -> 'htx'; 'Gtx Plus 1.5 At' -> 'gtx plus'; '(O)' becomes 'opt'."""
    text = (variant or "").lower()
    text = re.sub(r"\(\s*o\s*\)|\boption(al)?\b", " opt ", text)  # "(O)" is a different trim
    text = re.sub(r"\[.*?\]|\(.*?\)", " ", text)  # model-year ranges and other notes
    text = text.replace("+", " plus ")
    words = re.findall(r"[a-z0-9.]+", text)
    keep = [w for w in words if w not in _NOT_TRIM and not re.fullmatch(r"[\d.]+(l|cc|kwh)?", w)]
    return " ".join(keep)


def _norm(value) -> str:
    return re.sub(r"[^a-z0-9]", "", str(value or "").lower())


def _facts(row: dict) -> dict:
    return ((row.get("details") or {}).get("facts")) or {}


def _colour(row: dict) -> str:
    return _norm(row.get("colour") or _facts(row).get("Colour"))


def _reg_month(row: dict) -> str:
    return _norm(_facts(row).get("Reg. year"))


def _rto(row: dict) -> str:
    return _norm(row.get("reg_series"))


def _gearboxes_agree(a: str | None, b: str | None) -> bool:
    if a == b:
        return True
    # "Automatic" with no detail fits any automatic type.
    return "AT_UNKNOWN" in (a, b) and a in _AUTOMATIC and b in _AUTOMATIC


def _round_km(km: int) -> bool:
    return km % 1000 == 0


def same_car(a: dict, b: dict) -> bool:
    """True when two listing rows (database shape) look like the same car."""
    if a["id"] == b["id"]:
        return True
    for key in ("make", "model"):
        if _norm(a.get(key)) != _norm(b.get(key)):
            return False
    if not a.get("year") or a.get("year") != b.get("year"):
        return False
    if _norm(a.get("fuel")) != _norm(b.get("fuel")):
        return False
    if not _gearboxes_agree(a.get("transmission"), b.get("transmission")):
        return False
    if trim_of(a.get("variant")) != trim_of(b.get("variant")):
        return False

    km_a, km_b = a.get("km"), b.get("km")
    if not km_a or not km_b:
        return False  # too little to go on
    if abs(km_a - km_b) > max(KM_MIN_GAP, KM_SHARE * max(km_a, km_b)):
        return False

    if a.get("owners") and b.get("owners") and a["owners"] != b["owners"]:
        return False
    agreed = 0
    for read in (_colour, _reg_month, _rto):
        x, y = read(a), read(b)
        if x and y:
            if x != y:
                return False
            agreed += 1

    if (_round_km(km_a) or _round_km(km_b)) and not agreed:
        return False
    return True


def assign_groups(rows: Iterable[dict]) -> dict[str, str]:
    """
    Map every listing id to its group id (the id of the group's earliest-seen
    listing). A car listed only once is its own group.
    """
    rows = sorted(rows, key=lambda r: (r.get("first_seen") or "", r["id"]))
    parent = {r["id"]: r["id"] for r in rows}
    order = {r["id"]: n for n, r in enumerate(rows)}  # earliest first

    def root(i: str) -> str:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    # Only cars of the same model, year, fuel and km band can match, so
    # compare within those buckets instead of every pair.
    buckets: dict[tuple, list[dict]] = {}
    for r in rows:
        buckets.setdefault((_norm(r.get("make")), _norm(r.get("model")), r.get("year"), _norm(r.get("fuel"))), []).append(r)
    for bucket in buckets.values():
        bucket.sort(key=lambda r: r.get("km") or 0)
        for i, a in enumerate(bucket):
            for b in bucket[i + 1 :]:
                if (b.get("km") or 0) - (a.get("km") or 0) > max(KM_MIN_GAP, KM_SHARE * (b.get("km") or 0)):
                    break
                if same_car(a, b):
                    ra, rb = root(a["id"]), root(b["id"])
                    if ra != rb:
                        # The earlier-seen listing names the group.
                        first = min(ra, rb, key=lambda i: order[i])
                        parent[ra] = parent[rb] = first
    return {i: root(i) for i in parent}
