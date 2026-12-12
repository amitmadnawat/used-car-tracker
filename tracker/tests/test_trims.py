"""Variant ordering from CarWale's new-car page data."""

import json

from tracker.trims import new_car_url, order_variants, parse_trims


def page(trims, versions):
    objs = [{"trimName": t, "sortOrder": i} for i, t in enumerate(trims)]
    objs += [{"versionName": f"{t} {i}", "trimName": t, "priceOverview": {"price": p}} for i, (t, p) in enumerate(versions)]
    return "<script>window.__DATA__=" + json.dumps({"list": objs}, separators=(",", ":")) + "</script>"


def test_parse_trims_order_and_from_price():
    html = page(["HTE", "HTK (O)", "HTX", "GTX Plus"], [("HTX", 1238900), ("HTE", 744900), ("HTX", 1159900), ("GTX Plus", 1384900)])
    cur = parse_trims(html)
    assert [t["name"] for t in cur] == ["HTE", "HTK (O)", "HTX", "GTX Plus"]
    assert cur[2]["from"] == 1159900 and cur[1]["from"] is None


def test_older_trims_slot_in_by_name():
    cur = [{"name": n, "order": i, "from": None} for i, n in enumerate(["HTE", "HTE (O)", "HTK (O)", "HTK Plus", "HTX", "GTX Plus", "X Line"])]
    variants = ["Gravity", "GTX", "GTX Plus", "HTE", "HTK", "HTK Plus", "HTX", "HTX Plus", "X Line"]
    ordered, info = order_variants(variants, cur)
    assert ordered == ["HTE", "HTK", "HTK Plus", "HTX", "HTX Plus", "GTX", "GTX Plus", "X Line", "Gravity"]
    assert info["Gravity"]["other"] and info["HTX"]["current"]


def test_new_car_url():
    assert new_car_url("Maruti Suzuki", "maruti-suzuki-swift") == "https://www.carwale.com/maruti-suzuki-cars/swift/"
    assert new_car_url("Kia", "kia-sonet") == "https://www.carwale.com/kia-cars/sonet/"


def test_numbered_and_diesel_siblings():
    cur = [{"name": n, "order": i, "from": None} for i, n in enumerate(["MX1", "MX2", "AX5", "AX7"])]
    assert order_variants(["AX7", "MX3", "MX1", "AX5", "MX2"], cur)[0] == ["MX1", "MX2", "MX3", "AX5", "AX7"]
    cur = [{"name": n, "order": i, "from": None} for i, n in enumerate(["LXi", "VXi", "ZXi", "ZXi Plus"])]
    assert order_variants(["ZDi Plus", "LDi", "VXi", "LXi", "ZXi", "ZXi Plus", "VDi"], cur)[0] == ["LXi", "LDi", "VXi", "VDi", "ZXi", "ZXi Plus", "ZDi Plus"]


def test_same_number_sibling_does_not_crash():
    current = [{"name": "S1 Air", "order": 1, "from": 100}, {"name": "S1 Pro", "order": 2, "from": 200}]
    ordered, info = order_variants(["S1 Pro", "S1 X"], current)
    assert ordered[0] == "S1 Pro" and info["S1 X"].get("other")


def test_version_combo():
    from tracker.trims import version_combo
    assert version_combo("HTK (O) Diesel 1.5L Turbo Automatic (TC)") == ("Diesel", "TC_AT")
    assert version_combo("HTK (O) Petrol 1.0L Turbo Automatic (DCT)") == ("Petrol", "DCT")
    assert version_combo("HTK (O) Petrol 1.0L Turbo Clutchless Manual (IMT)") == ("Petrol", "IMT")
    assert version_combo("HTE Petrol 1.2L 5 Speed Manual") == ("Petrol", "MT")
    assert version_combo("VXi AGS") is None  # no fuel word: unknown, not guessed
    assert version_combo("Empowered Plus Long Range Electric") == ("Electric", "EV")
    assert version_combo("Creative 45.0 kWh") == ("Electric", "EV")
