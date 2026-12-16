/* Bazaar portfolio optimizer */

function updatePortfolioStats() {
    document.getElementById('stat-meta1').innerHTML = `Algorithm: <b>Beam Search + Marginal Gain</b>`;
    document.getElementById('stat-meta2').innerHTML = `Friction: <b>Queue Delay & Hard Caps</b>`;
}

/* ─── Portfolio Optimizer (Exact Port of bazaar_flipper.py & bazaar_gui.py) ── */
function getItemLimit(productId) {
    if (ITEM_LIMITS[productId]) return ITEM_LIMITS[productId];
    if (productId.startsWith("PERFECT_") || productId.startsWith("FLAWLESS_")) return 128;
    if (productId.startsWith("ENCHANTMENT_")) return 128;
    return ITEM_LIMITS["DEFAULT"] || 71680;
}

function toggleAutoTime() {
    autoTimeEnabled = !autoTimeEnabled;
    const btn = document.getElementById('pf-btn-auto');
    if (btn) {
        btn.className = 'btn' + (autoTimeEnabled ? ' active b' : '');
        btn.textContent = autoTimeEnabled ? '⏱️ Auto-Time: ON' : '⏱️ Auto-Time: OFF';
    }
}

function toggleGoldilocks() {
    goldilocksFilter = !goldilocksFilter;
    const btn = document.getElementById('pf-btn-bot');
    if (btn) {
        btn.className = 'btn' + (goldilocksFilter ? ' active g' : '');
        btn.textContent = goldilocksFilter ? '🛡️ Anti-Bot: ON' : '🛡️ Anti-Bot: OFF';
    }
}

function runPortfolioOptimizer() {
    computePortfolioFlips();
    if (currentModule === 'portfolio') {
        renderPortfolioResults();
        setStatus(statusText());
    }
}

