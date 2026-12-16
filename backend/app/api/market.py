from datetime import datetime, timezone

import httpx
from fastapi import APIRouter, HTTPException

from app.engines.market.pricing import build_market_data

router = APIRouter(prefix="/api/market", tags=["market"])

BAZAAR_URL = "https://api.hypixel.net/v2/skyblock/bazaar"


@router.get("/bazaar")
async def get_bazaar():
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            response = await client.get(BAZAAR_URL)
            response.raise_for_status()

        payload = response.json()
        products = payload.get("products", {})

        market_data = build_market_data(products)
        market_data["fetchedAt"] = datetime.now(timezone.utc).isoformat()

        return market_data

    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Could not retrieve Bazaar data: {error}",
        ) from error
