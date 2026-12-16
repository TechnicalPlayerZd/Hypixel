/* Craft flipper */

function updateCraftStats() {
    const nc = craftRecipesData ? Object.keys(craftRecipesData).length : 1852;
    const profStr = activeMemberData ? `Profile: <b>${getActiveProfileCuteName()}</b>` : `Database: <b>${nc} Recipes</b>`;
    document.getElementById('stat-meta1').innerHTML = profStr;
    document.getElementById('stat-meta2').innerHTML = activeMemberData ? `Unlocks: <b>Filter Active</b>` : `Type: <b>Synced Recipes</b>`;
}

/* ─── Craft Flipper (craft-recipes.json, see scripts/sync-data.mjs) ── */
function computeCraftFlips() {
    if (!Object.keys(productsData).length || !craftRecipesData) return;
    const userTargetQty = Math.max(1, parseInt(cfg.batchQty, 10) || 1);
    const isInstaBuy = (cfg.inputMode === 'instabuy');
    const isInstaSell = (cfg.outputMode === 'instasell');
    const out = [];

    for (const [itemId, rec] of Object.entries(craftRecipesData)) {
        const prod = productsData[itemId];
        if (!prod) continue;

        // Player profile recipe unlock filter check
        if (!isRecipeUnlocked(rec)) continue;

        const mats = rec.materials;
        if (!mats || !Object.keys(mats).length) continue;

        // Verify all materials exist in Bazaar
        const allMatsInBz = Object.keys(mats).every(m => productsData[m]);
        if (!allMatsInBz) continue;

        const pOut = parseOrderBook(prod);
        if (pOut.volume < MIN_WEEKLY_VOLUME) continue;

        const outputPerCraft = rec.count || 1;
        const totalCraftsNeeded = Math.ceil(userTargetQty / outputPerCraft);
        const actualProducedUnits = totalCraftsNeeded * outputPerCraft;

        let totalMatCost = 0.0;
        let maxExecutable = Infinity;
        const matBreakdown = {};

        for (const [matId, perCraftQty] of Object.entries(mats)) {
            const matProd = productsData[matId];
            const pMat = parseOrderBook(matProd);
            const totalNeeded = perCraftQty * totalCraftsNeeded;

            let unitPrice = pMat.sell_offer_p;
            let filled = totalNeeded;

            if (isInstaBuy) {
                const buyRes = calculateWeightedInstaBuy(pMat.buy_summary, totalNeeded);
                if (buyRes.filledQty > 0) unitPrice = buyRes.avgPrice;
                const supported = Math.floor(pMat.total_buy_avail / perCraftQty);
                if (supported < maxExecutable) maxExecutable = supported;
            } else {
                unitPrice = pMat.buy_order_p;
            }

            const cost = unitPrice * totalNeeded;
            totalMatCost += cost;
            matBreakdown[matId] = {
                item_id: matId,
                name: cleanItemName(matId),
                qty: totalNeeded,
                per_craft_qty: perCraftQty,
                unit_price: unitPrice,
                total_cost: cost
            };
        }

        let salePrice = pOut.sell_offer_p;
        if (isInstaSell) {
            const sellRes = calculateWeightedInstaSell(pOut.sell_summary, actualProducedUnits);
            if (sellRes.filledQty > 0) salePrice = sellRes.avgPrice;
            if (pOut.total_sell_avail < maxExecutable) maxExecutable = pOut.total_sell_avail;
        } else {
            salePrice = pOut.sell_offer_p;
        }

        if (maxExecutable === Infinity) maxExecutable = UNKNOWN_MAX_EXECUTABLE;

        const totalGrossRev = salePrice * actualProducedUnits;
        const totalTax = totalGrossRev * BAZAAR_TAX;
        const totalNetRev = totalGrossRev - totalTax;
        const totalProfit = totalNetRev - totalMatCost;

        if (totalProfit > 0) {
            const unitCost = totalMatCost / actualProducedUnits;
            const unitProfit = totalProfit / actualProducedUnits;
            const roiPct = totalMatCost > 0 ? (totalProfit / totalMatCost * 100) : 0;
            const tier = (rec.tier || 'COMMON').toLowerCase();

            const durations = calculateGenericDurations(matBreakdown, prod, actualProducedUnits);

            // Max Total Time Filter
            if (cfg.maxTotalTime !== null && durations.totalHours > cfg.maxTotalTime) {
                continue;
            }

            out.push({
                itemId,
                name: rec.name || cleanItemName(itemId),
                tier,
                outputPerCraft,
                totalCraftsNeeded,
                materials: matBreakdown,
                totalBatchCost: totalMatCost,
                totalGrossRev,
                totalTax,
                totalProfit,
                unitCost,
                salePrice,
                unitProfit,
                pct: roiPct,
                actualProducedUnits,
                maxExecutable,
                isOrderBookFullyAvailable: (maxExecutable >= actualProducedUnits),
                volume: pOut.volume,
                durations,
                requirement: rec.requirement
            });
        }
    }

    if (cfg.sortBy === 'percent') {
        out.sort((a, b) => b.pct - a.pct);
    } else if (cfg.sortBy === 'time') {
        out.sort((a, b) => a.durations.totalHours - b.durations.totalHours);
    } else {
        out.sort((a, b) => b.totalProfit - a.totalProfit);
    }

    allCraftResults = out;
    document.getElementById('sb-badge-crafts').textContent = allCraftResults.length;
}

