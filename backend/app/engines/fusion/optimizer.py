
from __future__ import annotations

import math
from typing import Any

from app.engines.fusion.craft_tree import (
    MAX_DEPTH,
    build_shard_craft_tree,
    calculate_shard_batch_tree_and_fusions,
)
from app.engines.market.execution import (
    weighted_insta_buy,
    weighted_insta_sell,
    require_complete_fill,
)


def compute_optimal_shard_crafts(
    fusion_data: dict[str, Any],
    shard_prices: dict[str, Any],
    input_mode: str = "buy_order",
) -> tuple[dict[str, float], dict[str, Any]]:
    """
    Find the cheapest known way to acquire every shard.

    Each shard can either be acquired directly or produced through
    a fusion recipe. Iterative relaxation propagates cheaper recipes
    through the fusion graph.
    """
    shards = fusion_data["shards"]
    recipes = fusion_data["recipes"]

    costs: dict[str, float] = {}
    optimal_recipes: dict[str, Any] = {}

    price_key = (
        "sell_offer_p" if input_mode == "instabuy" else "buy_order_p"
    )

    for code, shard in shards.items():
        price = shard_prices.get(shard.get("internal_id"))
        if not price:
            continue

        direct_cost = float(price.get(price_key) or 0)

        if direct_cost > 0:
            costs[code] = direct_cost

        optimal_recipes[code] = None

    for _ in range(10):
        updated = False

        for out_code, quantity_map in recipes.items():
            if out_code not in shards:
                continue

            for quantity_string, pairs in quantity_map.items():
                output_qty = int(quantity_string)

                if output_qty <= 0:
                    continue

                for in1_code, in2_code in pairs:
                    if in1_code not in costs or in2_code not in costs:
                        continue

                    q1 = shards[in1_code]["fuse_amount"]
                    q2 = shards[in2_code]["fuse_amount"]

                    fusion_cost = (
                        q1 * costs[in1_code]
                        + q2 * costs[in2_code]
                    ) / output_qty

                    current_cost = costs.get(
                        out_code, math.inf
                    )

                    if fusion_cost < current_cost - 1e-4:
                        costs[out_code] = fusion_cost
                        optimal_recipes[out_code] = {
                            "in1": in1_code,
                            "q1": q1,
                            "in2": in2_code,
                            "q2": q2,
                            "outQty": output_qty,
                            "unitCost": fusion_cost,
                        }
                        updated = True

        if not updated:
            break

    return costs, optimal_recipes


def format_duration(hours: float) -> str:
    if hours < 1 / 60:
        return "< 1m"

    if hours < 1:
        return f"{round(hours * 60)}m"

    if hours < 24:
        return f"{hours:.1f}h"

    return f"{hours / 24:.1f}d"