function analyzeItemCandidate(productId, productData, params) {
    const {
        capital,
        targetTurnoverHours,
        comeBackInHours,
        bazaarTax = DEFAULT_BAZAAR_TAX,
        minSpreadPct = PORTFOLIO_MIN_SPREAD_PCT,
        maxSpreadPct = PORTFOLIO_MAX_SPREAD_PCT,
        strictVolume = false,
        goldilocksFilter = false
    } = params;

    const quickStatus = productData.quick_status || {};
    const sellSummary = productData.sell_summary || [];
    const buySummary = productData.buy_summary || [];

    if (!sellSummary.length || !buySummary.length) return null;

    const buyOrderPrice = sellSummary[0].pricePerUnit || 0;
    const sellOfferPrice = buySummary[0].pricePerUnit || 0;

    if (buyOrderPrice <= 0 || sellOfferPrice <= buyOrderPrice) return null;

    const buyMovingWeek = quickStatus.buyMovingWeek || 0;
    const sellMovingWeek = quickStatus.sellMovingWeek || 0;
    const movingWeek = buyMovingWeek + sellMovingWeek;

    if (goldilocksFilter && movingWeek > 25000000) return null;

    const spreadPct = ((sellOfferPrice - buyOrderPrice) / buyOrderPrice) * 100.0;
    if (spreadPct < minSpreadPct || spreadPct > maxSpreadPct) return null;

    const isExpensive = buyOrderPrice > 100000 || ITEM_LIMITS[productId] !== undefined || productId.startsWith("FLAWLESS_");
    if (strictVolume) {
        if (movingWeek < 3000000) return null;
    } else {
        if (isExpensive) {
            const weeklyCoinVolume = movingWeek * buyOrderPrice;
            if (movingWeek < 5000 && weeklyCoinVolume < 50000000) return null;
        } else {
            if (movingWeek < 100000) return null;
        }
    }

    const buyQueueDepth = sellSummary.slice(0, 3).reduce((acc, o) => acc + (o.amount || 0), 0);
    const sellQueueDepth = buySummary.slice(0, 3).reduce((acc, o) => acc + (o.amount || 0), 0);

    if (isExpensive) {
        if (buyQueueDepth < 30) return null;
    } else {
        if (buyQueueDepth < 5000) return null;
    }

    const gameLimit = getItemLimit(productId);

    const hourlyInstasell = sellMovingWeek > 0 ? (sellMovingWeek / HOURS_PER_WEEK) : (movingWeek * 0.5) / HOURS_PER_WEEK;
    const hourlyInstabuy  = buyMovingWeek > 0 ? (buyMovingWeek / HOURS_PER_WEEK) : (movingWeek * 0.5) / HOURS_PER_WEEK;

    if (hourlyInstasell <= 0 || hourlyInstabuy <= 0) return null;

    const buyQueueDelay = buyQueueDepth / hourlyInstasell;
    const sellQueueDelay = sellQueueDepth / hourlyInstabuy;
    const queueDelayTotal = buyQueueDelay + sellQueueDelay;

    const unitTimeH = (1.0 / (PORTFOLIO_FILL_SHARE * hourlyInstasell)) + (1.0 / (PORTFOLIO_FILL_SHARE * hourlyInstabuy));

    if (comeBackInHours !== null && comeBackInHours > 0) {
        const unitBuyTime = (1.0 / (PORTFOLIO_FILL_SHARE * hourlyInstasell)) + buyQueueDelay;
        if (unitBuyTime > comeBackInHours) return null;
    }

    const postTaxSell = sellOfferPrice * (1.0 - bazaarTax);
    const postTaxProfitPerItem = postTaxSell - buyOrderPrice;

    if (postTaxProfitPerItem <= 0) return null;

    const availableTurnoverH = Math.max(0.1, targetTurnoverHours - queueDelayTotal);
    const maxTurnoverQty = unitTimeH > 0 ? Math.floor(availableTurnoverH / unitTimeH) : 1;

    let maxOrderSize;
    if (comeBackInHours !== null && comeBackInHours > 0) {
        const availableBuyH = Math.max(0.05, comeBackInHours - buyQueueDelay);
        const maxBuyQty = Math.floor(availableBuyH * PORTFOLIO_FILL_SHARE * hourlyInstasell);
        maxOrderSize = Math.max(1, Math.min(gameLimit, maxTurnoverQty, maxBuyQty));
    } else {
        maxOrderSize = Math.max(1, Math.min(gameLimit, maxTurnoverQty));
    }

    const baseBuyH = maxOrderSize / (PORTFOLIO_FILL_SHARE * hourlyInstasell);
    const baseSellH = maxOrderSize / (PORTFOLIO_FILL_SHARE * hourlyInstabuy);
    const effectiveFlipH = baseBuyH + baseSellH + queueDelayTotal;
    const maxProfit = maxOrderSize * postTaxProfitPerItem;
    const profitPerHour = effectiveFlipH > 0 ? (maxProfit / effectiveFlipH) : 0;
    const roiPct = (postTaxProfitPerItem / buyOrderPrice) * 100.0;

    return {
        product_id: productId,
        display_name: cleanItemName(productId),
        buy_order_price: buyOrderPrice,
        sell_offer_price: sellOfferPrice,
        spread_pct: spreadPct,
        post_tax_profit: postTaxProfitPerItem,
        roi_pct: roiPct,
        game_limit: gameLimit,
        hourly_instasell: hourlyInstasell,
        hourly_instabuy: hourlyInstabuy,
        buy_queue_delay: buyQueueDelay,
        sell_queue_delay: sellQueueDelay,
        queue_delay_total: queueDelayTotal,
        unit_time_h: unitTimeH,
        max_order_size: maxOrderSize,
        max_profit: maxProfit,
        profit_per_hour: profitPerHour,
        buy_queue_depth: buyQueueDepth,
        sell_queue_depth: sellQueueDepth
    };
}

