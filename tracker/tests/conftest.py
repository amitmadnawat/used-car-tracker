"""Shared test helpers: a fake fetcher that serves saved pages instead of the internet."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

FIXTURES = Path(__file__).parent / "fixtures"


class FakeResponse:
    def __init__(self, text: str, status: int = 200):
        self.text = text
        self.status_code = status
        self.ok = status < 400

    def json(self):
        return json.loads(self.text)


class FakeFetcher:
    """Serves fixture files for URLs containing a given fragment."""

    def __init__(self, routes: dict[str, str]):
        self.routes = routes
        self.requested: list[str] = []

    def get(self, url, referer=None, accept_json=False, retries=2):
        self.requested.append(url)
        for fragment, name in self.routes.items():
            if fragment in url:
                if name.startswith(("{", "<")):
                    return FakeResponse(name)  # inline body
                return FakeResponse((FIXTURES / name).read_text(encoding="utf-8"))
        return FakeResponse('{"stocks": [], "nextPageUrl": null}' if accept_json else "<html></html>")


SONET_ROUTES = {
    "buy-used-kia-sonet-2022-cars-bangalore": "cars24_sonet_2022_blr.html",
    "buy-used-kia-sonet-cars-bangalore": "cars24_sonet_blr.html",
    "/api/stocks/?pn=2": "cw_api_p2.json",
    "/used/bangalore/kia-sonet/": "carwale_sonet_blr.html",
}


@pytest.fixture
def html():
    return lambda name: (FIXTURES / name).read_text(encoding="utf-8")


@pytest.fixture
def sonet_fetcher():
    return FakeFetcher(dict(SONET_ROUTES))
