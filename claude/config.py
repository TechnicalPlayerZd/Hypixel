"""Constants and user settings."""
from dataclasses import dataclass
from typing import Optional

DATA_STALE_HOURS = 48
DEFAULT_TAX = 0.01125
TOP_N = 50

# Specific Skyblock enchantment exceptions
EXPLICIT_LIMITS = {
    "dedication": 3, "small_brain": 5, "transylvanian": 5, "the_one": 5,
    "habanero_tactics": 5, "big_brain": 5, "vicious": 5, "bobbin_time": 5,
    "tabasco": 3, "divine_gift": 3, "mana_steal": 3, "sugar_rush": 3,
    "champion": 1, "hecatomb": 1, "compact": 1, "cultivating": 1,
    "expertise": 1, "toxophilite": 1,
}

EXPLICIT_BASE_LEVELS = {
    "big_brain": 3, "vicious": 3, "bobbin_time": 3, "small_brain": 3,
    "habanero_tactics": 4, "transylvanian": 4, "the_one": 4, "tabasco": 2,
}

# In-game item order limits
ITEM_LIMITS = {
    "BOOSTER_COOKIE": 128, "RECOMBOBULATOR_3000": 128, "STOCK_OF_STONKS": 128,
    "HOT_POTATO_BOOK": 128, "FUMING_POTATO_BOOK": 128, "SUMMONING_EYE": 128,
    "SUPER_COMPACTOR_3000": 128, "DWARVEN_COMPACTOR": 128,
    "AUTO_RECOMBOBULATOR": 128, "JACOBS_TICKET": 256, "REFINED_TITANIUM": 128,
    "REFINED_MITHRIL": 128, "TITANIUM_DRILL_ENGINE": 128, "FUEL_TANK": 128,
    "GEMSTONE_CHAMBER": 128, "CONDENSED_FERMENTO": 128, "CRAFTERS_ARMOR": 128,
    "DEFAULT": 71680,
}


@dataclass
class Settings:
    input_mode: str = "instabuy"      # instabuy | buy_order
    output_mode: str = "instasell"    # instasell | sell_order
    sort_by: str = "percent"          # percent | profit | fusions | time
    batch_qty: int = 10
    max_total_time: Optional[float] = None  # hours; None = no filter
    tax: float = DEFAULT_TAX

    @property
    def insta_buy(self):
        return self.input_mode == "instabuy"

    @property
    def insta_sell(self):
        return self.output_mode == "instasell"
