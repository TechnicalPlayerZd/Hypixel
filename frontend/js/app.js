
/* frontend/js/app.js */

/* ─── Application State ────────────────────────────────────── */

// Active module
let currentModule = 'shards'; // 'shards' | 'books' | 'portfolio' | 'crafts' | 'essence'

// Static game data
let fusionData = null;
let enchantsData = null;
let craftRecipesData = null;
let essenceRecipes = {};
let itemNames = {};
let slayerXp = {};
let dataManifest = null;

// Market data
let productsData = {};
let shardPrices = {};
let bookPrices = {};

// Calculation results
let allShardResults = [];
let allBookResults = [];
let allPortfolioResults = [];
let allCraftResults = [];
let allEssenceResults = [];
let portfolioSummaryData = {};

// Application state
let lastUpdated = null;
let activeFilterCategory = 'all';
let autoTimeEnabled = true;
let goldilocksFilter = false;

// Player profile and recipe unlock state
let playerUuid = null;
let playerProfiles = [];
let activeProfileId = null;
let activeMemberData = null;
let unlockedOnlyFilter = true;

// Constants
let BAZAAR_TAX = 0.01125;
const DATA_STALE_HOURS = 48;

// Specific SkyBlock enchantment exceptions
const EXPLICIT_LIMITS = {
    dedication: 3,
    small_brain: 5,
    transylvanian: 5,
    the_one: 5,
    habanero_tactics: 5,
    big_brain: 5,
    vicious: 5,
    bobbin_time: 5,
    tabasco: 3,
    divine_gift: 3,
    mana_steal: 3,
    sugar_rush: 3,
    champion: 1,
    hecatomb: 1,
    compact: 1,
    cultivating: 1,
    expertise: 1,
    toxophilite: 1
};

const EXPLICIT_BASE_LEVELS = {
    big_brain: 3,
    vicious: 3,
    bobbin_time: 3,
    small_brain: 3,
    habanero_tactics: 4,
    transylvanian: 4,
    the_one: 4,
    tabasco: 2
};

// Shared calculator configuration
const cfg = {
    inputMode: 'instabuy',
    outputMode: 'instasell',
    sortBy: 'percent',
    topN: 50,
    batchQty: 10,
    maxTotalTime: null // in hours (null = no filter)
};


/* ─── Initialization ───────────────────────────────────────── */

async function init() {
    // Restore stored username if any
    const storedUser = localStorage.getItem('craft_username') || '';
    const userInput = document.getElementById('craft-username');

    if (userInput && storedUser) {
        userInput.value = storedUser;
    }

    // Restore Bazaar tax
    const storedTax = localStorage.getItem('bazaar_tax_pct');

    if (storedTax !== null) {
        document.getElementById('tax-pct').value = storedTax;
        BAZAAR_TAX = parseFloat(storedTax) / 100;
    }

    setStatus(
        'Loading fusion-data.json, enchants.json, and craft-recipes.json...'
    );

    try {
        const [fResp, eResp, cResp, gResp, mResp] = await Promise.all([
            fetch('./data/fusion-data.json'),
            fetch('./data/enchants.json'),
            fetch('./data/craft-recipes.json'),
            fetch('./data/game-data.json'),
            fetch('./data/data-manifest.json')
        ]);

        if (!fResp.ok) {
            throw new Error('Could not load fusion-data.json');
        }

        fusionData = await fResp.json();

        if (eResp.ok) {
            enchantsData = await eResp.json();
        }

        if (cResp.ok) {
            craftRecipesData = await cResp.json();
        }

        if (gResp.ok) {
            const gameData = await gResp.json();

            essenceRecipes = gameData.essenceRecipes;
            itemNames = gameData.itemNames;
            slayerXp = gameData.slayerXp;
        }

        if (mResp.ok) {
            dataManifest = await mResp.json();
        }

        updateShardStats();
        updateDataStatus();

        applyPreset('insta');
        setBatchQty(10);

        if (storedUser && getApiKey()) {
            loadPlayerProfiles(false);
        }

        setStatus(
            'Loaded static databases · Fetching live Bazaar order books...'
        );

        await refreshPrices();

    } catch (e) {
        setStatus(
            `<span class="r">ERROR: Could not load data files (${esc(e.message)})</span>`
        );

        document.getElementById('area').innerHTML = `
            <div style="padding:30px;color:var(--red);border:1px solid var(--border)">
                [!] FAILED TO LOAD DATA: Ensure this folder is served via http.server (e.g. python -m http.server 8000)
            </div>
        `;
    }
}


/* ─── Market Data ───────────────────────────────────────────── */

async function refreshPrices() {
    setStatus('Fetching Bazaar data from backend...');

    try {
        const response = await fetch('/api/market/bazaar');

        if (!response.ok) {
            throw new Error(`Backend returned HTTP ${response.status}`);
        }

        const data = await response.json();

        productsData = data.products || {};
        shardPrices = data.shardPrices || {};
        bookPrices = data.bookPrices || {};
        lastUpdated = new Date(data.fetchedAt);

        await computeShardFlips();
        await computeBookFlips();
        await computeEssenceFlips();
        await computePortfolioFlips();
        await computeCraftFlips();

        renderCurrentModule();
        setStatus(statusText());

        updateTs();
        updateDataStatus();
        triggerStarPopupIfNeeded();

    } catch (error) {
        setStatus(
            `<span class="r">ERROR: ${esc(error.message)}</span>`
        );

        console.error(error);
    }
}


/* ─── Recalculation ────────────────────────────────────────── */

async function recompute() {
    if (!Object.keys(productsData).length) {
        return;
    }

    await computeShardFlips();
    await computeBookFlips();
    await computeEssenceFlips();
    await computePortfolioFlips();
    await computeCraftFlips();

    renderCurrentModule();
    setStatus(statusText());
}


/* ─── Start Application ─────────────────────────────────────── */

init();
