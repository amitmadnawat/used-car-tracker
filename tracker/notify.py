"""
Alerts by email and Telegram (both free).

* Email goes through any SMTP server, for example a Gmail account with an
  app password (SMTP_USER / SMTP_PASSWORD secrets). One message per person per
  run, listing every car that needs their attention.
* Telegram uses the official Bot API (TELEGRAM_BOT_TOKEN secret). A person
  links their chat by opening the bot from their Profile page; the link
  carries a private code that `link_telegram_chats` matches to their profile.

A channel that isn't configured is skipped quietly, so the tracker works with
email only, Telegram only, both, or neither (alerts then show on the website).
"""

from __future__ import annotations

import html
import logging
import os
import smtplib
import time
from email.message import EmailMessage

import requests

from .flags import lakh

log = logging.getLogger(__name__)

MAX_CARS = 8
TELEGRAM_API = "https://api.telegram.org/bot{token}/{method}"


def _title(car: dict) -> str:
    return f"{car.get('year') or ''} {car['make']} {car['model']} {car.get('variant') or ''}".strip()


def _facts(car: dict) -> str:
    km = f"{car['km']:,} km" if car.get("km") is not None else ""
    return " · ".join(x for x in (lakh(car["price"]), km, car.get("fuel") or "", car["source"].title()) if x)


def subject(items: list[dict]) -> str:
    n = len(items)
    best = items[0]["listing"]
    more = f" and {n - 1} more" if n > 1 else ""
    return f"{best['year']} {best['model']} at {lakh(best['price'])}{more}"


# ---------------------------------------------------------------------------
# Email
# ---------------------------------------------------------------------------

def compose_email(name: str, items: list[dict], site_url: str | None) -> tuple[str, str]:
    """Return (plain text, HTML) versions of one alert email."""
    hello = f"Hi {name}," if name else "Hi,"
    count = f"{len(items)} car{'s' if len(items) != 1 else ''} worth a look"
    text = [hello, "", count + ":", ""]
    cards = []
    for it in items[:MAX_CARS]:
        car, flag = it["listing"], it["flag"]
        label = "In your range" if flag["kind"] == "in_range" else "Close to your price"
        reasons = "; ".join(flag["reasons"][:3])
        text += [f"{label}: {_title(car)}", _facts(car), reasons, car["url"], ""]
        colour = "#0a8754" if flag["kind"] == "in_range" else "#b25e00"
        url = html.escape(car["url"])
        image = (
            f'<a href="{url}"><img src="{html.escape(car["image_url"])}" width="100%" alt="" '
            'style="border-radius:12px;display:block;max-height:220px;object-fit:cover"></a>'
            if car.get("image_url")
            else ""
        )
        cards.append(
            f"""<tr><td style="padding:0 0 22px">{image}
  <div style="margin-top:10px;font-size:12px;font-weight:700;color:{colour}">{label.upper()}</div>
  <div style="font-size:17px;font-weight:700;margin-top:2px;color:#1d1d1f">{html.escape(_title(car))}</div>
  <div style="font-size:14px;color:#4a4a50;margin-top:4px">{html.escape(_facts(car))}</div>
  <div style="font-size:14px;color:#4a4a50;margin-top:4px">{html.escape(reasons)}</div>
  <a href="{url}" style="display:inline-block;margin-top:10px;padding:9px 16px;border-radius:99px;background:#ff385c;color:#fff;font-weight:600;font-size:14px;text-decoration:none">View listing</a>
</td></tr>"""
        )
    if len(items) > MAX_CARS:
        text.append(f"…and {len(items) - MAX_CARS} more.")
    if site_url:
        text.append(f"All matches: {site_url}")
    footer = f'<a href="{html.escape(site_url)}" style="color:#e3175e">See all matches</a> · ' if site_url else ""
    body = f"""<!doctype html><html><body style="margin:0;background:#f7f7f8;font-family:-apple-system,Segoe UI,Roboto,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;padding:24px">
<tr><td style="padding-bottom:18px"><div style="font-weight:700;font-size:14px;color:#e3175e">Used Car Tracker</div>
<div style="font-size:22px;font-weight:700;margin-top:6px;color:#1d1d1f">{html.escape(hello)} {count}</div></td></tr>
{''.join(cards)}
<tr><td style="font-size:12px;color:#717178;border-top:1px solid #ebebee;padding-top:14px">{footer}You get these because email alerts are on in your profile.</td></tr>
</table></td></tr></table></body></html>"""
    return "\n".join(text), body


def email_configured() -> bool:
    return bool(os.environ.get("SMTP_USER") and os.environ.get("SMTP_PASSWORD"))


