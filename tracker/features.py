"""
Features of each current trim, for the "what this variant adds" comparison.

CarWale's trim pages (e.g. https://www.carwale.com/kia-cars/sonet/htk-plus/)
embed a `specsSummary` for every current version of the model: about 90 items
such as "Cruise Control: Yes", "Headlights: LED" or "Sunroof Type: No". We keep
the feature items (not engine numbers) per version, so the website can show
what a trim adds over the one below it and what it misses compared with the
one above.

The model's colours page (e.g. /kia-cars/sonet/colours/) gives a stock
picture of the car in each paint colour. The website shows one, clearly
labelled, when a listing has no photo of its own.

Only models someone is watching are read, at most once a week.
"""

from __future__ import annotations

import logging
import re

from .fetch import Fetcher
from .pagedata import enclosing_object
from .trims import new_car_url, version_combo

log = logging.getLogger(__name__)

# CarWale's data type for feature-style items (yes/no or a short description).
FEATURE_TYPE = 4
MAX_AGE_DAYS = 7
# Items of that type that describe the version rather than equipment.
NOT_EQUIPMENT = {"Transmission Type", "Fuel Type", "Seating Capacity", "Drivetrain", "No of Gears"}


def parse_versions(html: str, model_slug: str) -> list[dict]:
    """Every current version of the model on a CarWale trim page, with its features."""
    versions: dict[str, dict] = {}
    for m in re.finditer(r'"specsSummary":\[\{', html):
        try:
            obj = enclosing_object(html, m.start())
        except ValueError:
            continue
        items = obj.get("specsSummary") or []
        # The page also lists other models' versions with a 4-item summary.
        if obj.get("modelMaskingName") != model_slug or len(items) < 20 or obj.get("versionName") in versions:
            continue
        combo = version_combo(obj["versionName"])
        versions[obj["versionName"]] = {
            "name": obj["versionName"],
            "trim": (obj.get("trimName") or "").strip(),
            "fuel": combo[0] if combo else None,
            "gearbox": combo[1] if combo else None,
            "price": ((obj.get("priceOverview") or {}).get("price")) or None,
            "features": {
                i["itemName"].strip(): str(i.get("value") or "").strip()
                for i in items
                if i.get("DataTypeId") == FEATURE_TYPE and i.get("itemName") and i["itemName"].strip() not in NOT_EQUIPMENT
            },
        }
    return list(versions.values())


def read_model(fetcher: Fetcher, make: str, carwale_slug: str) -> list[dict]:
    """Fetch the model page to find one trim page, then read all versions from it."""
    model_url = new_car_url(make, carwale_slug)
    resp = fetcher.get(model_url)
    if resp.status_code != 200:
        return []
    model_part = model_url.rstrip("/").rsplit("/", 1)[-1]
    trims = re.findall(rf'"trimMaskingName":"([a-z0-9-]+)"', resp.text)
    if not trims:
        return []
    page = fetcher.get(f"{model_url}{trims[0]}/", referer=model_url)
    return parse_versions(page.text, model_part) if page.status_code == 200 else []


def parse_colours(html: str) -> list[dict]:
    """Paint colours on a CarWale colours page: name, hex code and stock picture."""
    colours: list[dict] = []
    for m in re.finditer(r'"colors":\[\{', html):
        try:
            # The array sits in an object; read that object and take the array.
            obj = enclosing_object(html, m.start())
        except ValueError:
            continue
        for c in obj.get("colors") or []:
            name, image = (c.get("name") or "").strip(), c.get("imagePath") or ""
            if name and image.startswith("https://") and all(x["name"] != name for x in colours):
                colours.append({"name": name, "hex": (c.get("hexCode") or "").strip() or None, "image": image})
        if colours:
            break
    return colours


def read_colours(fetcher: Fetcher, make: str, carwale_slug: str) -> list[dict]:
    """Fetch and read the model's colours page ([] if there is none)."""
    url = f"{new_car_url(make, carwale_slug)}colours/"
    resp = fetcher.get(url)
    return parse_colours(resp.text) if resp.status_code == 200 else []
