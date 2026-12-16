"""Enchanted-book flip calculations migrated from claude/books.js.

This module contains calculation logic only. Browser rendering and DOM updates
remain in the frontend.
"""
from __future__ import annotations

import math
from typing import Any, Callable, Mapping

from app.engines.constants import (
    EXPLICIT_BASE_LEVELS,
    EXPLICIT_LIMITS,
    MIN_WEEKLY_VOLUME,
    UNKNOWN_MAX_EXECUTABLE,
)

from app.engines.constants import (
    DEFAULT_BAZAAR_TAX,
    MIN_WEEKLY_VOLUME,
    UNKNOWN_MAX_EXECUTABLE,
)

from app.engines.market.execution import weighted_insta_buy, weighted_insta_sell


def _number(value: Any, default: float = 0.0) -> float:
    try:
        result = float(value)
        return result if math.isfinite(result) else default
    except (TypeError, ValueError):
        return default


def get_book_combinable_limit(
    enchant_name: str,
    bz_levels: Mapping[Any, Any],
    enchants_data: Mapping[str, Any] | None = None,
) -> int:
    raw_key = enchant_name.removeprefix("ultimate_")
    if enchant_name in EXPLICIT_LIMITS:
        return int(EXPLICIT_LIMITS[enchant_name])
    if raw_key in EXPLICIT_LIMITS:
        return int(EXPLICIT_LIMITS[raw_key])

    if not enchants_data:
        return max((int(level) for level in bz_levels), default=1)

    max_xp = enchants_data.get("max_xp_table_levels") or {}
    xp_cost = enchants_data.get("enchants_xp_cost") or {}

    for key in (enchant_name, raw_key, "PROSECUTE" if enchant_name == "prosecute" else None):
        if key is not None and key in max_xp:
            return int(max_xp[key])

    for key in (enchant_name, raw_key, "PROSECUTE" if enchant_name == "prosecute" else None):
        costs = xp_cost.get(key) if key is not None else None
        if isinstance(costs, list):
            return len(costs)

    if enchant_name.startswith("turbo_"):
        return 5
    return max((int(level) for level in bz_levels), default=1)


def get_book_base_level(enchant_name: str, bz_levels: Mapping[Any, Any]) -> int:
    raw_key = enchant_name.removeprefix("ultimate_")
    if enchant_name in EXPLICIT_BASE_LEVELS:
        return int(EXPLICIT_BASE_LEVELS[enchant_name])
    if raw_key in EXPLICIT_BASE_LEVELS:
        return int(EXPLICIT_BASE_LEVELS[raw_key])
    return min((int(level) for level in bz_levels), default=1)


def get_enchant_category(enchant_key: str) -> str:
    if enchant_key.startswith("ultimate_"):
        return "ultimate"
    if enchant_key.startswith("turbo_"):
        return "turbo"
    return "regular"


def calculate_book_batch_tree(
    node: Mapping[str, Any],
    needed_units: float,
    base_books: dict[str, dict[str, Any]],
    acc_combines: dict[str, Any],
) -> None:
    if node.get("type") != "combine":
        level_key = str(node["level"])
        if level_key not in base_books:
            base_books[level_key] = {
                "level": int(node["level"]),
                "name": f'{node["name"]} {node["level"]}',
                "total_qty": 0.0,
                "unit_price": _number(node.get("unit_cost")),
            }
        base_books[level_key]["total_qty"] += needed_units
        return

    acc_combines["total"] += needed_units
    level_key = str(node["level"])
    if level_key not in acc_combines["steps"]:
        acc_combines["steps"][level_key] = {
            "level": int(node["level"]),
            "count": 0.0,
        }
    acc_combines["steps"][level_key]["count"] += needed_units

    for child in node.get("children", []):
        calculate_book_batch_tree(child, needed_units, base_books, acc_combines)


