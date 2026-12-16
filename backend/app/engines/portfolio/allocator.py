
"""Portfolio capital allocation, ported from frontend/js/app.js."""

from __future__ import annotations

import math
from typing import Any

from app.engines.constants import PORTFOLIO_FILL_SHARE


def evaluate_slot_count(
    selected_candidates: list[dict[str, Any]],
    capital: float,
    opt_goal: str,
) -> dict[str, Any]:
    allocations = {
        candidate["product_id"]: 1
        for candidate in selected_candidates
    }

    current_spent = sum(
        candidate["buy_order_price"]
        for candidate in selected_candidates
    )

    if current_spent > capital:
        return {
            "portfolio": [],
            "total_spent": current_spent,
            "combined_profit_hr": 0,
            "batch_profit": 0,
            "avg_turnover_hours": 0,
            "slots_used": 0,
        }

    if opt_goal == "batch":
        sorted_by_roi = sorted(
            selected_candidates,
            key=lambda candidate: candidate["roi_pct"],
            reverse=True,
        )

        for candidate in sorted_by_roi:
            product_id = candidate["product_id"]
            unit_price = candidate["buy_order_price"]
            remaining_cap = capital - current_spent

            if remaining_cap <= 0:
                break

            can_add_qty = (
                candidate["max_order_size"] - allocations[product_id]
            )

            if can_add_qty > 0:
                max_affordable = math.floor(remaining_cap / unit_price)
                add_qty = min(can_add_qty, max_affordable)

                allocations[product_id] += add_qty
                current_spent += add_qty * unit_price

    else:
        step_capital = max(50_000.0, capital / 400.0)

        while current_spent + step_capital <= capital:
            best_candidate = None
            best_marginal_gain = -1.0

            for candidate in selected_candidates:
                product_id = candidate["product_id"]
                current_qty = allocations[product_id]
                unit_price = candidate["buy_order_price"]

                add_qty = max(
                    1,
                    math.floor(step_capital / unit_price),
                )

                new_qty = current_qty + add_qty

                if new_qty > candidate["max_order_size"]:
                    add_qty = (
                        candidate["max_order_size"] - current_qty
                    )

                    if add_qty <= 0:
                        continue

                    new_qty = candidate["max_order_size"]

                current_time = (
                    candidate["queue_delay_total"]
                    + current_qty * candidate["unit_time_h"]
                )

                current_profit_per_hour = (
                    current_qty * candidate["post_tax_profit"]
                ) / current_time if current_time > 0 else 0

                new_time = (
                    candidate["queue_delay_total"]
                    + new_qty * candidate["unit_time_h"]
                )

                new_profit_per_hour = (
                    new_qty * candidate["post_tax_profit"]
                ) / new_time if new_time > 0 else 0

                cost_added = add_qty * unit_price
                marginal_gain = (
                    new_profit_per_hour - current_profit_per_hour
                ) / cost_added

                if marginal_gain > best_marginal_gain:
                    best_marginal_gain = marginal_gain
                    best_candidate = {
                        "candidate": candidate,
                        "add_qty": add_qty,
                    }

            if best_candidate is None:
                break

            candidate = best_candidate["candidate"]
            add_qty = best_candidate["add_qty"]

            allocations[candidate["product_id"]] += add_qty
            current_spent += add_qty * candidate["buy_order_price"]

    raw_portfolio = []

    for candidate in selected_candidates:
        product_id = candidate["product_id"]
        quantity = allocations[product_id]

        cost = quantity * candidate["buy_order_price"]
        total_profit = quantity * candidate["post_tax_profit"]

        buy_hours = (
            quantity / (
                PORTFOLIO_FILL_SHARE
                * candidate["hourly_instasell"]
            )
            + candidate["buy_queue_delay"]
        )

        sell_hours = (
            quantity / (
                PORTFOLIO_FILL_SHARE
                * candidate["hourly_instabuy"]
            )
            + candidate["sell_queue_delay"]
        )

        total_hours = buy_hours + sell_hours

        profit_per_hour = (
            total_profit / total_hours
            if total_hours > 0
            else 0
        )

        raw_portfolio.append({
            "product_id": product_id,
            "display_name": candidate["display_name"],
            "buy_order_price": candidate["buy_order_price"],
            "sell_offer_price": candidate["sell_offer_price"],
            "spread_pct": candidate["spread_pct"],
            "order_size": quantity,
            "cost": cost,
            "total_profit": total_profit,
            "profit_per_hour": profit_per_hour,
            "roi_pct": candidate["roi_pct"],
            "buy_hours": buy_hours,
            "sell_hours": sell_hours,
            "total_hours": total_hours,
            "buy_queue_depth": candidate["buy_queue_depth"],
            "sell_queue_depth": candidate["sell_queue_depth"],
        })

    portfolio = [
        item
        for item in raw_portfolio
        if not (
            item["order_size"] <= 1
            and (item["cost"] / capital) < 0.005
        )
    ]

    if not portfolio:
        portfolio = raw_portfolio

    portfolio.sort(
        key=lambda item: (
            item["total_profit"]
            if opt_goal == "batch"
            else item["profit_per_hour"]
        ),
        reverse=True,
    )

    total_spent = sum(item["cost"] for item in portfolio)
    combined_profit_hr = sum(
        item["profit_per_hour"] for item in portfolio
    )
    batch_profit = sum(
        item["total_profit"] for item in portfolio
    )

    avg_turnover_hours = (
        sum(item["total_hours"] for item in portfolio) / len(portfolio)
        if portfolio
        else 0
    )

    return {
        "portfolio": portfolio,
        "total_spent": total_spent,
        "combined_profit_hr": combined_profit_hr,
        "batch_profit": batch_profit,
        "avg_turnover_hours": avg_turnover_hours,
        "slots_used": len(portfolio),
    }
