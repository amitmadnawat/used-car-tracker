"""Reading single car pages and trim features (slim extracts of real pages)."""

from tracker.details import check_listings
from tracker.features import parse_versions
from tracker.sources import cars24, carwale
from tracker.store import MemoryStore

from .conftest import FIXTURES, FakeFetcher, FakeResponse


def test_cars24_detail(html):
    d = cars24.parse_detail(html("cars24_detail.html"), "11108471164")
    assert d.status == "available" and d.price == 1081788
    assert len(d.images) == 5 and all(u.startswith("https://media.cars24.com/") for u in d.images)
    assert "ABS - Anti-lock Braking System" in d.features
    assert d.facts.get("Reg. year") == "May 2022"
    assert not any("Reg number" in k for k in d.facts)  # personal details are not kept


def test_cars24_booked_car_is_reserved(html):
    page = html("cars24_detail.html").replace('subStatus\\":\\"AVAILABLE', 'subStatus\\":\\"BOOKED')
    assert cars24.parse_detail(page, "11108471164").status == "reserved"


def test_carwale_detail(html):
    d = carwale.parse_detail(html("carwale_detail.html"), "jf1rhcit")
    assert d.status == "available" and d.price == 850000
    assert len(d.images) == 3
    assert "Roof Rails" in d.features and not any(f.startswith("Sunroof") for f in d.features)  # "No" items dropped
    assert d.facts["Insurance"] == "Expired"


def test_carwale_sold(html):
    page = html("carwale_detail.html").replace('isSold\\":false', 'isSold\\":true')
    assert carwale.parse_detail(page, "jf1rhcit").status == "sold"


def test_unrecognised_page_changes_nothing_but_redirect_means_gone():
    row = {"id": "carwale:jf1rhcit", "source": "carwale", "source_id": "jf1rhcit", "url": "https://www.carwale.com/used/bangalore/kia-sonet/jf1rhcit/", "price": 900000, "status": "available"}
    store = MemoryStore(data={"listings": [dict(row)]})
    # A redesigned page we can't read: nothing is changed.
    assert check_listings(store, FakeFetcher({"jf1rhcit": "<html></html>"}), [row]) == (0, 0, 0)
    assert store.t["listings"][0]["status"] == "available"

    # The link now lands on the search page: the car is gone.
    class Redirect(FakeFetcher):
        def get(self, url, **kw):
            r = FakeResponse("<html></html>")
            r.url = "https://www.carwale.com/used/bangalore/kia-sonet/"
            return r

    assert check_listings(store, Redirect({}), [row]) == (1, 0, 1)
    assert store.t["listings"][0]["status"] == "removed"
    assert store.t["listing_status"][-1]["status"] == "removed"


def test_detail_price_change_goes_into_history(html):
    row = {"id": "carwale:jf1rhcit", "source": "carwale", "source_id": "jf1rhcit", "url": "https://www.carwale.com/used/bangalore/kia-sonet/jf1rhcit/", "price": 900000, "status": "available"}
    store = MemoryStore(data={"listings": [dict(row)]})
    assert check_listings(store, FakeFetcher({"jf1rhcit": "carwale_detail.html"}), [row]) == (1, 1, 0)
    saved = store.t["listings"][0]
    assert saved["price"] == 850000 and len(saved["images"]) == 3 and saved["checked_at"]
    assert store.t["listing_prices"][-1]["price"] == 850000


def test_trim_features():
    versions = parse_versions((FIXTURES / "carwale_trim_page.html").read_text(encoding="utf-8"), "sonet")
    by_trim = {v["trim"]: v for v in versions}
    assert set(by_trim) == {"HTE", "HTK Plus", "GTX Plus"}
    assert by_trim["HTE"]["features"]["Cruise Control"] == "No"
    assert by_trim["GTX Plus"]["features"]["Cruise Control"] == "Yes"
    assert by_trim["GTX Plus"]["gearbox"] == "DCT"
    assert "Fuel Type" not in by_trim["HTE"]["features"]


def test_generations_with_their_own_pictures():
    from tracker.features import parse_generation

    now = parse_generation((FIXTURES / "carwale_gen_sonet.html").read_text(encoding="utf-8"), "sonet")
    assert now["from"] == "2024-04-03" and now["to"] is None and now["previous"] == "sonet-2024-2024"
    assert "Glacier White Pearl" in [c["name"] for c in now["colours"]]
    old = parse_generation((FIXTURES / "carwale_gen_sonet_2020_2022.html").read_text(encoding="utf-8"), "sonet-2020-2022")
    assert (old["from"], old["to"], old["previous"]) == ("2020-09-18", "2022-04-05", None)
    assert all(c["image"].startswith("https://imgd.aeplcdn.com/664x374/n/") for c in old["colours"])  # relative paths made absolute


def test_generations_are_fetched_once_even_when_features_are_fresh():
    from tracker import run as tracker_run
    from tracker.collect import ModelGroup
    from tracker.store import MemoryStore
    from tracker.tests.conftest import FakeFetcher

    store = MemoryStore()
    store.save_model_features("Kia", "Sonet", [{"name": "HTX"}])  # read today, before generations existed
    gen_now = (FIXTURES / "carwale_gen_sonet.html").read_text(encoding="utf-8").replace("sonet-2024-2024", "sonet-2020-2022")
    fetcher = FakeFetcher({
        "/kia-cars/sonet-2020-2022/": "carwale_gen_sonet_2020_2022.html",
        "/htk-plus/": "carwale_trim_page.html",
        "/kia-cars/sonet/": gen_now.replace("<html>", '<html>"trimMaskingName":"htk-plus"', 1),  # model page; checked last
    })
    group = ModelGroup("Bangalore", "Kia", "Sonet", {"carwale": "kia-sonet"}, set())
    tracker_run.refresh_features(store, fetcher, group)
    gens = store.t["model_features"][0]["generations"]
    assert [g["slug"] for g in gens] == ["sonet", "sonet-2020-2022"]
    asked = len(fetcher.requested)
    tracker_run.refresh_features(store, fetcher, group)
    assert len(fetcher.requested) == asked  # fresh and complete: nothing fetched