function evaluateSlotCount(selectedCandidates, capital, optGoal) {
    const allocations = {};
    for (const c of selectedCandidates) allocations[c.product_id] = 1;

    let currentSpent = selectedCandidates.reduce((acc, c) => acc + c.buy_order_price, 0);
    if (currentSpent > capital) {
        return { portfolio: [], total_spent: currentSpent, combined_profit_hr: 0, batch_profit: 0, avg_turnover_hours: 0, slots_used: 0 };
    }

    if (optGoal === 'batch') {
        const sortedByRoi = [...selectedCandidates].sort((a, b) => b.roi_pct - a.roi_pct);
        for (const c of sortedByRoi) {
            const pid = c.product_id;
            const unitPrice = c.buy_order_price;
            const remainingCap = capital - currentSpent;
            if (remainingCap <= 0) break;

            const canAddQty = c.max_order_size - allocations[pid];
            if (canAddQty > 0) {
                const maxAffordable = Math.floor(remainingCap / unitPrice);
                const addQty = Math.min(canAddQty, maxAffordable);
                allocations[pid] += addQty;
                currentSpent += addQty * unitPrice;
            }
        }
    } else {
        const stepCapital = Math.max(50000.0, capital / 400.0);
        while (currentSpent + stepCapital <= capital) {
            let bestCand = null;
            let bestMarginalGain = -1.0;

            for (const c of selectedCandidates) {
                const pid = c.product_id;
                const currQty = allocations[pid];
                const unitPrice = c.buy_order_price;
                let addQty = Math.max(1, Math.floor(stepCapital / unitPrice));

                let newQty = currQty + addQty;
                if (newQty > c.max_order_size) {
                    addQty = c.max_order_size - currQty;
                    if (addQty <= 0) continue;
                    newQty = c.max_order_size;
                }

                const currTime = c.queue_delay_total + (currQty * c.unit_time_h);
                const currProfHr = currTime > 0 ? (currQty * c.post_tax_profit) / currTime : 0;
                const newTime = c.queue_delay_total + (newQty * c.unit_time_h);
                const newProfHr = newTime > 0 ? (newQty * c.post_tax_profit) / newTime : 0;

                const costAdded = addQty * unitPrice;
                const marginalGain = (newProfHr - currProfHr) / costAdded;

                if (marginalGain > bestMarginalGain) {
                    bestMarginalGain = marginalGain;
                    bestCand = { cand: c, addQty };
                }
            }

            if (!bestCand) break;

            allocations[bestCand.cand.product_id] += bestCand.addQty;
            currentSpent += bestCand.addQty * bestCand.cand.buy_order_price;
        }
    }

    const rawPortfolio = [];
    for (const c of selectedCandidates) {
        const pid = c.product_id;
        const qty = allocations[pid];
        const cost = qty * c.buy_order_price;
        const totalProfit = qty * c.post_tax_profit;
        const buyH = (qty / (PORTFOLIO_FILL_SHARE * c.hourly_instasell)) + c.buy_queue_delay;
        const sellH = (qty / (PORTFOLIO_FILL_SHARE * c.hourly_instabuy)) + c.sell_queue_delay;
        const totalH = buyH + sellH;
        const profHr = totalH > 0 ? totalProfit / totalH : 0;

        rawPortfolio.push({
            product_id: pid,
            display_name: c.display_name,
            buy_order_price: c.buy_order_price,
            sell_offer_price: c.sell_offer_price,
            spread_pct: c.spread_pct,
            order_size: qty,
            cost: cost,
            total_profit: totalProfit,
            profit_per_hour: profHr,
            roi_pct: c.roi_pct,
            buy_hours: buyH,
            sell_hours: sellH,
            total_hours: totalH,
            buy_queue_depth: c.buy_queue_depth,
            sell_queue_depth: c.sell_queue_depth
        });
    }

    let portfolio = rawPortfolio.filter(x => !(x.order_size <= 1 && (x.cost / capital) < 0.005));
    if (!portfolio.length) portfolio = rawPortfolio;

    portfolio.sort((a, b) => optGoal === 'batch' ? (b.total_profit - a.total_profit) : (b.profit_per_hour - a.profit_per_hour));
    const totalSpent = portfolio.reduce((acc, x) => acc + x.cost, 0);
    const combinedProfitHr = portfolio.reduce((acc, x) => acc + x.profit_per_hour, 0);
    const batchProfit = portfolio.reduce((acc, x) => acc + x.total_profit, 0);
    const avgTurnoverH = portfolio.length > 0 ? portfolio.reduce((acc, x) => acc + x.total_hours, 0) / portfolio.length : 0;

    return {
        portfolio,
        total_spent: totalSpent,
        combined_profit_hr: combinedProfitHr,
        batch_profit: batchProfit,
        avg_turnover_hours: avgTurnoverH,
        slots_used: portfolio.length
    };
}

