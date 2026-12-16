from __future__ import annotations

from typing import Any


def build_shard_craft_tree(
    shard_code: str,
    shards: dict,
    recipes: dict,
    optimal_recipes: dict,
    shard_prices: dict,
    input_mode: str = "buy_order",
    depth: int = 0,
    visited: set | None = None,
) -> dict:
    visited = set() if visited is None else visited

    shard = shards.get(shard_code)
    if not shard:
        return {}

    recipe = optimal_recipes.get(shard_code)
    price = shard_prices.get(shard.get("internal_id"), {})
    direct_price = (
        price.get("sell_offer_p", 0)
        if input_mode == "instabuy"
        else price.get("buy_order_p", 0)
    )

    if not recipe or shard_code in visited or depth >= 6:
        return {
            "type": "insta" if input_mode == "instabuy" else "buy_order",
            "code": shard_code,
            "internal_id": shard.get("internal_id"),
            "name": shard.get("name"),
            "rarity": shard.get("rarity"),
            "unit_price": direct_price,
            "children": [],
        }

    next_visited = visited | {shard_code}

    child1 = build_shard_craft_tree(
        recipe["in1"], shards, recipes, optimal_recipes,
        shard_prices, input_mode, depth + 1, next_visited,
    )
    child1["req_qty"] = recipe["q1"]

    child2 = build_shard_craft_tree(
        recipe["in2"], shards, recipes, optimal_recipes,
        shard_prices, input_mode, depth + 1, next_visited,
    )
    child2["req_qty"] = recipe["q2"]

    return {
        "type": "fuse",
        "code": shard_code,
        "internal_id": shard.get("internal_id"),
        "name": shard.get("name"),
        "rarity": shard.get("rarity"),
        "out_qty": recipe["outQty"],
        "unit_cost": recipe["unitCost"],
        "children": [child1, child2],
    }


def calculate_shard_batch_tree_and_fusions(
    shard_code: str,
    needed_units: int,
    shards: dict,
    optimal_recipes: dict,
    shard_prices: dict,
    input_mode: str = "buy_order",
    depth: int = 0,
    visited: set | None = None,
    base_materials: dict | None = None,
    fusion_counts: dict | None = None,
) -> tuple[dict, dict]:
    visited = set() if visited is None else visited
    base_materials = {} if base_materials is None else base_materials
    fusion_counts = (
        {"total": 0, "steps": {}}
        if fusion_counts is None else fusion_counts
    )

    shard = shards.get(shard_code)
    if not shard:
        return base_materials, fusion_counts

    recipe = optimal_recipes.get(shard_code)
    price = shard_prices.get(shard.get("internal_id"), {})

    direct_price = (
        price.get("sell_offer_p", 0)
        if input_mode == "instabuy"
        else price.get("buy_order_p", 0)
    )

    if not recipe or shard_code in visited or depth >= 6:
        if shard_code not in base_materials:
            base_materials[shard_code] = {
                "code": shard_code,
                "name": shard.get("name"),
                "internal_id": shard.get("internal_id"),
                "total_qty": 0,
                "unit_price": direct_price,
            }

        base_materials[shard_code]["total_qty"] += needed_units
        return base_materials, fusion_counts

    next_visited = visited | {shard_code}
    cycles = -(-needed_units // recipe["outQty"])

    fusion_counts["total"] += cycles
    step = fusion_counts["steps"].setdefault(
        shard_code, {"name": shard.get("name"), "count": 0}
    )
    step["count"] += cycles

    calculate_shard_batch_tree_and_fusions(
        recipe["in1"], cycles * recipe["q1"],
        shards, optimal_recipes, shard_prices, input_mode,
        depth + 1, next_visited, base_materials, fusion_counts,
    )

    calculate_shard_batch_tree_and_fusions(
        recipe["in2"], cycles * recipe["q2"],
        shards, optimal_recipes, shard_prices, input_mode,
        depth + 1, next_visited, base_materials, fusion_counts,
    )

    return base_materials, fusion_counts
