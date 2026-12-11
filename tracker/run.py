"""
One tracker run: read the sites for every watch that is due, save what changed,
flag good matches and send email and Telegram alerts.

    python -m tracker.run                 # normal scheduled run (uses Supabase)
    python -m tracker.run --tiers high    # only High priority watches
    python -m tracker.run --local data.json --dry-run   # no database, no messages

Which watches are due depends on priority:
    high    every scheduled run (about every 4 hours)
    normal  the morning and evening runs (around 9 AM and 7 PM IST)
    low     the morning run only
A watch that has never been checked is always due.
"""

from __future__ import annotations

import argparse
import json
import logging
import os
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

from . import notify, repair
from .collect import ModelGroup, SourceResult, collect
from .fetch import Fetcher
from .flags import flag_for, needs_alert
from .import_notes import import_price_notes
from .models import Listing
from .store import MemoryStore, SupabaseStore, now_iso
from .validate import check_against_history

log = logging.getLogger("tracker")
ROOT = Path(__file__).resolve().parent.parent

SOURCES = ["cars24", "carwale"]

# A listing missing from this many complete checks in a row is treated as sold.
MISSING_RUNS_TO_REMOVE = 2

# Scheduled run times (UTC hour) → which priorities they serve.
# 03:30 UTC = 9:00 AM IST, 13:30 UTC = 7:00 PM IST.
TIERS_BY_HOUR = {3: ["high", "normal", "low"], 13: ["high", "normal"]}


@dataclass
class RunReport:
    groups: int = 0
    pages: int = 0
    new: int = 0
    price_changes: int = 0
    removed: int = 0
    flags: int = 0
    alerts_sent: int = 0
    alerts_failed: int = 0
    problems: list[str] = field(default_factory=list)

    def summary(self) -> str:
        return (
            f"{self.groups} models, {self.pages} pages read, {self.new} new cars, "
            f"{self.price_changes} price changes, {self.removed} gone, {self.flags} flagged, "
            f"{self.alerts_sent} people alerted ({self.alerts_failed} failed), "
            f"{len(self.problems)} problems"
        )


def tiers_for_now(now: datetime) -> list[str]:
    return TIERS_BY_HOUR.get(now.hour, ["high"])


def due_watches(watches: list[dict], tiers: list[str]) -> list[dict]:
    return [w for w in watches if w.get("priority", "normal") in tiers or not w.get("last_checked_at")]


def load_catalogue() -> dict[tuple[str, str], dict]:
    """(make, model) → slugs on each site, from catalogue/catalogue.json."""
    data = json.loads((ROOT / "catalogue" / "catalogue.json").read_text(encoding="utf-8"))
    return {(b["name"].lower(), m["name"].lower()): m["slugs"] for b in data["brands"] for m in b["models"]}


def group_watches(watches: list[dict], catalogue: dict) -> list[tuple[ModelGroup, list[dict]]]:
    """Put watches for the same model and city together so each page is read once."""
    groups: dict[tuple, tuple[ModelGroup, list[dict]]] = {}
    for w in watches:
        key = (w["city"].lower(), w["make"].lower(), w["model"].lower())
        if key not in groups:
            slugs = catalogue.get((w["make"].lower(), w["model"].lower()), {})
            groups[key] = (ModelGroup(w["city"], w["make"], w["model"], slugs, set()), [])
        g, ws = groups[key]
        g.years.update(range(w["year_from"], w["year_to"] + 1))
        ws.append(w)
    return list(groups.values())


def listing_row(item: Listing, seen_at: str) -> dict:
    d = item.to_dict()
    d["id"] = f"{item.source}:{item.source_id}"
    d["last_seen"] = seen_at
    d["missing_runs"] = 0
    d["features"] = d.get("features") or []
    d["extra"] = d.get("extra") or {}
    return d


def save_source(store, res: SourceResult, existing: dict[str, dict], seen_at: str, report: RunReport) -> set[str]:
    """Save one site's listings for a model. Returns the ids of brand-new cars."""
    rows, prices, statuses, new_ids = [], [], [], set()
    for item in res.listings:
        row = listing_row(item, seen_at)
        old = existing.get(row["id"])
        if old is None:
            new_ids.add(row["id"])
            row["first_seen"] = seen_at
            if row["price"]:
                prices.append({"listing_id": row["id"], "price": row["price"], "seen_at": seen_at})
            statuses.append({"listing_id": row["id"], "status": row["status"], "seen_at": seen_at})
        else:
            if row["price"] and row["price"] != old.get("price"):
                prices.append({"listing_id": row["id"], "price": row["price"], "seen_at": seen_at})
                report.price_changes += 1
            if row["status"] != old.get("status"):
                statuses.append({"listing_id": row["id"], "status": row["status"], "seen_at": seen_at})
        rows.append(row)

    # Cars that disappeared: only judged when we saw the site's full list.
    if res.complete and res.ok:
        seen_ids = {r["id"] for r in rows}
        for lid, old in existing.items():
            if old["source"] != res.source or lid in seen_ids or old.get("status") == "removed":
                continue
            missing = (old.get("missing_runs") or 0) + 1
            gone = missing >= MISSING_RUNS_TO_REMOVE
            rows.append({"id": lid, "missing_runs": missing, **({"status": "removed"} if gone else {})})
            if gone:
                statuses.append({"listing_id": lid, "status": "removed", "seen_at": seen_at})
                report.removed += 1

    store.upsert_listings(rows)
    store.add_prices(prices)
    store.add_status(statuses)
    report.new += len(new_ids)
    return new_ids