function optimizePortfolioInternal(params) {
    const { capital, maxSlots, targetTurnoverHours, comeBackInHours, optGoal, goldilocksFilter, exactSlots } = params;
    const candidates = [];

    for (const [pid, pdata] of Object.entries(productsData)) {
        const analysis = analyzeItemCandidate(pid, pdata, {
            capital,
            targetTurnoverHours,
            comeBackInHours,
            bazaarTax: BAZAAR_TAX,
            minSpreadPct: PORTFOLIO_MIN_SPREAD_PCT,
            maxSpreadPct: PORTFOLIO_MAX_SPREAD_PCT,
            strictVolume: false,
            goldilocksFilter
        });
        if (analysis) candidates.push(analysis);
    }

    if (!candidates.length) {
        return { portfolio: [], total_spent: 0, combined_profit_hr: 0, batch_profit: 0, slots_used: 0, max_slots: maxSlots, optimization_goal: optGoal, come_back_in_hours: comeBackInHours };
    }

    if (exactSlots) {
        if (optGoal === 'batch') candidates.sort((a, b) => b.max_profit - a.max_profit);
        else candidates.sort((a, b) => b.profit_per_hour - a.profit_per_hour);

        const selectedCandidates = candidates.slice(0, Math.min(candidates.length, maxSlots));
        const res = evaluateSlotCount(selectedCandidates, capital, optGoal);
        res.max_slots = maxSlots;
        res.optimization_goal = optGoal;
        res.come_back_in_hours = comeBackInHours;
        return res;
    }

    // Beam Search across slot counts 1 to maxSlots
    candidates.sort((a, b) => b.roi_pct - a.roi_pct);
    const topRoi = candidates.slice(0, 30);
    candidates.sort((a, b) => b.max_profit - a.max_profit);
    const topBatch = candidates.slice(0, 30);
    candidates.sort((a, b) => b.profit_per_hour - a.profit_per_hour);
    const topVelocity = candidates.slice(0, 30);

    const uniqueCandsMap = {};
    for (const c of [...topRoi, ...topBatch, ...topVelocity]) uniqueCandsMap[c.product_id] = c;
    const searchCandidates = Object.values(uniqueCandsMap);
    searchCandidates.sort((a, b) => a.product_id.localeCompare(b.product_id));

    const candById = {};
    for (const c of searchCandidates) candById[c.product_id] = c;

        let beams = [[]];

    let bestOverallScore = -1.0;
    let bestOverallResult = null;
    const maxK = Math.min(searchCandidates.length, maxSlots);
    const evaluated = new Set();

    for (let k = 1; k <= maxK; k++) {
        const nextBeams = [];
        for (const currentBeam of beams) {
            for (const cand of searchCandidates) {
                const pid = cand.product_id;
                if (currentBeam.includes(pid)) continue;

                const newCombo = [...currentBeam, pid].sort();
                const key = newCombo.join(',');
                if (evaluated.has(key)) continue;
                evaluated.add(key);

                const comboCands = newCombo.map(p => candById[p]);
                const res = evaluateSlotCount(comboCands, capital, optGoal);
                const score = (optGoal === 'batch') ? res.batch_profit : res.combined_profit_hr;

                if (score > bestOverallScore) {
                    bestOverallScore = score;
                    bestOverallResult = res;
                }

                nextBeams.push({ score, combo: newCombo });
            }
        }

        nextBeams.sort((a, b) => b.score - a.score);
        beams = nextBeams.slice(0, PORTFOLIO_BEAM_WIDTH).map(x => x.combo);
    }

    if (!bestOverallResult) {
        bestOverallResult = evaluateSlotCount(candidates.slice(0, maxK), capital, optGoal);
    }

    bestOverallResult.max_slots = maxSlots;
    bestOverallResult.optimization_goal = optGoal;
    bestOverallResult.come_back_in_hours = comeBackInHours;
    return bestOverallResult;
}

