
from __future__ import annotations

import json
import math
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[3]
FRONTEND = ROOT / "frontend"
DATA = ROOT / "data"
BAZAAR_TAX_DEFAULT = 0.01125


def load_json(name: str) -> dict:
    path = DATA / name
    if not path.exists():
        raise FileNotFoundError(f"Missing data file: {path}")
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def number(value: Any, default: float = 0.0) -> float:
    try:
        result = float(value)
        return result if math.isfinite(result) else default
    except (TypeError, ValueError):
        return default


def parse_order_book(product: dict) -> dict:
    quick = product.get("quick_status") or {}
    sell = product.get("sell_summary") or []
    buy = product.get("buy_summary") or []

    # Preserve the original JavaScript interpretation.
    buy_order_p = number(
        sell[0].get("pricePerUnit") if sell else quick.get("sellPrice")
    )
    sell_offer_p = number(
        buy[0].get("pricePerUnit") if buy else quick.get("buyPrice")
    )

    buy_queue_depth = sum(number(x.get("amount")) for x in sell[:3])
    sell_queue_depth = sum(number(x.get("amount")) for x in buy[:3])

    buy_moving = number(quick.get("buyMovingWeek"))
    sell_moving = number(quick.get("sellMovingWeek"))
    moving = buy_moving + sell_moving

    hourly_instasell = (
        sell_moving / 168 if sell_moving > 0 else moving * 0.5 / 168
    )
    hourly_instabuy = (
        buy_moving / 168 if buy_moving > 0 else moving * 0.5 / 168
    )

    return {
        "buy_order_p": buy_order_p,
        "sell_offer_p": sell_offer_p,
        "buy_summary": buy,
        "sell_summary": sell,
        "buy_queue_depth": buy_queue_depth,
        "sell_queue_depth": sell_queue_depth,
        "buy_moving_week": buy_moving,
        "sell_moving_week": sell_moving,
        "volume": moving,
        "hourly_instasell": hourly_instasell,
        "hourly_instabuy": hourly_instabuy,
        "total_buy_avail": sum(number(x.get("amount")) for x in sell),
        "total_sell_avail": sum(number(x.get("amount")) for x in buy),
    }


def weighted_buy(orders: list[dict], quantity: float) -> dict:
    remaining = quantity
    total_cost = 0.0
    filled = 0.0

    for order in orders:
        amount = min(remaining, number(order.get("amount")))
        if amount <= 0:
            continue

        total_cost += amount * number(order.get("pricePerUnit"))
        filled += amount
        remaining -= amount

        if remaining <= 0:
            break

    return {
        "filledQty": filled,
        "avgPrice": total_cost / filled if filled else 0,
    }


def weighted_sell(orders: list[dict], quantity: float) -> dict:
    return weighted_buy(orders, quantity)


def format_duration(hours: float) -> str:
    if hours <= 0:
        return "Instant"

    seconds = int(hours * 3600)
    if seconds < 60:
        return f"{seconds}s"
    if seconds < 3600:
        return f"{seconds // 60}m"
    if seconds < 86400:
        return f"{seconds / 3600:.1f}h"
    return f"{seconds / 86400:.1f}d"


def generic_durations(
    materials: dict,
    output: dict,
    output_qty: float,
    input_mode: str,
    output_mode: str,
) -> dict:
    instant_buy = input_mode == "instabuy"
    instant_sell = output_mode == "instasell"

    if instant_buy and instant_sell:
        return {
            "buyHours": 0,
            "sellHours": 0,
            "totalHours": 0,
            "buyStr": "Instant",
            "sellStr": "Instant",
            "totalStr": "< 5s",
        }

    max_buy = 0.0
    if not instant_buy:
        for material in materials.values():
            queue = number(material.get("buy_queue_depth"))
            hourly = max(1.0, number(material.get("hourly_instasell")))
            fill = number(material.get("qty")) / max(
                0.5, hourly * 0.10
            ) + queue / hourly
            max_buy = max(max_buy, fill)

    sell_hours = 0.0
    if not instant_sell:
        queue = number(output.get("sell_queue_depth"))
        hourly = max(1.0, number(output.get("hourly_instabuy")))
        sell_hours = (
            output_qty / max(0.5, hourly * 0.10) + queue / hourly
        )

    total = max_buy + sell_hours
    return {
        "buyHours": max_buy,
        "sellHours": sell_hours,
        "totalHours": total,
        "buyStr": format_duration(max_buy),
        "sellStr": format_duration(sell_hours),
        "totalStr": format_duration(total),
    }


