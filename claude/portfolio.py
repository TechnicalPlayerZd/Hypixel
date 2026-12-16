"""Bazaar portfolio optimizer (beam search + marginal gain)."""
import math

from config import ITEM_LIMITS

BEAM_WIDTH = 20


def item_limit(pid):
    if ITEM_LIMITS.get(pid):
        return ITEM_LIMITS[pid]
    if pid.startswith(("PERFECT_", "FLAWLESS_", "ENCHANTMENT_")):
        return 128
    return ITEM_LIMITS["DEFAULT"]


def analyze_item(pid, product, turnover_hours, come_back_hours, tax, name,
                 goldilocks=False, min_spread=1.5, max_spread=15.0):
    quick = product.get("quick_status") or {}
    ss = product.get("sell_summary") or []
    bs = product.get("buy_summary") or []
    if not ss or not bs:
        return None

    buy_price = ss[0].get("pricePerUnit") or 0
    sell_price = bs[0].get("pricePerUnit") or 0
    if buy_price <= 0 or sell_price <= buy_price:
        return None

    buy_week = quick.get("buyMovingWeek") or 0
    sell_week = quick.get("sellMovingWeek") or 0
    week = buy_week + sell_week
    if goldilocks and week > 25_000_000:
        return None

    spread = (sell_price - buy_price) / buy_price * 100.0
    if spread < min_spread or spread > max_spread:
        return None

    expensive = buy_price > 100000 or pid in ITEM_LIMITS or pid.startswith("FLAWLESS_")
    if expensive:
        if week < 5000 and week * buy_price < 50_000_000:
            return None
    elif week < 100000:
        return None

    buy_depth = sum(o.get("amount") or 0 for o in ss[:3])
    sell_depth = sum(o.get("amount") or 0 for o in bs[:3])
    if buy_depth < (30 if expensive else 5000):
        return None

    instasell = sell_week / 168.0 if sell_week > 0 else week * 0.5 / 168.0
    instabuy = buy_week / 168.0 if buy_week > 0 else week * 0.5 / 168.0
    if instasell <= 0 or instabuy <= 0:
        return None

    buy_delay = buy_depth / instasell
    sell_delay = sell_depth / instabuy
    delay = buy_delay + sell_delay
    unit_time = 1.0 / (0.05 * instasell) + 1.0 / (0.05 * instabuy)

    limited = come_back_hours is not None and come_back_hours > 0
    if limited and 1.0 / (0.05 * instasell) + buy_delay > come_back_hours:
        return None

    per_item = sell_price * (1.0 - tax) - buy_price
    if per_item <= 0:
        return None

    limit = item_limit(pid)
    max_qty = math.floor(max(0.1, turnover_hours - delay) / unit_time)
    caps = [limit, max_qty]
    if limited:
        caps.append(math.floor(max(0.05, come_back_hours - buy_delay) * 0.05 * instasell))
    order_size = max(1, min(caps))

    flip_hours = order_size / (0.05 * instasell) + order_size / (0.05 * instabuy) + delay
    max_profit = order_size * per_item
    return {
        "product_id": pid,
        "name": name,
        "buy_price": buy_price,
        "sell_price": sell_price,
        "spread_pct": spread,
        "post_tax_profit": per_item,
        "roi_pct": per_item / buy_price * 100.0,
        "hourly_instasell": instasell,
        "hourly_instabuy": instabuy,
        "buy_delay": buy_delay,
        "sell_delay": sell_delay,
        "delay": delay,
        "unit_time": unit_time,
        "max_order_size": order_size,
        "max_profit": max_profit,
        "profit_per_hour": max_profit / flip_hours if flip_hours > 0 else 0,
    }


def _empty(spent=0):
    return {"portfolio": [], "total_spent": spent, "combined_profit_hr": 0,
            "batch_profit": 0}


