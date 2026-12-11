"""
Reader health check: read one popular model from every site and run the same
checks a normal run uses. Exits with an error if any site fails, so the weekly
workflow can open a repair issue even when no watch uses that site.

    python -m tracker.health
"""

from __future__ import annotations

import logging
import sys

from .collect import ModelGroup, collect
from .fetch import Fetcher
from .run import SOURCES, load_catalogue

# Plenty of listings on every site, all year round.
PROBE = ("Bangalore", "Maruti Suzuki", "Swift")


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    city, make, model = PROBE
    slugs = load_catalogue()[(make.lower(), model.lower())]
    group = ModelGroup(city, make, model, slugs, years=set())
    failed = False
    for res in collect(Fetcher(), group, SOURCES):
        status = "OK" if res.ok and res.listings else "FAILED"
        print(f"{res.source}: {status}, {len(res.listings)} cars")
        for p in res.problems:
            print(f"  - {p}")
        failed |= status != "OK"
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
