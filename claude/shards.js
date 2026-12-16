/* Shard fusion flipper */

function updateShardStats() {
    if (!fusionData) return;
    const ns = Object.keys(fusionData.shards).length;
    const totalCombos = Object.values(fusionData.recipes).reduce((acc, q) => 
        acc + Object.values(q).reduce((a2, p) => a2 + p.length, 0), 0);
    document.getElementById('stat-meta1').innerHTML = `Shards: <b>${ns}</b>`;
    document.getElementById('stat-meta2').innerHTML = `Recipes: <b>${totalCombos.toLocaleString()}</b>`;
}

async function computeShardFlips() {
    if (!fusionData || !Object.keys(shardPrices).length) {
        allShardResults = [];
        const badge = document.getElementById('sb-badge-shards');
        if (badge) badge.textContent = '0';
        return;
    }

    try {
        const response = await fetch(API_URLS.shardCalculate, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                products: productsData,
                batch_qty: Math.max(1, parseInt(cfg.batchQty, 10) || 1),
                input_mode: cfg.inputMode,
                output_mode: cfg.outputMode,
                bazaar_tax: BAZAAR_TAX,
                sort_by: cfg.sortBy,
                max_total_time: cfg.maxTotalTime
            })
        });

        if (!response.ok) {
            let detail = `Backend returned HTTP ${response.status}`;

            try {
                const errorData = await response.json();
                if (errorData.detail) {
                    detail = errorData.detail;
                }
            } catch (_) {}

            throw new Error(detail);
        }

        const data = await response.json();

        allShardResults = Array.isArray(data.results)
            ? data.results
            : [];

        const badge = document.getElementById('sb-badge-shards');
        if (badge) {
            badge.textContent = allShardResults.length;
        }

    } catch (error) {
        console.error('Shard calculation failed:', error);

        allShardResults = [];

        const badge = document.getElementById('sb-badge-shards');
        if (badge) badge.textContent = '0';

        setStatus(
            `<span class="r">SHARD CALCULATION ERROR: ${esc(error.message)}</span>`
        );
    }
}

function renderShardResults() {
    const filter = (document.getElementById('fi')?.value || '').toLowerCase().trim();
    const area = document.getElementById('area');

    if (!allShardResults.length && Object.keys(shardPrices).length) {
        area.innerHTML = `<div style="padding:40px;text-align:center;color:var(--text-dim)">[!] No profitable shard fusions found matching filters / time limits.</div>`;
        return;
    }
    if (!allShardResults.length) return;

    let list = allShardResults;
    if (activeFilterCategory !== 'all') list = list.filter(r => r.outRarity.toLowerCase() === activeFilterCategory);
    if (filter) list = list.filter(r => r.outName.toLowerCase().includes(filter));

    const shown = list.slice(0, cfg.topN);
    if (!shown.length) { area.innerHTML = `<div style="padding:40px;text-align:center;color:var(--text-dim)">[!] No results matching "${esc(filter)}"</div>`; return; }

    const grid = document.createElement('div');
    grid.className = 'grid';
    shown.forEach((r, i) => grid.appendChild(makeShardCard(r, i + 1)));
    area.innerHTML = '';
    area.appendChild(grid);
}

