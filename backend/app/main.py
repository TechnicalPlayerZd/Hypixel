
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api.market import router as market_router
from app.api.shards import router as shards_router
from app.api.calculations import router as calculations_router


app = FastAPI(
    title="SkyBlock Market API",
    version="0.3.0",
)

app.include_router(market_router)
app.include_router(shards_router)
app.include_router(calculations_router)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


FRONTEND_DIR = Path(__file__).resolve().parents[2] / "frontend"

app.mount(
    "/",
    StaticFiles(directory=FRONTEND_DIR, html=True),
    name="frontend",
)