def sort_results(results: list[dict], sort_by: str) -> list[dict]:
    if sort_by == "percent":
        return sorted(results, key=lambda x: number(x.get("pct")), reverse=True)
    if sort_by == "time":
        return sorted(
            results,
            key=lambda x: number(x.get("durations", {}).get("totalHours")),
        )
    if sort_by == "fusions":
        return sorted(results, key=lambda x: number(x.get("totalFusions")))
    return sorted(
        results,
        key=lambda x: number(
            x.get("totalProfit", x.get("totalBatchProfit"))
        ),
        reverse=True,
    )


def clean_name(item_id: str, item_names: dict) -> str:
    if item_id in item_names:
        return item_names[item_id]

    custom = {
        "BOOSTER_COOKIE": "Booster Cookie",
        "RECOMBOBULATOR_3000": "Recombobulator 3000",
        "STOCK_OF_STONKS": "Stock of Stonks",
        "HOT_POTATO_BOOK": "Hot Potato Book",
        "FUMING_POTATO_BOOK": "Fuming Potato Book",
        "SUPER_COMPACTOR_3000": "Super Compactor 3000",
    }
    if item_id in custom:
        return custom[item_id]

    return " ".join(
        word.capitalize() for word in item_id.split("_")
    )


def calculate_generic_recipes(
    products: dict,
    recipes: dict,
    params: dict,
    *,
    recipe_type: str,
    item_names: dict | None = None,
) -> list[dict]:
    item_names = item_names or {}
    input_mode = params.get("input_mode", "instabuy")
    output_mode = params.get("output_mode", "instasell")
    batch_qty = max(1, int(params.get("batch_qty", 10)))
    tax = number(params.get("bazaar_tax"), BAZAAR_TAX_DEFAULT)
    max_time = params.get("max_total_time")
    sort_by = params.get("sort_by", "percent")

    instant_buy = input_mode == "instabuy"
    instant_sell = output_mode == "instasell"
    results = []

    for item_id, recipe in recipes.items():
        output_product = products.get(item_id)
        if not output_product:
            continue

        materials = recipe.get("materials") or {}
        if not materials or not all(mid in products for mid in materials):
            continue

        output = parse_order_book(output_product)
        output_count = max(1, number(recipe.get("count"), 1))
        purchases = math.ceil(batch_qty / output_count)
        produced = purchases * output_count

        material_cost = 0.0
        max_executable = math.inf
        breakdown = {}
        duration_materials = {}

        for material_id, per_purchase in materials.items():
            material_product = products[material_id]
            material = parse_order_book(material_product)
            required = number(per_purchase) * purchases

            unit_price = material["sell_offer_p"]

            if instant_buy:
                weighted = weighted_buy(material["buy_summary"], required)
                if weighted["filledQty"] > 0:
                    unit_price = weighted["avgPrice"]

                supported = math.floor(
                    material["total_buy_avail"] / max(1, number(per_purchase))
                )
                max_executable = min(max_executable, supported)
            else:
                unit_price = material["buy_order_p"]

            cost = unit_price * required
            material_cost += cost

            breakdown[material_id] = {
                "item_id": material_id,
                "name": clean_name(material_id, item_names),
                "qty": required,
                "per_craft_qty": number(per_purchase),
                "unit_price": unit_price,
                "total_cost": cost,
            }

            duration_materials[material_id] = {
                **material,
                "qty": required,
            }

        sale_price = output["sell_offer_p"]

        if instant_sell:
            weighted = weighted_sell(output["sell_summary"], produced)
            if weighted["filledQty"] > 0:
                sale_price = weighted["avgPrice"]

            max_executable = min(
                max_executable, output["total_sell_avail"]
            )

        if max_executable == math.inf:
            max_executable = 999

        gross = sale_price * produced
        total_tax = gross * tax
        profit = gross - total_tax - material_cost

        if profit <= 0:
            continue

        durations = generic_durations(
            duration_materials,
            output,
            produced,
            input_mode,
            output_mode,
        )

        if max_time is not None and durations["totalHours"] > number(max_time):
            continue

        unit_cost = material_cost / produced
        unit_profit = profit / produced

        if recipe_type == "craft":
            result = {
                "itemId": item_id,
                "name": recipe.get("name") or clean_name(item_id, item_names),
                "tier": str(recipe.get("tier", "COMMON")).lower(),
                "outputPerCraft": output_count,
                "totalCraftsNeeded": purchases,
                "materials": breakdown,
                "totalBatchCost": material_cost,
                "totalGrossRev": gross,
                "totalTax": total_tax,
                "totalProfit": profit,
                "unitCost": unit_cost,
                "salePrice": sale_price,
                "unitProfit": unit_profit,
                "pct": profit / material_cost * 100 if material_cost else 0,
                "actualProducedUnits": produced,
                "maxExecutable": max_executable,
                "isOrderBookFullyAvailable": max_executable >= produced,
                "volume": output["volume"],
                "durations": durations,
                "requirement": recipe.get("requirement"),
            }
        else:
            result = {
                "itemId": item_id,
                "name": recipe.get("name") or clean_name(item_id, item_names),
                "category": recipe.get("category"),
                "shop": recipe.get("shop"),
                "outputPerPurchase": output_count,
                "totalPurchases": purchases,
                "materials": breakdown,
                "totalBatchCost": material_cost,
                "totalGrossRev": gross,
                "totalTax": total_tax,
                "totalProfit": profit,
                "unitCost": unit_cost,
                "salePrice": sale_price,
                "unitProfit": unit_profit,
                "pct": profit / material_cost * 100 if material_cost else 0,
                "actualProducedUnits": produced,
                "maxExecutable": max_executable,
                "isOrderBookFullyAvailable": max_executable >= produced,
                "volume": output["volume"],
                "durations": durations,
            }

        results.append(result)

    return sort_results(results, sort_by)


