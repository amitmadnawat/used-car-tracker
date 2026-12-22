"""
Features of each current trim, for the "what this variant adds" comparison.

CarWale's trim pages (e.g. https://www.carwale.com/kia-cars/sonet/htk-plus/)
embed a `specsSummary` for every current version of the model: about 90 items
such as "Cruise Control: Yes", "Headlights: LED" or "Sunroof Type: No". We keep
the feature items (not engine numbers) per version, so the website can show
what a trim adds over the one below it and what it misses compared with the
one above.

Each model generation's page (e.g. /kia-cars/sonet-2020-2022/) gives its
dates on sale and a stock picture in each paint colour. The website shows the
one for the car's model year and colour, clearly labelled, when a listing has
no photo of its own.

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


# CarWale image paths are often relative to its image server.
IMAGE_BASE = "https://imgd.aeplcdn.com/664x374"
MAX_GENERATIONS = 8


def _image(path: str | None) -> str | None:
    if not path:
        return None
    if path.startswith("https://"):
        return path
    return IMAGE_BASE + (path if path.startswith("/") else "/" + path)


def _date(text: str | None) -> str | None:
    """CarWale's "04/05/2022 00:00:00" (month first) -> "2022-04-05"."""
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", text or "")
    return f"{m.group(3)}-{m.group(1)}-{m.group(2)}" if m else None


def parse_colours(html: str) -> list[dict]:
    """Paint colours on a CarWale model or colours page: name, hex code and stock picture."""
    colours: list[dict] = []
    for m in re.finditer(r'"colors":\[\{', html):
        try:
            # The array sits in an object; read that object and take the array.
            obj = enclosing_object(html, m.start())
        except ValueError:
            continue
        for c in obj.get("colors") or []:
            name, image = (c.get("name") or "").strip(), _image(c.get("imagePath"))
            if name and image and all(x["name"] != name for x in colours):
                colours.append({"name": name, "hex": (c.get("hexCode") or "").strip() or None, "image": image})
        if colours:
            break
    return colours


def parse_generation(html: str, slug: str) -> dict | None:
    """
    One generation's model page (e.g. /kia-cars/sonet-2020-2022/): when it was
    on sale, its stock pictures, and which page covers the generation before it.
    """
    gen = None
    for m in re.finditer(r'"launchedOn":"', html):
        try:
            obj = enclosing_object(html, m.start())
        except ValueError:
            continue
        if obj.get("modelMaskingName") == slug:
            gen = obj
            break
    if gen is None:
        return None
    previous = None
    i = html.find('"replacedModelDetails":{')
    if i >= 0:
        try:
            previous = (enclosing_object(html, i + len('"replacedModelDetails":')) or {}).get("modelMaskingName")
        except ValueError:
            previous = None
    return {
        "slug": slug,
        "name": (gen.get("modelName") or "").strip(),
        "from": _date(gen.get("launchedOn")),
        "to": _date(gen.get("discontinuedOn")),
        "image": _image(gen.get("imagePath")),
        "colours": parse_colours(html),
        "previous": previous if previous and previous != slug else None,
    }


def read_generations(fetcher: Fetcher, make: str, carwale_slug: str) -> list[dict]:
    """
    The model's generations, newest first, each with its own stock pictures,
    so a 2021 car gets a picture of the 2021 model rather than today's.
    """
    model_url = new_car_url(make, carwale_slug)
    make_url = model_url.rstrip("/").rsplit("/", 1)[0] + "/"
    slug: str | None = model_url.rstrip("/").rsplit("/", 1)[-1]
    out: list[dict] = []
    while slug and len(out) < MAX_GENERATIONS and all(g["slug"] != slug for g in out):
        resp = fetcher.get(f"{make_url}{slug}/")
        gen = parse_generation(resp.text, slug) if resp.status_code == 200 else None
        if gen is None:
            break
        if not out and not gen["colours"]:
            # The current model's pictures are on its colours page.
            page = fetcher.get(f"{make_url}{slug}/colours/")
            gen["colours"] = parse_colours(page.text) if page.status_code == 200 else []
        out.append(gen)
        slug = gen.pop("previous")
    return out
