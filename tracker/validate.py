"""
Sanity checks on what a site reader returned, run before anything is saved.

If a site changes its page layout, a reader can quietly return nonsense:
no cars at all, prices in the wrong unit, every car marked "manual", and so
on. Saving that would trigger false alerts and pollute price history, so a
page that fails these checks is *quarantined*: nothing from it is saved, the
raw page is kept for diagnosis, and a repair is requested (see tracker/repair.py).

Each check returns a short, human-readable problem description, or nothing.
"""

from __future__ import annotations

from datetime import date

from .models import TRANSMISSIONS, Listing

# Plausible bounds for a used car in India, in rupees and kilometres.
MIN_PRICE = 50_000
MAX_PRICE = 2_00_00_000  # ₹2 crore
MAX_KM = 5_00_000


def check_page(listings: list[Listing], total: int | None, make: str, model: str) -> list[str]:
    """Return a list of problems with one page's results (empty = healthy)."""
    problems: list[str] = []

    # 1. The site says there are cars, but we read none: the page layout changed.
    if total and not listings:
        problems.append(f"site reports {total} cars but none could be read")
    if total is None and not listings:
        problems.append("could not find the listing data on the page")
    if not listings:
        return problems

    n = len(listings)

    def share(pred) -> float:
        return sum(1 for item in listings if pred(item)) / n

    # 2. Required fields must be present on nearly every car.
    for field in ("price", "year", "url", "source_id"):
        missing = share(lambda item, f=field: not getattr(item, f))
        if missing > 0.2:
            problems.append(f"{missing:.0%} of cars have no {field}")

    # 3. Values must be plausible.
    this_year = date.today().year
    bad_price = share(lambda item: item.price is not None and not MIN_PRICE <= item.price <= MAX_PRICE)
    if bad_price > 0.1:
        problems.append(f"{bad_price:.0%} of prices are outside ₹50,000–₹2 crore (unit change?)")
    bad_year = share(lambda item: item.year is not None and not 1995 <= item.year <= this_year + 1)
    if bad_year > 0.1:
        problems.append(f"{bad_year:.0%} of years are implausible")
    bad_km = share(lambda item: item.km is not None and not 0 <= item.km <= MAX_KM)
    if bad_km > 0.1:
        problems.append(f"{bad_km:.0%} of kilometre readings are implausible")

    # 4. The reader must still recognise transmissions and the right model.
    unknown_tx = share(lambda item: item.transmission not in TRANSMISSIONS)
    if unknown_tx > 0:
        problems.append(f"{unknown_tx:.0%} of cars have an unrecognised transmission code")
    wrong_model = share(lambda item: item.make.lower() != make.lower() or item.model.lower() != model.lower())
    if wrong_model > 0:
        problems.append(f"{wrong_model:.0%} of cars are not {make} {model}")

    # 5. All prices identical usually means a placeholder was read, not prices.
    prices = {item.price for item in listings if item.price}
    if n >= 5 and len(prices) == 1:
        problems.append("every car has the same price (placeholder read instead of prices?)")

    return problems


def check_against_history(listings: list[Listing], previous: dict[str, int]) -> list[str]:
    """
    Compare with prices we saw last time for the same cars.

    `previous` maps listing id ("source:source_id") to last known price.
    Real price changes are small; a majority of cars jumping by more than 40%
    means we are reading the wrong number (e.g. EMI instead of price).
    """
    pairs = [
        (item.price, previous[f"{item.source}:{item.source_id}"])
        for item in listings
        if item.price and previous.get(f"{item.source}:{item.source_id}")
    ]
    if len(pairs) < 3:
        return []
    jumps = sum(1 for now, before in pairs if abs(now - before) / before > 0.4)
    if jumps / len(pairs) > 0.5:
        return [f"{jumps} of {len(pairs)} known cars changed price by more than 40% since the last check"]
    return []
