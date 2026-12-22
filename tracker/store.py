"""
Where the tracker keeps its data.

`SupabaseStore` talks to the project's Supabase database over its REST API,
using the project's secret key (kept as a GitHub Actions secret, never in code).
`MemoryStore` keeps everything in memory, optionally saved to a JSON file; it
is used by the tests and for local dry runs without a database.

Both offer the same small set of methods, so the rest of the tracker doesn't
care which one it is using.
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable

import requests


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class MemoryStore:
    TABLES = ("profiles", "watches", "listings", "listing_prices", "listing_status", "flags", "source_runs", "model_features")

    def __init__(self, path: Path | None = None, data: dict | None = None):
        self.path = path
        if data is None and path and path.exists():
            data = json.loads(path.read_text(encoding="utf-8"))
        self.t: dict[str, list[dict]] = {name: [] for name in self.TABLES}
        self.t.update(data or {})
        self._next_id = 1 + sum(len(v) for v in self.t.values())

    def save(self) -> None:
        if self.path:
            self.path.write_text(json.dumps(self.t, indent=1, default=str), encoding="utf-8")

    def _id(self) -> int:
        self._next_id += 1
        return self._next_id

    # --- watches and people ---------------------------------------------
    def active_watches(self) -> list[dict]:
        return [w for w in self.t["watches"] if w.get("active", True)]

    def profiles(self, user_ids: Iterable[str]) -> dict[str, dict]:
        ids = set(user_ids)
        return {p["id"]: p for p in self.t["profiles"] if p["id"] in ids}

    def link_telegram(self, code: str, chat_id: str) -> str | None:
        """Attach a Telegram chat to the profile with this link code. Returns the name, or None."""
        for p in self.t["profiles"]:
            if code and p.get("telegram_link_code") == code:
                p["telegram_chat_id"] = chat_id
                return p.get("name", "")
        return None

    def mark_checked(self, watch_ids: list[str], when: str) -> None:
        for w in self.t["watches"]:
            if w["id"] in watch_ids:
                w["last_checked_at"] = when

    # --- listings ---------------------------------------------------------
    def listings_for(self, make: str, model: str, city: str) -> list[dict]:
        return [
            r for r in self.t["listings"]
            if r["make"].lower() == make.lower() and r["model"].lower() == model.lower() and (r.get("city") or "").lower() == city.lower()
        ]

    def listings_by_ids(self, ids: Iterable[str]) -> list[dict]:
        wanted = set(ids)
        return [r for r in self.t["listings"] if r["id"] in wanted]

    def upsert_listings(self, rows: list[dict]) -> None:
        by_id = {r["id"]: r for r in self.t["listings"]}
        for row in rows:
            if row["id"] in by_id:
                by_id[row["id"]].update(row)
            else:
                new = {"first_seen": now_iso(), "missing_runs": 0, **row}
                self.t["listings"].append(new)
                by_id[row["id"]] = new

    def add_prices(self, rows: list[dict]) -> None:
        for r in rows:
            self.t["listing_prices"].append({"id": self._id(), "origin": "live", "seen_at": now_iso(), **r})

    def add_status(self, rows: list[dict]) -> None:
        for r in rows:
            self.t["listing_status"].append({"id": self._id(), "seen_at": now_iso(), **r})

    def price_history(self, listing_ids: list[str]) -> dict[str, list[dict]]:
        out: dict[str, list[dict]] = {}
        ids = set(listing_ids)
        for p in sorted(self.t["listing_prices"], key=lambda p: p["seen_at"]):
            if p["listing_id"] in ids:
                out.setdefault(p["listing_id"], []).append(p)
        return out

    # --- flags ------------------------------------------------------------
    def flags_for(self, watch_ids: list[str]) -> list[dict]:
        ids = set(watch_ids)
        return [f for f in self.t["flags"] if f["watch_id"] in ids]

    def upsert_flags(self, rows: list[dict]) -> None:
        index = {(f["watch_id"], f["listing_id"]): f for f in self.t["flags"]}
        for r in rows:
            key = (r["watch_id"], r["listing_id"])
            if key in index:
                index[key].update(r)
            else:
                new = {"id": self._id(), "created_at": now_iso(), "notified_at": None, "last_alert_price": None, **r}
                self.t["flags"].append(new)
                index[key] = new

    def delete_flags(self, keys: list[tuple[str, str]]) -> None:
        drop = set(keys)
        self.t["flags"] = [f for f in self.t["flags"] if (f["watch_id"], f["listing_id"]) not in drop]

    # --- trim features (for the variant comparison) -----------------------
    def features_fetched_at(self, make: str, model: str) -> str | None:
        for r in self.t["model_features"]:
            if r["make"] == make and r["model"] == model:
                return r["fetched_at"]
        return None

    def has_generations(self, make: str, model: str) -> bool:
        return any(r["make"] == make and r["model"] == model and r.get("generations") for r in self.t["model_features"])

    def save_model_features(self, make: str, model: str, versions: list[dict], generations: list[dict] | None = None) -> None:
        self.t["model_features"] = [r for r in self.t["model_features"] if (r["make"], r["model"]) != (make, model)]
        self.t["model_features"].append({"make": make, "model": model, "versions": versions, "generations": generations or [], "fetched_at": now_iso()})

    # --- health -----------------------------------------------------------
    def record_runs(self, rows: list[dict]) -> None:
        for r in rows:
            self.t["source_runs"].append({"id": self._id(), "started_at": now_iso(), **r})


class SupabaseStore(MemoryStore):
    """Same methods, backed by Supabase's REST API (PostgREST)."""

    def __init__(self, url: str | None = None, key: str | None = None):
        self.url = (url or os.environ["SUPABASE_URL"]).rstrip("/") + "/rest/v1"
        key = key or os.environ.get("SUPABASE_SECRET_KEY") or os.environ["SUPABASE_SERVICE_ROLE_KEY"]
        self.s = requests.Session()
        self.s.headers.update({"apikey": key, "Content-Type": "application/json"})
        if not key.startswith("sb_"):
            # Legacy JWT service_role keys also go in the Authorization header.
            # New "sb_secret_..." keys are sent in the apikey header only.
            self.s.headers["Authorization"] = f"Bearer {key}"

    # Small helpers around the REST API -------------------------------------
    def _get(self, table: str, params: dict[str, str]) -> list[dict]:
        rows: list[dict] = []
        start = 0
        while True:  # page through results 1,000 rows at a time
            r = self.s.get(f"{self.url}/{table}", params=params, headers={"Range": f"{start}-{start + 999}"}, timeout=30)
            r.raise_for_status()
            batch = r.json()
            rows += batch
            if len(batch) < 1000:
                return rows
            start += 1000

    def _post(self, table: str, rows: list[dict], upsert_on: str | None = None) -> None:
        if not rows:
            return
        headers = {"Prefer": "return=minimal"}
        params = {}
        if upsert_on:
            headers["Prefer"] += ",resolution=merge-duplicates"
            params["on_conflict"] = upsert_on
        for i in range(0, len(rows), 500):
            r = self.s.post(f"{self.url}/{table}", params=params, headers=headers, data=json.dumps(rows[i : i + 500], default=str), timeout=60)
            if r.status_code >= 400:
                raise RuntimeError(f"Supabase {table}: {r.status_code} {r.text[:300]}")

    @staticmethod
    def _in(values: Iterable[Any]) -> str:
        return "in.(" + ",".join(f'"{v}"' for v in values) + ")"

    def save(self) -> None:  # every write is already saved
        pass

    # --- watches and people ---------------------------------------------
    def active_watches(self) -> list[dict]:
        return self._get("watches", {"active": "eq.true", "select": "*"})

    def profiles(self, user_ids: Iterable[str]) -> dict[str, dict]:
        ids = list(set(user_ids))
        if not ids:
            return {}
        return {p["id"]: p for p in self._get("profiles", {"id": self._in(ids), "select": "*"})}

    def link_telegram(self, code: str, chat_id: str) -> str | None:
        if not code or not code.isalnum():
            return None
        r = self.s.patch(
            f"{self.url}/profiles",
            params={"telegram_link_code": f"eq.{code}", "select": "name"},
            headers={"Prefer": "return=representation"},
            data=json.dumps({"telegram_chat_id": chat_id}),
            timeout=30,
        )
        r.raise_for_status()
        rows = r.json()
        return rows[0].get("name", "") if rows else None

    def mark_checked(self, watch_ids: list[str], when: str) -> None:
        if watch_ids:
            r = self.s.patch(f"{self.url}/watches", params={"id": self._in(watch_ids)}, data=json.dumps({"last_checked_at": when}), timeout=30)
            r.raise_for_status()

    # --- listings ---------------------------------------------------------
    def listings_for(self, make: str, model: str, city: str) -> list[dict]:
        return self._get("listings", {"make": f"ilike.{make}", "model": f"ilike.{model}", "city": f"ilike.{city}", "select": "*"})

    def listings_by_ids(self, ids: Iterable[str]) -> list[dict]:
        ids = list(ids)
        return [r for i in range(0, len(ids), 100) for r in self._get("listings", {"id": self._in(ids[i : i + 100]), "select": "*"})]

    def upsert_listings(self, rows: list[dict]) -> None:
        # Partial rows (e.g. "missing from this check") update existing cars only.
        for row in [r for r in rows if "url" not in r]:
            fields = {k: v for k, v in row.items() if k != "id"}
            r = self.s.patch(f"{self.url}/listings", params={"id": f"eq.{row['id']}"}, data=json.dumps(fields), timeout=30)
            r.raise_for_status()
        # Full rows that share a column set must be sent together for PostgREST.
        groups: dict[tuple, list[dict]] = {}
        for row in [r for r in rows if "url" in r]:
            groups.setdefault(tuple(sorted(row)), []).append(row)
        for group in groups.values():
            self._post("listings", group, upsert_on="id")

    def add_prices(self, rows: list[dict]) -> None:
        self._post("listing_prices", rows)

    def add_status(self, rows: list[dict]) -> None:
        self._post("listing_status", rows)

    def price_history(self, listing_ids: list[str]) -> dict[str, list[dict]]:
        out: dict[str, list[dict]] = {}
        for i in range(0, len(listing_ids), 100):
            chunk = listing_ids[i : i + 100]
            for p in self._get("listing_prices", {"listing_id": self._in(chunk), "select": "*", "order": "seen_at"}):
                out.setdefault(p["listing_id"], []).append(p)
        return out

    # --- flags ------------------------------------------------------------
    def flags_for(self, watch_ids: list[str]) -> list[dict]:
        if not watch_ids:
            return []
        return self._get("flags", {"watch_id": self._in(watch_ids), "select": "*"})

    def upsert_flags(self, rows: list[dict]) -> None:
        groups: dict[tuple, list[dict]] = {}
        for row in rows:
            groups.setdefault(tuple(sorted(row)), []).append(row)
        for group in groups.values():
            self._post("flags", group, upsert_on="watch_id,listing_id")

    def delete_flags(self, keys: list[tuple[str, str]]) -> None:
        for watch_id, listing_id in keys:
            r = self.s.delete(f"{self.url}/flags", params={"watch_id": f"eq.{watch_id}", "listing_id": f"eq.{listing_id}"}, timeout=30)
            r.raise_for_status()

    # --- trim features ----------------------------------------------------
    def features_fetched_at(self, make: str, model: str) -> str | None:
        rows = self._get("model_features", {"make": f"eq.{make}", "model": f"eq.{model}", "select": "fetched_at"})
        return rows[0]["fetched_at"] if rows else None

    def has_generations(self, make: str, model: str) -> bool:
        rows = self._get("model_features", {"make": f"eq.{make}", "model": f"eq.{model}", "select": "generations"})
        return bool(rows and rows[0].get("generations"))

    def save_model_features(self, make: str, model: str, versions: list[dict], generations: list[dict] | None = None) -> None:
        self._post("model_features", [{"make": make, "model": model, "versions": versions, "generations": generations or [], "fetched_at": now_iso()}], upsert_on="make,model")

    # --- health -----------------------------------------------------------
    def record_runs(self, rows: list[dict]) -> None:
        self._post("source_runs", rows)
