
from __future__ import annotations

import math
from typing import Any


MAX_DEPTH = 6


def build_shard_craft_tree(
    shard_code: str,
    shards: dict[str, Any],
    recipes: dict[str, Any],
    optimal_recipes: dict[str, Any],
    shard_prices: dict[str, Any],
    input_mode: str = "buy_order",
    depth: int = 0,
    visited: set[str] | None = None,
) -> dict[str, Any]:
    """Build the cheapest known acquisition tree for a shard."""
    visited = set() if visited is None else visited

    shard = shards.get(shard_code)
    if not shard:
        return {}

    price = shard_prices.get(shard.get("internal_id"), {})
    direct_price = (
        price.get("sell_offer_p", 0)
        if input_mode == "instabuy"
        else price.get("buy_order_p", 0)
    )

    recipe = optimal_recipes.get(shard_code)

    if not recipe or shard_code in visited or depth >= MAX_DEPTH:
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

    children = []

    for child_code, quantity_key in (
        (recipe["in1"], "q1"),
        (recipe["in2"], "q2"),
    ):
        child = build_shard_craft_tree(
            child_code,
            shards,
            recipes,
            optimal_recipes,
            shard_prices,
            input_mode,
            depth + 1,
            next_visited,
        )
        child["req_qty"] = recipe[quantity_key]
        children.append(child)

    return {
        "type": "fuse",
        "code": shard_code,
        "internal_id": shard.get("internal_id"),
        "name": shard.get("name"),
        "rarity": shard.get("rarity"),
        "out_qty": recipe["outQty"],
        "unit_cost": recipe["unitCost"],
        "children": children,
    }


def calculate_shard_batch_tree_and_fusions(
    shard_code: str,
    needed_units: int,
    shards: dict[str, Any],
    optimal_recipes: dict[str, Any],
    shard_prices: dict[str, Any],
    input_mode: str = "buy_order",
    depth: int = 0,
    visited: set[str] | None = None,
    base_materials: dict[str, Any] | None = None,
    fusion_counts: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """
    Expand a requested quantity into raw materials and fusion counts.

    Quantities are rounded up to whole fusion cycles at every level.
    """
    visited = set() if visited is None else visited
    base_materials = {} if base_materials is None else base_materials
    fusion_counts = (
        {"total": 0, "steps": {}}
        if fusion_counts is None
        else fusion_counts
    )

    shard = shards.get(shard_code)
    if not shard or needed_units <= 0:
        return base_materials, fusion_counts

    recipe = optimal_recipes.get(shard_code)

    price = shard_prices.get(shard.get("internal_id"), {})
    direct_price = (
        price.get("sell_offer_p", 0)
        if input_mode == "instabuy"
        else price.get("buy_order_p", 0)
    )

    if (
        not recipe
        or shard_code in visited
        or depth >= MAX_DEPTH
    ):
        entry = base_materials.setdefault(
            shard_code,
            {
                "code": shard_code,
                "name": shard.get("name"),
                "internal_id": shard.get("internal_id"),
                "total_qty": 0,
                "unit_price": direct_price,
            },
        )
        entry["total_qty"] += needed_units
        return base_materials, fusion_counts

    output_qty = recipe["outQty"]
    if output_qty <= 0:
        raise ValueError(
            f"Invalid fusion yield for shard {shard_code}: {output_qty}"
        )

    cycles = math.ceil(needed_units / output_qty)
    fusion_counts["total"] += cycles

    step = fusion_counts["steps"].setdefault(
        shard_code,
        {"name": shard.get("name"), "count": 0},
    )
    step["count"] += cycles

    next_visited = visited | {shard_code}

    calculate_shard_batch_tree_and_fusions(
        recipe["in1"],
        cycles * recipe["q1"],
        shards,
        optimal_recipes,
        shard_prices,
        input_mode,
        depth + 1,
        next_visited,
        base_materials,
        fusion_counts,
    )

    calculate_shard_batch_tree_and_fusions(
        recipe["in2"],
        cycles * recipe["q2"],
        shards,
        optimal_recipes,
        shard_prices,
        input_mode,
        depth + 1,
        next_visited,
        base_materials,
        fusion_counts,
    )

    return base_materials, fusion_counts
