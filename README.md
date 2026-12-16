# SkyBlock Market

An independent Hypixel SkyBlock market analysis application.

## Architecture

- frontend/: HTML, CSS, and JavaScript interface
- backend/: FastAPI application and Python calculation engines
- scripts/: data synchronization and maintenance scripts

## Run locally

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --app-dir backend --reload
```

Open http://127.0.0.1:8000
API documentation: http://127.0.0.1:8000/docs
