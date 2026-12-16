/* Recipe data freshness */

/* ─── Data Freshness ──────────────────────────────────────── */
function formatDataAge(ms) {
    const hours = ms / 3600000;
    if (hours < 1) return 'under 1h ago';
    if (hours < 48) return `${Math.floor(hours)}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
}

// Recipes come from community projects, so say so when they might be behind the game.
function updateDataStatus() {
    const warnings = [];
    const label = document.getElementById('sb-data');

    if (dataManifest?.syncedAt) {
        const syncedAt = new Date(dataManifest.syncedAt);
        const age = Date.now() - syncedAt.getTime();
        label.textContent = `RECIPES SYNCED ${formatDataAge(age)}`;
        label.title = `Synced ${syncedAt.toLocaleString()} for SkyBlock ${dataManifest.gameVersion}`;
        if (age > DATA_STALE_HOURS * 3600000) {
            warnings.push(`Recipe and fusion data last synced ${formatDataAge(age)}, so automatic updates may have stopped. Check recipes in-game before buying.`);
        }
    } else {
        label.textContent = 'RECIPES SYNCED: UNKNOWN';
        warnings.push("Couldn't check when recipe and fusion data last synced. Check recipes in-game before buying.");
    }

    if (fusionData) {
        const known = new Set(Object.values(fusionData.shards).map(s => s.internal_id));
        const unknown = Object.keys(productsData).filter(id => id.startsWith('SHARD_') && !known.has(id));
        if (unknown.length) {
            const names = unknown.map(id => cleanItemName(id.replace('SHARD_', ''))).join(', ');
            warnings.push(`${unknown.length === 1 ? 'A shard' : `${unknown.length} shards`} on the Bazaar ${unknown.length === 1 ? 'has' : 'have'} no fusion data yet, so flips using ${unknown.length === 1 ? 'it are' : 'them are'} missing: ${names}.`);
        }
    }

    const el = document.getElementById('data-warning');
    el.innerHTML = warnings.map(w => `<div>[!] ${esc(w)}</div>`).join('');
    el.style.display = warnings.length ? 'block' : 'none';
}