def calculate_shard_durations(
    base_materials: dict[str, Any],
    output_internal_id: str,
    output_qty: int,
    shard_prices: dict[str, Any],
    input_mode: str,
    output_mode: str,
) -> dict[str, Any]:
    """Estimate passive order fill times using Bazaar volume and queues."""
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
        for material in base_materials.values():
            price = shard_prices.get(material["internal_id"])

            if not price:
                continue

            hourly_rate = max(
                0.0, float(price.get("hourly_instasell") or 0)
            )
            queue_depth = max(
                0.0, float(price.get("buy_queue_depth") or 0)
            )

            queue_delay = queue_depth / max(1.0, hourly_rate)
            fill_hours = (
                material["total_qty"]
                / max(0.5, hourly_rate * 0.10)
            ) + queue_delay

            max_buy_hours = max(max_buy_hours, fill_hours)

    sell_hours = 0.0

    if not is_insta_sell:
        price = shard_prices.get(output_internal_id)

        if price:
            hourly_rate = max(
                0.0, float(price.get("hourly_instabuy") or 0)
            )
            queue_depth = max(
                0.0, float(price.get("sell_queue_depth") or 0)
            )

            queue_delay = queue_depth / max(1.0, hourly_rate)
            sell_hours = (
                output_qty / max(0.5, hourly_rate * 0.10)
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


def _expand_materials(
    out_code: str,
    in1_code: str,
    in2_code: str,
    cycles: int,
    q1: int,
    q2: int,
    shards: dict[str, Any],
    optimal_recipes: dict[str, Any],
    shard_prices: dict[str, Any],
    input_mode: str,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Expand both recipe inputs exactly once."""
    base_materials: dict[str, Any] = {}
    fusion_counts = {
        "total": cycles,
        "steps": {
            out_code: {
                "name": shards[out_code]["name"],
                "count": cycles,
            }
        },
    }

    calculate_shard_batch_tree_and_fusions(
        in1_code,
        cycles * q1,
        shards,
        optimal_recipes,
        shard_prices,
        input_mode,
        depth=1,
        visited={out_code},
        base_materials=base_materials,
        fusion_counts=fusion_counts,
    )

    calculate_shard_batch_tree_and_fusions(
        in2_code,
        cycles * q2,
        shards,
        optimal_recipes,
        shard_prices,
        input_mode,
        depth=1,
        visited={out_code},
        base_materials=base_materials,
        fusion_counts=fusion_counts,
    )

    return base_materials, fusion_counts


def _evaluate_recipe(
    out_code: str,
    min_yield: int,
    in1_code: str,
    in2_code: str,
    fusion_data: dict[str, Any],
    shard_prices: dict[str, Any],
    optimal_recipes: dict[str, Any],
    batch_qty: int,
    input_mode: str,
    output_mode: str,
    bazaar_tax: float,
    max_total_time: float | None,
) -> dict[str, Any] | None:
    shards = fusion_data["shards"]

    out_shard = shards.get(out_code)
    s1 = shards.get(in1_code)
    s2 = shards.get(in2_code)

    if not out_shard or not s1 or not s2 or min_yield <= 0:
        return None

    output_id = out_shard["internal_id"]
    output_price = shard_prices.get(output_id)

    if not output_price:
        return None

    cycles = max(1, math.ceil(max(1, batch_qty) / min_yield))
    produced = cycles * min_yield

    q1 = s1["fuse_amount"]
    q2 = s2["fuse_amount"]

    base_materials, fusion_counts = _expand_materials(
        out_code,
        in1_code,
        in2_code,
        cycles,
        q1,
        q2,
        shards,
        optimal_recipes,
        shard_prices,
        input_mode,
    )

    # Every required raw material must have a usable market price.
    if not base_materials:
        return None

    is_insta_buy = input_mode == "instabuy"
    is_insta_sell = output_mode == "instasell"

    total_material_cost = 0.0
    max_executable = math.inf
    material_breakdown = {}

    for mat_code, material in base_materials.items():
        price = shard_prices.get(material["internal_id"])

        if not price:
            return None

        needed = material["total_qty"]

        if needed <= 0:
            return None

        if is_insta_buy:
            # Buying immediately consumes existing sell offers.
            fill = weighted_insta_buy(
                price.get("buy_summary", []),
                needed,
            )

            if not require_complete_fill(fill):
                return None

            average_price = fill["avgPrice"]

            # Convert available raw-material depth into equivalent
            # output units, accounting for the material ratio.
            ratio = needed / produced
            if ratio > 0:
                supported = math.floor(
                    price.get("total_sell_avail", 0) / ratio
                )
                max_executable = min(max_executable, supported)
        else:
            average_price = float(price.get("buy_order_p") or 0)

            if average_price <= 0:
                return None

        material_cost = average_price * needed
        total_material_cost += material_cost

        material_breakdown[mat_code] = {
            **material,
            "total_qty": needed,
            "avg_unit_price": average_price,
            "total_cost": material_cost,
            "filled_qty": needed,
            "total_avail": (
                price.get("total_sell_avail", 0)
                if is_insta_buy
                else price.get("total_buy_avail", 0)
            ),
        }

    if is_insta_sell:
        # Selling immediately consumes existing buy orders.
        sell_fill = weighted_insta_sell(
            output_price.get("sell_summary", []),
            produced,
        )

        if not require_complete_fill(sell_fill):
            return None

        average_sale_price = sell_fill["avgPrice"]
        max_executable = min(
            max_executable,
            output_price.get("total_buy_avail", 0),
        )
    else:
        average_sale_price = float(
            output_price.get("sell_offer_p") or 0
        )

        if average_sale_price <= 0:
            return None

    if max_executable == math.inf:
        max_executable = 999

    gross_revenue = average_sale_price * produced
    total_tax = gross_revenue * bazaar_tax
    profit = gross_revenue - total_tax - total_material_cost

    if profit <= 0:
        return None

    durations = calculate_shard_durations(
        base_materials,
        output_id,
        produced,
        shard_prices,
        input_mode,
        output_mode,
    )

    if (
        max_total_time is not None
        and durations["totalHours"] > max_total_time
    ):
        return None

    # Build the visible recipe tree.
    tree = {
        "type": "fuse",
        "code": out_code,
        "internal_id": output_id,
        "name": out_shard["name"],
        "rarity": out_shard.get("rarity"),
        "out_qty": min_yield,
        "children": [],
    }

    for child_code, quantity in (
        (in1_code, q1),
        (in2_code, q2),
    ):
        child = build_shard_craft_tree(
            child_code,
            shards,
            fusion_data["recipes"],
            optimal_recipes,
            shard_prices,
            input_mode,
            depth=1,
            visited={out_code},
        )
        child["req_qty"] = quantity
        tree["children"].append(child)

    fusion_steps = fusion_counts["steps"]
    breakdown_string = (
        " + ".join(
            f'{step["count"]}x {step["name"]}'
            for step in fusion_steps.values()
        )
        if len(fusion_steps) > 1
        else ""
    )

    unit_cost = total_material_cost / produced
    unit_profit = profit / produced

    return {
        "outCode": out_code,
        "outName": out_shard["name"],
        "outRarity": out_shard.get("rarity"),
        "outInternalId": output_id,
        "outVol": output_price.get("volume", 0),
        "in1Name": s1["name"],
        "in2Name": s2["name"],
        "minYield": min_yield,
        "craftCycles": cycles,
        "actualProducedUnits": produced,
        "totalFusions": fusion_counts["total"],
        "fusionsBreakdownStr": breakdown_string,
        "totalBatchCost": total_material_cost,
        "totalGrossBatchRev": gross_revenue,
        "totalBatchTax": total_tax,
        "totalBatchProfit": profit,
        "unitCost": unit_cost,
        "avgUnitSalePrice": average_sale_price,
        "unitProfit": unit_profit,
        "pct": (
            profit / total_material_cost * 100
            if total_material_cost > 0
            else 0
        ),
        "maxExecutableCrafts": max_executable,
        "isOrderBookFullyAvailable": max_executable >= produced,
        "tree": tree,
        "baseMats": material_breakdown,
        "durations": durations,
    }


def compute_shard_flips(
    fusion_data: dict[str, Any],
    shard_prices: dict[str, Any],
    batch_qty: int = 10,
    input_mode: str = "buy_order",
    output_mode: str = "sell_order",
    bazaar_tax: float = 0.01125,
    sort_by: str = "percent",
    max_total_time: float | None = None,
) -> list[dict[str, Any]]:
    if not fusion_data or not shard_prices:
        return []

    if input_mode not in {"buy_order", "instabuy"}:
        raise ValueError(f"Invalid input mode: {input_mode}")

    if output_mode not in {"sell_order", "instasell"}:
        raise ValueError(f"Invalid output mode: {output_mode}")

    if sort_by not in {"percent", "profit", "time", "fusions"}:
        raise ValueError(f"Invalid sort mode: {sort_by}")

    shards = fusion_data["shards"]
    recipes = fusion_data["recipes"]

    _, optimal_recipes = compute_optimal_shard_crafts(
        fusion_data,
        shard_prices,
        input_mode,
    )

    results = []

    for out_code, quantity_map in recipes.items():
        for quantity_string, pairs in quantity_map.items():
            min_yield = int(quantity_string)

            for in1_code, in2_code in pairs:
                result = _evaluate_recipe(
                    out_code=out_code,
                    min_yield=min_yield,
                    in1_code=in1_code,
                    in2_code=in2_code,
                    fusion_data=fusion_data,
                    shard_prices=shard_prices,
                    optimal_recipes=optimal_recipes,
                    batch_qty=batch_qty,
                    input_mode=input_mode,
                    output_mode=output_mode,
                    bazaar_tax=bazaar_tax,
                    max_total_time=max_total_time,
                )

                if result is not None:
                    results.append(result)

    # Keep the best recipe for each output shard.
    best_per_shard = {}

    for result in results:
        code = result["outCode"]
        existing = best_per_shard.get(code)

        if existing is None:
            best_per_shard[code] = result
            continue

        if sort_by == "percent":
            better = result["pct"] > existing["pct"]
        elif sort_by == "time":
            better = (
                result["durations"]["totalHours"]
                < existing["durations"]["totalHours"]
            )
        elif sort_by == "fusions":
            better = result["totalFusions"] < existing["totalFusions"]
        else:
            better = (
                result["totalBatchProfit"]
                > existing["totalBatchProfit"]
            )

        if better:
            best_per_shard[code] = result

    deduped = list(best_per_shard.values())

    if sort_by == "percent":
        deduped.sort(key=lambda item: item["pct"], reverse=True)
    elif sort_by == "time":
        deduped.sort(
            key=lambda item: item["durations"]["totalHours"]
        )
    elif sort_by == "fusions":
        deduped.sort(key=lambda item: item["totalFusions"])
    else:
        deduped.sort(
            key=lambda item: item["totalBatchProfit"],
            reverse=True,
        )

    return deduped
