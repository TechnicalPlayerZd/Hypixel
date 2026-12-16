from __future__ import annotations

from typing import Any

from app.engines.fusion.craft_tree import (
    build_shard_craft_tree,
    calculate_shard_batch_tree_and_fusions,
)


def weighted_insta_buy(orders: list, required_qty: int) -> dict:
    if not orders or required_qty <= 0:
        return {"avgPrice": 0, "filledQty": 0}

    cost = 0.0
    quantity = 0

    for order in orders:
        take = min(
            order.get("amount", 0),
            required_qty - quantity,
        )
        cost += take * order.get("pricePerUnit", 0)
        quantity += take

        if quantity >= required_qty:
            break

    if quantity == 0:
        return {"avgPrice": 0, "filledQty": 0}

    return {
        "avgPrice": cost / quantity,
        "filledQty": quantity,
        "totalCost": cost,
    }


def weighted_insta_sell(orders: list, required_qty: int) -> dict:
    if not orders or required_qty <= 0:
        return {"avgPrice": 0, "filledQty": 0}

    revenue = 0.0
    quantity = 0

    for order in orders:
        take = min(
            order.get("amount", 0),
            required_qty - quantity,
        )
        revenue += take * order.get("pricePerUnit", 0)
        quantity += take

        if quantity >= required_qty:
            break

    if quantity == 0:
        return {"avgPrice": 0, "filledQty": 0}

    return {
        "avgPrice": revenue / quantity,
        "filledQty": quantity,
        "totalRev": revenue,
    }


