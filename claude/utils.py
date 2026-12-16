"""Parsing and formatting helpers."""
import math
import re

_LEADING_NUMBER = re.compile(r"^\s*[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?", re.I)


def parse_float(text):
    """Read the leading number of a string; 0.0 if there is none."""
    match = _LEADING_NUMBER.match(text)
    return float(match.group(0)) if match else 0.0


def round_half_up(value):
    return math.floor(value + 0.5)


def parse_number(text):
    """'220m' -> 220000000.0, '1.5b' -> 1500000000.0"""
    if not text:
        return 0
    cleaned = re.sub(r"[,$\s]", "", str(text).strip().lower()).replace("coins", "", 1)
    mult = {"b": 1e9, "m": 1e6, "k": 1e3}.get(cleaned[-1:], 1.0)
    if mult != 1.0:
        cleaned = cleaned[:-1]
    return parse_float(cleaned) * mult


def parse_time(text):
    """Return hours, or None for no limit. Accepts '30m', '5h', '2d'."""
    if not text:
        return None
    cleaned = str(text).strip().lower()
    if cleaned in ("none", "unlimited", "no", "0", "all", ""):
        return None
    number = parse_float(re.sub(r"[a-z]", "", cleaned))
    if cleaned.endswith(("mins", "min", "m")):
        return number / 60.0
    if cleaned.endswith(("days", "day", "d")):
        return number * 24.0
    return number


def title_case(identifier):
    return " ".join(w if w.isdigit() else w[:1].upper() + w[1:].lower()
                    for w in identifier.split("_"))


def fmt(n):
    if n is None or math.isnan(n):
        return "0"
    a = abs(n)
    if a >= 1e9:
        return f"{n / 1e9:.2f}B"
    if a >= 1e6:
        return f"{n / 1e6:.2f}M"
    if a >= 1e3:
        return f"{n / 1e3:.1f}K"
    return f"{round_half_up(n):,}"


def format_coins(value):
    if value is None or math.isnan(value):
        return "0"
    a = abs(value)
    if a >= 100000:
        return f"{value:,.0f}"
    if a >= 1000:
        return f"{value:,.1f}"
    return f"{value:,.2f}"


def format_duration(hours):
    if hours <= 0:
        return "< 5s"
    if hours < 1 / 60:
        secs = max(1, round_half_up(hours * 3600))
        return f"~{secs} sec{'s' if secs != 1 else ''}"
    if hours < 1:
        mins = max(1, round_half_up(hours * 60))
        return f"~{mins} min{'s' if mins != 1 else ''}"
    if hours < 24:
        return f"~{hours:.1f} hrs"
    return f"~{hours / 24:.1f} days ({hours:.0f}h)"
