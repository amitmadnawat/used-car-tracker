"""End-to-end runs against saved pages, with an in-memory database."""

import json
from dataclasses import replace

import pytest

from tracker import import_notes, run as tracker_run
from tracker.flags import close_limit, flag_for, needs_alert, rupees
from tracker.sources import cars24
from tracker.store import MemoryStore
from tracker.tests.conftest import FIXTURES, FakeFetcher, SONET_ROUTES
from tracker.validate import check_against_history, check_page

USER = "00000000-0000-0000-0000-000000000001"

WATCH = {
    "id": "w1",
    "user_id": USER,
    "name": "Sonet diesel AT",
    "active": True,
    "priority": "high",
    "city": "Bangalore",
    "make": "Kia",
    "model": "Sonet",
    "variants": [],
    "year_from": 2022,
    "year_to": 2022,
    "fuels": ["Diesel"],
    "transmissions": ["TC_AT"],
    "km_max": 65000,
    "owners_max": 2,
    "seller_types": [],
    "price_min": 800000,
    "price_max": 1400000,
    "alert_price": 1000000,
    "close_band_pct": 10,
    "last_checked_at": None,
}

PROFILE = {"id": USER, "name": "Test", "alert_email": "test@example.com", "email_alerts": True, "telegram_chat_id": "42", "telegram_alerts": True, "telegram_link_code": "abc123"}


@pytest.fixture
def store():
    return MemoryStore(data={"watches": [dict(WATCH)], "profiles": [dict(PROFILE)]})


@pytest.fixture(autouse=True)
def no_messages(monkeypatch):
    """Capture alerts instead of sending them. Records one entry per email."""
    sent, chats = [], []
    monkeypatch.setenv("SMTP_USER", "x")
    monkeypatch.setenv("SMTP_PASSWORD", "x")
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "x")
    monkeypatch.setattr(tracker_run.notify, "link_telegram_chats", lambda store: 0)
    monkeypatch.setattr(tracker_run.notify, "send_email", lambda to, subj, text, body, dry_run=False: sent.append(text) or True)
    monkeypatch.setattr(tracker_run.notify, "send_telegram", lambda chat, text, dry_run=False: chats.append(text) or True)
    return sent


def test_rupee_format():
    assert rupees(1077000) == "₹10,77,000"
    assert rupees(912000) == "₹9,12,000"


def test_first_run_saves_flags_and_alerts(store, no_messages, tmp_path):
    report = tracker_run.run(store, ["high"], fetcher=FakeFetcher(dict(SONET_ROUTES)), quarantine_dir=tmp_path)
    assert report.problems == []
    ids = {r["id"] for r in store.t["listings"]}
    # Cars24: model page (20) + 2022 page; CarWale: page + one load-more batch.
    assert "cars24:11108471164" in ids and "carwale:xhi3jajr" in ids
    assert report.new == len(ids)
    flagged = {f["listing_id"]: f for f in store.t["flags"]}
    assert "cars24:10014478124" in flagged  # ₹9.72L diesel AT 2022: in range
    assert flagged["cars24:10014478124"]["kind"] == "in_range"
    assert "cars24:11108471164" in flagged and flagged["cars24:11108471164"]["kind"] == "close"  # ₹10.77L
    assert len(no_messages) == 1  # one bundled email
    assert all(f["notified_at"] for f in store.t["flags"] if f["listing_id"] in flagged)
    assert store.t["watches"][0]["last_checked_at"]


def test_imported_notes_only_on_exact_listing(store, tmp_path, monkeypatch):
    notes = {"listings": [
        {"source": "cars24", "listing_id": "10014478124", "price_history": [{"date": "2026-12-09", "price": 982000}, {"date": "2099-01-01", "price": 1}]},
        {"source": "cars24", "listing_id": "not-on-site", "price_history": [{"date": "2026-12-09", "price": 900000}]},
    ]}
    monkeypatch.setenv("PRICE_NOTES_JSON", json.dumps(notes))
    monkeypatch.setattr(import_notes, "NOTES", tmp_path / "absent.json")
    tracker_run.run(store, ["high"], fetcher=FakeFetcher(dict(SONET_ROUTES)), quarantine_dir=tmp_path)
    imported = [p for p in store.t["listing_prices"] if p["origin"] == "imported"]
    # Only the earlier note, only on the exact listing, never creating listings.
    assert [(p["listing_id"], p["price"]) for p in imported] == [("cars24:10014478124", 982000)]
    assert not any(r["id"] == "cars24:not-on-site" for r in store.t["listings"])


