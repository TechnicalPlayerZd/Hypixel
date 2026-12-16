// UI controls and filters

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

        function setBatchQty(qty) {
            const val = Math.max(1, parseInt(qty, 10) || 1);
            cfg.batchQty = val;
            const input = document.getElementById('batch-qty');
            if (input && parseInt(input.value, 10) !== val && qty !== '') input.value = val;

            document.getElementById('stat-batch-val').textContent = `${val} units`;
            recompute();
        }

        function applyPreset(preset) {
            if (preset === 'insta') {
                cfg.inputMode = 'instabuy';
                cfg.outputMode = 'instasell';
                document.getElementById('preset-insta').className = 'btn active b';
                document.getElementById('preset-buyorder').className = 'btn';
            } else {
                cfg.inputMode = 'buy_order';
                cfg.outputMode = 'sell_order';
                document.getElementById('preset-buyorder').className = 'btn active g';
                document.getElementById('preset-insta').className = 'btn';
            }
            updateToggles();
            recompute();
        }

        function updateToggles() {
            const ib = document.getElementById('btn-instabuy');
            const bo = document.getElementById('btn-buyorder');
            const so = document.getElementById('btn-sellorder');
            const is = document.getElementById('btn-instasell');

            if (ib) ib.className = 'btn' + (cfg.inputMode === 'instabuy' ? ' active b' : '');
            if (bo) bo.className = 'btn' + (cfg.inputMode === 'buy_order' ? ' active g' : '');
            if (so) so.className = 'btn' + (cfg.outputMode === 'sell_order' ? ' active p' : '');
            if (is) is.className = 'btn' + (cfg.outputMode === 'instasell' ? ' active b' : '');
        }

        function setInputMode(mode) {
            cfg.inputMode = mode;
            updateToggles();
            recompute();
        }

        function setOutputMode(mode) {
            cfg.outputMode = mode;
            updateToggles();
            recompute();
        }

        function setBazaarTax(pct) {
            const value = parseFloat(pct);
            if (!(value >= 0 && value <= 100)) return;
            BAZAAR_TAX = value / 100;
            localStorage.setItem('bazaar_tax_pct', String(value));
            recompute();
        }

        function setSortBy(sort) {
            cfg.sortBy = sort;
            ['percent', 'profit', 'fusions', 'time'].forEach(k => {
                const b = document.getElementById(`btn-${k}`);
                if (b) b.className = 'btn' + (sort === k ? ' active' : '');
            });
            recompute();
        }

        function setFilterCategory(cat, btn) {
            activeFilterCategory = cat;
            const containerMap = {
                'shards': 'filter-group-shards',
                'books': 'filter-group-books',
                'crafts': 'filter-group-crafts',
                'essence': 'filter-group-essence'
            };
            const contId = containerMap[currentModule];
            if (contId) {
                const container = document.getElementById(contId);
                if (container) container.querySelectorAll('.btn').forEach(p => p.classList.remove('active'));
            }
            btn.classList.add('active');
            renderCurrentModule();
        }

        
