"""
Polite page fetching.

The tracker reads public pages the same way a browser does: a normal GET
request with a normal browser identity. To stay polite it waits between
requests, retries gently on temporary errors, and never runs requests in
parallel against the same site.
"""

from __future__ import annotations

import logging
import random
import time
from typing import Optional

import requests

log = logging.getLogger(__name__)

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)

# Seconds to wait between two requests to the same site (randomised a bit).
MIN_GAP = 2.0
MAX_GAP = 4.0


class Fetcher:
    def __init__(self, min_gap: float = MIN_GAP, max_gap: float = MAX_GAP):
        self.session = requests.Session()
        self.session.headers.update(
            {
                "User-Agent": USER_AGENT,
                "Accept-Language": "en-IN,en;q=0.9",
            }
        )
        self.min_gap = min_gap
        self.max_gap = max_gap
        self._last: dict[str, float] = {}

    def _wait_for(self, host: str) -> None:
        last = self._last.get(host)
        if last is not None:
            gap = random.uniform(self.min_gap, self.max_gap)
            elapsed = time.monotonic() - last
            if elapsed < gap:
                time.sleep(gap - elapsed)
        self._last[host] = time.monotonic()

    def get(self, url: str, referer: Optional[str] = None, accept_json: bool = False, retries: int = 2) -> requests.Response:
        host = requests.utils.urlparse(url).netloc
        headers = {}
        if referer:
            headers["Referer"] = referer
        if accept_json:
            headers["Accept"] = "application/json"
        for attempt in range(retries + 1):
            self._wait_for(host)
            try:
                resp = self.session.get(url, headers=headers, timeout=30)
            except requests.RequestException as exc:
                log.warning("fetch failed (%s): %s", url, exc)
                if attempt == retries:
                    raise
                time.sleep(5 * (attempt + 1))
                continue
            # 429 = too many requests, 5xx = server trouble: back off and retry.
            if resp.status_code == 429 or resp.status_code >= 500:
                log.warning("HTTP %s from %s, backing off", resp.status_code, url)
                if attempt == retries:
                    return resp
                time.sleep(15 * (attempt + 1))
                continue
            return resp
        raise RuntimeError("unreachable")