function findOptimalTimeLimit(capital, maxSlots, maxHours, goldilocksFilter) {
    let bestResult = null;
    let bestScore = -1.0;

    const steps = Math.max(1, Math.floor(maxHours * 2));
    for (let step = 1; step <= steps; step++) {
        const testH = step / 2.0;
        const res = optimizePortfolioInternal({
            capital,
            maxSlots,
            targetTurnoverHours: testH,
            comeBackInHours: testH,
            optGoal: 'velocity',
            goldilocksFilter,
            exactSlots: true
        });

        const score = res.combined_profit_hr || 0;
        if (score > bestScore) {
            bestScore = score;
            bestResult = res;
        }
    }

    const bestCbHours = bestResult ? bestResult.come_back_in_hours : maxHours;
    const optGoal = (bestCbHours >= 4.0) ? 'batch' : 'velocity';

    return optimizePortfolioInternal({
        capital,
        maxSlots,
        targetTurnoverHours: bestCbHours,
        comeBackInHours: bestCbHours,
        optGoal,
        goldilocksFilter,
        exactSlots: false
    });
}

function computePortfolioFlips() {
    if (!Object.keys(productsData).length) return;
    const capital = parseNumberInput(document.getElementById('pf-capital')?.value || PORTFOLIO_DEFAULTS.capital);
    const maxSlots = Math.max(1, parseInt(document.getElementById('pf-slots')?.value || PORTFOLIO_DEFAULTS.slots, 10));
    const cbHours = parseTimeInput(document.getElementById('pf-time')?.value || PORTFOLIO_DEFAULTS.time);

    let results;
    if (autoTimeEnabled) {
        const maxLimit = cbHours !== null ? cbHours : 12.0;
        results = findOptimalTimeLimit(capital, maxSlots, maxLimit, goldilocksFilter);
    } else {
        const targetTurnover = (cbHours !== null && cbHours > 0) ? cbHours : 1.5;
        const optGoal = (targetTurnover >= 4.0) ? 'batch' : 'velocity';
        results = optimizePortfolioInternal({
            capital,
            maxSlots,
            targetTurnoverHours: targetTurnover,
            comeBackInHours: cbHours,
            optGoal,
            goldilocksFilter,
            exactSlots: false
        });
    }

    allPortfolioResults = results.portfolio || [];
    document.getElementById('sb-badge-portfolio').textContent = allPortfolioResults.length;

    const totalSpent = results.total_spent || 0;
    const pctAlloc = capital > 0 ? (totalSpent / capital * 100) : 0;
    const maxBuyH = allPortfolioResults.length > 0 ? Math.max(...allPortfolioResults.map(x => x.buy_hours)) : 0;

    portfolioSummaryData = {
        capital,
        totalSpent,
        pctAlloc,
        batchProfit: results.batch_profit || 0,
        hourlyProfit: results.combined_profit_hr || 0,
        maxBuyStr: formatDuration(maxBuyH),
        slotsUsed: allPortfolioResults.length,
        maxSlots
    };

    updatePortfolioSummaryUI();
}

function updatePortfolioSummaryUI() {
    document.getElementById('pf-stat-spent').textContent = `${formatCoins(portfolioSummaryData.totalSpent || 0)} coins (${(portfolioSummaryData.pctAlloc || 0).toFixed(1)}%)`;
    document.getElementById('pf-stat-profit').textContent = `+${formatCoins(portfolioSummaryData.batchProfit || 0)} coins`;
    document.getElementById('pf-stat-hourly').textContent = `+${formatCoins(portfolioSummaryData.hourlyProfit || 0)} coins/hr`;
    document.getElementById('pf-stat-time').textContent = `${portfolioSummaryData.maxBuyStr || '~0 mins'}`;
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
