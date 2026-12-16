"""Enchanted book combine flipper."""
import math

from config import EXPLICIT_BASE_LEVELS, EXPLICIT_LIMITS
from market import (durations, fill_hours, over_time_limit, sort_results,
                    weighted_fill)
from utils import title_case


def _raw_key(name):
    return name[len("ultimate_"):] if name.startswith("ultimate_") else name


def combinable_limit(name, levels, enchants):
    keys = (name, _raw_key(name))
    for key in keys:
        if key in EXPLICIT_LIMITS:
            return EXPLICIT_LIMITS[key]
    if not enchants:
        return max(levels)
    max_xp = enchants.get("max_xp_table_levels") or {}
    xp_cost = enchants.get("enchants_xp_cost") or {}
    if name == "prosecute":
        keys += ("PROSECUTE",)
    for key in keys:
        if key in max_xp:
            return max_xp[key]
    for key in keys:
        if isinstance(xp_cost.get(key), list):
            return len(xp_cost[key])
    if name.startswith("turbo_"):
        return 5
    return max(levels)


def base_level(name, levels):
    for key in (name, _raw_key(name)):
        if key in EXPLICIT_BASE_LEVELS:
            return EXPLICIT_BASE_LEVELS[key]
    return min(levels)


def category(name):
    if name.startswith("ultimate_"):
        return "ultimate"
    return "turbo" if name.startswith("turbo_") else "regular"


def _expand(node, needed, books, combines):
    """Accumulate base books and combine counts for `needed` outputs."""
    if node["type"] != "combine":
        entry = books.setdefault(node["level"], {
            "level": node["level"], "name": f"{node['name']} {node['level']}",
            "total_qty": 0})
        entry["total_qty"] += needed
        return
    combines[node["level"]] = combines.get(node["level"], 0) + needed
    for child in node["children"]:
        _expand(child, needed, books, combines)


def _evaluate(tree, levels, level, settings):
    cfg = settings
    data = levels[level]
    target = max(1, cfg.batch_qty)

    raw_sale = data["buy_order_p" if cfg.insta_sell else "sell_offer_p"]
    if data["volume"] < 20 or raw_sale <= 0:
        return None

    books, combines = {}, {}
    _expand(tree, target, books, combines)
    total_combines = sum(combines.values())
    if total_combines <= 0:
        return None

    total_cost = 0.0
    max_exec = math.inf
    for mat_level, info in sorted(books.items()):
        p = levels.get(mat_level)
        if not p:
            continue
        needed = info["total_qty"]
        if cfg.insta_buy:
            avg, filled = weighted_fill(p["buy_summary"], needed)
            unit = avg if filled > 0 else p["sell_offer_p"]
            ratio = max(1, needed / target)
            max_exec = min(max_exec, math.floor(p["total_buy_avail"] / ratio))
        else:
            unit = p["buy_order_p"]
        info["avg_unit_price"] = unit
        info["total_cost"] = unit * needed
        total_cost += unit * needed

    sale = data["sell_offer_p"]
    if cfg.insta_sell:
        avg, filled = weighted_fill(data["sell_summary"], target)
        if filled > 0:
            sale = avg
        max_exec = min(max_exec, data["total_sell_avail"])
    if max_exec == math.inf:
        max_exec = 999

    gross = sale * target
    tax = gross * cfg.tax
    profit = gross - tax - total_cost
    if profit <= 0:
        return None

    buy_hours = sell_hours = 0
    if not cfg.insta_buy:
        # As in the original: queue and rate come from the output book.
        for info in books.values():
            buy_hours = max(buy_hours, fill_hours(
                info["total_qty"], data["hourly_instasell"], data["buy_queue_depth"]))
    if not cfg.insta_sell:
        sell_hours = fill_hours(target, data["hourly_instabuy"], data["sell_queue_depth"])
    timing = durations(cfg, buy_hours, sell_hours)
    if over_time_limit(cfg, timing):
        return None

    return {
        "level": level,
        "volume": data["volume"],
        "total_cost": total_cost,
        "gross": gross,
        "tax": tax,
        "total_profit": profit,
        "unit_cost": total_cost / target,
        "sale_price": sale,
        "unit_profit": profit / target,
        "pct": profit / total_cost * 100 if total_cost > 0 else 0,
        "total_combines": total_combines,
        "steps": [{"level": k, "count": v} for k, v in sorted(combines.items())],
        "produced": target,
        "max_executable": max_exec,
        "fully_available": max_exec >= target,
        "tree": tree,
        "materials": books,
        "durations": timing,
    }


def book_flips(book_prices, enchants, settings):
    out = []
    for key, levels in book_prices.items():
        limit = combinable_limit(key, levels, enchants)
        if limit <= 1:
            continue
        base = base_level(key, levels)
        name = title_case(key)
        cost, trees = {}, {}

        for level in sorted(levels):
            data = levels[level]
            direct = data["sell_offer_p" if settings.insta_buy else "buy_order_p"]
            best = direct if direct > 0 else math.inf
            tree = {"type": "insta" if settings.insta_buy else "buy_order",
                    "name": name, "level": level, "unit_cost": direct, "children": []}

            if base < level <= limit and level - 1 in cost:
                combined = 2 * cost[level - 1]
                if combined < best:
                    best = combined
                    tree = {"type": "combine", "name": name, "level": level,
                            "unit_cost": combined,
                            "children": [trees[level - 1], trees[level - 1]]}

            if best == math.inf:
                continue
            cost[level], trees[level] = best, tree

            result = _evaluate(tree, levels, level, settings)
            if result:
                result.update(key=key, name=name, category=category(key),
                              base_level=base, limit=limit)
                out.append(result)
    return sort_results(out, settings, count_key="total_combines")
