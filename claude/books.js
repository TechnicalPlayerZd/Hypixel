/* Enchanted book flipper */

function updateBookStats() {
    const nb = Object.keys(bookPrices).length;
    document.getElementById('stat-meta1').innerHTML = `Enchants: <b>${nb || '155'}</b>`;
    document.getElementById('stat-meta2').innerHTML = `Type: <b>Anvil Combiner</b>`;
}

/* ─── Enchanted Book Flipper Algorithms ───────────────────── */
function getBookCombinableLimit(enchantName, bzLevels) {
    const rawKey = enchantName.replace(/^ultimate_/, '');
    if (EXPLICIT_LIMITS[enchantName] !== undefined) return EXPLICIT_LIMITS[enchantName];
    if (EXPLICIT_LIMITS[rawKey] !== undefined) return EXPLICIT_LIMITS[rawKey];

    if (!enchantsData) return Math.max(...Object.keys(bzLevels).map(Number));
    const max_xp = enchantsData.max_xp_table_levels || {};
    const xp_cost = enchantsData.enchants_xp_cost || {};

    if (max_xp[enchantName] !== undefined) return max_xp[enchantName];
    if (max_xp[rawKey] !== undefined) return max_xp[rawKey];
    if (enchantName === 'prosecute' && max_xp['PROSECUTE'] !== undefined) return max_xp['PROSECUTE'];

    if (xp_cost[enchantName] && Array.isArray(xp_cost[enchantName])) {
        return xp_cost[enchantName].length;
    }
    if (xp_cost[rawKey] && Array.isArray(xp_cost[rawKey])) {
        return xp_cost[rawKey].length;
    }
    if (enchantName === 'prosecute' && xp_cost['PROSECUTE'] && Array.isArray(xp_cost['PROSECUTE'])) {
        return xp_cost['PROSECUTE'].length;
    }

    if (enchantName.startsWith('turbo_')) return 5;

    return Math.max(...Object.keys(bzLevels).map(Number));
}

function getBookBaseLevel(enchantName, bzLevels) {
    const rawKey = enchantName.replace(/^ultimate_/, '');
    if (EXPLICIT_BASE_LEVELS[enchantName] !== undefined) return EXPLICIT_BASE_LEVELS[enchantName];
    if (EXPLICIT_BASE_LEVELS[rawKey] !== undefined) return EXPLICIT_BASE_LEVELS[rawKey];
    return Math.min(...Object.keys(bzLevels).map(Number));
}

function getEnchantCategory(enchantKey) {
    if (enchantKey.startsWith('ultimate_')) return 'ultimate';
    if (enchantKey.startsWith('turbo_')) return 'turbo';
    return 'regular';
}

