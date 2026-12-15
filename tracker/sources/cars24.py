"""
Cars24 reader.

How Cars24 pages work (checked December 2026):

* A model's city page, e.g. https://www.cars24.com/buy-used-kia-sonet-cars-bangalore/,
  embeds up to 20 listings plus `totalCars` and `totalPages` in its page data.
* Further results load as you scroll, so we don't page through. Instead we
  open the model-and-year pages (".../buy-used-kia-sonet-2022-cars-bangalore/"),
  which each hold that year's cars. Only the years a watch asks for are read.
* Each listing object carries price, original price, km, owners, fuel,
  transmission, variant, hub location and availability status.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

from ..models import Detail, Listing, normalise_transmission
from ..pagedata import flight_text, iter_objects_with_key

BASE = "https://www.cars24.com"
SOURCE = "cars24"

# Cars24 statuses mapped to ours. "BOOKED"/"TOKENED" means another buyer has
# paid a token and the car is reserved.
_STATUS = {
    "AVAILABLE": "available",
    "BOOKED": "reserved",
    "TOKENED": "reserved",
    "RESERVED": "reserved",
    "SOLD": "sold",
}


def slug(text: str) -> str:
    """'Grand i10' -> 'grand-i10', as used in Cars24 URLs."""
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def model_url(make_slug: str, model_slug: str, city: str = "bangalore", year: int | None = None) -> str:
    """URL of a model's listing page, optionally narrowed to one model year."""
    year_part = f"-{year}" if year else ""
    return f"{BASE}/buy-used-{make_slug}-{model_slug}{year_part}-cars-{city}/"


def page_url(model_slug: str, city: str = "bangalore", year: int | None = None) -> str:
    """URL from the catalogue's combined slug, e.g. 'maruti-swift' (make and model)."""
    year_part = f"-{year}" if year else ""
    return f"{BASE}/buy-used-{model_slug}{year_part}-cars-{city}/"


@dataclass
class SearchPage:
    """What one Cars24 search page told us."""

    listings: list[Listing]
    total: int | None  # cars the site says match this page's search
    pages: int | None  # how many scroll pages the site would load

    @property
    def complete(self) -> bool:
        """True when every matching car was on this page."""
        return self.total is not None and len(self.listings) >= self.total


def parse_search(html: str, make: str, model: str, city: str = "Bangalore") -> SearchPage:
    """
    Read every listing on a Cars24 search page.

    `make` and `model` are our catalogue spellings; the page's own spelling
    (e.g. "KIA", "SONET") is only used to drop unrelated cars that Cars24
    sometimes mixes in under "similar cars".
    """
    data = flight_text(html)
    seen: set[str] = set()
    listings: list[Listing] = []
    for obj in iter_objects_with_key(data, '"appointmentId":"'):
        car_id = str(obj.get("appointmentId", ""))
        if not car_id or car_id in seen or "listingPrice" not in obj:
            continue
        if obj.get("model", "").lower() != model.lower().replace("-", " ") and slug(obj.get("model", "")) != slug(model):
            continue  # a "similar car" of another model
        seen.add(car_id)
        listings.append(_to_listing(obj, make, model, city))

    total = pages = None
    m = re.search(r'"totalCars":(\d+),"totalPages":(\d+)', data)
    if m:
        total, pages = int(m.group(1)), int(m.group(2))
    return SearchPage(listings=listings, total=total, pages=pages)


