/* ─── Result Rendering ─────────────────────────────────── */

        function renderCurrentModule() {
            if (currentModule === 'shards') renderShardResults();
            else if (currentModule === 'books') renderBookResults();
            else if (currentModule === 'portfolio') renderPortfolioResults();
            else if (currentModule === 'crafts') renderCraftResults();
            else if (currentModule === 'essence') renderEssenceResults();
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

        /* ─── Portfolio Rendering (Identical to bazaar_gui.py cards & copy buttons) ── */
        function renderPortfolioResults() {
            const filter = (document.getElementById('fi')?.value || '').toLowerCase().trim();
            const area = document.getElementById('area');

            if (!allPortfolioResults.length) {
                area.innerHTML = `<div style="padding:40px;text-align:center;color:var(--text-dim)">[!] No viable portfolio slots found for this capital and limits. Click "Find Flips" to scan.</div>`;
                return;
            }

            let list = allPortfolioResults;
            if (filter) list = list.filter(r => r.display_name.toLowerCase().includes(filter) || r.product_id.toLowerCase().includes(filter));

            const grid = document.createElement('div');
            grid.className = 'grid';
            list.forEach((r, i) => grid.appendChild(makePortfolioCard(r, i + 1)));
            area.innerHTML = '';
            area.appendChild(grid);
        }

        function makePortfolioCard(r, slotNum) {
            const el = document.createElement('div');
            el.className = 'card';

            const buyPriceStr = formatCoins(r.buy_order_price);
            const sellPriceStr = formatCoins(r.sell_offer_price);
            const bzCmd = `/bz ${r.product_id}`;

            el.innerHTML = `
                <div class="card-header">
                    <span class="rank-num">#${slotNum}:</span>
                    <span class="mod-icon">💼</span>
                    <span class="shard-name">${esc(r.display_name)}</span>
                    <span style="color:var(--text-dim);font-size:10.5px">(${esc(r.product_id)})</span>
                </div>

                <!-- Fast In-Game Copy Toolbar (from bazaar_gui.py) -->
                <div class="copy-actions">
                    <button class="copy-btn" onclick="copyToClipboard('${bzCmd}', this, '[📋 ${bzCmd}]')">[📋 ${bzCmd}]</button>
                    <button class="copy-btn" onclick="copyToClipboard('${r.order_size}', this, '[📋 Qty: ${r.order_size.toLocaleString()}]')">[📋 Qty: ${r.order_size.toLocaleString()}]</button>
                    <button class="copy-btn" onclick="copyToClipboard('${r.buy_order_price}', this, '[📋 Buy: ${buyPriceStr}]')">[📋 Buy: ${buyPriceStr}]</button>
                    <button class="copy-btn" onclick="copyToClipboard('${r.sell_offer_price}', this, '[📋 Sell: ${sellPriceStr}]')">[📋 Sell: ${sellPriceStr}]</button>
                </div>

                <!-- High-Precision Portfolio Metrics (from bazaar_gui.py) -->
                <div class="metrics-block">
                    <div class="mb-top">
                        <span>📦 Buy Order Size: <b>${r.order_size.toLocaleString()}x units</b> (Total Cost: <b>${formatCoins(r.cost)} coins</b>)</span>
                        <span class="mb-roi">+${r.roi_pct.toFixed(1)}% ROI</span>
                    </div>
                    <div class="mb-top">
                        <span>📈 Batch Profit: <b class="g">+${formatCoins(r.total_profit)} coins</b></span>
                        <span class="mb-profit">+${formatCoins(r.profit_per_hour)}/hr</span>
                    </div>
                    <div class="mb-top" style="font-size:10.5px;color:var(--text-dim)">
                        <span>💵 Buy: <b>${buyPriceStr}</b> | 🏷️ Sell: <b>${sellPriceStr}</b> (Spread: <b>${r.spread_pct.toFixed(1)}%</b>)</span>
                    </div>
                </div>

                <!-- Detailed Turnover Timers (from bazaar_flipper.py) -->
                <div class="timers-block">
                    <span>Buy Fill: <b>${formatDuration(r.buy_hours)}</b></span>
                    <span>|</span>
                    <span>Sell Fill: <b>${formatDuration(r.sell_hours)}</b></span>
                    <span>|</span>
                    <span>Total Flip Time: <b class="hl">${formatDuration(r.total_hours)}</b></span>
                </div>
            `;
            return el;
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

        /* ─── Helpers ─────────────────────────────────────────────── */