def update_flags(store, watches: list[dict], listings: list[dict], new_ids: set[str], report: RunReport) -> list[dict]:
    """Recompute flags for these watches. Returns items that need an alert."""
    history = store.price_history([r["id"] for r in listings])
    existing = {(f["watch_id"], f["listing_id"]): f for f in store.flags_for([w["id"] for w in watches])}
    upserts, keep, to_alert = [], set(), []
    for w in watches:
        for item in listings:
            points = [p["price"] for p in history.get(item["id"], [])]
            earlier = [p for p in points[:-1] if p != item.get("price")]
            previous = earlier[-1] if earlier else None
            flag = flag_for(w, item, previous, item["id"] in new_ids)
            if not flag:
                continue
            key = (w["id"], item["id"])
            keep.add(key)
            row = {"watch_id": w["id"], "listing_id": item["id"], "kind": flag.kind, "reasons": flag.reasons, "score": flag.score, "updated_at": now_iso()}
            old = existing.get(key) or {}
            if needs_alert(flag, item, old.get("last_alert_price"), bool(old.get("notified_at"))):
                to_alert.append({"watch": w, "listing": item, "flag": row})
            upserts.append(row)
    store.upsert_flags(upserts)
    store.delete_flags([k for k in existing if k not in keep])
    report.flags += len(upserts)
    return to_alert


def send_alerts(store, to_alert: list[dict], dry_run: bool, report: RunReport) -> None:
    """One email and/or one Telegram message per person, listing their cars."""
    by_user: dict[str, list[dict]] = {}
    for it in to_alert:
        by_user.setdefault(it["watch"]["user_id"], []).append(it)
    profiles = store.profiles(by_user)
    site = os.environ.get("SITE_URL")
    for user_id, items in by_user.items():
        p = profiles.get(user_id) or {}
        items.sort(key=lambda it: -it["flag"]["score"])
        name = (p.get("name") or "").split(" ")[0]
        delivered = attempted = False
        if p.get("email_alerts") and p.get("alert_email") and (notify.email_configured() or dry_run):
            attempted = True
            text, body = notify.compose_email(name, items, site)
            delivered |= notify.send_email(p["alert_email"], notify.subject(items), text, body, dry_run)
        if p.get("telegram_alerts") and p.get("telegram_chat_id") and (notify.telegram_configured() or dry_run):
            attempted = True
            delivered |= notify.send_telegram(p["telegram_chat_id"], notify.compose_telegram(name, items, site), dry_run)
        if not attempted:
            continue  # no channel set up: the cars still show on the website
        if delivered:
            report.alerts_sent += 1
            when = now_iso()
            store.upsert_flags([{**it["flag"], "notified_at": when, "last_alert_price": it["listing"]["price"]} for it in items])
        else:
            report.alerts_failed += 1
            report.problems.append(f"Alert to user {user_id[:8]} failed on every channel")


def run(store, tiers: list[str], fetcher: Fetcher | None = None, dry_run: bool = False, quarantine_dir: Path | None = None) -> RunReport:
    report = RunReport()
    fetcher = fetcher or Fetcher()
    notify.link_telegram_chats(store)
    catalogue = load_catalogue()
    watches = due_watches(store.active_watches(), tiers)
    log.info("Tiers %s: %d watches due", tiers, len(watches))
    started = now_iso()
    quarantined: list[repair.Problem] = []

    for group, ws in group_watches(watches, catalogue):
        report.groups += 1
        existing = {r["id"]: r for r in store.listings_for(group.make, group.model, group.city)}
        new_ids: set[str] = set()
        runs = []
        for res in collect(fetcher, group, SOURCES):
            report.pages += len(res.pages)
            problems = res.problems
            if res.ok and res.listings:
                previous = {lid: r["price"] for lid, r in existing.items() if r.get("price")}
                problems = check_against_history(res.listings, previous)
            for page in res.pages:
                runs.append({"source": res.source, "page_url": page.url, "ok": not problems, "listings": page.count, "problems": page.problems or problems, "quarantined": bool(problems)})
            if problems:
                # Keep the bad data out of the database and ask for a repair.
                report.problems += problems
                quarantined.append(repair.Problem(res.source, group.make, group.model, problems, res.pages))
                continue
            new_ids |= save_source(store, res, existing, started, report)
        store.record_runs(runs)

        current = [r for r in store.listings_for(group.make, group.model, group.city) if r.get("status") != "removed"]
        to_alert = update_flags(store, ws, current, new_ids, report)
        send_alerts(store, to_alert, dry_run, report)

    import_price_notes(store)
    store.mark_checked([w["id"] for w in watches], started)
    store.save()
    if quarantined:
        repair.quarantine(quarantined, quarantine_dir or ROOT / "quarantine")
    log.info("Run finished: %s", report.summary())
    return report


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--tiers", help="comma list of priorities to check (default: from the time of day)")
    ap.add_argument("--local", type=Path, help="use a local JSON file instead of Supabase")
    ap.add_argument("--dry-run", action="store_true", help="log alerts instead of sending")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    tiers = args.tiers.split(",") if args.tiers else tiers_for_now(datetime.now(timezone.utc))
    has_key = os.environ.get("SUPABASE_SECRET_KEY") or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not args.local and not (os.environ.get("SUPABASE_URL") and has_key):
        log.warning("Supabase is not configured yet (SUPABASE_URL / SUPABASE_SECRET_KEY); nothing to do.")
        return
    store = MemoryStore(args.local) if args.local else SupabaseStore()
    report = run(store, tiers, dry_run=args.dry_run)

    # Let GitHub Actions show the summary on the run page.
    summary_file = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_file:
        with open(summary_file, "a", encoding="utf-8") as fh:
            fh.write(f"### Tracker run ({', '.join(tiers)})\n\n{report.summary()}\n")
            for p in report.problems:
                fh.write(f"- {p}\n")


if __name__ == "__main__":
    main()
