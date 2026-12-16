"""Plain-text output."""
from utils import fmt, format_coins, format_duration


def _tree_lines(node, indent=0):
    pad = "  " * indent + "     "
    if "level" in node:  # enchanted book
        label = f"[L{node['level']}] {node['name']}"
        price = node.get("unit_cost")
    else:                # shard
        qty = f"{node['req_qty']}x " if "req_qty" in node else ""
        label = f"{qty}{node['name']}"
        price = node.get("unit_price")

    if node["type"] in ("fuse", "combine"):
        yield f"{pad}{label} [{node['type'].upper()}]"
        children = node["children"]
        if node["type"] == "combine":
            yield f"{pad}  2x of:"
            children = children[:1]
        for child in children:
            yield from _tree_lines(child, indent + 1)
    else:
        tag = "BUY" if node["type"] == "buy_order" else "INSTA"
        yield f"{pad}{label} [{tag}] @ {fmt(price)}"



def print_portfolio(result, capital, rows):
    total = result["total_spent"]
    percent = total / capital * 100 if capital > 0 else 0
    longest = max((x["buy_hours"] for x in result["portfolio"]), default=0)
    print(f"Allocated: {format_coins(total)} coins ({percent:.1f}%)")
    print(f"Batch profit: +{format_coins(result['batch_profit'])} coins")
    print(f"Hourly profit: +{format_coins(result['combined_profit_hr'])} coins/hr")
    print(f"Longest buy fill: {format_duration(longest)}\n")

    for slot, r in enumerate(rows, 1):
        print(f"#{slot}: {r['name']} ({r['product_id']})   /bz {r['product_id']}")
        print(f"     Order {r['order_size']:,}x, cost {format_coins(r['cost'])} "
              f"| profit +{format_coins(r['total_profit'])} "
              f"(+{format_coins(r['profit_per_hour'])}/hr, +{r['roi_pct']:.1f}% ROI)")
        print(f"     Buy {format_coins(r['buy_price'])} | Sell "
              f"{format_coins(r['sell_price'])} | Spread {r['spread_pct']:.1f}%")
        print(f"     Buy fill {format_duration(r['buy_hours'])} | Sell fill "
              f"{format_duration(r['sell_hours'])} | Total "
              f"{format_duration(r['total_hours'])}\n")

def step_breakdown(steps):

    """'30x Shard A + 10x Shard B' (fusions) or '20x L2 + 10x L3' (combines).

    Empty when there is only one step, as in the web version."""

    if len(steps) < 2:

        return ""

    return " + ".join(

        f"{s['count']}x {s['name']}" if "name" in s else f"{s['count']}x L{s['level']}"

        for s in steps)


def print_flip(rank, r, settings, details=False):
    title = f"{r['name']} {r['level']}" if "level" in r else r["name"]
    label = r.get("category", "").replace("_", " ").upper()
    print(f"#{rank} [{label}] {title}  (vol: {fmt(r['volume'])}/wk)")
    if "shop" in r:
        print(f"     Shop: {r['shop']}")
    extra = ""
    if "total_fusions" in r:
        extra = f", {r['total_fusions']} fusions"
    elif "total_combines" in r:
        extra = f", {r['total_combines']} combines"
    print(f"     Batch {r['produced']}x{extra}: cost {fmt(r['total_cost'])} -> "
          f"rev {fmt(r['gross'])} | profit +{fmt(r['total_profit'])} "
          f"(+{r['pct']:.1f}% ROI)")
    breakdown = step_breakdown(r.get("steps", []))
    if breakdown:
        print(f"       -> {breakdown}")

    if settings.insta_buy and settings.insta_sell:
        if r["fully_available"]:
            print(f"     [OK] Order book ready (max {r['max_executable']})")
        else:
            print(f"     [!] Partial depth: {r['max_executable']}/{r['produced']} ready")
    d = r["durations"]
    print(f"     Time: in {d['buy_str']} | out {d['sell_str']} | total {d['total_str']}")
    mats = " | ".join(f"{m['total_qty']:,}x {m['name']} (@ {fmt(m.get('avg_unit_price'))})"
                      for m in r["materials"].values())
    print(f"     Buy: {mats}")
    print(f"     Per unit: cost {fmt(r['unit_cost'])} -> sell {fmt(r['sale_price'])} "
          f"| profit +{fmt(r['unit_profit'])}")
    req = r.get("requirement")
    if req:
        if req.get("type") == "collection":
            print(f"     Requires: {req.get('collection_name')} {req.get('tier')}")
        else:
            print(f"     Requires: {req.get('name')}")
    if details and "tree" in r:
        for line in _tree_lines(r["tree"]):
            print(line)
    print()
def print_portfolio(result, capital, rows):
    total = result["total_spent"]
    percent = total / capital * 100 if capital > 0 else 0
    longest = max((x["buy_hours"] for x in result["portfolio"]), default=0)
    print(f"Allocated: {format_coins(total)} coins ({percent:.1f}%)")
    print(f"Batch profit: +{format_coins(result['batch_profit'])} coins")
    print(f"Hourly profit: +{format_coins(result['combined_profit_hr'])} coins/hr")
    print(f"Longest buy fill: {format_duration(longest)}\n")

    for slot, r in enumerate(rows, 1):

        print(f"#{slot}: {r['name']} ({r['product_id']})   /bz {r['product_id']}")

        print(f"     Order {r['order_size']:,}x, cost {format_coins(r['cost'])} "

              f"| profit +{format_coins(r['total_profit'])} "

              f"(+{format_coins(r['profit_per_hour'])}/hr, +{r['roi_pct']:.1f}% ROI)")

        print(f"     Buy {format_coins(r['buy_price'])} | Sell "

              f"{format_coins(r['sell_price'])} | Spread {r['spread_pct']:.1f}%")

        print(f"     Buy fill {format_duration(r['buy_hours'])} | Sell fill "
              f"{format_duration(r['sell_hours'])} | Total "

              f"{format_duration(r['total_hours'])}\n")