def test_second_run_no_repeat_alert_then_price_drop_alerts(store, no_messages, tmp_path):
    f = FakeFetcher(dict(SONET_ROUTES))
    tracker_run.run(store, ["high"], fetcher=f, quarantine_dir=tmp_path)
    tracker_run.run(store, ["high"], fetcher=FakeFetcher(dict(SONET_ROUTES)), quarantine_dir=tmp_path)
    assert len(no_messages) == 1, "unchanged cars must not be alerted twice"

    # Simulate a price drop on one flagged car by editing the saved pages.
    routes = dict(SONET_ROUTES)
    for fragment in ("buy-used-kia-sonet-2022-cars-bangalore", "buy-used-kia-sonet-cars-bangalore"):
        page = (FIXTURES / routes[fragment]).read_text()
        routes[fragment] = page.replace("1076768", "1049000")
    report = tracker_run.run(store, ["high"], fetcher=FakeFetcher(routes), quarantine_dir=tmp_path)
    assert report.price_changes >= 1
    assert len(no_messages) == 2
    assert "Price dropped" in no_messages[-1]


def test_broken_page_is_quarantined_not_saved(store, tmp_path):
    routes = dict(SONET_ROUTES)
    routes["/used/bangalore/kia-sonet/"] = "changed_layout.html"  # page without listing data
    report = tracker_run.run(store, ["high"], fetcher=FakeFetcher(routes), quarantine_dir=tmp_path)
    assert report.problems
    assert not any(r["source"] == "carwale" for r in store.t["listings"])
    assert any(r["source"] == "cars24" for r in store.t["listings"]), "a healthy site still saves"
    assert (tmp_path / "report.md").exists()
    assert any(p.suffix == ".html" for p in tmp_path.iterdir())


def test_missing_cars_marked_removed_after_two_complete_checks(store, tmp_path):
    tracker_run.run(store, ["high"], fetcher=FakeFetcher(dict(SONET_ROUTES)), quarantine_dir=tmp_path)
    # Pretend one 2022 car vanished: remove its id from the page twice.
    store.t["listings"].append({**next(r for r in store.t["listings"] if r["source"] == "cars24"), "id": "cars24:gone", "source_id": "gone", "status": "available", "year": 2022})
    for _ in range(2):
        tracker_run.run(store, ["high"], fetcher=FakeFetcher(dict(SONET_ROUTES)), quarantine_dir=tmp_path)
    gone = next(r for r in store.t["listings"] if r["id"] == "cars24:gone")
    assert gone["status"] == "removed"


def test_flags_of_gone_cars_are_kept_as_history(store, tmp_path):
    tracker_run.run(store, ["high"], fetcher=FakeFetcher(dict(SONET_ROUTES)), quarantine_dir=tmp_path)
    flagged = store.t["flags"][0]["listing_id"]
    car = next(r for r in store.t["listings"] if r["id"] == flagged)
    car["status"] = "sold"  # e.g. a car page said "sold"
    current = [r for r in store.t["listings"] if r["status"] not in ("sold", "removed")]
    tracker_run.update_flags(store, store.active_watches(), current, set(), tracker_run.RunReport())
    assert any(f["listing_id"] == flagged for f in store.t["flags"])


def test_priority_tiers():
    ws = [dict(WATCH, id="h", priority="high", last_checked_at="x"), dict(WATCH, id="n", priority="normal", last_checked_at="x"), dict(WATCH, id="new", priority="low", last_checked_at=None)]
    assert [w["id"] for w in tracker_run.due_watches(ws, ["high"])] == ["h", "new"]
    from datetime import datetime
    assert tracker_run.tiers_for_now(datetime(2026, 1, 1, 3, 30)) == ["high", "normal", "low"]
    assert tracker_run.tiers_for_now(datetime(2026, 1, 1, 13, 30)) == ["high", "normal"]
    assert tracker_run.tiers_for_now(datetime(2026, 1, 1, 7, 30)) == ["high"]


