/* Essence shop flipper */

function updateEssenceStats() {
    const shops = new Set(Object.values(essenceRecipes).map(r => r.shop));
    document.getElementById('stat-meta1').innerHTML = `Shops: <b>${shops.size}</b>`;
    document.getElementById('stat-meta2').innerHTML = `Type: <b>Essence Arbitrage</b>`;
}

/* ─── Essence Flipper (essence_flipper.py) ─────────────────── */
function computeEssenceFlips() {
    if (!Object.keys(productsData).length) return;
    const userTargetQty = Math.max(1, parseInt(cfg.batchQty, 10) || 1);
    const isInstaBuy = (cfg.inputMode === 'instabuy');
    const isInstaSell = (cfg.outputMode === 'instasell');
    const out = [];
    const categories = new Set();

    for (const [itemId, meta] of Object.entries(essenceRecipes)) {
        const prod = productsData[itemId];
        if (!prod) continue;

        const mats = meta.materials;
        // A material with no Bazaar price would count as free and fake the profit
        if (!Object.keys(mats).every(m => productsData[m])) continue;
        categories.add(meta.category);

        const pOut = parseOrderBook(prod);
        const outputPerPurchase = meta.count || 1;
        const totalPurchases = Math.ceil(userTargetQty / outputPerPurchase);
        const actualProducedUnits = totalPurchases * outputPerPurchase;

        let totalMatCost = 0.0;
        let maxExecutable = Infinity;
        const matBreakdown = {};

        for (const [matId, qtyPerCraft] of Object.entries(mats)) {
            const matProd = productsData[matId];
            const pMat = parseOrderBook(matProd);
            const totalNeeded = qtyPerCraft * totalPurchases;

            let unitPrice = pMat.sell_offer_p;
            if (isInstaBuy) {
                const buyRes = calculateWeightedInstaBuy(pMat.buy_summary, totalNeeded);
                if (buyRes.filledQty > 0) unitPrice = buyRes.avgPrice;
                const supported = Math.floor(pMat.total_buy_avail / qtyPerCraft);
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
                per_craft_qty: qtyPerCraft,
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

            const durations = calculateGenericDurations(matBreakdown, prod, actualProducedUnits);

            // Max Total Time Filter
            if (cfg.maxTotalTime !== null && durations.totalHours > cfg.maxTotalTime) {
                continue;
            }

            out.push({
                itemId,
                name: meta.name,
                category: meta.category,
                shop: meta.shop,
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
                durations
            });
        }
    }

    renderEssenceFilters(categories);

    if (cfg.sortBy === 'percent') {
        out.sort((a, b) => b.pct - a.pct);
    } else if (cfg.sortBy === 'time') {
        out.sort((a, b) => a.durations.totalHours - b.durations.totalHours);
    } else {
        out.sort((a, b) => b.totalProfit - a.totalProfit);
    }

    allEssenceResults = out;
    document.getElementById('sb-badge-essence').textContent = allEssenceResults.length;
}

// One button per essence type that currently has something sellable on the Bazaar
function renderEssenceFilters(categories) {
    const group = document.getElementById('essence-filter-btns');
    group.innerHTML = '';
    for (const category of ['all', ...[...categories].sort()]) {
        const btn = document.createElement('button');
        btn.className = 'btn' + (activeFilterCategory === category ? ' active' : '');
        btn.textContent = category === 'all' ? 'All' : category.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
        btn.onclick = () => setFilterCategory(category, btn);
        group.appendChild(btn);
    }
}

/* ─── Essence Flipper Rendering ───────────────────────────── */
function renderEssenceResults() {
    const filter = (document.getElementById('fi')?.value || '').toLowerCase().trim();
    const area = document.getElementById('area');

    if (!allEssenceResults.length) {
        area.innerHTML = `<div style="padding:40px;text-align:center;color:var(--text-dim)">[!] No profitable essence conversions found matching filters / time limits.</div>`;
        return;
    }

    let list = allEssenceResults;
    if (activeFilterCategory !== 'all') list = list.filter(r => r.category === activeFilterCategory);
    if (filter) list = list.filter(r => r.name.toLowerCase().includes(filter) || r.shop.toLowerCase().includes(filter));

    const grid = document.createElement('div');
    grid.className = 'grid';
    list.forEach((r, i) => grid.appendChild(makeEssenceCard(r, i + 1)));
    area.innerHTML = '';
    area.appendChild(grid);
}

function makeEssenceCard(r, rank) {
    const el = document.createElement('div');
    el.className = 'card';
    const cat = r.category;
    const matListStr = Object.values(r.materials)
        .map(m => `<b>${m.qty.toLocaleString()}x</b> ${esc(m.name)} (@ ${fmt(m.unit_price)})`)
        .join(' &nbsp;|&nbsp; ');

    el.innerHTML = `
        <div class="card-header">
            <span class="rank-num">#${rank}</span>
            <span class="mod-icon">🔮</span>
            <span class="rar-tag ${cat}">${cat.replace(/_/g, ' ').toUpperCase()} ESSENCE</span>
            <span class="shard-name ${cat}">${esc(r.name)}</span>
            <span class="vol-stat">vol: ${fmt(r.volume)}/wk</span>
        </div>
        <div class="metrics-block">
            <div class="mb-top">
                <span style="color:var(--text-dim);font-weight:700">SHOP: ${esc(r.shop)}</span>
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
        <div class="mats-list"><span style="color:var(--text-dim);font-weight:700;display:block;margin-bottom:2px">[REQUIRED ESSENCE & MATERIALS]:</span>${matListStr}</div>
        <div class="unit-bar"><span>PER UNIT: Cost <b>${fmt(r.unitCost)}</b> → Sell <b>${fmt(r.salePrice)}</b></span><span>PROFIT: <b class="p">+${fmt(r.unitProfit)}</b></span></div>
    `;
    return el;
}