def compute_optimal_shard_crafts(
    fusion_data: dict,
    shard_prices: dict,
    input_mode: str = "buy_order",
) -> tuple[dict, dict]:
    shards = fusion_data["shards"]
    recipes = fusion_data["recipes"]

    costs = {}
    optimal_recipes = {}

    for code, shard in shards.items():
        price = shard_prices.get(shard.get("internal_id"))
        if not price:
            continue

        direct_cost = (
            price.get("sell_offer_p", 0)
            if input_mode == "instabuy"
            else price.get("buy_order_p", 0)
        )

        if direct_cost > 0:
            costs[code] = direct_cost

        optimal_recipes[code] = None

    for _ in range(10):
        updated = False

        for out_code, quantity_map in recipes.items():
            for qty_string, pairs in quantity_map.items():
                output_qty = int(qty_string)

                for in1_code, in2_code in pairs:
                    if in1_code not in costs or in2_code not in costs:
                        continue

                    q1 = shards[in1_code]["fuse_amount"]
                    q2 = shards[in2_code]["fuse_amount"]

                    fusion_cost = (
                        q1 * costs[in1_code] +
                        q2 * costs[in2_code]
                    ) / output_qty

                    current_cost = costs.get(out_code, float("inf"))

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
    base_materials: dict,
    output_internal_id: str,
    output_qty: int,
    shard_prices: dict,
    input_mode: str,
    output_mode: str,
) -> dict:
    is_insta_buy = input_mode == "instabuy"
    is_insta_sell = output_mode == "instasell"

    if is_insta_buy and is_insta_sell:
        return {
            "buyHours": 0,
            "sellHours": 0,
            "totalHours": 0,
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

            queue_delay = price["buy_queue_depth"] / max(
                1.0, price["hourly_instasell"]
            )
            fill_hours = (
                material["total_qty"] /
                max(0.5, price["hourly_instasell"] * 0.10)
            ) + queue_delay

            max_buy_hours = max(max_buy_hours, fill_hours)

    sell_hours = 0.0

    if not is_insta_sell:
        price = shard_prices.get(output_internal_id)

        if price:
            queue_delay = price["sell_queue_depth"] / max(
                1.0, price["hourly_instabuy"]
            )
            sell_hours = (
                output_qty /
                max(0.5, price["hourly_instabuy"] * 0.10)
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


def compute_shard_flips(
    fusion_data: dict,
    shard_prices: dict,
    batch_qty: int = 10,
    input_mode: str = "buy_order",
    output_mode: str = "sell_order",
    bazaar_tax: float = 0.01125,
    sort_by: str = "percent",
    max_total_time: float | None = None,
) -> list[dict]:
    if not fusion_data or not shard_prices:
        return []

    shards = fusion_data["shards"]
    recipes = fusion_data["recipes"]

    optimal_costs, optimal_recipes = compute_optimal_shard_crafts(
        fusion_data, shard_prices, input_mode
    )

    is_insta_buy = input_mode == "instabuy"
    is_insta_sell = output_mode == "instasell"
    target_qty = max(1, int(batch_qty))
    results = []

    for out_code, quantity_map in recipes.items():
        out_shard = shards.get(out_code)
        if not out_shard:
            continue

        out_id = out_shard["internal_id"]
        output_price = shard_prices.get(out_id)

        if not output_price:
            continue

        for quantity_string, pairs in quantity_map.items():
            min_yield = int(quantity_string)

            for in1_code, in2_code in pairs:
                s1 = shards.get(in1_code)
                s2 = shards.get(in2_code)

                if not s1 or not s2:
                    continue

                q1 = s1["fuse_amount"]
                q2 = s2["fuse_amount"]

                cost1 = optimal_costs.get(
                    in1_code,
                    shard_prices.get(s1["internal_id"], {}).get(
                        "buy_order_p", float("inf")
                    ),
                )
                cost2 = optimal_costs.get(
                    in2_code,
                    shard_prices.get(s2["internal_id"], {}).get(
                        "buy_order_p", float("inf")
                    ),
                )

                if cost1 == float("inf") or cost2 == float("inf"):
                    continue

                cycles = max(1, -(-target_qty // min_yield))
                produced = cycles * min_yield

                tree = {
                    "type": "fuse",
                    "code": out_code,
                    "internal_id": out_id,
                    "name": out_shard["name"],
                    "rarity": out_shard["rarity"],
                    "out_qty": min_yield,
                    "children": [
                        {
                            **build_shard_craft_tree(
                                in1_code, shards, recipes, optimal_recipes,
                                shard_prices, input_mode,
                                depth=1, visited={out_code},
                            ),
                            "req_qty": q1,
                        },
                        {
                            **build_shard_craft_tree(
                                in2_code, shards, recipes, optimal_recipes,
                                shard_prices, input_mode,
                                depth=1, visited={out_code},
                            ),
                            "req_qty": q2,
                        },
                    ],
                }

                
                base_materials = {}
                fusion_counts = {
                    "total": cycles,
                    "steps": {
                        out_code: {
                            "name": out_shard["name"],
                            "count": cycles,
                        }
                    },
                }

                calculate_shard_batch_tree_and_fusions(
                    in1_code, cycles * q1, shards, optimal_recipes,
                    shard_prices, input_mode, depth=1,
                    visited={out_code},
                    base_materials=base_materials,
                    fusion_counts=fusion_counts,
                )

                calculate_shard_batch_tree_and_fusions(
                    in2_code, cycles * q2, shards, optimal_recipes,
                    shard_prices, input_mode, depth=1,
                    visited={out_code},
                    base_materials=base_materials,
                    fusion_counts=fusion_counts,
                )

                calculate_shard_batch_tree_and_fusions(
                    in2_code, cycles * q2, shards, optimal_recipes,
                    shard_prices, input_mode, depth=1,
                    visited={out_code},
                    base_materials=base_materials,
                    fusion_counts=fusion_counts,
                )

                fusion_breakdown = fusion_counts["steps"]
                breakdown_string = (
                    " + ".join(
                        f'{step["count"]}x {step["name"]}'
                        for step in fusion_breakdown.values()
                    )
                    if len(fusion_breakdown) > 1 else ""
                )

                total_material_cost = 0.0
                max_executable = float("inf")
                material_breakdown = {}

                for mat_code, material in base_materials.items():
                    price = shard_prices.get(material["internal_id"])
                    if not price:
                        continue

                    needed = material["total_qty"]
                    average_price = price["sell_offer_p"]
                    filled_qty = needed

                    if is_insta_buy:
                        buy_result = weighted_insta_buy(
                            price["buy_summary"], needed
                        )

                        if buy_result["filledQty"] > 0:
                            average_price = buy_result["avgPrice"]
                            filled_qty = buy_result["filledQty"]

                        ratio = max(1, needed / produced)
                        supported = int(price["total_buy_avail"] // ratio)
                        max_executable = min(max_executable, supported)
                    else:
                        average_price = price["buy_order_p"]

                    material_cost = average_price * needed
                    total_material_cost += material_cost

                    material_breakdown[mat_code] = {
                        **material,
                        "total_qty": needed,
                        "avg_unit_price": average_price,
                        "total_cost": material_cost,
                        "filled_qty": filled_qty,
                        "total_avail": price["total_buy_avail"],
                    }

                average_sale_price = output_price["sell_offer_p"]
                filled_output_qty = produced

                if is_insta_sell:
                    sell_result = weighted_insta_sell(
                        output_price["sell_summary"], produced
                    )

                    if sell_result["filledQty"] > 0:
                        average_sale_price = sell_result["avgPrice"]
                        filled_output_qty = sell_result["filledQty"]

                    max_executable = min(
                        max_executable, output_price["total_sell_avail"]
                    )

                if max_executable == float("inf"):
                    max_executable = 999

                gross_revenue = average_sale_price * produced
                tax = gross_revenue * bazaar_tax
                net_revenue = gross_revenue - tax
                profit = net_revenue - total_material_cost

                if profit <= 0:
                    continue

                unit_cost = total_material_cost / produced
                unit_profit = profit / produced
                roi = (
                    profit / total_material_cost * 100
                    if total_material_cost > 0 else 0
                )

                durations = calculate_shard_durations(
                    base_materials, out_id, produced, shard_prices,
                    input_mode, output_mode,
                )

                if (
                    max_total_time is not None
                    and durations["totalHours"] > max_total_time
                ):
                    continue

                results.append({
                    "outCode": out_code,
                    "outName": out_shard["name"],
                    "outRarity": out_shard["rarity"],
                    "outInternalId": out_id,
                    "outVol": output_price["volume"],
                    "in1Name": s1["name"],
                    "in2Name": s2["name"],
                    "minYield": min_yield,
                    "craftCycles": cycles,
                    "actualProducedUnits": produced,
                    "totalFusions": fusion_counts["total"],
                    "fusionsBreakdownStr": breakdown_string,
                    "totalBatchCost": total_material_cost,
                    "totalGrossBatchRev": gross_revenue,
                    "totalBatchTax": tax,
                    "totalBatchProfit": profit,
                    "unitCost": unit_cost,
                    "avgUnitSalePrice": average_sale_price,
                    "unitProfit": unit_profit,
                    "pct": roi,
                    "maxExecutableCrafts": max_executable,
                    "isOrderBookFullyAvailable": max_executable >= produced,
                    "tree": tree,
                    "baseMats": material_breakdown,
                    "durations": durations,
                })

    best_per_shard = {}

    for result in results:
        code = result["outCode"]
        existing = best_per_shard.get(code)

        if not existing or (
            result["pct"] > existing["pct"]
            if sort_by == "percent"
            else result["totalBatchProfit"] > existing["totalBatchProfit"]
        ):
            best_per_shard[code] = result

    deduped = list(best_per_shard.values())

    if sort_by == "percent":
        deduped.sort(key=lambda x: x["pct"], reverse=True)
    elif sort_by == "time":
        deduped.sort(key=lambda x: x["durations"]["totalHours"])
    elif sort_by == "fusions":
        deduped.sort(key=lambda x: x["totalFusions"])
    else:
        deduped.sort(key=lambda x: x["totalBatchProfit"], reverse=True)

    return deduped
