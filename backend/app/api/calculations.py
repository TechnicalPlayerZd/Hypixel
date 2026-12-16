"""API endpoints for book, craft, and essence flip calculations."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.engines.books.calculator import calculate_book_flips
from app.engines.market.pricing import build_book_price_map
from app.engines.recipes.crafts import calculate_craft_flips
from app.engines.recipes.essence import calculate_essence_flips

from app.engines.portfolio.optimizer import (
    optimize_portfolio_internal,
    find_optimal_time_limit,
)

router = APIRouter(prefix="/api/calculate", tags=["calculations"])

DATA_DIR = Path(__file__).resolve().parents[3] / "data"


@lru_cache(maxsize=1)
def _load_static_data() -> dict[str, Any]:
    """Load the same static datasets used by the browser frontend."""
    try:
        enchants = json.loads((DATA_DIR / "enchants.json").read_text(encoding="utf-8"))
        craft_recipes = json.loads(
            (DATA_DIR / "craft-recipes.json").read_text(encoding="utf-8")
        )
        game_data = json.loads(
            (DATA_DIR / "game-data.json").read_text(encoding="utf-8")
        )
    except (OSError, json.JSONDecodeError) as error:
        raise RuntimeError(f"Could not load calculation data from {DATA_DIR}: {error}") from error

    return {
        "enchants": enchants,
        "craft_recipes": craft_recipes,
        "essence_recipes": game_data.get("essenceRecipes") or {},
        "item_names": game_data.get("itemNames") or {},
    }


class CalculationRequest(BaseModel):
    products: dict[str, Any]
    batch_qty: int = Field(default=10, ge=1, le=100_000)
    input_mode: Literal["instabuy", "buy_order"] = "instabuy"
    output_mode: Literal["instasell", "sell_order"] = "instasell"
    sort_by: Literal["percent", "profit", "time", "fusions"] = "percent"
    bazaar_tax: float = Field(default=0.01125, ge=0, le=1)
    max_total_time: float | None = Field(default=None, ge=0)

    # If omitted, all recipes are considered unlocked, matching the frontend
    # behavior when no active profile or unlocked-only filter is selected.
    # When supplied, only these recipe item IDs are calculated.
    unlocked_recipe_ids: list[str] | None = None

class PortfolioCalculationRequest(BaseModel):
    products: dict[str, Any]
    capital: float = Field(gt=0)
    max_slots: int = Field(default=12, ge=1, le=100)
    cb_hours: float | None = Field(default=5.0, ge=0)
    auto_time_enabled: bool = False
    goldilocks_filter: bool = False
    bazaar_tax: float = Field(default=0.01125, ge=0, le=1)


def _config(request: CalculationRequest) -> dict[str, Any]:
    # Calculator modules intentionally retain the original JS camelCase keys.
    return {
        "batchQty": request.batch_qty,
        "inputMode": request.input_mode,
        "outputMode": request.output_mode,
        "sortBy": request.sort_by,
        "maxTotalTime": request.max_total_time,
    }


def _static_data() -> dict[str, Any]:
    try:
        return _load_static_data()
    except RuntimeError as error:
        raise HTTPException(status_code=500, detail=str(error)) from error


def _clean_item_name(item_id: str) -> str:
    names = _static_data()["item_names"]
    return str(names.get(item_id) or item_id.replace("_", " ").title())


def _craft_recipes_for_request(request: CalculationRequest) -> dict[str, Any]:
    recipes = _static_data()["craft_recipes"]
    if request.unlocked_recipe_ids is None:
        return recipes
    allowed = set(request.unlocked_recipe_ids)
    return {item_id: recipe for item_id, recipe in recipes.items() if item_id in allowed}


def _calculate_books(request: CalculationRequest) -> list[dict[str, Any]]:
    static = _static_data()
    return calculate_book_flips(
        build_book_price_map(request.products),
        config=_config(request),
        enchants_data=static["enchants"],
        bazaar_tax=request.bazaar_tax,
        format_enchant_name=_clean_item_name,
    )


def _calculate_crafts(request: CalculationRequest) -> list[dict[str, Any]]:
    return calculate_craft_flips(
        request.products,
        _craft_recipes_for_request(request),
        config=_config(request),
        clean_item_name=_clean_item_name,
        bazaar_tax=request.bazaar_tax,
    )


def _calculate_essence(request: CalculationRequest) -> tuple[list[dict[str, Any]], list[str]]:
    static = _static_data()
    return calculate_essence_flips(
        request.products,
        static["essence_recipes"],
        config=_config(request),
        clean_item_name=_clean_item_name,
        bazaar_tax=request.bazaar_tax,
    )


@router.post("/books")
async def calculate_books(request: CalculationRequest):
    _static_data()
    return {"results": _calculate_books(request)}


@router.post("/crafts")
async def calculate_crafts(request: CalculationRequest):
    _static_data()
    return {"results": _calculate_crafts(request)}


@router.post("/essence")
async def calculate_essence(request: CalculationRequest):
    results, categories = _calculate_essence(request)
    return {"results": results, "categories": categories}


@router.post("/all")
async def calculate_all(request: CalculationRequest):
    books = _calculate_books(request)
    crafts = _calculate_crafts(request)
    essence, categories = _calculate_essence(request)
    return {
        "books": books,
        "crafts": crafts,
        "essence": essence,
        "essenceCategories": categories,
    }


@router.post("/portfolio")
async def calculate_portfolio(request: PortfolioCalculationRequest):
    item_names = _static_data()["item_names"]

    if request.auto_time_enabled:
        max_hours = request.cb_hours if request.cb_hours is not None else 12.0

        result = find_optimal_time_limit(
            request.products,
            capital=request.capital,
            max_slots=request.max_slots,
            max_hours=max_hours,
            goldilocks_filter=request.goldilocks_filter,
            bazaar_tax=request.bazaar_tax,
            item_names=item_names,
        )
    else:
        hours = request.cb_hours
        target_turnover = (
            hours if hours is not None and hours > 0 else 1.5
        )
        opt_goal = "batch" if target_turnover >= 4.0 else "velocity"

        result = optimize_portfolio_internal(
            request.products,
            capital=request.capital,
            max_slots=request.max_slots,
            target_turnover_hours=target_turnover,
            come_back_in_hours=hours,
            opt_goal=opt_goal,
            goldilocks_filter=request.goldilocks_filter,
            exact_slots=False,
            bazaar_tax=request.bazaar_tax,
            item_names=item_names,
        )

    return result