function makeShardCard(r, rank) {
    const el = document.createElement('div');
    el.className = 'card';
    const rar = r.outRarity.toLowerCase();
    const rarLbl = rar.slice(0, 3).toUpperCase();
    const treeHtml = renderShardTreeHtml(r.tree, true);

    const baseListStr = Object.values(r.baseMats)
        .map(m => `<img src="./shardIcons/${m.code}.png" class="shard-icon" onerror="this.style.display='none'" /> <b>${Math.round(m.total_qty).toLocaleString()}x</b> ${esc(m.name)} (@ ${fmt(m.avg_unit_price)})`)
        .join(' &nbsp;|&nbsp; ');

    let obBadgeHtml = '';
    if (cfg.inputMode === 'instabuy' && cfg.outputMode === 'instasell') {
        obBadgeHtml = r.isOrderBookFullyAvailable 
            ? `<div class="ob-badge ok"><span>[OK] ORDER BOOK: <b>${r.actualProducedUnits}/${r.actualProducedUnits} READY</b></span><span style="opacity:0.75">MAX: ${r.maxExecutableCrafts}</span></div>`
            : `<div class="ob-badge warn"><span>[!] PARTIAL DEPTH: <b>${r.maxExecutableCrafts}/${r.actualProducedUnits} READY</b></span></div>`;
    }

    el.innerHTML = `
        <div class="card-header">
            <span class="rank-num">#${rank}</span>
            <img src="./shardIcons/${r.outCode}.png" class="shard-icon" onerror="this.style.display='none'" />
            <span class="rar-tag ${rar}">${rarLbl}</span>
            <span class="shard-name ${rar}">${esc(r.outName)}</span>
            <span class="vol-stat">vol: ${fmt(r.outVol)}/wk</span>
        </div>
        ${obBadgeHtml}
        <div class="metrics-block">
            <div class="mb-top">
                <span style="color:var(--text-dim);font-weight:700">BATCH [ ${r.actualProducedUnits}x UNITS // ⚡ ${r.totalFusions} FUSIONS ]</span>
                <span class="mb-roi">+${r.pct.toFixed(1)}% ROI</span>
            </div>
            <div class="mb-top">
                <span style="color:var(--text-dim)">Cost: ${fmt(r.totalBatchCost)} → Rev: ${fmt(r.totalGrossBatchRev)}</span>
                <span class="mb-profit">+${fmt(r.totalBatchProfit)}</span>
            </div>
            ${r.fusionsBreakdownStr ? `<div style="font-size:10px;color:var(--text-dim);margin-top:1px">↳ ${esc(r.fusionsBreakdownStr)}</div>` : ''}
        </div>
        <div class="timers-block">
            <span>IN: <b>${r.durations.buyStr}</b></span> | <span>OUT: <b>${r.durations.sellStr}</b></span> | <span>TOTAL: <b class="hl">${r.durations.totalStr}</b></span>
        </div>
        <div class="tree-block">
            <div class="tree-title"><span>[ CRAFT TREE // 1 CYCLE ]</span><span>MIN YIELD: ${r.minYield}x</span></div>
            <div>${treeHtml}</div>
        </div>
        <div class="mats-list"><span style="color:var(--text-dim);font-weight:700;display:block;margin-bottom:2px">[RAW INGREDIENTS TO BUY]:</span>${baseListStr}</div>
        <div class="unit-bar"><span>PER UNIT: Cost <b>${fmt(r.unitCost)}</b> → Sell <b>${fmt(r.avgUnitSalePrice)}</b></span><span>PROFIT: <b class="p">+${fmt(r.unitProfit)}</b></span></div>
    `;
    return el;
}

function renderShardTreeHtml(node, isRoot = false) {
    const rar = (node.rarity || 'common').toLowerCase();
    const tagClass = (node.type === 'fuse') ? 'tag-fuse' : (node.type === 'buy_order' ? 'tag-buy' : 'tag-insta');
    const tagText = (node.type === 'fuse') ? '[FUSE]' : (node.type === 'buy_order' ? '[BUY]' : '[INSTA]');
    const qtyStr = isRoot ? '' : `<span style="color:var(--text-dim);font-weight:700">${Math.round(node.req_qty || 1)}x</span>`;

    let html = `
        <div class="tree-node ${isRoot ? 'root' : ''}">
            <div class="tree-row">
                ${qtyStr}
                <img src="./shardIcons/${node.code}.png" class="shard-icon" onerror="this.style.display='none'" />
                <span class="shard-name ${rar}" style="font-size:11.5px">${esc(node.name)}</span>
                <span class="${tagClass}">${tagText}</span>
                ${node.type !== 'fuse' ? `<span style="color:var(--text-dim);font-size:10px">@ ${fmt(node.unit_price)}</span>` : ''}
            </div>
    `;
    if (node.children && node.children.length > 0) {
        for (const child of node.children) html += renderShardTreeHtml(child, false);
    }
    html += `</div>`;
    return html;
}
