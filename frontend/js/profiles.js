/* ─── Player Profiles and Recipe Unlocks ──────────────── */

        async function loadPlayerProfiles(showStatusAlert = true) {
            const userInput = document.getElementById('craft-username');
            const username = (userInput?.value || '').trim();
            const apiKey = getApiKey();

            if (!username) {
                clearPlayerProfile();
                return;
            }

            if (!apiKey) {
                openApiKeyModal('A Hypixel API key is required to look up player profiles.');
                return;
            }

            if (showStatusAlert) setStatus(`Looking up player <b>${esc(username)}</b>...`);

            try {
                // 1. Resolve UUID using PlayerDB or Mojang API
                let uuid = null;
                try {
                    const mojangResp = await fetch(`https://playerdb.co/api/player/minecraft/${encodeURIComponent(username)}`);
                    if (mojangResp.ok) {
                        const mData = await mojangResp.json();
                        uuid = mData.data?.player?.raw_id || mData.data?.player?.id;
                    }
                } catch (_) {}

                if (!uuid) {
                    // Fallback to Hypixel player endpoint
                    const hpResp = await fetch(`https://api.hypixel.net/v2/player?name=${encodeURIComponent(username)}`, {
                        headers: { 'API-Key': apiKey }
                    });
                    if (hpResp.ok) {
                        const hpData = await hpResp.json();
                        uuid = hpData.player?.uuid;
                    }
                }

                if (!uuid) {
                    throw new Error(`Could not find Minecraft UUID for "${username}"`);
                }

                playerUuid = uuid.replace(/-/g, '');
                localStorage.setItem('craft_username', username);

                // 2. Fetch Skyblock Profiles
                const profResp = await fetch(`https://api.hypixel.net/v2/skyblock/profiles?uuid=${playerUuid}`, {
                    headers: { 'API-Key': apiKey }
                });

                if (!profResp.ok) {
                    // Stay quiet on the automatic lookup at page load, only prompt when the user asked
                    if ((profResp.status === 403 || profResp.status === 401) && showStatusAlert) {
                        openApiKeyModal('Invalid or expired Hypixel API key. Please check your key from https://developer.hypixel.net');
                    }
                    throw new Error(`Hypixel Profiles API HTTP ${profResp.status}`);
                }

                const profData = await profResp.json();
                playerProfiles = profData.profiles || [];

                if (!playerProfiles.length) {
                    throw new Error(`No Skyblock profiles found for ${username}`);
                }

                // Populate profile dropdown
                const selectEl = document.getElementById('craft-profile-select');
                selectEl.innerHTML = '';

                let defaultProfile = playerProfiles.find(p => p.selected) || playerProfiles[0];
                const storedProfId = localStorage.getItem('craft_profile_id');
                if (storedProfId && playerProfiles.some(p => p.profile_id === storedProfId)) {
                    defaultProfile = playerProfiles.find(p => p.profile_id === storedProfId);
                }

                playerProfiles.forEach(p => {
                    const opt = document.createElement('option');
                    opt.value = p.profile_id;
                    const cute = p.cute_name || 'Profile';
                    opt.textContent = `${cute}${p.selected ? ' ★' : ''}`;
                    if (p.profile_id === defaultProfile.profile_id) opt.selected = true;
                    selectEl.appendChild(opt);
                });

                activeProfileId = defaultProfile.profile_id;
                localStorage.setItem('craft_profile_id', activeProfileId);
                setActiveMemberFromProfile(defaultProfile);

                document.getElementById('ctrl-group-craft-prof').style.display = 'flex';
                updateCraftStats();
                recompute();

                setStatus(`<span class="g">[OK] Loaded ${playerProfiles.length} profiles for <b>${esc(username)}</b> (Active: ${esc(defaultProfile.cute_name || 'Profile')})</span>`);
            } catch (err) {
                setStatus(`<span class="r">Player Profile Error: ${esc(err.message)}</span>`);
            }
        }

        function setActiveMemberFromProfile(profile) {
            if (!profile || !profile.members) {
                activeMemberData = null;
                return;
            }
            const member = profile.members[playerUuid] || Object.values(profile.members)[0];
            if (!member) {
                activeMemberData = null;
                return;
            }

            const unlockedCollTiers = new Set(member.unlocked_coll_tiers || []);
            const collections = member.collection || {};
            const slayerQuests = member.slayer?.slayer_quests || member.slayer_bosses || {};

            activeMemberData = {
                profile_id: profile.profile_id,
                cute_name: profile.cute_name || 'Profile',
                unlockedCollTiers,
                collections,
                slayerQuests
            };
        }

        function onProfileChanged() {
            const selectEl = document.getElementById('craft-profile-select');
            const chosenId = selectEl.value;
            const chosenProfile = playerProfiles.find(p => p.profile_id === chosenId);
            if (chosenProfile) {
                activeProfileId = chosenId;
                localStorage.setItem('craft_profile_id', activeProfileId);
                setActiveMemberFromProfile(chosenProfile);
                updateCraftStats();
                recompute();
                setStatus(`Switched to profile: <span class="y"><b>${esc(chosenProfile.cute_name || 'Profile')}</b></span>`);
            }
        }

        function clearPlayerProfile() {
            playerUuid = null;
            playerProfiles = [];
            activeProfileId = null;
            activeMemberData = null;
            localStorage.removeItem('craft_username');
            localStorage.removeItem('craft_profile_id');
            const userInput = document.getElementById('craft-username');
            if (userInput) userInput.value = '';
            document.getElementById('ctrl-group-craft-prof').style.display = 'none';
            updateCraftStats();
            recompute();
            setStatus(`Cleared player profile. Showing all craft recipes.`);
        }

        function toggleUnlockedOnlyFilter() {
            unlockedOnlyFilter = !unlockedOnlyFilter;
            const btn = document.getElementById('craft-unlock-filter-btn');
            if (btn) {
                btn.className = 'btn' + (unlockedOnlyFilter ? ' active b' : '');
                btn.textContent = unlockedOnlyFilter ? '🔒 Unlocked: ON' : '🔒 Unlocked: OFF';
            }
            recompute();
        }

        function getActiveProfileCuteName() {
            if (!activeMemberData) return '';
            return activeMemberData.cute_name || 'Profile';
        }

        function isRecipeUnlocked(recipe) {
            if (!activeMemberData || !unlockedOnlyFilter) return true;
            const req = recipe.requirement;
            if (!req) return true; // Default vanilla/standard crafts are unlocked

            const { unlockedCollTiers, collections, slayerQuests } = activeMemberData;

            if (req.type === 'collection') {
                if (req.tier_code && unlockedCollTiers.has(req.tier_code)) return true;
                if (req.collection_id && (collections[req.collection_id] || 0) >= (req.amount_required || 0)) return true;
                return false;
            }

            if (req.type === 'slayer') {
                const stype = req.slayer_type;
                const reqLvl = req.level;
                const sData = slayerQuests[stype] || {};
                const claimed = sData.claimed_levels || {};
                if (claimed[`level_${reqLvl}`] || claimed[`level_${reqLvl}_special`]) return true;
                if (sData.xp && getSlayerLevelFromXp(stype, sData.xp) >= reqLvl) return true;
                return false;
            }

            return true;
        }

        function getSlayerLevelFromXp(type, xp) {
            return (slayerXp[type] || []).filter(needed => xp >= needed).length;
        }

        
