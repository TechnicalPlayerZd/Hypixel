"""Loading the static JSON databases and checking their freshness."""
import json
from datetime import datetime, timezone
from pathlib import Path

from config import DATA_STALE_HOURS
from utils import title_case


class GameData:
    def __init__(self, directory):
        root = Path(directory)

        def load(name):
            path = root / name
            if not path.is_file():
                return None
            with path.open(encoding="utf-8") as handle:
                return json.load(handle)

        self.fusion = load("fusion-data.json")
        self.enchants = load("enchants.json")
        self.craft_recipes = load("craft-recipes.json")
        self.manifest = load("data-manifest.json")
        game = load("game-data.json") or {}
        self.essence_recipes = game.get("essenceRecipes", {})
        self.item_names = game.get("itemNames", {})
        self.slayer_xp = game.get("slayerXp", {})

    def item_name(self, product_id):
        return self.item_names.get(product_id) or title_case(product_id)

    def warnings(self, products):
        found = []
        synced = (self.manifest or {}).get("syncedAt")
        if synced:
            when = datetime.fromisoformat(synced.replace("Z", "+00:00"))
            if when.tzinfo is None:
                when = when.replace(tzinfo=timezone.utc)
            hours = (datetime.now(timezone.utc) - when).total_seconds() / 3600
            if hours > DATA_STALE_HOURS:
                age = f"{int(hours // 24)}d ago"
                found.append(f"Recipe and fusion data last synced {age}, so automatic "
                             "updates may have stopped. Check recipes in-game before buying.")
        else:
            found.append("Couldn't check when recipe and fusion data last synced. "
                         "Check recipes in-game before buying.")

        if self.fusion:
            known = {s["internal_id"] for s in self.fusion["shards"].values()}
            unknown = [i for i in products if i.startswith("SHARD_") and i not in known]
            if unknown:
                names = ", ".join(self.item_name(i.replace("SHARD_", "", 1)) for i in unknown)
                found.append(f"{len(unknown)} shard(s) on the Bazaar have no fusion data, "
                             f"so flips using them are missing: {names}.")
        return found
