/* Order book parsing and weighted pricing */

/* ─── Price Builders ──────────────────────────────────────── */
function parseOrderBook(prod) {
    const qs = prod.quick_status || {};
    const ss = prod.sell_summary || [];
    const bs = prod.buy_summary || [];

    const buy_order_p = ss.length > 0 ? ss[0].pricePerUnit : (qs.sellPrice || 0);
    const sell_offer_p = bs.length > 0 ? bs[0].pricePerUnit : (qs.buyPrice || 0);

    const buy_moving_week = qs.buyMovingWeek || 0;
    const sell_moving_week = qs.sellMovingWeek || 0;

    const hourly_instasell = sell_moving_week > 0 ? (sell_moving_week / HOURS_PER_WEEK) : 1.0;
    const hourly_instabuy  = buy_moving_week > 0 ? (buy_moving_week / HOURS_PER_WEEK) : 1.0;

    const buy_queue_depth = ss.slice(0, 3).reduce((acc, o) => acc + (o.amount || 0), 0);
    const sell_queue_depth = bs.slice(0, 3).reduce((acc, o) => acc + (o.amount || 0), 0);

    const total_buy_avail = bs.reduce((acc, o) => acc + (o.amount || 0), 0);
    const total_sell_avail = ss.reduce((acc, o) => acc + (o.amount || 0), 0);

    return {
        buy_order_p,
        sell_offer_p,
        buy_summary: bs,
        sell_summary: ss,
        total_buy_avail,
        total_sell_avail,
        buy_moving_week,
        sell_moving_week,
        hourly_instasell,
        hourly_instabuy,
        buy_queue_depth,
        sell_queue_depth,
        volume: sell_moving_week + buy_moving_week
    };
}

function buildShardPriceMap(products) {
    const map = {};
    for (const [id, prod] of Object.entries(products)) {
        if (!id.startsWith('SHARD_')) continue;
        const p = parseOrderBook(prod);
        if (p.buy_order_p > 0 || p.sell_offer_p > 0) {
            map[id] = p;
        }
    }
    return map;
}

function buildBookPriceMap(products) {
    const map = {};
    for (const [id, prod] of Object.entries(products)) {
        if (!id.startsWith('ENCHANTMENT_')) continue;
        const parts = id.replace('ENCHANTMENT_', '').split('_');
        const lvlStr = parts[parts.length - 1];
        if (!/^\d+$/.test(lvlStr)) continue;

        const lvl = parseInt(lvlStr, 10);
        const enchantKey = parts.slice(0, -1).join('_').toLowerCase();

        if (!map[enchantKey]) map[enchantKey] = {};
        const p = parseOrderBook(prod);
        p.pid = id;
        p.level = lvl;
        map[enchantKey][lvl] = p;
    }
    return map;
}

function calculateWeightedInstaBuy(buy_summary, required_qty) {
    if (!buy_summary || required_qty <= 0) return { avgPrice: 0, filledQty: 0 };
    let accumCost = 0.0;
    let accumQty = 0;

    for (const order of buy_summary) {
        const avail = order.amount || 0;
        const price = order.pricePerUnit || 0.0;
        const take = Math.min(avail, required_qty - accumQty);
        accumCost += take * price;
        accumQty += take;
        if (accumQty >= required_qty) break;
    }

    if (accumQty === 0) return { avgPrice: 0, filledQty: 0 };
    return {
        avgPrice: accumCost / accumQty,
        filledQty: accumQty,
        totalCost: accumCost
    };
}

function calculateWeightedInstaSell(sell_summary, required_qty) {
    if (!sell_summary || required_qty <= 0) return { avgPrice: 0, filledQty: 0 };
    let accumRev = 0.0;
    let accumQty = 0;

    for (const order of sell_summary) {
        const avail = order.amount || 0;
        const price = order.pricePerUnit || 0.0;
        const take = Math.min(avail, required_qty - accumQty);
        accumRev += take * price;
        accumQty += take;
        if (accumQty >= required_qty) break;
    }

    if (accumQty === 0) return { avgPrice: 0, filledQty: 0 };
    return {
        avgPrice: accumRev / accumQty,
        filledQty: accumQty,
        totalRev: accumRev
    };
}
