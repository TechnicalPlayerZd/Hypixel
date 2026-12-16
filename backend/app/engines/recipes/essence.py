"""Essence-shop flip calculations migrated from claude/essence.js."""
from __future__ import annotations

import math
from typing import Any, Mapping

from app.engines.constants import (
    DEFAULT_BAZAAR_TAX,
    UNKNOWN_MAX_EXECUTABLE,
)
from app.engines.market.pricing import parse_order_book
from app.engines.market.execution import weighted_insta_buy, weighted_insta_sell
from app.engines.market.durations import calculate_generic_durations


def _number(value: Any, default: float = 0.0) -> float:
    try:
        number = float(value)
        return number if math.isfinite(number) else default
    except (TypeError, ValueError):
        return default


def calculate_essence_flips(
    products_data: Mapping[str, Mapping[str, Any]],
    essence_recipes: Mapping[str, Mapping[str, Any]],
    *,
    config: Mapping[str, Any],
    clean_item_name=None,
    bazaar_tax: float = DEFAULT_BAZAAR_TAX,
    unknown_max_executable: int = UNKNOWN_MAX_EXECUTABLE,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Return (profitable results, categories currently represented by valid recipes)."""
    clean_name = clean_item_name or (lambda item_id: item_id.replace("_", " ").title())
    target_qty = max(1, int(_number(config.get("batchQty"), 1)) or 1)
    input_mode = config.get("inputMode", "instabuy")
    output_mode = config.get("outputMode", "instasell")
    is_insta_buy = input_mode == "instabuy"
    is_insta_sell = output_mode == "instasell"
    max_total_time = config.get("maxTotalTime")
    results: list[dict[str, Any]] = []
    categories: set[str] = set()

    for item_id, metadata in essence_recipes.items():
        product = products_data.get(item_id)
        if not product:
            continue
        materials = metadata.get("materials") or {}
        # Missing Bazaar material prices must not be treated as free.
        if not all(material_id in products_data for material_id in materials):
            continue

        categories.add(str(metadata.get("category", "")))
        output = parse_order_book(product)
        output_per_purchase = _number(metadata.get("count"), 1.0) or 1.0
        total_purchases = math.ceil(target_qty / output_per_purchase)
        actual_produced = total_purchases * output_per_purchase

        total_material_cost = 0.0
        max_executable = math.inf
        material_breakdown: dict[str, dict[str, Any]] = {}

        for material_id, qty_per_purchase_raw in materials.items():
            qty_per_purchase = _number(qty_per_purchase_raw)
            if qty_per_purchase <= 0:
                continue
            parsed_material = parse_order_book(products_data[material_id])
            total_needed = qty_per_purchase * total_purchases
            unit_price = _number(parsed_material.get("sell_offer_p"))

            if is_insta_buy:
                buy_result = weighted_insta_buy(
                    parsed_material.get("buy_summary") or [], total_needed
                )
                if _number(buy_result.get("filledQty")) > 0:
                    unit_price = _number(buy_result.get("avgPrice"))
                supported = math.floor(
                    _number(parsed_material.get("total_sell_avail")) / qty_per_purchase
                )
                max_executable = min(max_executable, supported)
            else:
                unit_price = _number(parsed_material.get("buy_order_p"))

            cost = unit_price * total_needed
            total_material_cost += cost
            material_breakdown[material_id] = {
                "item_id": material_id,
                "name": clean_name(material_id),
                "qty": total_needed,
                "per_craft_qty": qty_per_purchase,
                "unit_price": unit_price,
                "total_cost": cost,
            }

        if not material_breakdown:
            continue

        sale_price = _number(output.get("sell_offer_p"))
        if is_insta_sell:
            sell_result = weighted_insta_sell(
                output.get("sell_summary") or [], actual_produced
            )
            if _number(sell_result.get("filledQty")) > 0:
                sale_price = _number(sell_result.get("avgPrice"))
            max_executable = min(
                max_executable, _number(output.get("total_buy_avail"))
            )

        if math.isinf(max_executable):
            max_executable = float(unknown_max_executable)

        gross_revenue = sale_price * actual_produced
        total_tax = gross_revenue * bazaar_tax
        total_profit = gross_revenue - total_tax - total_material_cost
        if total_profit <= 0:
            continue

        unit_cost = total_material_cost / actual_produced
        unit_profit = total_profit / actual_produced
        roi_pct = total_profit / total_material_cost * 100 if total_material_cost > 0 else 0.0
        durations = calculate_generic_durations(
            material_breakdown,
            product,
            actual_produced,
            products_data,
            input_mode,
            output_mode,
        )
        if max_total_time is not None and _number(durations.get("totalHours")) > _number(max_total_time):
            continue

        results.append({
            "itemId": item_id,
            "name": metadata.get("name"),
            "category": metadata.get("category"),
            "shop": metadata.get("shop"),
            "materials": material_breakdown,
            "totalBatchCost": total_material_cost,
            "totalGrossRev": gross_revenue,
            "totalTax": total_tax,
            "totalProfit": total_profit,
            "unitCost": unit_cost,
            "salePrice": sale_price,
            "unitProfit": unit_profit,
            "pct": roi_pct,
            "actualProducedUnits": actual_produced,
            "maxExecutable": max_executable,
            "isOrderBookFullyAvailable": max_executable >= actual_produced,
            "volume": _number(output.get("volume")),
            "durations": durations,
        })

    sort_by = config.get("sortBy", "profit")
    if sort_by == "percent":
        results.sort(key=lambda item: item["pct"], reverse=True)
    elif sort_by == "time":
        results.sort(key=lambda item: item["durations"]["totalHours"])
    else:
        results.sort(key=lambda item: item["totalProfit"], reverse=True)
    return results, sorted(categories)