/* ─── Craft Flipper Rendering ─────────────────────────────── */
function renderCraftResults() {
    const filter = (document.getElementById('fi')?.value || '').toLowerCase().trim();
    const area = document.getElementById('area');

    if (!allCraftResults.length) {
        const unlockNotice = activeMemberData && unlockedOnlyFilter ? ' (check player unlocks or toggle Unlocked: OFF)' : '';
        area.innerHTML = `<div style="padding:40px;text-align:center;color:var(--text-dim)">[!] No profitable crafts found matching filters / unlocks${unlockNotice}.</div>`;
        return;
    }

    let list = allCraftResults;
    if (activeFilterCategory !== 'all') list = list.filter(r => r.tier.toLowerCase() === activeFilterCategory);
    if (filter) list = list.filter(r => r.name.toLowerCase().includes(filter) || r.itemId.toLowerCase().includes(filter));

    const shown = list.slice(0, cfg.topN);
    if (!shown.length) {
        area.innerHTML = `<div style="padding:40px;text-align:center;color:var(--text-dim)">[!] No craft results matching "${esc(filter)}"</div>`;
        return;
    }

    const grid = document.createElement('div');
    grid.className = 'grid';
    shown.forEach((r, i) => grid.appendChild(makeCraftCard(r, i + 1)));
    area.innerHTML = '';
    area.appendChild(grid);
}

function makeCraftCard(r, rank) {
    const el = document.createElement('div');
    el.className = 'card';
    const tier = r.tier || 'common';
    const matListStr = Object.values(r.materials)
        .map(m => `<b>${m.qty.toLocaleString()}x</b> ${esc(m.name)} (@ ${fmt(m.unit_price)})`)
        .join(' &nbsp;|&nbsp; ');

    let obBadgeHtml = '';
    if (cfg.inputMode === 'instabuy' && cfg.outputMode === 'instasell') {
        obBadgeHtml = r.isOrderBookFullyAvailable 
            ? `<div class="ob-badge ok"><span>[OK] ORDER BOOK: <b>${r.actualProducedUnits}/${r.actualProducedUnits} READY</b></span><span style="opacity:0.75">MAX: ${r.maxExecutable}</span></div>`
            : `<div class="ob-badge warn"><span>[!] PARTIAL DEPTH: <b>${r.maxExecutable}/${r.actualProducedUnits} READY</b></span></div>`;
    }

    let reqBadgeStr = '';
    if (r.requirement) {
        if (r.requirement.type === 'collection') {
            reqBadgeStr = ` | 📜 Req: ${esc(r.requirement.collection_name)} ${r.requirement.tier}`;
        } else if (r.requirement.type === 'slayer') {
            reqBadgeStr = ` | ⚔️ Req: ${esc(r.requirement.name)}`;
        } else {
            reqBadgeStr = ` | 📜 Req: ${esc(r.requirement.name)}`;
        }
    }

    el.innerHTML = `
        <div class="card-header">
            <span class="rank-num">#${rank}</span>
            <span class="mod-icon">🔨</span>
            <span class="rar-tag ${tier}">${tier.toUpperCase()}</span>
            <span class="shard-name ${tier}">${esc(r.name)}</span>
            <span class="vol-stat">vol: ${fmt(r.volume)}/wk</span>
        </div>

        ${obBadgeHtml}

        <div class="metrics-block">
            <div class="mb-top">
                <span style="color:var(--text-dim);font-weight:700">BATCH [ ${r.actualProducedUnits}x UNITS (${r.totalCraftsNeeded} crafts) ]</span>
                <span class="mb-roi">+${r.pct.toFixed(1)}% ROI</span>
            </div>
            <div class="mb-top">
                <span style="color:var(--text-dim)">Cost: ${fmt(r.totalBatchCost)} → Rev: ${fmt(r.totalGrossRev)}</span>
                <span class="mb-profit">+${fmt(r.totalProfit)}</span>
            </div>
        </div>

        <div class="timers-block">
            <span>IN: <b>${r.durations.buyStr}</b></span> | <span>OUT: <b>${r.durations.sellStr}</b></span> | <span>TOTAL: <b class="hl">${r.durations.totalStr}</b></span>
        </div>

        <div class="mats-list">
            <span style="color:var(--text-dim);font-weight:700;display:block;margin-bottom:2px">[RECIPE INGREDIENTS]:</span>
            ${matListStr}
        </div>

        <div class="unit-bar">
            <span>PER UNIT: Cost <b>${fmt(r.unitCost)}</b> → Sell <b>${fmt(r.salePrice)}</b><span class="req-tag">${reqBadgeStr}</span></span>
            <span>PROFIT: <b class="p">+${fmt(r.unitProfit)}</b></span>
        </div>
    `;
    return el;
}
