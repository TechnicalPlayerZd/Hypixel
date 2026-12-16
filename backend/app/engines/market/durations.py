"""Shared passive-order duration estimates for books, crafts and essence."""

from __future__ import annotations

from typing import Any

from app.engines.constants import ORDER_FILL_SHARE
from app.engines.market.pricing import parse_order_book



def format_duration(hours: float) -> str:
    if hours <= 0:
        return "< 5s"

    if hours < (1.0 / 60.0):
        seconds = max(1, round(hours * 3600))
        suffix = "s" if seconds == 1 else "s"
        return f"~{seconds} sec{suffix}"

    if hours < 1.0:
        minutes = max(1, round(hours * 60))
        suffix = "" if minutes == 1 else "s"
        return f"~{minutes} min{suffix}"

    if hours < 24.0:
        return f"~{hours:.1f} hrs"

    days = hours / 24.0
    return f"~{days:.1f} days ({hours:.0f}h)"



def calculate_generic_durations(
    materials_map: dict[str, Any],
    out_prod: dict[str, Any] | None,
    out_qty: float,
    products_data: dict[str, Any],
    input_mode: str,
    output_mode: str,
) -> dict[str, Any]:
    """Mirror claude/durations.js using the shared Python order-book parser.

    materials_map values must contain item_id and qty.
    """
    is_insta_buy = input_mode == "instabuy"
    is_insta_sell = output_mode == "instasell"

    if is_insta_buy and is_insta_sell:
        return {
            "buyHours": 0.0,
            "sellHours": 0.0,
            "totalHours": 0.0,
            "buyStr": "Instant",
            "sellStr": "Instant",
            "totalStr": "< 5s",
        }

    max_buy_hours = 0.0

    if not is_insta_buy:
        for material in materials_map.values():
            product = products_data.get(material.get("item_id"))
            if not product:
                continue

            parsed = parse_order_book(product)
            hourly_rate = max(0.0, parsed["hourly_instasell"])
            queue_delay = parsed["buy_queue_depth"] / max(1.0, hourly_rate)
            fill_hours = (
                material["qty"] / max(0.5, hourly_rate * ORDER_FILL_SHARE)
            ) + queue_delay
            max_buy_hours = max(max_buy_hours, fill_hours)

    sell_hours = 0.0

    if not is_insta_sell and out_prod:
        parsed = parse_order_book(out_prod)
        hourly_rate = max(0.0, parsed["hourly_instabuy"])
        queue_delay = parsed["sell_queue_depth"] / max(1.0, hourly_rate)
        sell_hours = (
            out_qty / max(0.5, hourly_rate * ORDER_FILL_SHARE)
        ) + queue_delay

    total_hours = max_buy_hours + sell_hours

    return {
        "buyHours": max_buy_hours,
        "sellHours": sell_hours,
        "totalHours": total_hours,
        "buyStr": format_duration(max_buy_hours),
        "sellStr": format_duration(sell_hours),
        "totalStr": format_duration(total_hours),
    }
