/* Status bar */

function setStatus(html) {
    document.getElementById('stext').innerHTML = html;
}

function statusText() {
    const timeLimitStr = cfg.maxTotalTime ? ` (within ${formatDuration(cfg.maxTotalTime)})` : '';
    if (currentModule === 'shards') {
        return `[BAZAAR LIVE] <b>${Object.keys(shardPrices).length}</b> shards active | <span class="g">${allShardResults.length.toLocaleString()}</span> profitable flips verified for <b>${cfg.batchQty} units</b>${timeLimitStr}`;
    } else if (currentModule === 'books') {
        return `[BAZAAR LIVE] <b>${Object.keys(bookPrices).length}</b> enchants active | <span class="g">${allBookResults.length.toLocaleString()}</span> profitable combines verified for <b>${cfg.batchQty} units</b>${timeLimitStr}`;
    } else if (currentModule === 'portfolio') {
        return `[PORTFOLIO LIVE] <b>${allPortfolioResults.length}</b> optimal slots active | Expected batch profit: <span class="g">+${formatCoins(portfolioSummaryData.batchProfit || 0)} coins</span>`;
    } else if (currentModule === 'crafts') {
        const profLabel = activeMemberData ? ` | Player: <span class="y"><b>${getActiveProfileCuteName()}</b></span> (${allCraftResults.length} unlocked)` : '';
        return `[CRAFTS LIVE] <b>${allCraftResults.length}</b> verified craft flips active for <b>${cfg.batchQty} units</b>${timeLimitStr}${profLabel}`;
    } else {
        return `[ESSENCE LIVE] <b>${allEssenceResults.length}</b> profitable essence conversions verified for <b>${cfg.batchQty} units</b>${timeLimitStr}`;
    }
}

function updateTs() {
    if (!lastUpdated) return;
    const ts = lastUpdated.toLocaleTimeString();
    document.getElementById('sts').textContent = ts;
    document.getElementById('sb-time').textContent = ts;
}
