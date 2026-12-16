
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.engines.calculations import (
    calculate_books,
    calculate_crafts,
    calculate_essence,
)

router = APIRouter(prefix="/api/calculate", tags=["calculations"])


class CalculationRequest(BaseModel):
    products: dict[str, Any]
    batch_qty: int = Field(default=10, ge=1, le=100000)
    input_mode: str = "instabuy"
    output_mode: str = "instasell"
    sort_by: str = "percent"
    bazaar_tax: float = Field(default=0.01125, ge=0, le=1)
    max_total_time: float | None = None


def validate_modes(request: CalculationRequest) -> None:
    if request.input_mode not in {"instabuy", "buy_order"}:
        raise HTTPException(400, "Invalid input_mode")

    if request.output_mode not in {"instasell", "sell_order"}:
        raise HTTPException(400, "Invalid output_mode")

    if request.sort_by not in {"percent", "profit", "time", "fusions"}:
        raise HTTPException(400, "Invalid sort_by")


def params(request: CalculationRequest) -> dict:
    return request.model_dump(exclude={"products"})


@router.post("/books")
def books(request: CalculationRequest):
    validate_modes(request)
    try:
        return {"results": calculate_books(request.products, params(request))}
    except (FileNotFoundError, ValueError, KeyError) as exc:
        raise HTTPException(500, str(exc)) from exc


@router.post("/crafts")
def crafts(request: CalculationRequest):
    validate_modes(request)
    try:
        return {"results": calculate_crafts(request.products, params(request))}
    except (FileNotFoundError, ValueError, KeyError) as exc:
        raise HTTPException(500, str(exc)) from exc


@router.post("/essence")
def essence(request: CalculationRequest):
    validate_modes(request)
    try:
        return {"results": calculate_essence(request.products, params(request))}
    except (FileNotFoundError, ValueError, KeyError) as exc:
        raise HTTPException(500, str(exc)) from exc


@router.post("/all")
def all_calculations(request: CalculationRequest):
    validate_modes(request)
    try:
        return {
            "books": calculate_books(request.products, params(request)),
            "crafts": calculate_crafts(request.products, params(request)),
            "essence": calculate_essence(request.products, params(request)),
        }
    except (FileNotFoundError, ValueError, KeyError) as exc:
        raise HTTPException(500, str(exc)) from exc
