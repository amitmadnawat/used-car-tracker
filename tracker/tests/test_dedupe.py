"""Grouping copies of the same car."""

from tracker import run as tracker_run
from tracker.dedupe import assign_groups, same_car, trim_of
from tracker.store import MemoryStore


def car(id, **kw):
    base = {
        "id": id, "make": "Kia", "model": "Sonet", "year": 2022, "fuel": "Diesel", "transmission": "TC_AT",
        "variant": "GTX Plus 1.5 AT", "km": 41_237, "owners": 1, "price": 1_050_000, "first_seen": "2026-12-10T00:00:00Z",
        "status": "available", "city": "Bangalore", "source": id.split(":")[0],
    }
    return {**base, **kw}


def test_trim_names():
    assert trim_of("HTX 1.0 Turbo Petrol DCT [2024-2025]") == "htx"
    assert trim_of("Gtx Plus 1.5 At") == trim_of("GTX+ 1.5 AT") == "gtx plus"
    assert trim_of("HTK Plus (O) 1.2") != trim_of("HTK Plus 1.2")


def test_same_car_across_sites():
    a = car("cars24:1")
    b = car("carwale:x", variant="GTX Plus 1.5 Diesel AT [2020-2023]", km=41_300, price=1_120_000)
    assert same_car(a, b)


def test_different_cars_are_not_merged():
    a = car("cars24:1")
    assert not same_car(a, car("carwale:x", km=43_000))  # odometer too far apart
    assert not same_car(a, car("carwale:x", owners=2))
    assert not same_car(a, car("carwale:x", variant="HTX 1.5 AT"))
    assert not same_car(a, car("carwale:x", year=2023))
    assert not same_car(a, car("carwale:x", transmission="MT"))
    assert not same_car(a, car("carwale:x", km=None))
    coloured = {"details": {"facts": {"Colour": "Black"}}}
    assert not same_car({**a, **coloured}, car("carwale:x", details={"facts": {"Colour": "White"}}))


def test_round_odometer_needs_more_proof():
    a = car("cars24:1", km=41_000)
    b = car("carwale:x", km=41_000)
    assert not same_car(a, b)
    month = {"details": {"facts": {"Reg. year": "May 2022"}}}
    assert same_car({**a, **month}, {**b, **month})


def test_groups_are_named_after_the_first_copy():
    rows = [
        car("carwale:x", first_seen="2026-12-12T00:00:00Z", km=41_250),
        car("cars24:1", first_seen="2026-12-10T00:00:00Z"),
        car("cars24:2", first_seen="2026-12-14T00:00:00Z", km=41_237),  # relisted on Cars24
        car("cars24:9", km=60_000),
    ]
    g = assign_groups(rows)
    assert g["carwale:x"] == g["cars24:2"] == g["cars24:1"] == "cars24:1"
    assert g["cars24:9"] == "cars24:9"


def test_run_stores_groups_and_alerts_once():
    store = MemoryStore()
    store.t["listings"] = [car("cars24:1"), car("carwale:x", km=41_300, price=990_000), car("cars24:9", km=60_000)]
    assert tracker_run.update_groups(store, store.t["listings"]) == 2
    by_id = {r["id"]: r for r in store.t["listings"]}
    assert by_id["carwale:x"]["group_id"] == "cars24:1" and by_id["cars24:9"].get("group_id") is None
    assert tracker_run.update_groups(store, store.t["listings"]) == 0  # nothing changes on a re-run

    watch = {"id": "w1"}
    items = [{"watch": watch, "listing": by_id[i]} for i in ("cars24:1", "carwale:x", "cars24:9")]
    kept = tracker_run.one_alert_per_car(items, {}, store.t["listings"])
    assert sorted(it["listing"]["id"] for it in kept) == ["cars24:9", "carwale:x"]  # cheapest copy only

    # The cheaper copy was alerted before: the dearer copy stays quiet.
    existing = {("w1", "carwale:x"): {"notified_at": "2026-12-14", "last_alert_price": 990_000}}
    kept = tracker_run.one_alert_per_car(items[:1], existing, store.t["listings"])
    assert kept == []