def test_checks_catch_bad_data(html):
    page = cars24.parse_search(html("cars24_sonet_2022_blr.html"), "Kia", "Sonet")
    good = page.listings
    assert check_page(good, page.total, "Kia", "Sonet") == []
    assert check_page([], 11, "Kia", "Sonet")
    in_paise = [replace(x, price=x.price * 100) for x in good]
    assert any("outside" in p for p in check_page(in_paise, 11, "Kia", "Sonet"))
    same = [replace(x, price=500000) for x in good]
    assert any("same price" in p for p in check_page(same, 11, "Kia", "Sonet"))
    prev = {f"cars24:{x.source_id}": x.price for x in good}
    emi = [replace(x, price=x.price // 50) for x in good]
    assert check_against_history(emi, prev)
    assert check_against_history(good, prev) == []


def test_flag_rules():
    item = {"id": "x", "make": "Kia", "model": "Sonet", "year": 2022, "fuel": "Diesel", "transmission": "TC_AT", "km": 30000, "owners": 1, "price": 1050000, "status": "available"}
    assert close_limit(WATCH) == 1100000
    f = flag_for(WATCH, item, previous_price=1090000, is_new=False)
    assert f.kind == "close" and any("dropped" in r for r in f.reasons)
    assert flag_for(WATCH, dict(item, price=1200000), None, False) is None
    assert flag_for(WATCH, dict(item, transmission="DCT"), None, False) is None
    assert flag_for(WATCH, dict(item, price=950000), None, True).kind == "in_range"
    assert needs_alert(f, item, None, False)
    assert not needs_alert(f, item, 1050000, True)
    assert needs_alert(f, dict(item, price=1000000), 1050000, True)
    assert not needs_alert(f, dict(item, status="reserved"), None, False)


def test_alert_channels_respect_profile_settings(store, no_messages, tmp_path, monkeypatch):
    chats = []
    monkeypatch.setattr(tracker_run.notify, "send_telegram", lambda chat, text, dry_run=False: chats.append((chat, text)) or True)
    store.t["profiles"][0]["email_alerts"] = False
    tracker_run.run(store, ["high"], fetcher=FakeFetcher(dict(SONET_ROUTES)), quarantine_dir=tmp_path)
    assert no_messages == [], "email is off for this person"
    assert len(chats) == 1 and chats[0][0] == "42"
    assert "View listing" in chats[0][1]


def test_no_channel_means_no_alert_but_flags_stay(store, no_messages, tmp_path):
    store.t["profiles"][0].update(email_alerts=False, telegram_chat_id=None)
    report = tracker_run.run(store, ["high"], fetcher=FakeFetcher(dict(SONET_ROUTES)), quarantine_dir=tmp_path)
    assert report.alerts_sent == 0 and store.t["flags"]
    assert not any(f["notified_at"] for f in store.t["flags"])


def test_email_content():
    from tracker import notify
    car = {"year": 2022, "make": "Kia", "model": "Sonet", "variant": "GTX Plus 1.5 AT", "price": 972000, "km": 62363, "fuel": "Diesel", "source": "cars24", "url": "https://www.cars24.com/x/", "image_url": None}
    item = {"listing": car, "flag": {"kind": "in_range", "reasons": ["Price dropped ₹10,000", "₹28,000 under your alert price"]}}
    text, body = notify.compose_email("Amit", [item], "https://example.org")
    assert "Hi Amit" in text and "₹9.72 L" in text and "https://www.cars24.com/x/" in body
    assert notify.subject([item]) == "2022 Sonet at ₹9.72 L"


def test_telegram_link_code(store):
    assert store.link_telegram("abc123", "999") == "Test"
    assert store.t["profiles"][0]["telegram_chat_id"] == "999"
    assert store.link_telegram("wrong", "1") is None


def test_refresh_for_one_person_ignores_others_and_reads_matched_cars(no_messages, tmp_path):
    other = dict(WATCH, id="w-other", user_id="someone-else")
    store = MemoryStore(data={"watches": [dict(WATCH, last_checked_at="2026-01-01"), other], "profiles": [dict(PROFILE)]})
    f = FakeFetcher(dict(SONET_ROUTES))
    report = tracker_run.run(store, [], fetcher=f, quarantine_dir=tmp_path, only_user=WATCH["user_id"])
    checked = {w["id"]: w.get("last_checked_at") for w in store.t["watches"]}
    assert checked["w-other"] is None and checked[WATCH["id"]] != "2026-01-01"
    # every matched Cars24 car's own page was read (CarWale fixture pages are search pages, left unchanged)
    assert report.details_read > 0


def test_refresh_single_cars(store, no_messages, tmp_path):
    tracker_run.run(store, ["high"], fetcher=FakeFetcher(dict(SONET_ROUTES)), quarantine_dir=tmp_path)
    some = [r["id"] for r in store.t["listings"] if r["source"] == "cars24"][:2]
    report = tracker_run.refresh_listings(store, some, fetcher=FakeFetcher(dict(SONET_ROUTES)))
    assert report.details_read == 2
    assert all(r["checked_at"] for r in store.listings_by_ids(some))


def test_missing_cars24_year_page_is_not_a_problem():
    """A model year with no used cars yet has no Cars24 page (404): that's fine."""
    from tracker.collect import ModelGroup, read_cars24
    from tracker.tests.conftest import FakeResponse

    class Fetcher(FakeFetcher):
        def get(self, url, referer=None, accept_json=False, retries=2):
            if "-2026-cars-" in url:
                self.requested.append(url)
                return FakeResponse("<html>not found</html>", 404)
            return super().get(url, referer, accept_json, retries)

    group = ModelGroup("Bangalore", "Kia", "Sonet", {"cars24": "kia-sonet"}, {2022, 2026})
    res = read_cars24(Fetcher(dict(SONET_ROUTES)), group)
    assert res.ok and res.listings
    assert all(not p.problems for p in res.pages)
    assert any("-2026-cars-" in p.url for p in res.pages)


def test_watch_covers_its_city_and_nearby_cities():
    from tracker.cities import site_slug, watch_cities

    ranchi = {**WATCH, "city": "Ranchi"}
    assert watch_cities(ranchi) == ["Ranchi", "Jamshedpur", "Bokaro", "Dhanbad"]
    assert watch_cities({**ranchi, "include_nearby": False}) == ["Ranchi"]
    assert watch_cities(WATCH) == ["Bangalore"]
    assert site_slug("Bokaro", "carwale") is None and site_slug("Bokaro", "cars24") == "bokaro"
    groups = tracker_run.group_watches([ranchi], {})
    assert sorted(g.city for g, _ in groups) == ["Bokaro", "Dhanbad", "Jamshedpur", "Ranchi"]
    # A car in a nearby city matches; a Bangalore one doesn't.
    from tracker.flags import matches_filters
    car = {"make": "Kia", "model": "Sonet", "year": 2022, "fuel": "Diesel", "transmission": "TC_AT", "km": 30000, "owners": 1}
    assert matches_filters(ranchi, {**car, "city": "Jamshedpur"})
    assert not matches_filters(ranchi, {**car, "city": "Bangalore"})


def test_city_without_this_model_is_empty_not_broken():
    """Small cities often have none of a model: Cars24 answers 404, CarWale shows filler cars from elsewhere or redirects."""
    from tracker.collect import ModelGroup, read_carwale, read_cars24
    from tracker.sources import carwale
    from tracker.tests.conftest import FakeResponse

    filler = {"usedSearch": {"totalCount": 1, "stocks": [{"cityName": "Kolkata", "rootName": "Sonet", "stockId": "x1"}]}}
    assert carwale.parse_batch(filler["usedSearch"], "Kia", "Sonet", "Ranchi").total == 0

    class Fetcher(FakeFetcher):
        def get(self, url, referer=None, accept_json=False, retries=2):
            self.requested.append(url)
            if "cars24" in url:
                return FakeResponse("<html>not found</html>", 404)
            resp = FakeResponse("<html>city page</html>")
            resp.url = "https://www.carwale.com/used/ranchi/#makeRootCityRedirect=true"
            return resp

    group = ModelGroup("Ranchi", "Kia", "Sonet", {"cars24": "kia-sonet", "carwale": "kia-sonet"}, {2022})
    for read in (read_cars24, read_carwale):
        res = read(Fetcher({}), group)
        assert res.ok and res.listings == [], read.__name__
    # A city CarWale doesn't cover is skipped without reading anything.
    fetcher = Fetcher({})
    res = read_carwale(fetcher, ModelGroup("Bokaro", "Kia", "Sonet", {"carwale": "kia-sonet"}, {2022}))
    assert res.ok and not res.complete and fetcher.requested == []
