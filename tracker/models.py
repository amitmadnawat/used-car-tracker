"""
Common data shapes used across the tracker.

Every marketplace describes cars differently. Each source reader converts its
own format into a `Listing`, so the rest of the tracker (validation, storage,
flagging, alerts) only ever deals with one shape.
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from typing import Optional

# Transmission types we distinguish. "AT" alone is ambiguous in India, so
# readers try hard to resolve it into one of the specific automatic types.
TRANSMISSIONS = {
    "TC_AT": "Automatic (torque converter)",
    "DCT": "Automatic (dual-clutch / DSG)",
    "CVT": "Automatic (CVT / IVT)",
    "AMT": "Automatic (AMT)",
    "EV": "Automatic (electric)",
    "AT_UNKNOWN": "Automatic (type not stated)",
    "IMT": "Clutchless manual (iMT)",
    "MT": "Manual",
}

FUELS = ["Petrol", "Diesel", "CNG", "LPG", "Hybrid", "Electric"]


@dataclass
class Listing:
    """One car for sale on one marketplace, as seen on one check."""

    source: str  # "cars24", "carwale", ...
    source_id: str  # the marketplace's own ID for this listing
    url: str
    make: str  # catalogue spelling, e.g. "Kia"
    model: str  # catalogue spelling, e.g. "Sonet"
    variant: str  # as listed, e.g. "GTX Plus 1.5 AT"
    year: Optional[int]
    price: Optional[int]  # rupees
    km: Optional[int]
    fuel: Optional[str]
    transmission: str  # one of TRANSMISSIONS
    owners: Optional[int] = None
    city: str = "Bangalore"
    area: Optional[str] = None
    seller_type: Optional[str] = None  # "platform", "dealer", "individual"
    seller_name: Optional[str] = None
    original_price: Optional[int] = None  # struck-through price, if shown
    status: str = "available"  # "available", "reserved", "sold"
    body_type: Optional[str] = None
    colour: Optional[str] = None
    reg_series: Optional[str] = None  # e.g. "KA03"
    image_url: Optional[str] = None
    market_price: Optional[int] = None  # the site's own "average market price"
    new_price: Optional[int] = None  # the site's new on-road price, if shown
    features: list[str] = field(default_factory=list)
    extra: dict = field(default_factory=dict)  # anything source-specific

    def to_dict(self) -> dict:
        return asdict(self)


def normalise_transmission(*texts: Optional[str], fuel: Optional[str] = None) -> str:
    """
    Work out the transmission type from whatever text a site gives us:
    a transmission field, a variant name, or both.

    Variant names usually carry the clue (e.g. "1.0 DCT", "1.5 AT", "iMT").
    A bare "Automatic" with no clue stays AT_UNKNOWN, and the reference
    catalogue may resolve it later.
    """
    if fuel and fuel.lower() == "electric":
        return "EV"
    blob = " ".join(t for t in texts if t).lower()
    padded = f" {re.sub(r'[^a-z0-9()+]+', ' ', blob)} "

    def has(*words: str) -> bool:
        return any(f" {w} " in padded for w in words)

    if "torque converter" in blob or "(tc)" in blob or has("tc"):
        return "TC_AT"
    if has("dct", "dsg", "dualclutch") or "dual clutch" in blob or "(dct)" in blob:
        return "DCT"
    if has("cvt", "ivt", "ecvt", "e cvt") or "(cvt)" in blob:
        return "CVT"
    if has("amt", "ags") or "(amt)" in blob:
        return "AMT"
    if has("imt") or "clutchless" in blob:
        return "IMT"
    if has("mt", "manual"):
        return "MT"
    if has("at", "automatic", "auto", "tiptronic", "steptronic"):
        return "AT_UNKNOWN"
    return "AT_UNKNOWN" if "auto" in blob else "MT" if blob else "AT_UNKNOWN"


def parse_rupees(text: Optional[str]) -> Optional[int]:
    """Turn '₹10.77 lakh', '10.95 Lakh', '1,095,000' or '1.2 Crore' into rupees."""
    if text is None:
        return None
    if isinstance(text, (int, float)):
        return int(text)
    t = text.lower().replace(",", "").replace("₹", "").replace("rs.", "").strip()
    m = re.search(r"([\d.]+)\s*(lakh|lac|l\b|crore|cr\b)?", t)
    if not m:
        return None
    value = float(m.group(1))
    unit = m.group(2) or ""
    if unit.startswith("l"):
        value *= 100_000
    elif unit.startswith("c"):
        value *= 10_000_000
    return int(round(value))


@dataclass
class Detail:
    """What one listing's own page says right now (read on demand)."""

    status: str  # "available", "reserved", "sold" or "removed"
    price: Optional[int] = None
    images: list[str] = field(default_factory=list)
    features: list[str] = field(default_factory=list)  # what this car has, e.g. "Cruise Control"
    facts: dict = field(default_factory=dict)  # short label → value, e.g. "Insurance": "Expired"
