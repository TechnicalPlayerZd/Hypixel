
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api.market import router as market_router
from app.api.shards import router as shards_router
from app.api.calculations import router as calculations_router


ROOT = Path(__file__).resolve().parents[2]
FRONTEND_DIR = ROOT / "frontend"
DATA_DIR = ROOT / "data"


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


# Shared game data must be mounted before the frontend catch-all.
app.mount(
    "/data",
    StaticFiles(directory=DATA_DIR),
    name="data",
)

# Frontend must be mounted last.
app.mount(
    "/",
    StaticFiles(directory=FRONTEND_DIR, html=True),
    name="frontend",
)
