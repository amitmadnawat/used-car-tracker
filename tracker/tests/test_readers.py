"""Readers must keep understanding the saved marketplace pages."""

import json

from tracker.models import normalise_transmission, parse_rupees
from tracker.reference import resolve_transmission
from tracker.sources import cars24, carwale
from tracker.tests.conftest import FIXTURES
from tracker.validate import check_page


def test_cars24_model_page(html):
    page = cars24.parse_search(html("cars24_sonet_blr.html"), "Kia", "Sonet")
    assert page.total == 49 and page.pages == 3
    assert len(page.listings) == 20
    assert not page.complete
    first = page.listings[0]
    assert first.source == "cars24" and first.url.startswith("https://www.cars24.com/")
    assert all(item.model == "Sonet" for item in page.listings)
    assert check_page(page.listings, page.total, "Kia", "Sonet") == []


def test_cars24_year_page_is_complete(html):
    page = cars24.parse_search(html("cars24_sonet_2022_blr.html"), "Kia", "Sonet")
    assert page.complete and len(page.listings) == 11
    assert {item.year for item in page.listings} == {2022}


def test_cars24_known_listing_fields(html):
    page = cars24.parse_search(html("cars24_sonet_2022_blr.html"), "Kia", "Sonet")
    car = next(item for item in page.listings if item.source_id == "11108471164")
    assert car.price == 1076768 and car.km == 37532 and car.owners == 1
    assert car.fuel == "Diesel" and car.transmission == "AT_UNKNOWN"
    # "1.5 AT" on a diesel Sonet is a torque-converter automatic.
    assert resolve_transmission(car).transmission == "TC_AT"


def test_carwale_model_page(html):
    page = carwale.parse_search(html("carwale_sonet_blr.html"), "Kia", "Sonet")
    assert page.total == 73 and len(page.listings) == 25
    assert page.next_url and "/api/stocks/?pn=2" in page.next_url
    assert any(item.market_price for item in page.listings)
    assert check_page(page.listings, page.total, "Kia", "Sonet") == []


def test_carwale_load_more_batch():
    data = json.loads((FIXTURES / "cw_api_p2.json").read_text())
    page = carwale.parse_more(data, "Kia", "Sonet")
    assert len(page.listings) == 24
    assert "pn=3" in page.next_url


def test_carwale_known_listing(html):
    page = carwale.parse_search(html("carwale_sonet_blr.html"), "Kia", "Sonet")
    car = next(item for item in page.listings if item.source_id == "xhi3jajr")
    assert car.price == 912000 and car.transmission == "TC_AT" and car.seller_type == "dealer"


def test_transmission_words():
    assert normalise_transmission("Automatic (TC)") == "TC_AT"
    assert normalise_transmission("1.0 Turbo DCT") == "DCT"
    assert normalise_transmission("Manual") == "MT"
    assert normalise_transmission("iMT") == "IMT"
    assert normalise_transmission("CVT") == "CVT"
    assert normalise_transmission("AMT") == "AMT"


def test_parse_rupees():
    assert parse_rupees("₹10.77 Lakh") == 1077000
    assert parse_rupees("9,12,000") == 912000
