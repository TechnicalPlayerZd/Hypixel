/* Module switching, rendering dispatch, category filters */

function switchModule(mod) {
    currentModule = mod;
    activeFilterCategory = 'all';
    document.getElementById('fi').value = '';

    MODULES.forEach(m => {
        const btn = document.getElementById(`nav-${m}`);
        if (btn) btn.className = 'nav-btn' + (mod === m ? ' active' : '');
    });

    // Toggle filter groups
    document.getElementById('filter-group-shards').style.display = (mod === 'shards' ? 'flex' : 'none');
    document.getElementById('filter-group-books').style.display = (mod === 'books' ? 'flex' : 'none');
    document.getElementById('filter-group-crafts').style.display = (mod === 'crafts' ? 'flex' : 'none');
    document.getElementById('filter-group-essence').style.display = (mod === 'essence' ? 'flex' : 'none');

    // Craft profile inputs
    const isCrafts = (mod === 'crafts');
    document.getElementById('ctrl-group-craft-user').style.display = isCrafts ? 'flex' : 'none';
    document.getElementById('ctrl-group-craft-prof').style.display = (isCrafts && playerProfiles.length > 0) ? 'flex' : 'none';

    // Toggle portfolio specific vs general controls
    const isPf = (mod === 'portfolio');
    document.getElementById('ctrl-group-presets').style.display = isPf ? 'none' : 'flex';
    document.getElementById('ctrl-group-qty').style.display = isPf ? 'none' : 'flex';
    document.getElementById('ctrl-group-maxtime').style.display = isPf ? 'none' : 'flex';
    document.getElementById('ctrl-group-inputs').style.display = isPf ? 'none' : 'flex';
    document.getElementById('ctrl-group-outputs').style.display = isPf ? 'none' : 'flex';
    document.getElementById('ctrl-group-sort').style.display = isPf ? 'none' : 'flex';

    document.getElementById('ctrl-group-portfolio-cap').style.display = isPf ? 'flex' : 'none';
    document.getElementById('ctrl-group-portfolio-slots').style.display = isPf ? 'flex' : 'none';
    document.getElementById('ctrl-group-portfolio-time').style.display = isPf ? 'flex' : 'none';
    document.getElementById('ctrl-group-portfolio-auto').style.display = isPf ? 'flex' : 'none';
    document.getElementById('ctrl-group-portfolio-bot').style.display = isPf ? 'flex' : 'none';
    document.getElementById('ctrl-group-portfolio-action').style.display = isPf ? 'flex' : 'none';
    document.getElementById('pf-summary-banner').style.display = isPf ? 'flex' : 'none';

    // Reset filter buttons
    document.querySelectorAll('.ctrl-group .btn').forEach(btn => {
        if (btn.textContent === 'All') btn.classList.add('active');
        else if (btn.closest('[id^="filter-group-"]')) btn.classList.remove('active');
    });

    const bannerIcon = document.getElementById('banner-icon');
    const bannerText = document.getElementById('banner-title-text');
    const fi = document.getElementById('fi');

    if (mod === 'shards') {
        bannerIcon.textContent = '⚡';
        bannerText.textContent = "LYN'S FLIPPER // SHARD OPTIMIZER";
        fi.placeholder = "Filter shard name (e.g. Starborn)...";
        updateShardStats();
    } else if (mod === 'books') {
        bannerIcon.textContent = '📖';
        bannerText.textContent = "LYN'S FLIPPER // ENCHANTED BOOK OPTIMIZER";
        fi.placeholder = "Filter book name (e.g. Ultimate Wise, Sharpness)...";
        updateBookStats();
    } else if (mod === 'portfolio') {
        bannerIcon.textContent = '💼';
        bannerText.textContent = "LYN'S FLIPPER // BAZAAR PORTFOLIO OPTIMIZER";
        fi.placeholder = "Filter portfolio item name...";
        updatePortfolioStats();
    } else if (mod === 'crafts') {
        bannerIcon.textContent = '🔨';
        bannerText.textContent = "LYN'S FLIPPER // CRAFT FLIP OPTIMIZER";
        fi.placeholder = "Filter craft name (e.g. Viscera, Hot Potato Book)...";
        updateCraftStats();
    } else if (mod === 'essence') {
        bannerIcon.textContent = '🔮';
        bannerText.textContent = "LYN'S FLIPPER // ESSENCE SHOP ARBITRAGE";
        fi.placeholder = "Filter essence conversion...";
        updateEssenceStats();
    }

    renderCurrentModule();
    setStatus(statusText());
}

/* ─── Rendering Dispatcher ────────────────────────────────── */
function renderCurrentModule() {
    if (currentModule === 'shards') renderShardResults();
    else if (currentModule === 'books') renderBookResults();
    else if (currentModule === 'portfolio') renderPortfolioResults();
    else if (currentModule === 'crafts') renderCraftResults();
    else if (currentModule === 'essence') renderEssenceResults();
}

function setFilterCategory(cat, btn) {
    activeFilterCategory = cat;
    const containerMap = {
        'shards': 'filter-group-shards',
        'books': 'filter-group-books',
        'crafts': 'filter-group-crafts',
        'essence': 'filter-group-essence'
    };
    const contId = containerMap[currentModule];
    if (contId) {
        const container = document.getElementById(contId);
        if (container) container.querySelectorAll('.btn').forEach(p => p.classList.remove('active'));
    }
    btn.classList.add('active');
    renderCurrentModule();
}