def evaluate_slots(selected, capital, goal):
    """Split capital across the selected items."""
    alloc = {c["product_id"]: 1 for c in selected}
    spent = sum(c["buy_price"] for c in selected)
    if spent > capital:
        return _empty(spent)

    if goal == "batch":
        for c in sorted(selected, key=lambda c: -c["roi_pct"]):
            remaining = capital - spent
            if remaining <= 0:
                break
            room = c["max_order_size"] - alloc[c["product_id"]]
            if room > 0:
                add = min(room, math.floor(remaining / c["buy_price"]))
                alloc[c["product_id"]] += add
                spent += add * c["buy_price"]
    else:
        step = max(50000.0, capital / 400.0)
        while spent + step <= capital:
            best, best_gain = None, -1.0
            for c in selected:
                qty = alloc[c["product_id"]]
                price = c["buy_price"]
                add = max(1, math.floor(step / price))
                new_qty = qty + add
                if new_qty > c["max_order_size"]:
                    add = c["max_order_size"] - qty
                    if add <= 0:
                        continue
                    new_qty = c["max_order_size"]
                delay, unit, per = c["delay"], c["unit_time"], c["post_tax_profit"]
                now = delay + qty * unit
                new = delay + new_qty * unit
                gain = (((new_qty * per) / new if new > 0 else 0)
                        - ((qty * per) / now if now > 0 else 0)) / (add * price)
                if gain > best_gain:
                    best_gain, best = gain, (c, add)
            if not best:
                break
            alloc[best[0]["product_id"]] += best[1]
            spent += best[1] * best[0]["buy_price"]

    raw = []
    for c in selected:
        qty = alloc[c["product_id"]]
        profit = qty * c["post_tax_profit"]
        buy_h = qty / (0.05 * c["hourly_instasell"]) + c["buy_delay"]
        sell_h = qty / (0.05 * c["hourly_instabuy"]) + c["sell_delay"]
        total_h = buy_h + sell_h
        raw.append({
            **{k: c[k] for k in ("product_id", "name", "buy_price", "sell_price",
                                 "spread_pct", "roi_pct")},
            "order_size": qty,
            "cost": qty * c["buy_price"],
            "total_profit": profit,
            "profit_per_hour": profit / total_h if total_h > 0 else 0,
            "buy_hours": buy_h,
            "sell_hours": sell_h,
            "total_hours": total_h,
        })

    # Drop token one-item positions unless that would leave nothing
    kept = [x for x in raw
            if not (x["order_size"] <= 1 and x["cost"] / capital < 0.005)] or raw
    key = "total_profit" if goal == "batch" else "profit_per_hour"
    kept.sort(key=lambda x: -x[key])
    return {
        "portfolio": kept,
        "total_spent": sum(x["cost"] for x in kept),
        "combined_profit_hr": sum(x["profit_per_hour"] for x in kept),
        "batch_profit": sum(x["total_profit"] for x in kept),
    }


def _collation(candidate):
    # Approximates JavaScript localeCompare: punctuation sorts before letters
    return candidate["product_id"].replace("_", "\x01").replace(":", "\x02")


def optimize(products, data, tax, capital, max_slots, turnover_hours,
             come_back_hours, goal, goldilocks=False, exact_slots=False):
    cands = []
    for pid, product in products.items():
        found = analyze_item(pid, product, turnover_hours, come_back_hours, tax,
                             data.item_name(pid), goldilocks)
        if found:
            cands.append(found)

    def finish(result):
        result["come_back_hours"] = come_back_hours
        return result

    if not cands:
        return finish(_empty())

    if exact_slots:
        key = "max_profit" if goal == "batch" else "profit_per_hour"
        cands.sort(key=lambda c: -c[key])
        return finish(evaluate_slots(cands[:max_slots], capital, goal))

    # Beam search over slot counts 1..max_slots
    unique = {}
    for key in ("roi_pct", "max_profit", "profit_per_hour"):
        cands.sort(key=lambda c: -c[key])
        for c in cands[:30]:
            unique[c["product_id"]] = c
    search = sorted(unique.values(), key=_collation)

    beams = [()]
    best_score, best = -1.0, None
    max_k = min(len(search), max_slots)
    seen = set()
    for _ in range(max_k):
        next_beams = []
        for beam in beams:
            for cand in search:
                pid = cand["product_id"]
                if pid in beam:
                    continue
                combo = tuple(sorted(beam + (pid,)))
                if combo in seen:
                    continue
                seen.add(combo)
                result = evaluate_slots([unique[p] for p in combo], capital, goal)
                score = result["batch_profit" if goal == "batch" else "combined_profit_hr"]
                if score > best_score:
                    best_score, best = score, result
                next_beams.append((score, combo))
        next_beams.sort(key=lambda item: -item[0])
        beams = [combo for _, combo in next_beams[:BEAM_WIDTH]]

    return finish(best or evaluate_slots(cands[:max_k], capital, goal))


def build_portfolio(products, data, tax, capital, max_slots, come_back_hours,
                    auto_time=True, goldilocks=False):
    args = (products, data, tax, capital, max_slots)
    if not auto_time:
        target = come_back_hours if come_back_hours and come_back_hours > 0 else 1.5
        goal = "batch" if target >= 4.0 else "velocity"
        return optimize(*args, target, come_back_hours, goal, goldilocks)

    # Try every half hour up to the limit and keep the best rate
    max_hours = come_back_hours if come_back_hours is not None else 12.0
    best, best_score = None, -1.0
    for step in range(1, max(1, math.floor(max_hours * 2)) + 1):
        hours = step / 2.0
        result = optimize(*args, hours, hours, "velocity", goldilocks, exact_slots=True)
        if result["combined_profit_hr"] > best_score:
            best_score, best = result["combined_profit_hr"], result

    hours = best["come_back_hours"]
    goal = "batch" if hours >= 4.0 else "velocity"
    return optimize(*args, hours, hours, goal, goldilocks)
