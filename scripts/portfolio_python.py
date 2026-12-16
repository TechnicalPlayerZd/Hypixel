import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.engines.portfolio.optimizer import (
    optimize_portfolio_internal,
    find_optimal_time_limit,
)

payload = json.load(sys.stdin)
products = payload["products"]
item_names = payload["item_names"]

outputs = {}

for scenario in payload["scenarios"]:
    name = scenario["name"]
    capital = scenario["capital"]
    max_slots = scenario["max_slots"]
    goldilocks = scenario["goldilocks_filter"]

    if scenario["auto_time"]:
        result = find_optimal_time_limit(
            products,
            capital=capital,
            max_slots=max_slots,
            max_hours=scenario["max_hours"],
            goldilocks_filter=goldilocks,
            item_names=item_names,
        )
    else:
        hours = scenario["hours"]
        target_turnover = hours if hours is not None and hours > 0 else 1.5
        opt_goal = "batch" if target_turnover >= 4.0 else "velocity"

        result = optimize_portfolio_internal(
            products,
            capital=capital,
            max_slots=max_slots,
            target_turnover_hours=target_turnover,
            come_back_in_hours=hours,
            opt_goal=opt_goal,
            goldilocks_filter=goldilocks,
            exact_slots=False,
            item_names=item_names,
        )

    outputs[name] = result

json.dump(outputs, sys.stdout, allow_nan=False)
