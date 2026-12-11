"""
WhatsApp alerts through CallMeBot (free for personal use).

Each person activates CallMeBot once from their own phone and pastes the key
it sends them into their profile on the website. Alerts go only to people who
have ticked the consent box. All of one person's alerts from a run are
bundled into a single message, so a busy run never sends a flood.
"""

from __future__ import annotations

import logging
import time

import requests

from .flags import lakh

log = logging.getLogger(__name__)

API = "https://api.callmebot.com/whatsapp.php"
MAX_CARS_PER_MESSAGE = 8


def compose(name: str, items: list[dict], site_url: str | None = None) -> str:
    """
    Build one message. Each item: {"watch": watch row, "listing": listing row,
    "flag": flag row (with kind and reasons)}.
    """
    lines = [f"Used Car Tracker: {len(items)} car{'s' if len(items) != 1 else ''} for you, {name or 'there'}"]
    for it in items[:MAX_CARS_PER_MESSAGE]:
        car, flag = it["listing"], it["flag"]
        title = f"{car.get('year') or ''} {car['make']} {car['model']} {car.get('variant') or ''}".strip()
        label = "In range" if flag["kind"] == "in_range" else "Close"
        km = f"{car['km']:,} km" if car.get("km") is not None else ""
        lines.append("")
        lines.append(f"*{label}* {title}")
        lines.append(f"{lakh(car['price'])} · {km} · {car['source'].title()}")
        lines.append("; ".join(flag["reasons"][:2]))
        lines.append(car["url"])
    if len(items) > MAX_CARS_PER_MESSAGE:
        lines.append(f"\n…and {len(items) - MAX_CARS_PER_MESSAGE} more")
    if site_url:
        lines.append(f"\nAll matches: {site_url}")
    return "\n".join(lines)


def send(phone: str, apikey: str, text: str, dry_run: bool = False) -> bool:
    """Send one WhatsApp message. Returns True if CallMeBot accepted it."""
    if dry_run:
        log.info("[dry run] WhatsApp to %s:\n%s", phone[-4:].rjust(len(phone), "*"), text)
        return True
    phone = phone.replace(" ", "")
    for attempt in range(3):
        try:
            r = requests.get(API, params={"phone": phone, "text": text, "apikey": apikey}, timeout=30)
            if r.ok and "error" not in r.text.lower():
                return True
            log.warning("CallMeBot answered %s: %s", r.status_code, r.text[:200])
        except requests.RequestException as exc:
            log.warning("CallMeBot request failed: %s", exc)
        time.sleep(5 * (attempt + 1))
    return False
