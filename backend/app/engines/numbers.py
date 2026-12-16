"""Shared numeric and order-book helpers."""

from __future__ import annotations

import math
from typing import Any


def number(value: Any, default: float = 0.0) -> float:
    """Convert a value to a finite float, otherwise return default."""
    try:
        result = float(value)
    except (TypeError, ValueError):
        return default

    return result if math.isfinite(result) else default


def order_depth(orders: list[dict[str, Any]]) -> float:
    """Sum non-negative quantities across order-book levels."""
    return sum(max(0.0, number(order.get("amount"))) for order in orders or [])
