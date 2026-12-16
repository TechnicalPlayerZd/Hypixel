"""Shard fusion optimizer."""
import math

from market import (durations, fill_hours, over_time_limit, sort_results,
                    weighted_fill)

MAX_DEPTH = 6


class ShardOptimizer:
    def __init__(self, fusion_data, shard_prices, settings):
        self.shards = fusion_data["shards"]
        self.recipes = fusion_data["recipes"]
        self.prices = shard_prices
        self.settings = settings
        self.cost = {}
        self.recipe = {}

    def _direct_cost(self, code):
        price = self.prices.get(self.shards[code]["internal_id"])
        if not price:
            return 0
        return price["sell_offer_p" if self.settings.insta_buy else "buy_order_p"]

    def _iter_recipes(self):
        for out_code, by_qty in self.recipes.items():
            for qty in sorted(by_qty, key=int):
                for in1, in2 in by_qty[qty]:
                    yield out_code, int(qty), in1, in2

    def compute_optimal_crafts(self):
        """Cheapest way to get each shard: buy it, or fuse cheaper inputs."""
        for code, shard in self.shards.items():
            if shard["internal_id"] not in self.prices:
                continue
            direct = self._direct_cost(code)
            if direct > 0:
                self.cost[code] = direct

        for _ in range(10):
            updated = False
            for out, qty, in1, in2 in self._iter_recipes():
                if in1 not in self.cost or in2 not in self.cost:
                    continue
                q1 = self.shards[in1]["fuse_amount"]
                q2 = self.shards[in2]["fuse_amount"]
                fused = (q1 * self.cost[in1] + q2 * self.cost[in2]) / qty
                if fused < self.cost.get(out, math.inf) - 1e-4:
                    self.cost[out] = fused
                    self.recipe[out] = (in1, q1, in2, q2, qty)
                    updated = True
            if not updated:
                break

    def tree(self, code, depth=0, visited=frozenset()):
        shard = self.shards[code]
        node = {"code": code, "name": shard["name"], "rarity": shard.get("rarity"),
                "children": []}
        rec = self.recipe.get(code)
        if not rec or code in visited or depth >= MAX_DEPTH:
            node["type"] = "insta" if self.settings.insta_buy else "buy_order"
            node["unit_price"] = self._direct_cost(code)
            return node
        in1, q1, in2, q2, _ = rec
        node["type"] = "fuse"
        for child_code, qty in ((in1, q1), (in2, q2)):
            child = self.tree(child_code, depth + 1, visited | {code})
            child["req_qty"] = qty
            node["children"].append(child)
        return node

    def _expand(self, code, needed, depth, visited, mats, fusions):
        """Accumulate raw materials and fusion counts for `needed` units."""
        shard = self.shards[code]
        rec = self.recipe.get(code)
        if not rec or code in visited or depth >= MAX_DEPTH:
            entry = mats.setdefault(code, {"code": code, "name": shard["name"],
                                           "internal_id": shard["internal_id"],
                                           "total_qty": 0})
            entry["total_qty"] += needed
            return
        in1, q1, in2, q2, out_qty = rec
        cycles = math.ceil(needed / out_qty)
        step = fusions.setdefault(code, {"name": shard["name"], "count": 0})
        step["count"] += cycles
        for child, qty in ((in1, q1), (in2, q2)):
            self._expand(child, cycles * qty, depth + 1, visited | {code}, mats, fusions)

    def _durations(self, mats, out_price, out_qty):
        buy_hours = sell_hours = 0
        if not self.settings.insta_buy:
            for mat in mats.values():
                p = self.prices.get(mat["internal_id"])
                if p:
                    buy_hours = max(buy_hours, fill_hours(
                        mat["total_qty"], p["hourly_instasell"], p["buy_queue_depth"]))
        if not self.settings.insta_sell:
            sell_hours = fill_hours(out_qty, out_price["hourly_instabuy"],
                                    out_price["sell_queue_depth"])
        return durations(self.settings, buy_hours, sell_hours)

    def _evaluate(self, out_code, min_yield, in1, in2):
        cfg = self.settings
        shards = self.shards
        out_shard = shards.get(out_code)
        if not out_shard or in1 not in shards or in2 not in shards:
            return None
        p_out = self.prices.get(out_shard["internal_id"])
        if not p_out:
            return None

        for code in (in1, in2):
            if code not in self.cost and shards[code]["internal_id"] not in self.prices:
                return None

        cycles = max(1, math.ceil(max(1, cfg.batch_qty) / min_yield))
        produced = cycles * min_yield
        q1, q2 = shards[in1]["fuse_amount"], shards[in2]["fuse_amount"]

        mats = {}
        fusions = {out_code: {"name": out_shard["name"], "count": cycles}}
        self._expand(in1, cycles * q1, 1, frozenset([out_code]), mats, fusions)
        self._expand(in2, cycles * q2, 1, frozenset([out_code]), mats, fusions)
        total_fusions = sum(s["count"] for s in fusions.values())

        total_cost = 0.0
        max_exec = math.inf
        breakdown = {}
        for code, info in mats.items():
            p = self.prices.get(info["internal_id"])
            if not p:
                continue
            needed = info["total_qty"]
            if cfg.insta_buy:
                avg, filled = weighted_fill(p["buy_summary"], needed)
                unit = avg if filled > 0 else p["sell_offer_p"]
                ratio = max(1, needed / produced)
                max_exec = min(max_exec, math.floor(p["total_buy_avail"] / ratio))
            else:
                unit = p["buy_order_p"]
            cost = unit * needed
            total_cost += cost
            breakdown[code] = {**info, "avg_unit_price": unit, "total_cost": cost}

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

        timing = self._durations(mats, p_out, produced)
        if over_time_limit(cfg, timing):
            return None

        root = {"code": out_code, "name": out_shard["name"],
                "rarity": out_shard.get("rarity"), "type": "fuse", "children": []}
        for code, qty in ((in1, q1), (in2, q2)):
            child = self.tree(code, 1, frozenset([out_code]))
            child["req_qty"] = qty
            root["children"].append(child)

        return {
            "out_code": out_code,
            "name": out_shard["name"],
            "category": (out_shard.get("rarity") or "common").lower(),
            "volume": p_out["volume"],
            "min_yield": min_yield,
            "produced": produced,
            "total_fusions": total_fusions,
            "steps": list(fusions.values()),
            "total_cost": total_cost,
            "gross": gross,
            "tax": tax,
            "total_profit": profit,
            "unit_cost": total_cost / produced,
            "sale_price": sale,
            "unit_profit": profit / produced,
            "pct": profit / total_cost * 100 if total_cost > 0 else 0,
            "max_executable": max_exec,
            "fully_available": max_exec >= produced,
            "tree": root,
            "materials": breakdown,
            "durations": timing,
        }

    def flips(self):
        if not self.prices:
            return []
        self.compute_optimal_crafts()
        key = "pct" if self.settings.sort_by == "percent" else "total_profit"
        best = {}
        for out, qty, in1, in2 in self._iter_recipes():
            result = self._evaluate(out, qty, in1, in2)
            if result and (out not in best or result[key] > best[out][key]):
                best[out] = result
        return sort_results(list(best.values()), self.settings,
                            count_key="total_fusions")