def send_email(to: str, subject_line: str, text: str, html_body: str, dry_run: bool = False) -> bool:
    """Send one email. Returns True if the mail server accepted it."""
    if dry_run:
        log.info("[dry run] email to %s: %s\n%s", to, subject_line, text)
        return True
    user, password = os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"]
    msg = EmailMessage()
    msg["Subject"] = subject_line
    msg["From"] = f"Used Car Tracker <{os.environ.get('ALERT_FROM') or user}>"
    msg["To"] = to
    msg.set_content(text)
    msg.add_alternative(html_body, subtype="html")
    host = os.environ.get("SMTP_HOST") or "smtp.gmail.com"
    port = int(os.environ.get("SMTP_PORT") or "465")
    for attempt in range(3):
        try:
            if port == 465:
                with smtplib.SMTP_SSL(host, port, timeout=30) as s:
                    s.login(user, password)
                    s.send_message(msg)
            else:
                with smtplib.SMTP(host, port, timeout=30) as s:
                    s.starttls()
                    s.login(user, password)
                    s.send_message(msg)
            return True
        except (smtplib.SMTPException, OSError) as exc:
            log.warning("Email to %s failed (attempt %d): %s", to, attempt + 1, exc)
            time.sleep(5 * (attempt + 1))
    return False


# ---------------------------------------------------------------------------
# Telegram
# ---------------------------------------------------------------------------

def telegram_configured() -> bool:
    return bool(os.environ.get("TELEGRAM_BOT_TOKEN"))


def _tg(method: str, **params) -> dict | list:
    url = TELEGRAM_API.format(token=os.environ["TELEGRAM_BOT_TOKEN"], method=method)
    r = requests.post(url, json=params, timeout=30)
    try:
        data = r.json()
    except ValueError:
        data = {}
    if not data.get("ok"):
        raise RuntimeError(f"Telegram {method}: {data.get('description') or r.status_code}")
    return data["result"]


def compose_telegram(name: str, items: list[dict], site_url: str | None) -> str:
    lines = [f"<b>{len(items)} car{'s' if len(items) != 1 else ''} for you{', ' + html.escape(name) if name else ''}</b>"]
    for it in items[:MAX_CARS]:
        car, flag = it["listing"], it["flag"]
        dot = "🟢" if flag["kind"] == "in_range" else "🟠"
        lines += [
            "",
            f"{dot} <b>{html.escape(_title(car))}</b>",
            html.escape(_facts(car)),
            html.escape("; ".join(flag["reasons"][:2])),
            f'<a href="{html.escape(car["url"])}">View listing</a>',
        ]
    if len(items) > MAX_CARS:
        lines.append(f"\n…and {len(items) - MAX_CARS} more")
    if site_url:
        lines.append(f'\n<a href="{html.escape(site_url)}">All matches</a>')
    return "\n".join(lines)


def send_telegram(chat_id: str, text: str, dry_run: bool = False) -> bool:
    if dry_run:
        log.info("[dry run] Telegram to chat %s:\n%s", chat_id, text)
        return True
    try:
        _tg("sendMessage", chat_id=chat_id, text=text, parse_mode="HTML", disable_web_page_preview=True)
        return True
    except (requests.RequestException, RuntimeError) as exc:
        log.warning("Telegram message failed: %s", exc)
        return False


def link_telegram_chats(store) -> int:
    """
    Read new messages sent to the bot. A "/start <code>" message comes from a
    person who opened the bot link on their Profile page: save their chat id.
    """
    if not telegram_configured():
        return 0
    try:
        updates = _tg("getUpdates", timeout=0, allowed_updates=["message"])
    except (requests.RequestException, RuntimeError) as exc:
        log.warning("Could not read Telegram updates: %s", exc)
        return 0
    linked = 0
    for u in updates:
        msg = u.get("message") or {}
        text = (msg.get("text") or "").strip()
        chat_id = (msg.get("chat") or {}).get("id")
        if text.startswith("/start ") and chat_id:
            code = text.split(maxsplit=1)[1].strip()
            name = store.link_telegram(code, str(chat_id))
            if name is not None:
                linked += 1
                first = name.split(" ")[0] if name else ""
                send_telegram(str(chat_id), f"You're connected{', ' + html.escape(first) if first else ''}. Car alerts will arrive here.")
    if updates:  # mark these messages as read so they aren't processed again
        try:
            _tg("getUpdates", offset=updates[-1]["update_id"] + 1, timeout=0)
        except (requests.RequestException, RuntimeError):
            pass
    return linked
