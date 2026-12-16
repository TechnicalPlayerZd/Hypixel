
from __future__ import annotations

import math
from typing import Any


def _number(value: Any, default: float = 0.0) -> float:
    """Convert an order-book value to a finite float."""
    try:
        result = float(value)
    except (TypeError, ValueError):
        return default

    return result if math.isfinite(result) else default


def weighted_fill(
    orders: list[dict[str, Any]],
    required_qty: float,
) -> dict[str, Any]:
    """
    Execute a requested quantity against ordered Bazaar book levels.

    The caller is responsible for supplying levels in execution order:
    - Instant buy: cheapest sell offers first (buy_summary).
    - Instant sell: highest buy orders first (sell_summary).

    Partial fills are returned accurately. They are never represented
    as complete executions.
    """
    required_qty = _number(required_qty)

    if required_qty <= 0:
        return {
            "avgPrice": 0.0,
            "filledQty": 0.0,
            "totalValue": 0.0,
            "requestedQty": required_qty,
            "remainingQty": 0.0,
            "complete": False,
        }

    total_value = 0.0
    filled_qty = 0.0

    for order in orders or []:
        if filled_qty >= required_qty:
            break

        available = max(0.0, _number(order.get("amount")))
        price = max(0.0, _number(order.get("pricePerUnit")))

        if available <= 0 or price <= 0:
            continue

        take = min(available, required_qty - filled_qty)

        total_value += take * price
        filled_qty += take

    remaining_qty = max(0.0, required_qty - filled_qty)

    # Small tolerance avoids floating-point rounding errors.
    complete = remaining_qty <= max(1e-9, required_qty * 1e-9)

    average_price = (
        total_value / filled_qty
        if filled_qty > 0
        else 0.0
    )

    return {
        "avgPrice": average_price,
        "filledQty": filled_qty,
        "totalValue": total_value,
        "requestedQty": required_qty,
        "remainingQty": 0.0 if complete else remaining_qty,
        "complete": complete,
    }


def weighted_insta_buy(
    orders: list[dict[str, Any]],
    required_qty: float,
) -> dict[str, Any]:
    """Buy immediately from sell offers."""
    result = weighted_fill(orders, required_qty)

    return {
        **result,
        "totalCost": result["totalValue"],
    }


def weighted_insta_sell(
    orders: list[dict[str, Any]],
    required_qty: float,
) -> dict[str, Any]:
    """Sell immediately into existing buy orders."""
    result = weighted_fill(orders, required_qty)

    return {
        **result,
        "totalRev": result["totalValue"],
    }


def require_complete_fill(
    fill: dict[str, Any],
) -> bool:
    """
    Return whether an execution can be treated as a full-batch execution.

    Use this before calculating profit from an instant transaction.
    """
    return bool(fill.get("complete")) and (
        fill.get("filledQty", 0) > 0
    )
