from typing import Any


def parse_order_book(product: dict[str, Any]) -> dict[str, Any]:
    quick = product.get("quick_status") or {}
    sell_summary = product.get("sell_summary") or []
    buy_summary = product.get("buy_summary") or []

    buy_order_price = (
        sell_summary[0]["pricePerUnit"]
        if sell_summary else quick.get("sellPrice", 0)
    )
    sell_offer_price = (
        buy_summary[0]["pricePerUnit"]
        if buy_summary else quick.get("buyPrice", 0)
    )

    buy_moving_week = quick.get("buyMovingWeek", 0)
    sell_moving_week = quick.get("sellMovingWeek", 0)

    return {
        "buy_order_p": buy_order_price,
        "sell_offer_p": sell_offer_price,
        "buy_summary": buy_summary,
        "sell_summary": sell_summary,
        "total_buy_avail": sum(o.get("amount", 0) for o in buy_summary),
        "total_sell_avail": sum(o.get("amount", 0) for o in sell_summary),
        "buy_moving_week": buy_moving_week,
        "sell_moving_week": sell_moving_week,
        "hourly_instasell": (
            sell_moving_week / 168 if sell_moving_week > 0 else 1.0
        ),
        "hourly_instabuy": (
            buy_moving_week / 168 if buy_moving_week > 0 else 1.0
        ),
        "buy_queue_depth": sum(
            o.get("amount", 0) for o in sell_summary[:3]
        ),
        "sell_queue_depth": sum(
            o.get("amount", 0) for o in buy_summary[:3]
        ),
        "volume": sell_moving_week + buy_moving_week,
    }


def build_shard_price_map(products: dict[str, Any]) -> dict[str, Any]:
    result = {}

    for item_id, product in products.items():
        if not item_id.startswith("SHARD_"):
            continue

        prices = parse_order_book(product)

        if prices["buy_order_p"] > 0 or prices["sell_offer_p"] > 0:
            result[item_id] = prices

    return result


def build_book_price_map(products: dict[str, Any]) -> dict[str, Any]:
    result = {}

    for item_id, product in products.items():
        if not item_id.startswith("ENCHANTMENT_"):
            continue

        parts = item_id.removeprefix("ENCHANTMENT_").split("_")
        if not parts[-1].isdigit():
            continue

        level = int(parts[-1])
        enchant_key = "_".join(parts[:-1]).lower()

        prices = parse_order_book(product)
        prices["pid"] = item_id
        prices["level"] = level

        result.setdefault(enchant_key, {})[level] = prices

    return result


def build_market_data(products: dict[str, Any]) -> dict[str, Any]:
    return {
        "products": products,
        "shardPrices": build_shard_price_map(products),
        "bookPrices": build_book_price_map(products),
    }
