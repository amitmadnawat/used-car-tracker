"""
Read every current listing of one model in one city from each site.

Watches for the same model are grouped, so each model page is read once per
run however many people watch it. Only the model's own pages are read (never
"all cars" pages), and only as many pages as needed to see every car.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field

from .fetch import Fetcher
from .models import Listing
from .reference import resolve_transmission
from . import cities
from .sources import cars24, carwale
from .validate import check_page

log = logging.getLogger(__name__)

# Safety limits so a misbehaving page can never cause a long crawl.
MAX_CARWALE_BATCHES = 12  # about 290 cars
MAX_CARS24_YEAR_PAGES = 21


@dataclass
class PageResult:
    """One page as read, kept so a failing page can be quarantined with its raw content."""

    url: str
    body: str
    problems: list[str]
    count: int


@dataclass
class SourceResult:
    source: str
    listings: list[Listing] = field(default_factory=list)
    pages: list[PageResult] = field(default_factory=list)
    complete: bool = True  # False if some cars could not be reached

    @property
    def problems(self) -> list[str]:
        return [f"{p.url}: {msg}" for p in self.pages for msg in p.problems]

    @property
    def ok(self) -> bool:
        return not self.problems


@dataclass
class ModelGroup:
    city: str  # "Bangalore"
    make: str
    model: str
    slugs: dict  # {"carwale": "kia-sonet", "cars24": "kia-sonet"}
    years: set[int]


def city_slug(city: str, source: str) -> str | None:
    return cities.site_slug(city, source)


def read_cars24(f: Fetcher, g: ModelGroup) -> SourceResult:
    res = SourceResult("cars24")
    slug = g.slugs.get("cars24")
    city = city_slug(g.city, "cars24")
    if not slug or not city:
        res.complete = False  # nothing read here, so nothing can be judged gone
        return res
    seen: dict[str, Listing] = {}

    def read(url: str) -> cars24.SearchPage:
        resp = f.get(url)
        body = resp.text
        if resp.status_code == 404:
            # No page for this model in this city or year (no used cars there yet): nothing to read.
            res.pages.append(PageResult(url, body, [], 0))
            return cars24.SearchPage([], 0, 1)
        page = cars24.parse_search(body, g.make, g.model, g.city)
        problems = check_page(page.listings, page.total, g.make, g.model)
        res.pages.append(PageResult(url, body, problems, len(page.listings)))
        if not problems:
            for item in page.listings:
                seen.setdefault(item.source_id, item)
        return page

    first = read(cars24.page_url(slug, city))
    if first.complete or not res.ok:
        res.listings = list(seen.values())
        return res

    # More cars than one page shows: read the year pages the watches need.
    for year in sorted(g.years)[:MAX_CARS24_YEAR_PAGES]:
        page = read(cars24.page_url(slug, city, year))
        if not page.complete:
            res.complete = False  # over ~20 cars in a single year
    if g.years:
        res.listings = [item for item in seen.values() if item.year in g.years or item.year is None]
    else:
        res.listings = list(seen.values())
        res.complete = False
    return res


def read_carwale(f: Fetcher, g: ModelGroup) -> SourceResult:
    res = SourceResult("carwale")
    slug = g.slugs.get("carwale")
    city = city_slug(g.city, "carwale")
    if not slug or not city:
        res.complete = False  # nothing read here, so nothing can be judged gone
        return res
    url = carwale.page_url(slug, city)
    resp = f.get(url)
    body = resp.text
    if resp.status_code == 404 or f"/used/{city}/{slug}/" not in (getattr(resp, "url", None) or url):
        # No page for this model in this city (redirected to the city's general page): no cars.
        res.pages.append(PageResult(url, body, [], 0))
        return res
    page = carwale.parse_search(body, g.make, g.model, g.city)
    problems = check_page(page.listings, page.total, g.make, g.model)
    res.pages.append(PageResult(url, body, problems, len(page.listings)))
    if problems:
        return res

    seen = {item.source_id: item for item in page.listings}
    next_url, batches = page.next_url, 1
    while next_url and len(seen) < (page.total or 0) and batches < MAX_CARWALE_BATCHES:
        resp = f.get(next_url, referer=url, accept_json=True)
        try:
            data = resp.json()
        except ValueError:
            res.pages.append(PageResult(next_url, resp.text, ["load-more response was not JSON"], 0))
            break
        more = carwale.parse_more(data, g.make, g.model, g.city)
        before = len(seen)
        for item in more.listings:
            seen.setdefault(item.source_id, item)
        batches += 1
        if len(seen) == before:
            break  # no new cars: stop rather than loop
        next_url = more.next_url
    res.complete = len(seen) >= (page.total or 0) * 0.9
    res.listings = list(seen.values())
    return res


READERS = {"cars24": read_cars24, "carwale": read_carwale}


def collect(f: Fetcher, g: ModelGroup, sources: list[str]) -> list[SourceResult]:
    """Read the model from each source. One site failing never stops the others."""
    results = []
    for name in sources:
        try:
            r = READERS[name](f, g)
        except Exception as exc:  # network trouble, blocked, unexpected page
            log.exception("%s failed for %s %s", name, g.make, g.model)
            r = SourceResult(name, pages=[PageResult(f"{name}:{g.make} {g.model}", "", [f"error: {exc}"], 0)])
        r.listings = [resolve_transmission(item) for item in r.listings]
        log.info("%s %s %s: %d cars, ok=%s", name, g.make, g.model, len(r.listings), r.ok)
        results.append(r)
    return results