def calculate_book_durations(
    base_books: Mapping[str, Mapping[str, Any]],
    out_product: Mapping[str, Any],
    out_qty: float,
    input_mode: str,
    output_mode: str,
    order_fill_share: float = 0.10,
) -> dict[str, Any]:
    """Preserves the original JS behavior, including its input queue quirk."""
    is_insta_buy = input_mode == "instabuy"
    is_insta_sell = output_mode == "instasell"

    if is_insta_buy and is_insta_sell:
        return {
            "buyHours": 0.0, "sellHours": 0.0, "totalHours": 0.0,
            "buyStr": "Instant", "sellStr": "Instant", "totalStr": "< 5s",
        }

    def format_duration(hours: float) -> str:
        if hours < 1 / 60:
            return "< 1m"
        if hours < 1:
            return f"{round(hours * 60)}m"
        if hours < 24:
            return f"{hours:.1f}h"
        return f"{hours / 24:.1f}d"

    max_buy_hours = 0.0
    if not is_insta_buy:
        # Original JS uses out_product queue/demand for every base material.
        hourly_sell = max(0.0, _number(out_product.get("hourly_instasell"), 1.0))
        queue_delay = _number(out_product.get("buy_queue_depth")) / max(1.0, hourly_sell)
        for material in base_books.values():
            fill_hours = (
                _number(material.get("total_qty"))
                / max(0.5, hourly_sell * order_fill_share)
            ) + queue_delay
            max_buy_hours = max(max_buy_hours, fill_hours)

    sell_hours = 0.0
    if not is_insta_sell:
        hourly_buy = max(0.0, _number(out_product.get("hourly_instabuy"), 1.0))
        queue_delay = _number(out_product.get("sell_queue_depth")) / max(1.0, hourly_buy)
        sell_hours = (
            out_qty / max(0.5, hourly_buy * order_fill_share)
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


def calculate_book_flips(
    book_prices: Mapping[str, Mapping[Any, Mapping[str, Any]]],
    *,
    config: Mapping[str, Any],
    enchants_data: Mapping[str, Any] | None = None,
    bazaar_tax: float = DEFAULT_BAZAAR_TAX,
    min_weekly_volume: float = MIN_WEEKLY_VOLUME,
    unknown_max_executable: int = UNKNOWN_MAX_EXECUTABLE,
    order_fill_share: float = 0.10,
    format_enchant_name: Callable[[str], str] | None = None,
) -> list[dict[str, Any]]:
    """Return book flip candidates using the original books.js algorithm."""
    format_name = format_enchant_name or (lambda key: key.replace("_", " ").title())
    input_mode = config.get("inputMode", "instabuy")
    output_mode = config.get("outputMode", "instasell")
    is_insta_buy = input_mode == "instabuy"
    is_insta_sell = output_mode == "instasell"
    target_qty = max(1, int(_number(config.get("batchQty"), 1)) or 1)
    max_total_time = config.get("maxTotalTime")
    results: list[dict[str, Any]] = []

    for enchant_key, levels in book_prices.items():
        if not levels:
            continue
        normalized_levels = {int(level): pdata for level, pdata in levels.items()}
        limit = get_book_combinable_limit(enchant_key, normalized_levels, enchants_data)
        base_level = get_book_base_level(enchant_key, normalized_levels)
        sorted_levels = sorted(normalized_levels)
        category = get_enchant_category(enchant_key)
        display_name = format_name(enchant_key)
        if limit <= 1:
            continue

        optimal_cost: dict[int, float] = {}
        optimal_tree: dict[int, dict[str, Any]] = {}

        for level in sorted_levels:
            pdata = normalized_levels[level]
            direct_buy_cost = _number(
                pdata.get("sell_offer_p") if is_insta_buy else pdata.get("buy_order_p")
            )
            best_cost = direct_buy_cost if direct_buy_cost > 0 else math.inf
            best_tree: dict[str, Any] = {
                "type": "insta" if is_insta_buy else "buy_order",
                "enchant": enchant_key,
                "name": display_name,
                "level": level,
                "unit_cost": direct_buy_cost,
                "pid": pdata.get("pid"),
                "children": [],
            }

            if level > base_level and level <= limit and level - 1 in optimal_cost:
                combine_cost = 2 * optimal_cost[level - 1]
                if combine_cost < best_cost:
                    best_cost = combine_cost
                    best_tree = {
                        "type": "combine",
                        "enchant": enchant_key,
                        "name": display_name,
                        "level": level,
                        "unit_cost": combine_cost,
                        "pid": pdata.get("pid"),
                        "children": [optimal_tree[level - 1], optimal_tree[level - 1]],
                    }

            if not math.isfinite(best_cost):
                continue
            optimal_cost[level] = best_cost
            optimal_tree[level] = best_tree

            if _number(pdata.get("volume")) < min_weekly_volume:
                continue
            raw_sale_price = _number(
                pdata.get("buy_order_p") if is_insta_sell else pdata.get("sell_offer_p")
            )
            if raw_sale_price <= 0:
                continue

            base_books: dict[str, dict[str, Any]] = {}
            combines = {"total": 0.0, "steps": {}}
            calculate_book_batch_tree(best_tree, target_qty, base_books, combines)
            if combines["total"] <= 0:
                continue

            total_batch_cost = 0.0
            max_executable = math.inf
            for mat_level, material in base_books.items():
                p_mat = normalized_levels.get(int(mat_level))
                if not p_mat:
                    continue
                needed_qty = material["total_qty"]
                unit_price = _number(p_mat.get("sell_offer_p"))
                filled = needed_qty

                if is_insta_buy:
                    buy_result = weighted_insta_buy(p_mat.get("buy_summary") or [], needed_qty)
                    if _number(buy_result.get("filledQty")) > 0:
                        unit_price = _number(buy_result.get("avgPrice"))
                        filled = _number(buy_result.get("filledQty"))
                    ratio = max(1.0, needed_qty / target_qty)
                    supported = math.floor(_number(p_mat.get("total_sell_avail")) / ratio)
                    max_executable = min(max_executable, supported)
                else:
                    unit_price = _number(p_mat.get("buy_order_p"))

                cost_total = unit_price * needed_qty
                total_batch_cost += cost_total
                material.update({
                    "avg_unit_price": unit_price,
                    "total_cost": cost_total,
                    "filled_qty": filled,
                    "total_avail": _number(p_mat.get("total_sell_avail")),
                })

            avg_sale_price = _number(pdata.get("sell_offer_p"))
            if is_insta_sell:
                sell_result = weighted_insta_sell(
                    pdata.get("sell_summary") or [], target_qty
                )
                if _number(sell_result.get("filledQty")) > 0:
                    avg_sale_price = _number(sell_result.get("avgPrice"))
                max_executable = min(max_executable, _number(pdata.get("total_buy_avail")))

            if math.isinf(max_executable):
                max_executable = float(unknown_max_executable)

            gross_revenue = avg_sale_price * target_qty
            total_tax = gross_revenue * bazaar_tax
            total_profit = gross_revenue - total_tax - total_batch_cost
            if total_profit <= 0:
                continue

            unit_cost = total_batch_cost / target_qty
            unit_profit = total_profit / target_qty
            roi_pct = total_profit / total_batch_cost * 100 if total_batch_cost > 0 else 0.0
            durations = calculate_book_durations(
                base_books, pdata, target_qty, input_mode, output_mode, order_fill_share
            )
            if max_total_time is not None and durations["totalHours"] > _number(max_total_time):
                continue

            combine_steps = sorted(
                combines["steps"].values(),
                key=lambda step: step["level"],
            )
            breakdown = (
                " + ".join(f'{step["count"]:g}x L{step["level"]}' for step in combine_steps)
                if len(combine_steps) > 1 else ""
            )
            results.append({
                "enchantKey": enchant_key,
                "name": display_name,
                "level": level,
                "category": category,
                "baseLevel": base_level,
                "combinableLimit": limit,
                "volume": _number(pdata.get("volume")),
                "totalBatchCost": total_batch_cost,
                "totalGrossRev": gross_revenue,
                "totalTax": total_tax,
                "totalProfit": total_profit,
                "unitCost": unit_cost,
                "avgSalePrice": avg_sale_price,
                "unitProfit": unit_profit,
                "pct": roi_pct,
                "totalCombines": combines["total"],
                "combineBreakdownStr": breakdown,
                "actualProducedUnits": target_qty,
                "maxExecutable": max_executable,
                "isOrderBookFullyAvailable": max_executable >= target_qty,
                "tree": best_tree,
                "baseMats": base_books,
                "durations": durations,
            })

    sort_by = config.get("sortBy", "profit")
    if sort_by == "percent":
        results.sort(key=lambda item: item["pct"], reverse=True)
    elif sort_by == "time":
        results.sort(key=lambda item: item["durations"]["totalHours"])
    elif sort_by == "fusions":
        results.sort(key=lambda item: item["totalCombines"])
    else:
        results.sort(key=lambda item: item["totalProfit"], reverse=True)
    return results
