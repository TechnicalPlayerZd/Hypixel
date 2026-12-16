
"""Portfolio optimizer, ported from frontend/js/app.js."""

from __future__ import annotations

from typing import Any

from app.engines.constants import DEFAULT_BAZAAR_TAX
from app.engines.portfolio.analyzer import analyze_item_candidate
from app.engines.portfolio.allocator import evaluate_slot_count


def optimize_portfolio_internal(
    products_data: dict[str, Any],
    *,
    capital: float,
    max_slots: int,
    target_turnover_hours: float,
    come_back_in_hours: float | None,
    opt_goal: str,
    goldilocks_filter: bool = False,
    exact_slots: bool = False,
    bazaar_tax: float = DEFAULT_BAZAAR_TAX,
    item_names: dict[str, str] | None = None,
) -> dict[str, Any]:
    candidates = []

    for product_id, product_data in products_data.items():
        analysis = analyze_item_candidate(
            product_id,
            product_data,
            capital=capital,
            target_turnover_hours=target_turnover_hours,
            come_back_in_hours=come_back_in_hours,
            bazaar_tax=bazaar_tax,
            min_spread_pct=1.5,
            max_spread_pct=15.0,
            strict_volume=False,
            goldilocks_filter=goldilocks_filter,
            item_names=item_names,
        )

        if analysis:
            candidates.append(analysis)

    if not candidates:
        return {
            "portfolio": [],
            "total_spent": 0,
            "combined_profit_hr": 0,
            "batch_profit": 0,
            "slots_used": 0,
            "max_slots": max_slots,
            "optimization_goal": opt_goal,
            "come_back_in_hours": come_back_in_hours,
        }

    if exact_slots:
        if opt_goal == "batch":
            candidates.sort(
                key=lambda candidate: candidate["max_profit"],
                reverse=True,
            )
        else:
            candidates.sort(
                key=lambda candidate: candidate["profit_per_hour"],
                reverse=True,
            )

        selected_candidates = candidates[:min(len(candidates), max_slots)]

        result = evaluate_slot_count(
            selected_candidates,
            capital,
            opt_goal,
        )

        result["max_slots"] = max_slots
        result["optimization_goal"] = opt_goal
        result["come_back_in_hours"] = come_back_in_hours
        return result

    # Beam search across slot counts 1 to max_slots.
    candidates.sort(
        key=lambda candidate: candidate["roi_pct"],
        reverse=True,
    )
    top_roi = candidates[:30]

    candidates.sort(
        key=lambda candidate: candidate["max_profit"],
        reverse=True,
    )
    top_batch = candidates[:30]

    candidates.sort(
        key=lambda candidate: candidate["profit_per_hour"],
        reverse=True,
    )
    top_velocity = candidates[:30]

    unique_candidates = {}

    for candidate in top_roi + top_batch + top_velocity:
        unique_candidates[candidate["product_id"]] = candidate

    search_candidates = sorted(
        unique_candidates.values(),
        key=lambda candidate: candidate["product_id"],
    )

    candidates_by_id = {
        candidate["product_id"]: candidate
        for candidate in search_candidates
    }

    beam_width = 20
    beams: list[list[str]] = [[]]

    best_overall_score = -1.0
    best_overall_result = None

    max_k = min(len(search_candidates), max_slots)
    evaluated: set[str] = set()

    for _k in range(1, max_k + 1):
        next_beams = []

        for current_beam in beams:
            for candidate in search_candidates:
                product_id = candidate["product_id"]

                if product_id in current_beam:
                    continue

                new_combo = sorted(current_beam + [product_id])
                key = ",".join(new_combo)

                if key in evaluated:
                    continue

                evaluated.add(key)

                combo_candidates = [
                    candidates_by_id[product_id]
                    for product_id in new_combo
                ]

                result = evaluate_slot_count(
                    combo_candidates,
                    capital,
                    opt_goal,
                )

                score = (
                    result["batch_profit"]
                    if opt_goal == "batch"
                    else result["combined_profit_hr"]
                )

                if score > best_overall_score:
                    best_overall_score = score
                    best_overall_result = result

                next_beams.append({
                    "score": score,
                    "combo": new_combo,
                })

        next_beams.sort(
            key=lambda item: item["score"],
            reverse=True,
        )

        beams = [
            item["combo"]
            for item in next_beams[:beam_width]
        ]

    if best_overall_result is None:
        best_overall_result = evaluate_slot_count(
            candidates[:max_k],
            capital,
            opt_goal,
        )

    best_overall_result["max_slots"] = max_slots
    best_overall_result["optimization_goal"] = opt_goal
    best_overall_result["come_back_in_hours"] = come_back_in_hours

    return best_overall_result


def find_optimal_time_limit(
    products_data: dict[str, Any],
    *,
    capital: float,
    max_slots: int,
    max_hours: float,
    goldilocks_filter: bool = False,
    bazaar_tax: float = DEFAULT_BAZAAR_TAX,
    item_names: dict[str, str] | None = None,
) -> dict[str, Any]:
    best_result = None
    best_score = -1.0

    steps = max(1, int(max_hours * 2))

    for step in range(1, steps + 1):
        test_hours = step / 2.0

        result = optimize_portfolio_internal(
            products_data,
            capital=capital,
            max_slots=max_slots,
            target_turnover_hours=test_hours,
            come_back_in_hours=test_hours,
            opt_goal="velocity",
            goldilocks_filter=goldilocks_filter,
            exact_slots=True,
            bazaar_tax=bazaar_tax,
            item_names=item_names,
        )

        score = result["combined_profit_hr"] or 0

        if score > best_score:
            best_score = score
            best_result = result

    best_hours = (
        best_result["come_back_in_hours"]
        if best_result is not None
        else max_hours
    )

    opt_goal = "batch" if best_hours >= 4.0 else "velocity"

    return optimize_portfolio_internal(
        products_data,
        capital=capital,
        max_slots=max_slots,
        target_turnover_hours=best_hours,
        come_back_in_hours=best_hours,
        opt_goal=opt_goal,
        goldilocks_filter=goldilocks_filter,
        exact_slots=False,
        bazaar_tax=bazaar_tax,
        item_names=item_names,
    )
