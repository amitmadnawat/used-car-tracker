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

from ..models import Listing, normalise_transmission, parse_rupees
from ..pagedata import flight_text, json_after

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
    for stock in search.get("stocks", []):
        if stock.get("isSimilarStockListing") or stock.get("isNearbyCityListing"):
            continue
        if (stock.get("cityName") or "").lower() != city.lower():
            continue
        if (stock.get("rootName") or "").lower() != model.lower():
            continue
        sid = stock.get("stockId") or stock.get("profileId")
        if not sid or sid in seen:
            continue
        seen.add(sid)
        listings.append(_to_listing(stock, make, model, city))
    return SearchPage(
        listings=listings,
        total=search.get("totalCount"),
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
