"""
Helpers for pulling structured data out of marketplace web pages.

Both Cars24 and CarWale are built with Next.js. When a page is served, the
data the page needs (listings, filters, counts) is embedded in the HTML as a
series of `self.__next_f.push([1, "..."])` script calls. Joining those strings
gives us one long text blob (the "flight" data) that contains plain JSON
objects. Reading that blob is exactly what a browser does before it draws the
page, so we get the same, current data a person sees, without a browser.
"""

from __future__ import annotations

import json
import re
from typing import Any, Iterator

# Matches the string argument of each self.__next_f.push([1, "..."]) call.
_FLIGHT_CHUNK = re.compile(r'self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)')


def flight_text(html: str) -> str:
    """Return the page's embedded Next.js data as one decoded string."""
    chunks = _FLIGHT_CHUNK.findall(html)
    # Each chunk is a JSON string literal (with escapes), so decode it as one.
    return "".join(json.loads(f'"{chunk}"') for chunk in chunks)


def _matching_end(text: str, start: int) -> int:
    """
    Given the index of an opening '{' or '[', return the index of its matching
    closing bracket. Brackets inside JSON strings are skipped.
    """
    opener = text[start]
    closer = "}" if opener == "{" else "]"
    depth = 0
    in_string = False
    escaped = False
    for i in range(start, len(text)):
        ch = text[i]
        if in_string:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_string = False
            continue
        if ch == '"':
            in_string = True
        elif ch == opener:
            depth += 1
        elif ch == closer:
            depth -= 1
            if depth == 0:
                return i
    raise ValueError("unbalanced brackets in page data")


def json_after(text: str, marker: str, start: int = 0) -> tuple[Any, int] | None:
    """
    Find `marker` (for example '"manufacturers":') and parse the JSON value
    that follows it. Returns (value, end_index), or None if the marker is absent.
    """
    i = text.find(marker, start)
    if i < 0:
        return None
    j = i + len(marker)
    while j < len(text) and text[j] in " \n\t":
        j += 1
    if j >= len(text) or text[j] not in "[{":
        return None
    end = _matching_end(text, j)
    return json.loads(text[j : end + 1]), end


def enclosing_object(text: str, index: int) -> dict:
    """Parse the smallest JSON object that contains position `index`."""
    depth = 0
    for k in range(index, -1, -1):
        ch = text[k]
        if ch == "}":
            depth += 1
        elif ch == "{":
            if depth == 0:
                end = _matching_end(text, k)
                return json.loads(text[k : end + 1])
            depth -= 1
    raise ValueError("no enclosing object")


def iter_objects_with_key(text: str, key_marker: str) -> Iterator[dict]:
    """
    Yield each distinct JSON object that contains `key_marker`, for example
    '"appointmentId":"'. Useful when a page repeats the same object in
    several places (the same listing can appear twice).
    """
    pos = 0
    while True:
        i = text.find(key_marker, pos)
        if i < 0:
            return
        try:
            yield enclosing_object(text, i)
        except (ValueError, json.JSONDecodeError):
            pass
        pos = i + len(key_marker)


def ld_json_blocks(html: str) -> list[Any]:
    """Return every <script type="application/ld+json"> block, parsed."""
    blocks = re.findall(
        r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S
    )
    parsed = []
    for block in blocks:
        try:
            parsed.append(json.loads(block))
        except json.JSONDecodeError:
            continue
    return parsed
