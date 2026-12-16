"""Bazaar price fetching, order-book parsing and fill-time estimates."""
import json
import urllib.request

from utils import format_duration

BAZAAR_URL = "https://api.hypixel.net/v2/skyblock/bazaar"


def fetch_products(snapshot=None):
    """Return the Bazaar 'products' map from the live API or a saved JSON file."""
    if snapshot:
        with open(snapshot, encoding="utf-8") as handle:
            return json.load(handle).get("products") or {}
    request = urllib.request.Request(BAZAAR_URL, headers={"User-Agent": "lyns-flipper"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response).get("products") or {}


def parse_order_book(product):
    quick = product.get("quick_status") or {}
    ss = product.get("sell_summary") or []
    bs = product.get("buy_summary") or []
    buy_week = quick.get("buyMovingWeek") or 0
    sell_week = quick.get("sellMovingWeek") or 0

    def depth(orders):
        return sum(o.get("amount") or 0 for o in orders)

    return {
        "buy_order_p": ss[0]["pricePerUnit"] if ss else quick.get("sellPrice") or 0,
        "sell_offer_p": bs[0]["pricePerUnit"] if bs else quick.get("buyPrice") or 0,
        "buy_summary": bs,
        "sell_summary": ss,
        "total_buy_avail": depth(bs),
        "total_sell_avail": depth(ss),
        "hourly_instasell": sell_week / 168.0 if sell_week > 0 else 1.0,
        "hourly_instabuy": buy_week / 168.0 if buy_week > 0 else 1.0,
        "buy_queue_depth": depth(ss[:3]),
        "sell_queue_depth": depth(bs[:3]),
        "volume": sell_week + buy_week,
    }


def build_shard_prices(products):
    prices = {}
    for pid, product in products.items():
        if pid.startswith("SHARD_"):
            book = parse_order_book(product)
            if book["buy_order_p"] > 0 or book["sell_offer_p"] > 0:
                prices[pid] = book
    return prices


def build_book_prices(products):
    prices = {}
    for pid, product in products.items():
        if not pid.startswith("ENCHANTMENT_"):
            continue
        parts = pid.replace("ENCHANTMENT_", "", 1).split("_")
        if not parts[-1].isdigit():
            continue
        level = int(parts[-1])
        book = parse_order_book(product)
        book.update(pid=pid, level=level)
        prices.setdefault("_".join(parts[:-1]).lower(), {})[level] = book
    return prices


def weighted_fill(orders, quantity):
    """Walk the order book; return (average price, filled quantity)."""
    if not orders or quantity <= 0:
        return 0, 0
    total, filled = 0.0, 0
    for order in orders:
        take = min(order.get("amount") or 0, quantity - filled)
        total += take * (order.get("pricePerUnit") or 0.0)
        filled += take
        if filled >= quantity:
            break
    return (total / filled, filled) if filled else (0, 0)


def fill_hours(quantity, hourly_rate, queue_depth):
    queue_delay = queue_depth / max(1.0, hourly_rate)
    return quantity / max(0.5, hourly_rate * 0.10) + queue_delay


def durations(settings, buy_hours=0, sell_hours=0):
    """Package buy/sell estimates. Instant modes contribute zero."""
    total = buy_hours + sell_hours
    instant = settings.insta_buy and settings.insta_sell
    label = (lambda h: "Instant") if instant else format_duration
    return {
        "buy_hours": buy_hours,
        "sell_hours": sell_hours,
        "total_hours": total,
        "buy_str": label(buy_hours),
        "sell_str": label(sell_hours),
        "total_str": format_duration(total),
    }


def over_time_limit(settings, timing):
    limit = settings.max_total_time
    return limit is not None and timing["total_hours"] > limit


def sort_results(results, settings, profit_key="total_profit", count_key=None):
    if settings.sort_by == "percent":
        results.sort(key=lambda r: -r["pct"])
    elif settings.sort_by == "time":
        results.sort(key=lambda r: r["durations"]["total_hours"])
    elif settings.sort_by == "fusions" and count_key:
        results.sort(key=lambda r: r[count_key])
    else:
        results.sort(key=lambda r: -r[profit_key])
    return results
