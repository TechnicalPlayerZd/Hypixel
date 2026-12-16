import json
from pathlib import Path

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.engines.fusion.optimizer import compute_shard_flips
from app.engines.market.pricing import build_shard_price_map

router = APIRouter(prefix="/api/shards", tags=["shards"])

ROOT = Path(__file__).resolve().parents[3]


class ShardCalculationRequest(BaseModel):
    batch_qty: int = Field(default=10, ge=1, le=100000)
    input_mode: str = "buy_order"
    output_mode: str = "sell_order"
    bazaar_tax: float = Field(default=0.01125, ge=0, le=1)
    sort_by: str = "percent"
    max_total_time: float | None = None


def load_fusion_data():
    path = ROOT / "fusion-data.json"

    try:
        with path.open(encoding="utf-8") as file:
            return json.load(file)
    except (OSError, json.JSONDecodeError) as error:
        raise HTTPException(
            status_code=500,
            detail=f"Unable to load fusion data: {error}",
        ) from error


@router.post("/calculate")
async def calculate_shards(request: ShardCalculationRequest):
    if request.input_mode not in {"buy_order", "instabuy"}:
        raise HTTPException(400, "Invalid input_mode")

    if request.output_mode not in {"sell_order", "instasell"}:
        raise HTTPException(400, "Invalid output_mode")

    if request.sort_by not in {"percent", "profit", "time", "fusions"}:
        raise HTTPException(400, "Invalid sort_by")

    fusion_data = load_fusion_data()

    # Retrieve current Bazaar data.
    import httpx

    try:
        async with httpx.AsyncClient(timeout=20) as client:
            response = await client.get(
                "https://api.hypixel.net/v2/skyblock/bazaar"
            )
            response.raise_for_status()
            products = response.json().get("products", {})
    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Bazaar request failed: {error}",
        ) from error

    shard_prices = build_shard_price_map(products)

    results = compute_shard_flips(
        fusion_data=fusion_data,
        shard_prices=shard_prices,
        batch_qty=request.batch_qty,
        input_mode=request.input_mode,
        output_mode=request.output_mode,
        bazaar_tax=request.bazaar_tax,
        sort_by=request.sort_by,
        max_total_time=request.max_total_time,
    )

    return {
        "count": len(results),
        "results": results,
    }