def _to_listing(obj: dict, make: str, model: str, city: str) -> Listing:
    meta = obj.get("meta") or {}
    tag = obj.get("businessTagV2") or {}
    odometer = obj.get("odometer") or {}
    trans = obj.get("transmissionType") or {}
    seller_sub = meta.get("sellerSubType", "")
    status_raw = (meta.get("subStatus") or obj.get("status") or "AVAILABLE").upper()
    rel = obj.get("cdpRelativeUrl") or ""
    image = obj.get("listingImage") or {}
    return Listing(
        source=SOURCE,
        source_id=str(obj["appointmentId"]),
        url=f"{BASE}/{rel.lstrip('/')}" if rel else BASE,
        make=make,
        model=model,
        variant=(obj.get("variant") or "").title(),
        year=obj.get("year"),
        price=obj.get("listingPrice"),
        original_price=obj.get("originalPrice"),
        km=odometer.get("value"),
        fuel=obj.get("fuelType"),
        transmission=normalise_transmission(obj.get("variant"), trans.get("value"), fuel=obj.get("fuelType")),
        owners=obj.get("ownership"),
        city=city,
        area=(obj.get("address") or {}).get("locality"),
        seller_type="platform" if "CARS24" in seller_sub.upper() else "individual",
        seller_name=tag.get("text"),
        status=_STATUS.get(status_raw, "available"),
        body_type=obj.get("bodyType"),
        reg_series=obj.get("cityRto"),
        image_url=image.get("uri"),
        features=list(obj.get("uspBadges") or []),
        extra={"assurance": meta.get("assurance"), "discount": obj.get("discount")},
    )


def parse_make_model_filter(html: str) -> list[dict]:
    """
    Read Cars24's "Make & Model" filter: every brand with its models and how
    many cars of each are listed. Used to build the catalogue and to know each
    model's URL slug on Cars24.
    """
    data = flight_text(html)
    i = data.find('"viewType":"NESTED_CHECKBOX"')
    if i < 0:
        return []
    from ..pagedata import enclosing_object

    block = enclosing_object(data, i)
    makes = []
    for opt in block.get("options", []):
        f = opt.get("filter") or {}
        if f.get("key") != "make":
            continue
        makes.append(
            {
                "name": opt.get("display"),
                "value": f.get("value"),
                "count": opt.get("count", 0),
                "models": [
                    {"name": c.get("display"), "value": (c.get("filter") or {}).get("value"), "count": c.get("count", 0)}
                    for c in opt.get("children", [])
                ],
            }
        )
    return makes


# Labels from a car's "overview" that are worth showing; the rest repeat the card.
_FACTS = {"registrationYear", "engineCapacity", "insuranceType", "rto", "registrationState", "fitnessUpto"}


def parse_detail(html: str, source_id: str) -> Detail | None:
    """
    Read one car's own page (".../buy-used-kia-sonet-2022-cars-bangalore-<id>/").

    The page data holds the same car object as the search page plus the full
    photo gallery, an overview, and "specsAndFeatures" (each feature marked
    present or not). Personal details such as the registration number are
    deliberately not kept.
    """
    data = flight_text(html)
    cars = [o for o in iter_objects_with_key(data, '"appointmentId":"') if str(o.get("appointmentId")) == source_id]
    car = max(cars, key=lambda o: len(o), default=None)
    if car is None:
        return None  # not this car's page (e.g. redirected to search): caller decides

    listed = (car.get("listing") or "LISTED").upper()
    raw = (car.get("subStatus") or car.get("status") or "AVAILABLE").upper()
    status = "sold" if listed not in ("LISTED", "") and raw not in _STATUS else _STATUS.get(raw, "available")

    images: list[str] = []
    gallery = ((car.get("media") or {}).get("gallery") or {})
    for section in ("Exterior", "Interior", "Features", "Tyres"):
        for item in gallery.get(section) or []:
            url = item.get("image") if isinstance(item, dict) else None
            if url and url not in images:
                images.append(url)

    features = [
        f["label"].strip()
        for f in ((car.get("specsAndFeatures") or {}).get("all") or [])
        if f.get("type") == "FEATURE" and f.get("value") is True and f.get("label")
    ]
    facts = {o["label"]: o["value"] for o in car.get("overview") or [] if o.get("key") in _FACTS and o.get("value")}
    return Detail(status=status, price=car.get("listingPrice"), images=images, features=features, facts=facts)
