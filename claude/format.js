/* Formatting helpers */

/* ─── Helpers ─────────────────────────────────────────────── */
function fmt(n) {
    if (n === undefined || n === null || isNaN(n)) return '0';
    const a = Math.abs(n);
    if (a >= 1e9) return (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return (n / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return (n / 1e3).toFixed(1) + 'K';
    return Math.round(n).toLocaleString();
}

function formatCoins(val) {
    if (val === undefined || val === null || isNaN(val)) return '0';
    const a = Math.abs(val);
    if (a >= 100000) return val.toLocaleString(undefined, { maximumFractionDigits: 0 });
    if (a >= 1000) return val.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatDuration(hours) {
    if (hours <= 0) return '< 5s';
    if (hours < (1.0 / 60.0)) {
        const secs = Math.max(1, Math.round(hours * 3600));
        return `~${secs} sec${secs !== 1 ? 's' : ''}`;
    }
    if (hours < 1.0) {
        const mins = Math.max(1, Math.round(hours * 60));
        return `~${mins} min${mins !== 1 ? 's' : ''}`;
    }
    if (hours < 24.0) {
        return `~${hours.toFixed(1)} hrs`;
    }
    const days = hours / 24.0;
    return `~${days.toFixed(1)} days (${hours.toFixed(0)}h)`;
}

function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function formatEnchantName(raw) {
    return raw.split('_').map(w => /^\d+$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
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
    return productId.split('_').map(w => /^\d+$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}
