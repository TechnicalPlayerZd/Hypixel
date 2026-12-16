// Application UI and navigation

        function getApiKey() {
            return (localStorage.getItem('hypixel_api_key') || '').trim();
        }

        function openApiKeyModal(errorMsg = '') {
            const modal = document.getElementById('api-key-modal');
            const input = document.getElementById('api-key-input');
            const errEl = document.getElementById('modal-err');
            input.value = getApiKey();
            if (errorMsg) {
                errEl.textContent = errorMsg;
                errEl.style.display = 'block';
            } else {
                errEl.style.display = 'none';
            }
            modal.style.display = 'flex';
            setTimeout(() => input.focus(), 50);
        }

        function closeApiKeyModal() {
            document.getElementById('api-key-modal').style.display = 'none';
        }

        function saveApiKey() {
            const input = document.getElementById('api-key-input');
            const key = (input.value || '').trim();
            const errEl = document.getElementById('modal-err');

            if (!key) {
                errEl.textContent = '[!] Please enter a valid Hypixel API key.';
                errEl.style.display = 'block';
                return;
            }

            localStorage.setItem('hypixel_api_key', key);
            closeApiKeyModal();
            // Carry on with the lookup that asked for the key
            if (document.getElementById('craft-username').value.trim()) {
                loadPlayerProfiles();
            }
        }

        function triggerStarPopupIfNeeded() {
            if (localStorage.getItem('has_dismissed_star_popup') === 'true') return;
            const popup = document.getElementById('star-popup');
            if (popup) {
                setTimeout(() => {
                    popup.style.display = 'block';
                }, 600);
            }
        }

        function closeStarPopup() {
            const popup = document.getElementById('star-popup');
            if (popup) popup.style.display = 'none';
            localStorage.setItem('has_dismissed_star_popup', 'true');
        }

        function switchModule(mod) {
            currentModule = mod;
            activeFilterCategory = 'all';
            document.getElementById('fi').value = '';

            ['shards', 'books', 'portfolio', 'crafts', 'essence'].forEach(m => {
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

        function updateShardStats() {
            if (!fusionData) return;
            const ns = Object.keys(fusionData.shards).length;
            const totalCombos = Object.values(fusionData.recipes).reduce((acc, q) => 
                acc + Object.values(q).reduce((a2, p) => a2 + p.length, 0), 0);
            document.getElementById('stat-meta1').innerHTML = `Shards: <b>${ns}</b>`;
            document.getElementById('stat-meta2').innerHTML = `Recipes: <b>${totalCombos.toLocaleString()}</b>`;
        }

        function updateBookStats() {
            const nb = Object.keys(bookPrices).length;
            document.getElementById('stat-meta1').innerHTML = `Enchants: <b>${nb || '155'}</b>`;
            document.getElementById('stat-meta2').innerHTML = `Type: <b>Anvil Combiner</b>`;
        }

        function updatePortfolioStats() {
            document.getElementById('stat-meta1').innerHTML = `Algorithm: <b>Beam Search + Marginal Gain</b>`;
            document.getElementById('stat-meta2').innerHTML = `Friction: <b>Queue Delay & Hard Caps</b>`;
        }

        function updateCraftStats() {
            const nc = craftRecipesData ? Object.keys(craftRecipesData).length : 1852;
            const profStr = activeMemberData ? `Profile: <b>${getActiveProfileCuteName()}</b>` : `Database: <b>${nc} Recipes</b>`;
            document.getElementById('stat-meta1').innerHTML = profStr;
            document.getElementById('stat-meta2').innerHTML = activeMemberData ? `Unlocks: <b>Filter Active</b>` : `Type: <b>Synced Recipes</b>`;
        }

        function updateEssenceStats() {
            const shops = new Set(Object.values(essenceRecipes).map(r => r.shop));
            document.getElementById('stat-meta1').innerHTML = `Shops: <b>${shops.size}</b>`;
            document.getElementById('stat-meta2').innerHTML = `Type: <b>Essence Arbitrage</b>`;
        }


        function setMaxTime(val) {
            cfg.maxTotalTime = parseTimeInput(val);
            recompute();
        }

        function copyToClipboard(text, btn, originalText) {
            if (!navigator.clipboard) {
                const el = document.createElement('textarea');
                el.value = String(text);
                document.body.appendChild(el);
                el.select();
                document.execCommand('copy');
                document.body.removeChild(el);
            } else {
                navigator.clipboard.writeText(String(text));
            }
            btn.classList.add('copied');
            btn.textContent = 'Copied!';
            setTimeout(() => {
                btn.classList.remove('copied');
                btn.textContent = originalText;
            }, 1400);
        }

        
    /* ─── Shard Fusion Algorithms ─────────────────────────────── */



