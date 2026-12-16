/* Central configuration: values that are fixed or used in more than one place. Load this first. */

const DEFAULT_BAZAAR_TAX = 0.01125;
const DATA_STALE_HOURS = 48;

const MODULES = ['shards', 'books', 'portfolio', 'crafts', 'essence'];

const STORAGE_KEYS = {
    apiKey: 'hypixel_api_key',
    starPopupDismissed: 'has_dismissed_star_popup',
    craftUsername: 'craft_username',
    craftProfileId: 'craft_profile_id',
    bazaarTaxPct: 'bazaar_tax_pct'
};

const API_URLS = {
    bazaar: '/api/market/bazaar',
    shardCalculate: '/api/shards/calculate',
    playerDb: 'https://playerdb.co/api/player/minecraft/',
    hypixelPlayer: 'https://api.hypixel.net/v2/player',
    hypixelProfiles: 'https://api.hypixel.net/v2/skyblock/profiles'
};

const DATA_FILES = {
    fusion: './data/fusion-data.json',
    enchants: './data/enchants.json',
    craftRecipes: './data/craft-recipes.json',
    gameData: './data/game-data.json',
    manifest: './data/data-manifest.json'
};

/* Market maths */
const HOURS_PER_WEEK = 168;
const MIN_WEEKLY_VOLUME = 20;          // books and crafts below this are skipped
const UNKNOWN_MAX_EXECUTABLE = 999;    // shown when order book depth gives no limit
const ORDER_FILL_SHARE = 0.10;         // share of hourly flow your order captures (books, crafts, essence)
const PORTFOLIO_FILL_SHARE = 0.05;     // same, for the portfolio optimizer

/* Portfolio optimizer */
const PORTFOLIO_DEFAULTS = { capital: '220m', slots: '12', time: '5h' };
const PORTFOLIO_MIN_SPREAD_PCT = 1.5;
const PORTFOLIO_MAX_SPREAD_PCT = 15.0;
const PORTFOLIO_BEAM_WIDTH = 20;

/* User-adjustable settings (defaults) */
const cfg = {
    inputMode: 'instabuy',
    outputMode: 'instasell',
    sortBy: 'percent',
    topN: 50,
    batchQty: 10,
    maxTotalTime: null // in hours (null = no filter)
};

// Specific Skyblock Enchantment Exceptions
const EXPLICIT_LIMITS = {
    'dedication': 3,
    'small_brain': 5,
    'transylvanian': 5,
    'the_one': 5,
    'habanero_tactics': 5,
    'big_brain': 5,
    'vicious': 5,
    'bobbin_time': 5,
    'tabasco': 3,
    'divine_gift': 3,
    'mana_steal': 3,
    'sugar_rush': 3,
    'champion': 1,
    'hecatomb': 1,
    'compact': 1,
    'cultivating': 1,
    'expertise': 1,
    'toxophilite': 1
};

const EXPLICIT_BASE_LEVELS = {
    'big_brain': 3,
    'vicious': 3,
    'bobbin_time': 3,
    'small_brain': 3,
    'habanero_tactics': 4,
    'transylvanian': 4,
    'the_one': 4,
    'tabasco': 2
};

// In-game Item Order Limits (from bazaar_flipper.py)
const ITEM_LIMITS = {
    "BOOSTER_COOKIE": 128,
    "RECOMBOBULATOR_3000": 128,
    "STOCK_OF_STONKS": 128,
    "HOT_POTATO_BOOK": 128,
    "FUMING_POTATO_BOOK": 128,
    "SUMMONING_EYE": 128,
    "SUPER_COMPACTOR_3000": 128,
    "DWARVEN_COMPACTOR": 128,
    "AUTO_RECOMBOBULATOR": 128,
    "JACOBS_TICKET": 256,
    "REFINED_TITANIUM": 128,
    "REFINED_MITHRIL": 128,
    "TITANIUM_DRILL_ENGINE": 128,
    "FUEL_TANK": 128,
    "GEMSTONE_CHAMBER": 128,
    "CONDENSED_FERMENTO": 128,
    "CRAFTERS_ARMOR": 128,
    "DEFAULT": 71680
};
