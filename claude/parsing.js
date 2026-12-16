/* Input parsing */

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
