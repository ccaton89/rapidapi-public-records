// Actor #5 config - NYS Lottery Retailers (data.ny.gov/2vvn-pdyi) + Daily Retailer Sales by Game (data.ny.gov/xyvi-fbb9)
const num = (v) => (v == null || v === '' ? 0 : Math.round(Number(v) * 100) / 100);
const GAMES = {
    numbers_day: 'numbersMidday', numbers_eve: 'numbersEvening', win4_day: 'win4Midday', win4_eve: 'win4Evening',
    t5_day: 'take5Midday', t5_eve: 'take5Evening', pick10: 'pick10', lotto: 'lotto', mega: 'megaMillions', megaplier: 'megaplier',
    jtj: 'justTheJackpot', powerball: 'powerball', powerplay: 'powerPlay', doubleplay: 'doublePlay', c4l: 'cash4Life', m4l: 'millionaireForLife',
    quick_draw: 'quickDraw', qd_extra: 'quickDrawExtra', money_dots: 'moneyDots',
};
const OTHER = { ig_paid: 'instantGamesPaidUsd', ig_settles: 'instantGamesSettlementsUsd', draw_paid: 'drawPaidUsd' };
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const salesWhere = (input, q, nameField) => {
    const w = [];
    w.push('bus_day >= ' + q.str(q.date(input.dateFrom || daysAgo(30))));
    if (input.dateTo) w.push('bus_day <= ' + q.str(q.date(input.dateTo, true)));
    if (input.cities?.length) w.push('upper(buscity) in (' + q.list(input.cities, (c) => c.toUpperCase().trim()) + ')');
    if (input.zipCodes?.length) w.push('buszip in (' + q.list(input.zipCodes, (z) => String(z).slice(0, 5)) + ')');
    if (input.businessTypes?.length) w.push('upper(bustype) in (' + q.list(input.businessTypes, (c) => c.toUpperCase().trim()) + ')');
    if (input.nameContains) w.push('upper(busnm) like ' + q.like(input.nameContains));
    if (input.retailerIds?.length) w.push('agtno in (' + input.retailerIds.map((x) => Number(x)).filter(Number.isFinite).join(',') + ')');
    return w;
};
const salesRecord = (r, extra) => {
    const games = {}; let total = 0;
    for (const [k, name] of Object.entries(GAMES)) { games[name] = num(r[k]); total += games[name]; }
    const other = {}; for (const [k, name] of Object.entries(OTHER)) if (k in r) other[name] = num(r[k]);
    return {
        businessName: r.busnm ?? null,
        retailerId: r.agtno != null ? String(r.agtno) : null,
        businessType: r.bustype ?? null,
        chainCode: r.chain != null ? String(r.chain) : null,
        streetAddress: r.busaddr ?? null,
        city: r.buscity ?? null,
        state: 'NY',
        zipCode: r.buszip ?? null,
        ...extra,
        drawGameSalesUsd: Math.round(total * 100) / 100,
        quickDrawSalesUsd: Math.round((games.quickDraw + games.quickDrawExtra) * 100) / 100,
        salesByGameUsd: games,
        ...other,
        latitude: r.georeference?.coordinates?.[1] ?? null,
        longitude: r.georeference?.coordinates?.[0] ?? null,
        source: 'data.ny.gov/xyvi-fbb9',
    };
};
const minSales = (i, input) => !(Number(input.minTotalSalesUsd) > 0) || i.drawGameSalesUsd >= Number(input.minTotalSalesUsd);

export const CONFIG = {
    sourceName: 'New York State Gaming Commission - Lottery Retailers / Daily Retailer Sales by Game',
    sourceUrl: 'https://data.ny.gov/Government-Finance/Lottery-Daily-Retailer-Sales-By-Game-Beginning-20/xyvi-fbb9',
    domain: 'data.ny.gov',
    pageSize: 1000,
    chargeEventName: 'result-item',
    select(input) {
        const mode = input.mode || 'storeTotals';
        if (mode === 'retailers') return {
            sourceName: 'New York State Gaming Commission - NYS Lottery Retailers (directory)',
            sourceUrl: 'https://data.ny.gov/Government-Finance/NYS-Lottery-Retailers/2vvn-pdyi',
            datasetId: '2vvn-pdyi',
            order: 'retailer',
            dedupeKey: (r) => r.retailer,
            buildWhere(input, q) {
                const w = [];
                if (input.cities?.length) w.push('upper(city) in (' + q.list(input.cities, (c) => c.toUpperCase().trim()) + ')');
                if (input.zipCodes?.length) w.push('zip in (' + q.list(input.zipCodes, (z) => String(z).slice(0, 5)) + ')');
                if (input.nameContains) w.push('upper(name) like ' + q.like(input.nameContains));
                if (input.retailerIds?.length) w.push('retailer in (' + q.list(input.retailerIds, (x) => String(x).trim().padStart(6, '0')) + ')');
                if (input.quickDrawOnly) w.push("quick_draw = 'Y'");
                return w;
            },
            transform: (r) => ({
                businessName: r.name ?? null,
                retailerId: r.retailer != null ? String(r.retailer).replace(/^0+(?=\d)/, '') : null,
                streetAddress: r.street ?? null,
                city: r.city ?? null,
                state: r.state ?? 'NY',
                zipCode: r.zip ?? null,
                quickDrawRetailer: r.quick_draw === 'Y',
                latitude: r.latitude != null ? Number(r.latitude) : null,
                longitude: r.longitude != null ? Number(r.longitude) : null,
                source: 'data.ny.gov/2vvn-pdyi',
            }),
            postFilter: null,
            params: null,
            delta: { storeName: 'ny-lottery-retailers-delta', key: (i) => i.retailerId, maxKeys: 100000 },
        };
        if (mode === 'dailySales') return {
            datasetId: 'xyvi-fbb9',
            order: 'bus_day DESC, agtno',
            dedupeKey: (r) => r.bus_day + '|' + r.agtno,
            buildWhere: (input, q) => salesWhere(input, q),
            transform: (r) => salesRecord(r, { salesDate: r.bus_day ? r.bus_day.slice(0, 10) : null }),
            postFilter: minSales,
            params: null,
            delta: { storeName: 'ny-lottery-sales-delta', key: (i) => i.retailerId + '|' + i.salesDate, maxKeys: 300000 },
        };
        // storeTotals (default): server-side aggregation, one row per store for the period
        const cols = [...Object.keys(GAMES), ...Object.keys(OTHER)];
        return {
            datasetId: 'xyvi-fbb9',
            order: Object.keys(GAMES).map((c) => 'sum(' + c + ')').join('+') + ' DESC, agtno, busnm, busaddr',
            dedupeKey: (r) => r.agtno + '|' + r.busnm + '|' + r.busaddr,
            buildWhere: (input, q) => salesWhere(input, q),
            params: () => ({
                $select: 'agtno,busnm,busaddr,buscity,buszip,bustype,count(bus_day) as days,min(bus_day) as first_day,max(bus_day) as last_day,' + cols.map((c) => 'sum(' + c + ') as ' + c).join(','),
                $group: 'agtno,busnm,busaddr,buscity,buszip,bustype',
            }),
            transform: (r) => salesRecord(r, {
                periodStart: r.first_day ? r.first_day.slice(0, 10) : null,
                periodEnd: r.last_day ? r.last_day.slice(0, 10) : null,
                daysReported: Number(r.days ?? 0),
            }),
            postFilter: minSales,
            delta: null,
        };
    },
};
