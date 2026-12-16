/* Startup and data refresh. Load this last. */

async function init() {
    // Restore stored username if any
    const storedUser = localStorage.getItem(STORAGE_KEYS.craftUsername) || '';
    const userInput = document.getElementById('craft-username');
    if (userInput && storedUser) userInput.value = storedUser;

    const storedTax = localStorage.getItem(STORAGE_KEYS.bazaarTaxPct);
    if (storedTax !== null) {
        document.getElementById('tax-pct').value = storedTax;
        BAZAAR_TAX = parseFloat(storedTax) / 100;
    }

    setStatus('Loading fusion-data.json, enchants.json, and craft-recipes.json...');
    try {
        const [fResp, eResp, cResp, gResp, mResp] = await Promise.all([
            fetch(DATA_FILES.fusion),
            fetch(DATA_FILES.enchants),
            fetch(DATA_FILES.craftRecipes),
            fetch(DATA_FILES.gameData),
            fetch(DATA_FILES.manifest)
        ]);

        if (!fResp.ok) throw new Error('Could not load fusion-data.json');
        fusionData = await fResp.json();

        if (eResp.ok) enchantsData = await eResp.json();
        if (cResp.ok) craftRecipesData = await cResp.json();
        if (gResp.ok) {
            const gameData = await gResp.json();
            essenceRecipes = gameData.essenceRecipes;
            itemNames = gameData.itemNames;
            slayerXp = gameData.slayerXp;
        }
        if (mResp.ok) dataManifest = await mResp.json();

        updateShardStats();
        updateDataStatus();
        applyPreset('insta');
        setBatchQty(10);

        if (storedUser && getApiKey()) {
            loadPlayerProfiles(false);
        }

        setStatus(`Loaded static databases · Fetching live Bazaar order books...`);
        await refreshPrices();
    } catch (e) {
        setStatus(`<span class="r">ERROR: Could not load data files (${esc(e.message)})</span>`);
        document.getElementById('area').innerHTML = `<div style="padding:30px;color:var(--red);border:1px solid var(--border)">
            [!] FAILED TO LOAD DATA: Ensure this folder is served via http.server (e.g. python -m http.server 8000)
        </div>`;
    }
}

async function refreshPrices() {
    setStatus('Fetching Bazaar data from backend...');

    try {
        const response = await fetch(API_URLS.bazaar);

        if (!response.ok) {
            throw new Error(`Backend returned HTTP ${response.status}`);
        }

        const data = await response.json();

        productsData = data.products || {};
        shardPrices = data.shardPrices || {};
        bookPrices = data.bookPrices || {};
        lastUpdated = new Date(data.fetchedAt);

        await computeShardFlips();

        computeBookFlips();
        computePortfolioFlips();
        computeCraftFlips();
        computeEssenceFlips();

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

async function recompute() {
    if (!Object.keys(productsData).length) return;

    await computeShardFlips();

    computeBookFlips();
    computePortfolioFlips();
    computeCraftFlips();
    computeEssenceFlips();

    renderCurrentModule();
    setStatus(statusText());
}

init();
