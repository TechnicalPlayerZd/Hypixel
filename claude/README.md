# Lyn's Flipper (Python)

Command-line port of `frontend/js/app.js`. Python 3.8+, no packages to install.

## Setup
Put your project's data files in a `data/` folder next to `main.py`:
`fusion-data.json`, `enchants.json`, `craft-recipes.json`, `game-data.json`,
`data-manifest.json`.

## Use
    python main.py shards
    python main.py books --preset order --sort profit --qty 64
    python main.py portfolio --capital 220m --slots 12 --time 5h
    python main.py crafts --username NAME      # needs HYPIXEL_API_KEY
    python main.py essence --max-time 2h
    python main.py --help

## Differences from the web app
- Prices come straight from Hypixel's public Bazaar API, not `/api/market/bazaar`.
- Buttons became command-line options; copy buttons became a printed `/bz` command.
- Nothing is saved between runs (username, tax and API key were in localStorage).
- Popups, icons and styling are gone.
