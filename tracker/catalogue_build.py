"""
Build the car catalogue that powers the website's dropdowns.

The catalogue lists brands → models → variants, plus the filter options
(fuel, transmission, body type, owners, ...) the marketplaces themselves use.
It is built from the marketplaces' own filter menus, so names match what the
sites list, and each model records its URL slug on every source.

Run it occasionally (for example monthly) to pick up new models:

    python -m tracker.catalogue_build --out catalogue/catalogue.json

Brands are ranked by how many used cars are listed across several large
cities, and the top 20 are kept (see TOP_BRANDS_LIMIT and EXCLUDED_BRANDS).
"""

from __future__ import annotations

import argparse
import json
import logging
import re
from collections import defaultdict
from datetime import date

from .fetch import Fetcher
from . import cities
from .sources import carwale, cars24

log = logging.getLogger(__name__)

# Cities whose CarWale filter menus are merged, so models that are rare in
# one city still make it into the catalogue.
CATALOGUE_CITIES = ["bangalore", "mumbai", "new-delhi", "chennai", "hyderabad", "pune"]

TOP_BRANDS_LIMIT = 20

# Brands whose used cars are almost all priced above ₹50 lakh.
EXCLUDED_BRANDS = {
    "Aston Martin", "Bentley", "Ferrari", "Lamborghini", "Land Rover", "Lexus",
    "Maserati", "McLaren", "Porsche", "Rolls-Royce", "Jaguar", "Bugatti",
}

# Spelling differences between CarWale (our catalogue spelling) and Cars24.
CARS24_MAKE_ALIASES = {"maruti suzuki": "maruti", "mercedes-benz": "mercedes benz", "land rover": "landrover"}

FILTER_OPTIONS = {
    "fuel": ["Petrol", "Diesel", "CNG", "LPG", "Hybrid", "Electric"],
    "transmission": [
        {"value": "TC_AT", "label": "Automatic (torque converter)"},
        {"value": "DCT", "label": "Automatic (dual-clutch / DSG)"},
        {"value": "CVT", "label": "Automatic (CVT / IVT)"},
        {"value": "AMT", "label": "Automatic (AMT)"},
        {"value": "EV", "label": "Automatic (electric)"},
        {"value": "IMT", "label": "Clutchless manual (iMT)"},
        {"value": "MT", "label": "Manual"},
    ],
    "body_type": ["Hatchback", "Sedan", "Compact SUV", "SUV", "MUV", "Coupe", "Convertible", "Pickup", "Minivan"],
    "owners": [{"value": 1, "label": "1st owner"}, {"value": 2, "label": "2nd owner"}, {"value": 3, "label": "3rd owner or more"}],
    "seller_type": [{"value": "platform", "label": "Certified platform stock"}, {"value": "dealer", "label": "Dealer"}, {"value": "individual", "label": "Individual"}],
    "colour": ["White", "Silver", "Grey", "Black", "Red", "Blue", "Brown", "Beige", "Green", "Orange", "Yellow", "Maroon", "Purple", "Gold"],
    "seats": [4, 5, 6, 7, 8, 9],
    "km_max": [10000, 20000, 30000, 40000, 50000, 60000, 75000, 100000, 150000],
    "year_range": [date.today().year - 20, date.today().year],
    "price_range": [100000, 5000000],
    "features": [
        "Sunroof", "Panoramic sunroof", "Ventilated front seats", "Automatic climate control",
        "Cruise control", "Adaptive cruise control", "Wireless Android Auto / CarPlay",
        "Android Auto / CarPlay", "Wireless charger", "Powered driver seat", "Premium audio",
        "360 camera", "Rear camera", "Paddle shifters", "Leather seats", "Alloy wheels",
        "Push button start", "ADAS",
    ],
}


def norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


def build(fetcher: Fetcher) -> dict:
    # 1. CarWale filter menus from several cities: brand → model → variants.
    makes: dict[str, dict] = {}
    for city in CATALOGUE_CITIES:
        url = f"{carwale.BASE}/used/{city}/"
        resp = fetcher.get(url)
        if resp.status_code != 200:
            log.warning("CarWale %s returned %s", city, resp.status_code)
            continue
        for m in carwale.parse_manufacturers(resp.text):
            entry = makes.setdefault(
                m["name"],
                {"name": m["name"], "carwale_slug": m["maskingName"], "luxury": m.get("isLuxury", False), "listings": 0, "models": {}},
            )
            entry["listings"] += m.get("subText") or 0
            for root in m.get("roots", []):
                model = entry["models"].setdefault(
                    root["name"],
                    {"name": root["name"], "carwale_slug": norm(root["name"]).replace(" ", "-"), "listings": 0, "variants": set()},
                )
                model["listings"] += root.get("subText") or 0
                for trim in root.get("trims", []):
                    model["variants"].add(trim["name"].strip())

    # 2. Cars24's Bangalore filter menu: which models Cars24 has, and their slugs.
    resp = fetcher.get(f"{cars24.BASE}/buy-used-cars-bangalore/")
    c24_makes = cars24.parse_make_model_filter(resp.text) if resp.status_code == 200 else []
    c24_by_make = {norm(m["name"]): m for m in c24_makes}

    # 3. Rank brands and keep the top 20 that sell mostly under ₹50 lakh.
    ranked = sorted(
        (m for m in makes.values() if m["name"] not in EXCLUDED_BRANDS),
        key=lambda m: -m["listings"],
    )[:TOP_BRANDS_LIMIT]

    brands = []
    for m in ranked:
        key = norm(m["name"])
        c24 = c24_by_make.get(CARS24_MAKE_ALIASES.get(key, key)) or c24_by_make.get(key)
        c24_models = {norm(x["name"]): x for x in (c24["models"] if c24 else [])}
        models = []
        for model in sorted(m["models"].values(), key=lambda x: (-x["listings"], x["name"])):
            c24_model = c24_models.get(norm(model["name"]))
            models.append(
                {
                    "name": model["name"],
                    "listings": model["listings"],
                    "variants": sorted(model["variants"]),
                    "slugs": {
                        "carwale": f"{m['carwale_slug']}-{model['carwale_slug']}",
                        "cars24": f"{cars24.slug(c24['value'])}-{cars24.slug(c24_model['value'])}" if c24 and c24_model else None,
                    },
                }
            )
        # Models Cars24 has that CarWale's menus didn't mention.
        known = {norm(x["name"]) for x in models}
        for key2, c24_model in c24_models.items():
            if key2 not in known:
                models.append(
                    {
                        "name": c24_model["name"].title() if c24_model["name"].isupper() else c24_model["name"],
                        "listings": c24_model["count"],
                        "variants": [],
                        "slugs": {"carwale": None, "cars24": f"{cars24.slug(c24['value'])}-{cars24.slug(c24_model['value'])}"},
                    }
                )
        brands.append({"name": m["name"], "listings": m["listings"], "luxury": m["luxury"], "models": models})

    return {
        "generated": date.today().isoformat(),
        "sources": ["carwale", "cars24"],
        "cities": list(cities.CITIES),
        "brands": brands,
        "filters": FILTER_OPTIONS,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    parser.add_argument("--out", default="catalogue/catalogue.json")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    catalogue = build(Fetcher())
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(catalogue, fh, indent=1, ensure_ascii=False)
    n_models = sum(len(b["models"]) for b in catalogue["brands"])
    n_variants = sum(len(m["variants"]) for b in catalogue["brands"] for m in b["models"])
    log.info("wrote %s: %d brands, %d models, %d variants", args.out, len(catalogue["brands"]), n_models, n_variants)


if __name__ == "__main__":
    main()
