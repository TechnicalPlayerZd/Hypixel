"""Input parsing helpers migrated from claude/parsing.js."""

from __future__ import annotations

import re
from typing import Any


_NUMBER_SUFFIXES = {
    "k": 1_000.0,
    "m": 1_000_000.0,
    "b": 1_000_000_000.0,
}


def parse_number_input(value: Any) -> float | None:
    """Parse values such as '1.5m', '$250k' or '1,200'."""
    if value is None:
        return None

    text = str(value).strip().lower()
    if not text:
        return None

    text = (
        text.replace(",", "")
        .replace("$", "")
        .replace("coins", "")
        .replace("coin", "")
        .strip()
    )

    match = re.fullmatch(r"([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*([kmb]?)", text)
    if not match:
        return None

    number = float(match.group(1))
    suffix = match.group(2)
    return number * _NUMBER_SUFFIXES.get(suffix, 1.0)


def parse_time_input(value: Any) -> float | None:
    """Parse a duration into hours; return None for unlimited/empty values."""
    if value is None:
        return None

    text = str(value).strip().lower()
    if not text or text in {"none", "unlimited", "no", "0", "all"}:
        return None

    # Match the source JS behavior: suffix determines the conversion.
    match = re.fullmatch(r"([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(mins?|m|days?|d|hrs?|h)?", text)
    if not match:
        try:
            return float(text)
        except ValueError:
            return None

    amount = float(match.group(1))
    unit = match.group(2) or ""

    if unit in {"min", "mins", "m"}:
        return amount / 60.0
    if unit in {"day", "days", "d"}:
        return amount * 24.0
    return amount
