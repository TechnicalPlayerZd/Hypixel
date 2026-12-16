// Portfolio calculator logic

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

        async function runPortfolioOptimizer() {
            await computePortfolioFlips();
            if (currentModule === 'portfolio') {
                renderPortfolioResults();
                setStatus(statusText());
            }
        }

        
        
        
        
        async function computePortfolioFlips() {
            if (!Object.keys(productsData).length) return;
        
            const capital = parseNumberInput(
                document.getElementById('pf-capital')?.value || '220m'
            );
        
            const maxSlots = Math.max(
                1,
                parseInt(document.getElementById('pf-slots')?.value || '12', 10)
            );
        
            const cbHours = parseTimeInput(
                document.getElementById('pf-time')?.value || '5h'
            );
        
            try {
                const response = await fetch('/api/calculate/portfolio', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        products: productsData,
                        capital,
                        max_slots: maxSlots,
                        cb_hours: cbHours,
                        auto_time_enabled: autoTimeEnabled,
                        goldilocks_filter: goldilocksFilter,
                        bazaar_tax: BAZAAR_TAX
                    })
                });
        
                if (!response.ok) {
                    const error = await response.json();
                    throw new Error(error.detail || `HTTP ${response.status}`);
                }
        
                const results = await response.json();
        
                allPortfolioResults = results.portfolio || [];
        
                document.getElementById('sb-badge-portfolio').textContent =
                    allPortfolioResults.length;
        
                const totalSpent = results.total_spent || 0;
                const pctAlloc = capital > 0 ? (totalSpent / capital * 100) : 0;
        
                const maxBuyH = allPortfolioResults.length > 0
                    ? Math.max(...allPortfolioResults.map(x => x.buy_hours))
                    : 0;
        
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
        
            } catch (error) {
                console.error('Portfolio calculation failed:', error);
                setStatus(
                    `<span class="r">Portfolio error: ${esc(error.message)}</span>`
                );
            }
        }

        function updatePortfolioSummaryUI() {
            document.getElementById('pf-stat-spent').textContent = `${formatCoins(portfolioSummaryData.totalSpent || 0)} coins (${(portfolioSummaryData.pctAlloc || 0).toFixed(1)}%)`;
            document.getElementById('pf-stat-profit').textContent = `+${formatCoins(portfolioSummaryData.batchProfit || 0)} coins`;
            document.getElementById('pf-stat-hourly').textContent = `+${formatCoins(portfolioSummaryData.hourlyProfit || 0)} coins/hr`;
            document.getElementById('pf-stat-time').textContent = `${portfolioSummaryData.maxBuyStr || '~0 mins'}`;
        }

        /* ─── Durations Calculation Helper for Crafts & Essence ──────── */

/* ─── Craft Flipper — Python Backend ─────────────────────── */



        // One button per essence type that currently has something sellable on the Bazaar
