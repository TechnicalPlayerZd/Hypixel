/* ─── Shard, Book, Craft and Essence Calculators ──────── */

    async function computeShardFlips() {
        if (!fusionData || !Object.keys(shardPrices).length) {
            allShardResults = [];
            const badge = document.getElementById('sb-badge-shards');
            if (badge) badge.textContent = '0';
            return;
        }

        try {
            const response = await fetch('/api/shards/calculate', {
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


        /* ─── Enchanted Book Flipper — Python Backend ───────────────── */


function formatEnchantName(raw) {
    return raw.split('_').map(w =>
        /^\d+$/.test(w)
            ? w
            : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
    ).join(' ');
}

function cleanItemName(productId) {
    if (itemNames[productId]) return itemNames[productId];

    const customNames = {
        "BOOSTER_COOKIE": "Booster Cookie",
        "RECOMBOBULATOR_3000": "Recombobulator 3000",
        "STOCK_OF_STONKS": "Stock of Stonks",
        "HOT_POTATO_BOOK": "Hot Potato Book",
        "FUMING_POTATO_BOOK": "Fuming Potato Book",
        "SUPER_COMPACTOR_3000": "Super Compactor 3000",
    };

    if (customNames[productId]) return customNames[productId];

    return productId.split('_').map(w =>
        /^\d+$/.test(w)
            ? w
            : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
    ).join(' ');
}

async function computeBookFlips() {
    if (!productsData || !Object.keys(productsData).length) {
        allBookResults = [];
        return;
    }

    try {
        const response = await fetch('/api/calculate/books', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                products: productsData,
                batch_qty: cfg.batchQty,
                input_mode: cfg.inputMode,
                output_mode: cfg.outputMode,
                sort_by: cfg.sortBy,
                max_total_time: cfg.maxTotalTime,
                bazaar_tax: BAZAAR_TAX
            })
        });

        if (!response.ok) {
            throw new Error(
                `Book calculation failed: HTTP ${response.status}`
            );
        }

        const data = await response.json();

        allBookResults = data.results || [];

        document.getElementById('sb-badge-books').textContent =
            allBookResults.length;

    } catch (error) {
        console.error('Book calculation error:', error);
        allBookResults = [];
        document.getElementById('sb-badge-books').textContent = '0';
    }
}

        /* ─── Portfolio Optimizer (Exact Port of bazaar_flipper.py & bazaar_gui.py) ── */
        

        function calculateGenericDurations(materialsMap, outProd, outQty) {
            const isInsta = (cfg.inputMode === 'instabuy');
            const isInstaSell = (cfg.outputMode === 'instasell');

            if (isInsta && isInstaSell) {
                return { buyHours: 0, sellHours: 0, totalHours: 0, buyStr: 'Instant', sellStr: 'Instant', totalStr: '< 5s' };
            }

            let maxBuyHours = 0;
            if (!isInsta) {
                for (const mat of Object.values(materialsMap)) {
                    const p = productsData[mat.item_id];
                    if (!p) continue;
                    const po = parseOrderBook(p);
                    const queueDelay = po.buy_queue_depth / Math.max(1.0, po.hourly_instasell);
                    const fillHours = (mat.qty / Math.max(0.5, po.hourly_instasell * 0.10)) + queueDelay;
                    if (fillHours > maxBuyHours) maxBuyHours = fillHours;
                }
            }

            let sellHours = 0;
            if (!isInstaSell && outProd) {
                const po = parseOrderBook(outProd);
                const queueDelay = po.sell_queue_depth / Math.max(1.0, po.hourly_instabuy);
                sellHours = (outQty / Math.max(0.5, po.hourly_instabuy * 0.10)) + queueDelay;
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

        

async function computeCraftFlips() {
    if (!Object.keys(productsData).length || !craftRecipesData) return;

    try {
        // Apply the existing player recipe-unlock filter.
        let unlockedRecipeIds = null;

        if (activeMemberData && unlockedOnlyFilter) {
            unlockedRecipeIds = Object.entries(craftRecipesData)
                .filter(([, recipe]) => isRecipeUnlocked(recipe))
                .map(([itemId]) => itemId);
        }

        const response = await fetch('/api/calculate/crafts', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                products: productsData,
                batch_qty: cfg.batchQty,
                input_mode: cfg.inputMode,
                output_mode: cfg.outputMode,
                sort_by: cfg.sortBy,
                max_total_time: cfg.maxTotalTime,
                bazaar_tax: BAZAAR_TAX,
                unlocked_recipe_ids: unlockedRecipeIds
            })
        });

        if (!response.ok) {
            throw new Error(
                `Craft calculation failed: HTTP ${response.status}`
            );
        }

        const data = await response.json();

        allCraftResults = data.results || [];

        document.getElementById('sb-badge-crafts').textContent =
            allCraftResults.length;

    } catch (error) {
        console.error('Craft calculation error:', error);
        allCraftResults = [];
        document.getElementById('sb-badge-crafts').textContent = '0';
    }
}



                /* ─── Essence Flipper (Python API) ─────────────────────────── */
                async function computeEssenceFlips() {
                    if (!Object.keys(productsData).length) return;
        
                    try {
                        const response = await fetch('/api/calculate/essence', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify({
                                products: productsData,
                                batch_qty: cfg.batchQty,
                                input_mode: cfg.inputMode,
                                output_mode: cfg.outputMode,
                                sort_by: cfg.sortBy,
                                bazaar_tax: BAZAAR_TAX,
                                max_total_time: cfg.maxTotalTime
                            })
                        });
        
                        if (!response.ok) {
                            const error = await response.json();
                            throw new Error(error.detail || 'Essence calculation failed');
                        }
        
                        const data = await response.json();
        
                        allEssenceResults = data.results || [];
        
                        renderEssenceFilters(data.categories || []);
        
                        document.getElementById('sb-badge-essence').textContent =
                            allEssenceResults.length;
        
                    } catch (error) {
                        console.error('Essence calculation error:', error);
        
                        allEssenceResults = [];
                        renderEssenceFilters([]);
                        document.getElementById('sb-badge-essence').textContent = '0';
        
                        setStatus('Essence calculation failed: ' + error.message);
                    }
                }
