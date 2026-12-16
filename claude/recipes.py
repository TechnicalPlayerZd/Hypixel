"""Craft flipper and essence shop flipper."""
import math

from market import (durations, fill_hours, over_time_limit, parse_order_book,
                    sort_results, weighted_fill)


def _evaluate(item_id, materials, per_batch, products, data, settings):
    """Shared costing for anything made from a fixed list of Bazaar materials."""
    cfg = settings
    product = products[item_id]
    p_out = parse_order_book(product)
    batches = math.ceil(max(1, cfg.batch_qty) / per_batch)
    produced = batches * per_batch

    total_cost = 0.0
    max_exec = math.inf
    breakdown = {}
    books = {}
    for mat_id, per_qty in materials.items():
        p = books[mat_id] = parse_order_book(products[mat_id])
        needed = per_qty * batches
        unit = p["sell_offer_p"]
        if cfg.insta_buy:
            avg, filled = weighted_fill(p["buy_summary"], needed)
            if filled > 0:
                unit = avg
            max_exec = min(max_exec, math.floor(p["total_buy_avail"] / per_qty))
        else:
            unit = p["buy_order_p"]
        total_cost += unit * needed
        breakdown[mat_id] = {"name": data.item_name(mat_id), "total_qty": needed,
                             "avg_unit_price": unit, "total_cost": unit * needed}

    sale = p_out["sell_offer_p"]
    if cfg.insta_sell:
        avg, filled = weighted_fill(p_out["sell_summary"], produced)
        if filled > 0:
            sale = avg
        max_exec = min(max_exec, p_out["total_sell_avail"])
    if max_exec == math.inf:
        max_exec = 999

    gross = sale * produced
    tax = gross * cfg.tax
    profit = gross - tax - total_cost
    if profit <= 0:
        return None

    buy_hours = sell_hours = 0
    if not cfg.insta_buy:
        for mat_id, info in breakdown.items():
            p = books[mat_id]
            buy_hours = max(buy_hours, fill_hours(
                info["total_qty"], p["hourly_instasell"], p["buy_queue_depth"]))
    if not cfg.insta_sell:
        sell_hours = fill_hours(produced, p_out["hourly_instabuy"],
                                p_out["sell_queue_depth"])
    timing = durations(cfg, buy_hours, sell_hours)
    if over_time_limit(cfg, timing):
        return None

    return {
        "item_id": item_id,
        "materials": breakdown,
        "batches": batches,
        "total_cost": total_cost,
        "gross": gross,
        "tax": tax,
        "total_profit": profit,
        "unit_cost": total_cost / produced,
        "sale_price": sale,
        "unit_profit": profit / produced,
        "pct": profit / total_cost * 100 if total_cost > 0 else 0,
        "produced": produced,
        "max_executable": max_exec,
        "fully_available": max_exec >= produced,
        "volume": p_out["volume"],
        "durations": timing,
    }


def craft_flips(products, data, settings, is_unlocked=lambda recipe: True):
    out = []
    for item_id, rec in (data.craft_recipes or {}).items():
        if item_id not in products or not is_unlocked(rec):
            continue
        mats = rec.get("materials")
        if not mats or not all(m in products for m in mats):
            continue
        if parse_order_book(products[item_id])["volume"] < 20:
            continue
        result = _evaluate(item_id, mats, rec.get("count") or 1, products, data, settings)
        if result:
            result.update(name=rec.get("name") or data.item_name(item_id),
                          category=(rec.get("tier") or "COMMON").lower(),
                          requirement=rec.get("requirement"))
            out.append(result)
    return sort_results(out, settings)


def essence_flips(products, data, settings):
    out = []
    for item_id, meta in data.essence_recipes.items():
        if item_id not in products:
            continue
        mats = meta["materials"]
        # A material with no Bazaar price would count as free and fake the profit
        if not all(m in products for m in mats):
            continue
        result = _evaluate(item_id, mats, meta.get("count") or 1, products, data, settings)
        if result:
            result.update(name=meta["name"], category=meta["category"], shop=meta["shop"])
            out.append(result)
    return sort_results(out, settings)
