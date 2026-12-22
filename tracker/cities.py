"""
Cities the tracker can watch, with each marketplace's name for the city and
the nearby cities a watch can include.

A site that has no page for a city is marked None and simply skipped there
(for example CarWale has no used-car pages for Bokaro or Dhanbad).

To add a city: check that https://www.cars24.com/buy-used-kia-sonet-cars-<slug>/
and https://www.carwale.com/used/<slug>/kia-sonet/ list cars in that city,
then add it here and to web/src/lib/cities.ts.
"""

from __future__ import annotations

CITIES: dict[str, dict] = {
    "Bangalore": {"cars24": "bangalore", "carwale": "bangalore", "nearby": []},
    # Ranchi with the Jharkhand cities within about 2.5 hours' drive that the sites cover.
    "Ranchi": {"cars24": "ranchi", "carwale": "ranchi", "nearby": ["Jamshedpur", "Bokaro", "Dhanbad"]},
    "Jamshedpur": {"cars24": "jamshedpur", "carwale": "jamshedpur", "nearby": ["Ranchi"]},
    "Bokaro": {"cars24": "bokaro", "carwale": None, "nearby": ["Ranchi", "Dhanbad"]},
    "Dhanbad": {"cars24": "dhanbad", "carwale": None, "nearby": ["Bokaro"]},
}


def site_slug(city: str, source: str) -> str | None:
    """The site's name for the city in its addresses, or None if it has no pages for it."""
    info = next((v for k, v in CITIES.items() if k.lower() == city.lower()), None)
    if info is None:
        return city.lower().replace(" ", "-")  # unknown city: try the plain name
    return info.get(source)


def watch_cities(w: dict) -> list[str]:
    """The city a watch is for, plus its nearby cities when it includes them."""
    city = w["city"]
    info = next((v for k, v in CITIES.items() if k.lower() == city.lower()), {})
    extra = info.get("nearby", []) if w.get("include_nearby", True) else []
    return [city, *[c for c in extra if c.lower() != city.lower()]]
