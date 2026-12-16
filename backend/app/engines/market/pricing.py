
from __future__ import annotations

import math
from typing import Any


def _number(value: Any, default: float = 0.0) -> float:
    try:
        result = float(value)
    except (TypeError, ValueError):
        return default

    return result if math.isfinite(result) else default


def _orders(product: dict[str, Any], key: str) -> list[dict[str, Any]]:
    value = product.get(key)
    return value if isinstance(value, list) else []


def _depth(orders: list[dict[str, Any]]) -> float:
    return sum(
        max(0.0, _number(order.get("amount")))
        for order in orders
    )


def parse_order_book(product: dict[str, Any]) -> dict[str, Any]:
    """
    Normalize one Hypixel Bazaar product.

    Hypixel's raw field semantics:
    - buy_summary: existing sell offers (asks).
    - sell_summary: existing buy orders (bids).

    Application semantics:
    - buy_order_p: highest existing buy order.
    - sell_offer_p: lowest existing sell offer.

    Instant buy consumes buy_summary.
    Instant sell consumes sell_summary.
    """
    quick = product.get("quick_status") or {}

    # Preserve the original Hypixel field names.
    buy_summary = _orders(product, "buy_summary")   # Sell offers
    sell_summary = _orders(product, "sell_summary") # Buy orders

    buy_moving_week = max(
        0.0, _number(quick.get("buyMovingWeek"))
    )
    sell_moving_week = max(
        0.0, _number(quick.get("sellMovingWeek"))
    )

    # Highest buy order (bid).
    buy_order_price = (
        _number(sell_summary[0].get("pricePerUnit"))
        if sell_summary
        else _number(quick.get("sellPrice"))
    )

    # Lowest sell offer (ask).
    sell_offer_price = (
        _number(buy_summary[0].get("pricePerUnit"))
        if buy_summary
        else _number(quick.get("buyPrice"))
    )

    return {
        "buy_order_p": buy_order_price,
        "sell_offer_p": sell_offer_price,

        # Raw Hypixel arrays. Do not rename or reverse these.
        "buy_summary": buy_summary,
        "sell_summary": sell_summary,

        # Total executable depth.
        # Buy orders are what an instant seller can consume.
        "total_buy_avail": _depth(sell_summary),

        # Sell offers are what an instant buyer can consume.
        "total_sell_avail": _depth(buy_summary),

        "buy_moving_week": buy_moving_week,
        "sell_moving_week": sell_moving_week,

        # Historical transaction rates.
        "hourly_instasell": (
            sell_moving_week / 168.0
            if sell_moving_week > 0 else 1.0
        ),
        "hourly_instabuy": (
            buy_moving_week / 168.0
            if buy_moving_week > 0 else 1.0
        ),

        # Existing queue depths for passive orders.
        # Passive buy orders join the existing buy-order queue.
        "buy_queue_depth": _depth(sell_summary[:3]),

        # Passive sell offers join the existing sell-offer queue.
        "sell_queue_depth": _depth(buy_summary[:3]),

        "volume": buy_moving_week + sell_moving_week,
    }


def build_shard_price_map(
    products: dict[str, Any],
) -> dict[str, Any]:
    result = {}

    for item_id, product in products.items():
        if not item_id.startswith("SHARD_"):
            continue

        prices = parse_order_book(product)

        if (
            prices["buy_order_p"] > 0
            or prices["sell_offer_p"] > 0
        ):
            result[item_id] = prices

    return result


def build_book_price_map(
    products: dict[str, Any],
) -> dict[str, Any]:
    result = {}

    for item_id, product in products.items():
        if not item_id.startswith("ENCHANTMENT_"):
            continue

        parts = item_id.removeprefix("ENCHANTMENT_").split("_")

        if len(parts) < 2 or not parts[-1].isdigit():
            continue

        level = int(parts[-1])
        enchant_key = "_".join(parts[:-1]).lower()

        prices = parse_order_book(product)
        prices["pid"] = item_id
        prices["level"] = level

        result.setdefault(enchant_key, {})[level] = prices

    return result


def build_market_data(
    products: dict[str, Any],
) -> dict[str, Any]:
    return {
        "products": products,
        "shardPrices": build_shard_price_map(products),
        "bookPrices": build_book_price_map(products),
    }
