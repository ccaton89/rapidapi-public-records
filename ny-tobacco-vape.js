// Actor #3 config - NY State Registered Retail Dealers of Cigarettes, Tobacco & Vapor Products (data.ny.gov/55xf-9jat)
const day = (v) => (v ? String(v).slice(0, 10) : null);

export const CONFIG = {
    sourceName: 'NYS Department of Taxation - Registered Retail Dealers of Cigarettes, Tobacco and Vapor Products',
    sourceUrl: 'https://data.ny.gov/Government-Finance/Registered-Retail-Dealers-of-Cigarettes-and-Tobacc/55xf-9jat',
    domain: 'data.ny.gov',
    datasetId: '55xf-9jat',
    order: 'cor_id, cor_seq_nmbr, cig_vape',
    pageSize: 1000,
    chargeEventName: 'result-item',
    dedupeKey: (r) => [r.cor_id, r.cor_seq_nmbr, r.cig_vape].join('|'),
    buildWhere(input, q) {
        const w = [];
        const types = (input.productTypes ?? []).map((t) => String(t).toUpperCase()).filter((t) => t === 'CIG' || t === 'VAPE');
        if (types.length === 1) w.push("cig_vape = '" + types[0] + "'");
        if (input.cities?.length) w.push('upper(phys_city_adr) in (' + q.list(input.cities, (c) => c.toUpperCase()) + ')');
        if (input.zipCodes?.length) w.push('phys_zip_5_adr in (' + q.list(input.zipCodes, (z) => String(z).slice(0, 5)) + ')');
        if (input.zipPrefixes?.length) w.push('(' + input.zipPrefixes.map((p) => 'phys_zip_5_adr like ' + q.str(String(p).replace(/\D/g, '') + '%')).join(' OR ') + ')');
        if (input.nameContains) w.push('(upper(last_or_bus_name) like ' + q.like(input.nameContains) + ' OR upper(dba_name) like ' + q.like(input.nameContains) + ')');
        if (input.newYorkOnly !== false) w.push("phys_state_adr = 'NY'");
        if (input.suspensionStatus === 'active') w.push("(susp_beg_dt IS NULL OR susp_end_dt < '" + q.today + "T00:00:00' OR susp_beg_dt > '" + q.today + "T23:59:59')");
        if (input.suspensionStatus === 'suspended') w.push("(susp_beg_dt <= '" + q.today + "T23:59:59' AND (susp_end_dt IS NULL OR susp_end_dt >= '" + q.today + "T00:00:00'))");
        return w;
    },
    // one record per retail location (cigarette + vapor registrations merged)
    groupBy: () => (r) => r.cor_id + '|' + r.cor_seq_nmbr,
    transform(r) {
        const c = r.georeference?.coordinates;
        return {
            businessName: r.dba_name || r.last_or_bus_name || null,
            legalName: r.last_or_bus_name ?? null,
            dbaName: r.dba_name ?? null,
            sellsCigarettesTobacco: r.cig_vape === 'CIG',
            sellsVaporProducts: r.cig_vape === 'VAPE',
            address: r.phys_ln_2_adr ?? null,
            city: r.phys_city_adr ?? null,
            state: r.phys_state_adr ?? null,
            zipCode: r.phys_zip_5_adr ?? null,
            latitude: c ? c[1] : null,
            longitude: c ? c[0] : null,
            registrationId: r.cor_id ?? null,
            locationSequence: r.cor_seq_nmbr ?? null,
            suspensionStart: day(r.susp_beg_dt),
            suspensionEnd: day(r.susp_end_dt),
            source: 'data.ny.gov/55xf-9jat',
        };
    },
    merge(item, r) {
        if (r.cig_vape === 'CIG') item.sellsCigarettesTobacco = true;
        if (r.cig_vape === 'VAPE') item.sellsVaporProducts = true;
        if (!item.dbaName && r.dba_name) { item.dbaName = r.dba_name; item.businessName = r.dba_name; }
        if (!item.suspensionStart && r.susp_beg_dt) { item.suspensionStart = day(r.susp_beg_dt); item.suspensionEnd = day(r.susp_end_dt); }
    },
    finalize(item) {
        const today = new Date().toISOString().slice(0, 10);
        item.currentlySuspended = !!(item.suspensionStart && item.suspensionStart <= today && (!item.suspensionEnd || item.suspensionEnd >= today));
        return item;
    },
    delta: { storeName: 'ny-tobacco-vape-delta', key: (i) => i.registrationId + '|' + i.locationSequence + '|' + (i.sellsCigarettesTobacco ? 'C' : '') + (i.sellsVaporProducts ? 'V' : ''), maxKeys: 100000 },
};
