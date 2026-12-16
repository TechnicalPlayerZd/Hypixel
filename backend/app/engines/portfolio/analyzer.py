
"""Portfolio candidate analysis, ported from frontend/js/app.js."""

from __future__ import annotations

from typing import Any, Callable

from app.engines.constants import (
    DEFAULT_BAZAAR_TAX,
    HOURS_PER_WEEK,
    ITEM_LIMITS,
    PORTFOLIO_FILL_SHARE,
)


CUSTOM_NAMES = {
    "BOOSTER_COOKIE": "Booster Cookie",
    "RECOMBOBULATOR_3000": "Recombobulator 3000",
    "STOCK_OF_STONKS": "Stock of Stonks",
    "HOT_POTATO_BOOK": "Hot Potato Book",
    "FUMING_POTATO_BOOK": "Fuming Potato Book",
    "SUPER_COMPACTOR_3000": "Super Compactor 3000",
}


def clean_item_name(
    product_id: str,
    item_names: dict[str, str] | None = None,
) -> str:
    """Match the frontend cleanItemName() fallback behavior."""
    if item_names and item_names.get(product_id):
        return item_names[product_id]

    if product_id in CUSTOM_NAMES:
        return CUSTOM_NAMES[product_id]

    return " ".join(
        word if word.isdigit() else word[:1].upper() + word[1:].lower()
        for word in product_id.split("_")
    )


def get_item_limit(product_id: str) -> int:
    """Match the frontend getItemLimit() behavior."""
    if ITEM_LIMITS.get(product_id):
        return ITEM_LIMITS[product_id]

    if (
        product_id.startswith("PERFECT_")
        or product_id.startswith("FLAWLESS_")
        or product_id.startswith("ENCHANTMENT_")
    ):
        return 128

    return ITEM_LIMITS.get("DEFAULT", 71680)


def analyze_item_candidate(
    product_id: str,
    product_data: dict[str, Any],
    *,
    capital: float,
    target_turnover_hours: float,
    come_back_in_hours: float | None,
    bazaar_tax: float = DEFAULT_BAZAAR_TAX,
    min_spread_pct: float = 1.5,
    max_spread_pct: float = 15.0,
    strict_volume: bool = False,
    goldilocks_filter: bool = False,
    item_names: dict[str, str] | None = None,
) -> dict[str, Any] | None:
    """Analyze one product using the original JavaScript thresholds."""

    quick_status = product_data.get("quick_status") or {}
    sell_summary = product_data.get("sell_summary") or []
    buy_summary = product_data.get("buy_summary") or []

    if not sell_summary or not buy_summary:
        return None

    buy_order_price = sell_summary[0].get("pricePerUnit") or 0
    sell_offer_price = buy_summary[0].get("pricePerUnit") or 0

    if buy_order_price <= 0 or sell_offer_price <= buy_order_price:
        return None

    buy_moving_week = quick_status.get("buyMovingWeek") or 0
    sell_moving_week = quick_status.get("sellMovingWeek") or 0
    moving_week = buy_moving_week + sell_moving_week

    if goldilocks_filter and moving_week > 25_000_000:
        return None

    spread_pct = (
        (sell_offer_price - buy_order_price) / buy_order_price
    ) * 100.0

    if spread_pct < min_spread_pct or spread_pct > max_spread_pct:
        return None

    is_expensive = (
        buy_order_price > 100_000
        or product_id in ITEM_LIMITS
        or product_id.startswith("FLAWLESS_")
    )

    if strict_volume:
        if moving_week < 3_000_000:
            return None
    elif is_expensive:
        weekly_coin_volume = moving_week * buy_order_price
        if moving_week < 5_000 and weekly_coin_volume < 50_000_000:
            return None
    else:
        if moving_week < 100_000:
            return None

    buy_queue_depth = sum(
        order.get("amount") or 0 for order in sell_summary[:3]
    )
    sell_queue_depth = sum(
        order.get("amount") or 0 for order in buy_summary[:3]
    )

    if is_expensive:
        if buy_queue_depth < 30:
            return None
    else:
        if buy_queue_depth < 5_000:
            return None

    game_limit = get_item_limit(product_id)

    hourly_instasell = (
        sell_moving_week / HOURS_PER_WEEK
        if sell_moving_week > 0
        else (moving_week * 0.5) / HOURS_PER_WEEK
    )
    hourly_instabuy = (
        buy_moving_week / HOURS_PER_WEEK
        if buy_moving_week > 0
        else (moving_week * 0.5) / HOURS_PER_WEEK
    )

    if hourly_instasell <= 0 or hourly_instabuy <= 0:
        return None

    buy_queue_delay = buy_queue_depth / hourly_instasell
    sell_queue_delay = sell_queue_depth / hourly_instabuy
    queue_delay_total = buy_queue_delay + sell_queue_delay

    unit_time_h = (
        1.0 / (PORTFOLIO_FILL_SHARE * hourly_instasell)
        + 1.0 / (PORTFOLIO_FILL_SHARE * hourly_instabuy)
    )

    if come_back_in_hours is not None and come_back_in_hours > 0:
        unit_buy_time = (
            1.0 / (PORTFOLIO_FILL_SHARE * hourly_instasell)
            + buy_queue_delay
        )
        if unit_buy_time > come_back_in_hours:
            return None

    post_tax_sell = sell_offer_price * (1.0 - bazaar_tax)
    post_tax_profit_per_item = post_tax_sell - buy_order_price

    if post_tax_profit_per_item <= 0:
        return None

    available_turnover_h = max(
        0.1, target_turnover_hours - queue_delay_total
    )
    max_turnover_qty = (
        int(available_turnover_h / unit_time_h)
        if unit_time_h > 0
        else 1
    )

    if come_back_in_hours is not None and come_back_in_hours > 0:
        available_buy_h = max(
            0.05, come_back_in_hours - buy_queue_delay
        )
        max_buy_qty = int(
            available_buy_h * PORTFOLIO_FILL_SHARE * hourly_instasell
        )
        max_order_size = max(
            1, min(game_limit, max_turnover_qty, max_buy_qty)
        )
    else:
        max_order_size = max(1, min(game_limit, max_turnover_qty))

    base_buy_h = max_order_size / (
        PORTFOLIO_FILL_SHARE * hourly_instasell
    )
    base_sell_h = max_order_size / (
        PORTFOLIO_FILL_SHARE * hourly_instabuy
    )
    effective_flip_h = base_buy_h + base_sell_h + queue_delay_total

    max_profit = max_order_size * post_tax_profit_per_item
    profit_per_hour = (
        max_profit / effective_flip_h if effective_flip_h > 0 else 0
    )
    roi_pct = (
        post_tax_profit_per_item / buy_order_price
    ) * 100.0

    return {
        "product_id": product_id,
        "display_name": clean_item_name(product_id, item_names),
        "buy_order_price": buy_order_price,
        "sell_offer_price": sell_offer_price,
        "spread_pct": spread_pct,
        "post_tax_profit": post_tax_profit_per_item,
        "roi_pct": roi_pct,
        "game_limit": game_limit,
        "hourly_instasell": hourly_instasell,
        "hourly_instabuy": hourly_instabuy,
        "buy_queue_delay": buy_queue_delay,
        "sell_queue_delay": sell_queue_delay,
        "queue_delay_total": queue_delay_total,
        "unit_time_h": unit_time_h,
        "max_order_size": max_order_size,
        "max_profit": max_profit,
        "profit_per_hour": profit_per_hour,
        "buy_queue_depth": buy_queue_depth,
        "sell_queue_depth": sell_queue_depth,
    }