def calculate_crafts(products: dict, params: dict) -> list[dict]:
    recipes = load_json("craft-recipes.json")
    game_data = load_json("game-data.json")
    return calculate_generic_recipes(
        products,
        recipes,
        params,
        recipe_type="craft",
        item_names=game_data.get("itemNames", {}),
    )


def calculate_essence(products: dict, params: dict) -> list[dict]:
    game_data = load_json("game-data.json")
    return calculate_generic_recipes(
        products,
        game_data.get("essenceRecipes", {}),
        params,
        recipe_type="essence",
        item_names=game_data.get("itemNames", {}),
    )


def get_book_limit(
    enchant_name: str,
    levels: dict,
    enchants_data: dict,
) -> int:
    explicit_limits = {}
    raw_key = enchant_name.removeprefix("ultimate_")

    if enchant_name in explicit_limits:
        return explicit_limits[enchant_name]
    if raw_key in explicit_limits:
        return explicit_limits[raw_key]

    max_xp = enchants_data.get("max_xp_table_levels", {})
    xp_cost = enchants_data.get("enchants_xp_cost", {})

    for key in (enchant_name, raw_key):
        if key in max_xp:
            return int(max_xp[key])
        if key in xp_cost and isinstance(xp_cost[key], list):
            return len(xp_cost[key])

    if enchant_name == "prosecute" and "PROSECUTE" in max_xp:
        return int(max_xp["PROSECUTE"])

    if enchant_name.startswith("turbo_"):
        return 5

    return max(map(int, levels.keys()))


def calculate_book_tree(
    enchant: str,
    level: int,
    base_level: int,
    opt_cost: dict,
    opt_tree: dict,
    acc_base: dict,
    combines: dict,
) -> None:
    tree = opt_tree.get(level)
    if not tree:
        acc_base[level] = acc_base.get(level, 0) + 1
        return

    if tree["type"] in ("insta", "buy_order"):
        acc_base[level] = acc_base.get(level, 0) + 1
        return

    combines["total"] += 1
    child_level = level - 1
    calculate_book_tree(
        enchant, child_level, base_level,
        opt_cost, opt_tree, acc_base, combines,
    )
    calculate_book_tree(
        enchant, child_level, base_level,
        opt_cost, opt_tree, acc_base, combines,
    )


