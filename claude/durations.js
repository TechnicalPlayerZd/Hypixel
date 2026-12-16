/* Fill-time estimates for crafts and essence */

/* ─── Durations Calculation Helper for Crafts & Essence ──────── */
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
            const fillHours = (mat.qty / Math.max(0.5, po.hourly_instasell * ORDER_FILL_SHARE)) + queueDelay;
            if (fillHours > maxBuyHours) maxBuyHours = fillHours;
        }
    }

    let sellHours = 0;
    if (!isInstaSell && outProd) {
        const po = parseOrderBook(outProd);
        const queueDelay = po.sell_queue_depth / Math.max(1.0, po.hourly_instabuy);
        sellHours = (outQty / Math.max(0.5, po.hourly_instabuy * ORDER_FILL_SHARE)) + queueDelay;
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
