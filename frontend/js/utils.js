function parseNumberInput(valStr) {
    if (!valStr) return 0;
    const cleaned = String(valStr).trim().toLowerCase().replace(/[,$\s]/g, '').replace('coins', '');
    let mult = 1.0;
    let num = cleaned;
    if (cleaned.endsWith('b')) { mult = 1e9; num = cleaned.slice(0, -1); }
    else if (cleaned.endsWith('m')) { mult = 1e6; num = cleaned.slice(0, -1); }
    else if (cleaned.endsWith('k')) { mult = 1e3; num = cleaned.slice(0, -1); }
    return (parseFloat(num) || 0) * mult;
}

function parseTimeInput(valStr) {
    if (!valStr) return null;
    const cleaned = String(valStr).trim().toLowerCase();
    if (['none', 'unlimited', 'no', '0', 'all', ''].includes(cleaned)) return null;

    if (cleaned.endsWith('mins') || cleaned.endsWith('min')) {
        return (parseFloat(cleaned.replace(/[a-z]/g, '')) || 0) / 60.0;
    } else if (cleaned.endsWith('m')) {
        return (parseFloat(cleaned.slice(0, -1)) || 0) / 60.0;
    } else if (cleaned.endsWith('days') || cleaned.endsWith('day') || cleaned.endsWith('d')) {
        return (parseFloat(cleaned.replace(/[a-z]/g, '')) || 0) * 24.0;
    } else if (cleaned.endsWith('hrs') || cleaned.endsWith('hr') || cleaned.endsWith('h')) {
        return parseFloat(cleaned.replace(/[a-z]/g, '')) || 0;
    } else {
        return parseFloat(cleaned) || 0;
    }
}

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