def calculate_books(products: dict, params: dict) -> list[dict]:
    enchants = load_json("enchants.json")
    game_data = load_json("game-data.json")
    item_names = game_data.get("itemNames", {})

    input_mode = params.get("input_mode", "instabuy")
    output_mode = params.get("output_mode", "instasell")
    batch_qty = max(1, int(params.get("batch_qty", 10)))
    tax = number(params.get("bazaar_tax"), BAZAAR_TAX_DEFAULT)
    max_time = params.get("max_total_time")
    sort_by = params.get("sort_by", "percent")

    book_prices = defaultdict(dict)

    for product_id, product in products.items():
        if not product_id.startswith("ENCHANTMENT_"):
            continue

        parts = product_id[len("ENCHANTMENT_"):].rsplit("_", 1)
        if len(parts) != 2 or not parts[1].isdigit():
            continue

        enchant, level = parts[0].lower(), int(parts[1])
        book_prices[enchant][level] = {
            **parse_order_book(product),
            "pid": product_id,
        }

    results = []

    for enchant, levels in book_prices.items():
        if len(levels) < 2:
            continue

        limit = get_book_limit(enchant, levels, enchants)
        base_level = min(levels)
        if limit <= 1:
            continue

        opt_cost = {}
        opt_tree = {}

        for level in sorted(levels):
            pdata = levels[level]
            direct = (
                pdata["sell_offer_p"]
                if input_mode == "instabuy"
                else pdata["buy_order_p"]
            )

            best = direct if direct > 0 else math.inf
            tree = {
                "type": "insta" if input_mode == "instabuy" else "buy_order",
                "enchant": enchant,
                "level": level,
                "unit_cost": direct,
                "pid": pdata["pid"],
                "children": [],
            }

            if level > base_level and level <= limit:
                previous = opt_cost.get(level - 1)
                if previous is not None:
                    combined = previous * 2
                    if combined < best:
                        best = combined
                        tree = {
                            "type": "combine",
                            "enchant": enchant,
                            "level": level,
                            "unit_cost": combined,
                            "children": [level - 1, level - 1],
                        }

            if math.isfinite(best):
                opt_cost[level] = best
                opt_tree[level] = tree

        for level, pdata in levels.items():
            if level not in opt_cost or pdata["volume"] < 20:
                continue

            sale_price = (
                pdata["buy_order_p"]
                if output_mode == "instasell"
                else pdata["sell_offer_p"]
            )
            if sale_price <= 0:
                continue

            base_books = {}
            combines = {"total": 0}
            calculate_book_tree(
                enchant, level, base_level,
                opt_cost, opt_tree, base_books, combines,
            )

            if combines["total"] <= 0:
                continue

            material_cost = 0.0
            max_executable = math.inf
            base_mats = {}

            for base_lvl, quantity in base_books.items():
                mat = levels.get(base_lvl)
                if not mat:
                    continue

                if input_mode == "instabuy":
                    weighted = weighted_buy(mat["buy_summary"], quantity)
                    unit_price = (
                        weighted["avgPrice"]
                        if weighted["filledQty"] > 0
                        else mat["sell_offer_p"]
                    )
                    supported = math.floor(
                        mat["total_buy_avail"]
                        / max(1, weighted["filledQty"] / quantity)
                    )
                    max_executable = min(max_executable, supported)
                else:
                    unit_price = mat["buy_order_p"]

                cost = unit_price * quantity
                material_cost += cost
                base_mats[base_lvl] = {
                    "total_qty": quantity,
                    "unit_price": unit_price,
                    "total_cost": cost,
                }

            if output_mode == "instasell":
                weighted = weighted_sell(pdata["sell_summary"], batch_qty)
                if weighted["filledQty"] > 0:
                    sale_price = weighted["avgPrice"]
                max_executable = min(max_executable, pdata["total_sell_avail"])

            if max_executable == math.inf:
                max_executable = 999

            gross = sale_price * batch_qty
            total_tax = gross * tax
            profit = gross - total_tax - material_cost

            if profit <= 0:
                continue

            durations = generic_durations(
                {
                    str(k): {
                        "qty": v["total_qty"],
                        **levels[k],
                    }
                    for k, v in base_mats.items()
                },
                pdata,
                batch_qty,
                input_mode,
                output_mode,
            )

            if max_time is not None and durations["totalHours"] > number(max_time):
                continue

            results.append({
                "enchantKey": enchant,
                "name": " ".join(x.capitalize() for x in enchant.split("_")),
                "level": level,
                "category": (
                    "ultimate" if enchant.startswith("ultimate_")
                    else "turbo" if enchant.startswith("turbo_")
                    else "regular"
                ),
                "baseLevel": base_level,
                "combinableLimit": limit,
                "volume": pdata["volume"],
                "totalBatchCost": material_cost,
                "totalGrossRev": gross,
                "totalTax": total_tax,
                "totalProfit": profit,
                "unitCost": material_cost / batch_qty,
                "avgSalePrice": sale_price,
                "unitProfit": profit / batch_qty,
                "pct": profit / material_cost * 100 if material_cost else 0,
                "totalCombines": combines["total"],
                "actualProducedUnits": batch_qty,
                "maxExecutable": max_executable,
                "isOrderBookFullyAvailable": max_executable >= batch_qty,
                "tree": opt_tree.get(level),
                "baseMats": base_mats,
                "durations": durations,
            })

    return sort_results(results, sort_by)


def calculate_all(products: dict, params: dict) -> dict:
    return {
        "books": calculate_books(products, params),
        "crafts": calculate_crafts(products, params),
        "essence": calculate_essence(products, params),
    }
