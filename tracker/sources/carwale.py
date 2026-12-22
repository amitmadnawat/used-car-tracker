"""
CarWale reader (CarTrade shares the same listings).

How CarWale pages work (checked December 2026):

* A model's city page, e.g. https://www.carwale.com/used/bangalore/kia-sonet/,
  embeds a `usedSearch` object with about 24 listings ("stocks"), the total
  count, and the full brand → model → variant filter tree.
* "page-2/" URLs repeat the first page's cars, so further pages come from the
  site's own "load more" endpoint. Each page (and each endpoint response)
  gives `nextPageUrl`, e.g. /api/stocks/?pn=2&car=70.546&city=2&..., which
  returns the next batch as JSON in the same shape.
* Each stock states the transmission precisely, e.g. "Automatic (TC)", and
  includes CarWale's own average market price and the new car's on-road price.
* Pages mix in "similar" and "nearby city" cars; those are dropped.
"""

from __future__ import annotations

from dataclasses import dataclass

from ..models import Detail, Listing, normalise_transmission, parse_rupees
from ..pagedata import enclosing_object, flight_text, json_after, ld_json_blocks

BASE = "https://www.carwale.com"
SOURCE = "carwale"

_SELLER = {1: "dealer", 2: "individual"}


def model_url(make_slug: str, model_slug: str, city: str = "bangalore", page: int = 1) -> str:
    page_part = f"page-{page}/" if page > 1 else ""
    return f"{BASE}/used/{city}/{make_slug}-{model_slug}/{page_part}"


def page_url(model_slug: str, city: str = "bangalore") -> str:
    """URL from the catalogue's combined slug, e.g. 'maruti-suzuki-swift'."""
    return f"{BASE}/used/{city}/{model_slug}/"


@dataclass
class SearchPage:
    listings: list[Listing]
    total: int | None
    page: int | None
    manufacturers: list[dict]
    next_url: str | None = None  # absolute URL of the next batch, if any

    @property
    def per_page(self) -> int:
        return 24


def _used_search(html: str) -> dict:
    found = json_after(flight_text(html), '"usedSearch":')
    return found[0] if found else {}


def parse_search(html: str, make: str, model: str, city: str = "Bangalore") -> SearchPage:
    """Read the model's city page (first batch of cars)."""
    return parse_batch(_used_search(html), make, model, city)


def parse_more(data: dict, make: str, model: str, city: str = "Bangalore") -> SearchPage:
    """Read one JSON response from the "load more" endpoint."""
    return parse_batch(data, make, model, city)


def parse_batch(search: dict, make: str, model: str, city: str) -> SearchPage:
    listings: list[Listing] = []
    seen: set[str] = set()
    stocks = search.get("stocks", [])
    elsewhere = 0  # cars from other cities or "similar" models, shown as filler
    for stock in stocks:
        if stock.get("isSimilarStockListing") or stock.get("isNearbyCityListing"):
            elsewhere += 1
            continue
        if (stock.get("cityName") or "").lower() != city.lower():
            elsewhere += 1
            continue
        if (stock.get("rootName") or "").lower() != model.lower():
            continue
        sid = stock.get("stockId") or stock.get("profileId")
        if not sid or sid in seen:
            continue
        seen.add(sid)
        listings.append(_to_listing(stock, make, model, city))
    total = search.get("totalCount")
    if stocks and not listings and elsewhere == len(stocks):
        # None of this model in the city: the site fills the page with cars
        # from elsewhere (e.g. one in Kolkata for a Ranchi search).
        total = 0
    return SearchPage(
        listings=listings,
        total=total,
        page=search.get("pageNumber"),
        manufacturers=search.get("manufacturers") or [],
        next_url=(BASE + search["nextPageUrl"]) if search.get("nextPageUrl") else None,
    )


def _to_listing(stock: dict, make: str, model: str, city: str) -> Listing:
    price = parse_rupees(stock.get("priceNumeric")) or parse_rupees(stock.get("price"))
    km_text = stock.get("kmNumeric") or stock.get("km")
    km = int(str(km_text).replace(",", "")) if km_text else None
    booking = stock.get("bookingStatus") or 0
    return Listing(
        source=SOURCE,
        source_id=str(stock.get("stockId") or stock.get("profileId")),
        url=BASE + (stock.get("url") or ""),
        make=make,
        model=model,
        variant=stock.get("versionName") or "",
        year=stock.get("makeYear"),
        price=price,
        km=km,
        fuel=stock.get("fuel"),
        transmission=normalise_transmission(stock.get("transmission"), stock.get("versionName"), fuel=stock.get("fuel")),
        owners=stock.get("ownersId"),
        city=city,
        area=stock.get("areaName"),
        seller_type=_SELLER.get(stock.get("sellerType"), "dealer"),
        seller_name=stock.get("sellerName"),
        status="reserved" if booking else "available",
        image_url=stock.get("imageUrl"),
        market_price=stock.get("valuationPrice") or None,
        new_price=stock.get("onRoadPrice") or None,
        features=list(stock.get("keyFeatures") or []),
        extra={
            "generation": stock.get("modelName"),
            "trim": stock.get("trimName"),
            "certified": bool(stock.get("certProgId")),
            "highlights": stock.get("keyHighlights") or [],
        },
    )


def parse_manufacturers(html: str) -> list[dict]:
    """The full brand → model ("root") → variant ("trim") filter tree."""
    search = _used_search(html)
    return search.get("manufacturers") or []


def parse_detail(html: str, stock_id: str) -> Detail | None:
    """
    Read one car's own page ("/used/bangalore/kia-sonet/<stock id>/").

    The page data has `carInfo` (price, isSold), `imageList` (all photos) and
    `featuresV2` (feature groups with a value per item, "No" when missing).
    A schema.org Offer gives the price and availability as a fallback.
    Personal details (registration number, phone numbers) are not kept.
    """
    data = flight_text(html)
    i = data.find('"imageList":[')
    page = {}
    if i >= 0:
        try:
            page = enclosing_object(data, i)
        except ValueError:
            page = {}
    info = ((page.get("carInfo") or {}).get("data") or {})
    if not info or info.get("stockId") not in (None, stock_id):
        return None  # not this car's page (e.g. redirected to search): caller decides

    price = parse_rupees(info.get("priceNumeric") or info.get("price"))
    status = "sold" if info.get("isSold") else "available"
    for block in ld_json_blocks(html):
        for offer in (block.get("offers") or []) if isinstance(block, dict) else []:
            if "SoldOut" in str(offer.get("availability", "")):
                status = "sold"
            price = price or offer.get("price")

    features = []
    for group in page.get("featuresV2") or []:
        for item in group.get("items") or []:
            value = str(item.get("itemValue") or "").strip()
            if value and value.lower() not in ("no", "0", "not available", "-"):
                name = (item.get("name") or "").strip()
                features.append(name if value.lower() in ("yes", "1") else f"{name}: {value}")
    facts = {
        k: v
        for k, v in {
            "Reg. year": info.get("formattedRegistrationDate"),
            "Insurance": info.get("insurance"),
            "Colour": info.get("color"),
            "Registered in": (info.get("registerCity") or "").strip(),
        }.items()
        if v
    }
    return Detail(status=status, price=price, images=list(page.get("imageList") or []), features=features, facts=facts)