function computeBookFlips() {
    if (!Object.keys(bookPrices).length) return;
    const isInstaBuy = (cfg.inputMode === 'instabuy');
    const isInstaSell = (cfg.outputMode === 'instasell');
    const userTargetQty = Math.max(1, parseInt(cfg.batchQty, 10) || 1);
    const out = [];

    for (const [enchantKey, levels] of Object.entries(bookPrices)) {
        const lim = getBookCombinableLimit(enchantKey, levels);
        const baseLvl = getBookBaseLevel(enchantKey, levels);
        const sortedLvls = Object.keys(levels).map(Number).sort((a, b) => a - b);
        const category = getEnchantCategory(enchantKey);
        const displayName = formatEnchantName(enchantKey);

        if (lim <= 1) continue;

        const optCost = {};
        const optTree = {};

        for (const lvl of sortedLvls) {
            const pdata = levels[lvl];
            const directBuyCost = isInstaBuy ? pdata.sell_offer_p : pdata.buy_order_p;

            let bestCost = directBuyCost > 0 ? directBuyCost : Infinity;
            let bestTree = {
                type: isInstaBuy ? 'insta' : 'buy_order',
                enchant: enchantKey,
                name: displayName,
                level: lvl,
                unit_cost: directBuyCost,
                pid: pdata.pid,
                children: []
            };

            if (lvl > baseLvl && lvl <= lim && optCost[lvl - 1] !== undefined) {
                const combineCost = 2 * optCost[lvl - 1];
                if (combineCost < bestCost) {
                    bestCost = combineCost;
                    bestTree = {
                        type: 'combine',
                        enchant: enchantKey,
                        name: displayName,
                        level: lvl,
                        unit_cost: combineCost,
                        pid: pdata.pid,
                        children: [optTree[lvl - 1], optTree[lvl - 1]]
                    };
                }
            }

            if (bestCost < Infinity) {
                optCost[lvl] = bestCost;
                optTree[lvl] = bestTree;

                if (pdata.volume >= MIN_WEEKLY_VOLUME) {
                    const rawSalePrice = isInstaSell ? pdata.buy_order_p : pdata.sell_offer_p;
                    if (rawSalePrice > 0) {
                        const baseBooks = {};
                        const accCombines = { total: 0, steps: {} };

                        calculateBookBatchTree(bestTree, userTargetQty, baseBooks, accCombines);

                        if (accCombines.total > 0) {
                            let totalBatchCost = 0.0;
                            let maxExecutable = Infinity;

                            for (const [matLvl, matInfo] of Object.entries(baseBooks)) {
                                const pMat = levels[matLvl];
                                if (!pMat) continue;
                                const neededQty = matInfo.total_qty;
                                let unitPrice = pMat.sell_offer_p;
                                let filled = neededQty;

                                if (isInstaBuy) {
                                    const buyRes = calculateWeightedInstaBuy(pMat.buy_summary, neededQty);
                                    if (buyRes.filledQty > 0) {
                                        unitPrice = buyRes.avgPrice;
                                        filled = buyRes.filledQty;
                                    }
                                    const ratio = Math.max(1, neededQty / userTargetQty);
                                    const supported = Math.floor(pMat.total_buy_avail / ratio);
                                    if (supported < maxExecutable) maxExecutable = supported;
                                } else {
                                    unitPrice = pMat.buy_order_p;
                                }

                                const costTotal = unitPrice * neededQty;
                                totalBatchCost += costTotal;
                                matInfo.avg_unit_price = unitPrice;
                                matInfo.total_cost = costTotal;
                                matInfo.filled_qty = filled;
                                matInfo.total_avail = pMat.total_buy_avail;
                            }

                            let avgSalePrice = pdata.sell_offer_p;
                            if (isInstaSell) {
                                const sellRes = calculateWeightedInstaSell(pdata.sell_summary, userTargetQty);
                                if (sellRes.filledQty > 0) avgSalePrice = sellRes.avgPrice;
                                if (pdata.total_sell_avail < maxExecutable) maxExecutable = pdata.total_sell_avail;
                            } else {
                                avgSalePrice = pdata.sell_offer_p;
                            }

                            if (maxExecutable === Infinity) maxExecutable = UNKNOWN_MAX_EXECUTABLE;

                            const totalGrossRev = avgSalePrice * userTargetQty;
                            const totalTax = totalGrossRev * BAZAAR_TAX;
                            const totalNetRev = totalGrossRev - totalTax;
                            const totalProfit = totalNetRev - totalBatchCost;

                            if (totalProfit > 0) {
                                const unitCost = totalBatchCost / userTargetQty;
                                const unitProfit = totalProfit / userTargetQty;
                                const roiPct = totalBatchCost > 0 ? (totalProfit / totalBatchCost * 100) : 0;

                                const durations = calculateBookDurations(baseBooks, pdata, userTargetQty);

                                // Max Total Time Filter
                                if (cfg.maxTotalTime !== null && durations.totalHours > cfg.maxTotalTime) {
                                    continue;
                                }

                                const combineStepsList = Object.values(accCombines.steps);
                                const combineBreakdownStr = combineStepsList.length > 1
                                    ? combineStepsList.map(st => `${st.count}x L${st.level}`).join(' + ')
                                    : '';

                                out.push({
                                    enchantKey,
                                    name: displayName,
                                    level: lvl,
                                    category,
                                    baseLevel: baseLvl,
                                    combinableLimit: lim,
                                    volume: pdata.volume,
                                    totalBatchCost,
                                    totalGrossRev,
                                    totalTax,
                                    totalProfit,
                                    unitCost,
                                    avgSalePrice,
                                    unitProfit,
                                    pct: roiPct,
                                    totalCombines: accCombines.total,
                                    combineBreakdownStr,
                                    actualProducedUnits: userTargetQty,
                                    maxExecutable,
                                    isOrderBookFullyAvailable: (maxExecutable >= userTargetQty),
                                    tree: bestTree,
                                    baseMats: baseBooks,
                                    durations
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    if (cfg.sortBy === 'percent') {
        out.sort((a, b) => b.pct - a.pct);
    } else if (cfg.sortBy === 'time') {
        out.sort((a, b) => a.durations.totalHours - b.durations.totalHours);
    } else if (cfg.sortBy === 'fusions') {
        out.sort((a, b) => a.totalCombines - b.totalCombines);
    } else {
        out.sort((a, b) => b.totalProfit - a.totalProfit);
    }

    allBookResults = out;
    document.getElementById('sb-badge-books').textContent = allBookResults.length;
}

function calculateBookBatchTree(node, neededUnits, baseBooks, accCombines) {
    if (node.type !== 'combine') {
        if (!baseBooks[node.level]) {
            baseBooks[node.level] = {
                level: node.level,
                name: `${node.name} ${node.level}`,
                total_qty: 0,
                unit_price: node.unit_cost
            };
        }
        baseBooks[node.level].total_qty += neededUnits;
        return;
    }

    accCombines.total += neededUnits;
    if (!accCombines.steps[node.level]) {
        accCombines.steps[node.level] = { level: node.level, count: 0 };
    }
    accCombines.steps[node.level].count += neededUnits;

    const child1 = node.children[0];
    const child2 = node.children[1];
    calculateBookBatchTree(child1, neededUnits, baseBooks, accCombines);
    calculateBookBatchTree(child2, neededUnits, baseBooks, accCombines);
}

function calculateBookDurations(baseBooks, outProd, outQty) {
    const isInsta = (cfg.inputMode === 'instabuy');
    const isInstaSell = (cfg.outputMode === 'instasell');

    if (isInsta && isInstaSell) {
        return { buyHours: 0, sellHours: 0, totalHours: 0, buyStr: 'Instant', sellStr: 'Instant', totalStr: '< 5s' };
    }

    let maxBuyHours = 0;
    if (!isInsta) {
        for (const [lvl, mat] of Object.entries(baseBooks)) {
            const queueDelay = (outProd.buy_queue_depth || 0) / Math.max(1.0, outProd.hourly_instasell);
            const fillHours = (mat.total_qty / Math.max(0.5, outProd.hourly_instasell * ORDER_FILL_SHARE)) + queueDelay;
            if (fillHours > maxBuyHours) maxBuyHours = fillHours;
        }
    }

    let sellHours = 0;
    if (!isInstaSell) {
        const queueDelay = (outProd.sell_queue_depth || 0) / Math.max(1.0, outProd.hourly_instabuy);
        sellHours = (outQty / Math.max(0.5, outProd.hourly_instabuy * ORDER_FILL_SHARE)) + queueDelay;
    }

    const totalHours = maxBuyHours + sellHours;
    return {
        buyHours: maxBuyHours,
        sellHours: sellHours,
        totalHours: totalHours,
        buyStr: formatDuration(maxBuyHours),
        sellStr: formatDuration(sellHours),
        totalStr: formatDuration(totalHours)
    };
}

function renderBookResults() {
    const filter = (document.getElementById('fi')?.value || '').toLowerCase().trim();
    const area = document.getElementById('area');

    if (!allBookResults.length && Object.keys(bookPrices).length) {
        area.innerHTML = `<div style="padding:40px;text-align:center;color:var(--text-dim)">[!] No profitable book combine flips found matching filters / time limits.</div>`;
        return;
    }
    if (!allBookResults.length) return;

    let list = allBookResults;
    if (activeFilterCategory !== 'all') list = list.filter(r => r.category === activeFilterCategory);
    if (filter) list = list.filter(r => r.name.toLowerCase().includes(filter) || r.enchantKey.toLowerCase().includes(filter));

    const shown = list.slice(0, cfg.topN);
    if (!shown.length) { area.innerHTML = `<div style="padding:40px;text-align:center;color:var(--text-dim)">[!] No book results matching "${esc(filter)}"</div>`; return; }

    const grid = document.createElement('div');
    grid.className = 'grid';
    shown.forEach((r, i) => grid.appendChild(makeBookCard(r, i + 1)));
    area.innerHTML = '';
    area.appendChild(grid);
}

function makeBookCard(r, rank) {
    const el = document.createElement('div');
    el.className = 'card';
    const cat = r.category;
    const treeHtml = renderBookTreeHtml(r.tree, true);

    const baseListStr = Object.values(r.baseMats)
        .map(m => `<b>${Math.round(m.total_qty).toLocaleString()}x</b> ${esc(m.name)} (@ ${fmt(m.avg_unit_price)})`)
        .join(' &nbsp;|&nbsp; ');

    let obBadgeHtml = '';
    if (cfg.inputMode === 'instabuy' && cfg.outputMode === 'instasell') {
        obBadgeHtml = r.isOrderBookFullyAvailable 
            ? `<div class="ob-badge ok"><span>[OK] ORDER BOOK: <b>${r.actualProducedUnits}/${r.actualProducedUnits} READY</b></span><span style="opacity:0.75">MAX: ${r.maxExecutable}</span></div>`
            : `<div class="ob-badge warn"><span>[!] PARTIAL DEPTH: <b>${r.maxExecutable}/${r.actualProducedUnits} READY</b></span></div>`;
    }

    el.innerHTML = `
        <div class="card-header">
            <span class="rank-num">#${rank}</span>
            <span class="mod-icon">📖</span>
            <span class="rar-tag ${cat}">${cat.toUpperCase()}</span>
            <span class="shard-name ${cat}">${esc(r.name)} ${r.level}</span>
            <span class="vol-stat">vol: ${fmt(r.volume)}/wk</span>
        </div>
        ${obBadgeHtml}
        <div class="metrics-block">
            <div class="mb-top">
                <span style="color:var(--text-dim);font-weight:700">BATCH [ ${r.actualProducedUnits}x UNITS // ⚡ ${r.totalCombines} COMBINES ]</span>
                <span class="mb-roi">+${r.pct.toFixed(1)}% ROI</span>
            </div>
            <div class="mb-top">
                <span style="color:var(--text-dim)">Cost: ${fmt(r.totalBatchCost)} → Rev: ${fmt(r.totalGrossRev)}</span>
                <span class="mb-profit">+${fmt(r.totalProfit)}</span>
            </div>
            ${r.combineBreakdownStr ? `<div style="font-size:10px;color:var(--text-dim);margin-top:1px">↳ ${esc(r.combineBreakdownStr)}</div>` : ''}
        </div>
        <div class="timers-block">
            <span>IN: <b>${r.durations.buyStr}</b></span> | <span>OUT: <b>${r.durations.sellStr}</b></span> | <span>TOTAL: <b class="hl">${r.durations.totalStr}</b></span>
        </div>
        <div class="tree-block">
            <div class="tree-title"><span>[ COMBINE TREE // 1 UNIT ]</span><span>BASE: L${r.baseLevel} | LIMIT: L${r.combinableLimit}</span></div>
            <div>${treeHtml}</div>
        </div>
        <div class="mats-list"><span style="color:var(--text-dim);font-weight:700;display:block;margin-bottom:2px">[RAW BOOKS TO BUY]:</span>${baseListStr}</div>
        <div class="unit-bar"><span>PER UNIT: Cost <b>${fmt(r.unitCost)}</b> → Sell <b>${fmt(r.avgSalePrice)}</b></span><span>PROFIT: <b class="p">+${fmt(r.unitProfit)}</b></span></div>
    `;
    return el;
}

function renderBookTreeHtml(node, isRoot = false) {
    const tagClass = (node.type === 'combine') ? 'tag-combine' : (node.type === 'buy_order' ? 'tag-buy' : 'tag-insta');
    const tagText = (node.type === 'combine') ? '[COMBINE]' : (node.type === 'buy_order' ? '[BUY]' : '[INSTA]');

    let html = `
        <div class="tree-node ${isRoot ? 'root' : ''}">
            <div class="tree-row">
                <span style="color:var(--yellow);font-weight:700">[L${node.level}]</span>
                <span style="font-size:11.5px;color:var(--text)">${esc(node.name)}</span>
                <span class="${tagClass}">${tagText}</span>
                ${node.type !== 'combine' ? `<span style="color:var(--text-dim);font-size:10px">@ ${fmt(node.unit_cost)}</span>` : ''}
            </div>
    `;
    if (node.children && node.children.length > 0) {
        if (node.children.length === 2 && node.children[0].level === node.children[1].level) {
            html += `<div style="padding-left:12px;color:var(--text-dim);font-size:10px">↳ 2x [L${node.children[0].level}] ${esc(node.children[0].name)}</div>`;
            html += renderBookTreeHtml(node.children[0], false);
        } else {
            for (const child of node.children) html += renderBookTreeHtml(child, false);
        }
    }
    html += `</div>`;
    return html;
}
