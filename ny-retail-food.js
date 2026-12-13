// Actor #4 config - NY State Retail Food Stores (Agriculture & Markets licenses) (data.ny.gov/9a8c-vfzj)
const num = (v) => (v == null || v === '' ? null : Number(v));
const clean = (s) => (s ? String(s).replace(/#+\s*$/, '').replace(/\s+/g, ' ').trim() : '');

export const CONFIG = {
    sourceName: 'NYS Department of Agriculture & Markets - Retail Food Stores',
    sourceUrl: 'https://data.ny.gov/Economic-Development/Retail-Food-Stores/9a8c-vfzj',
    domain: 'data.ny.gov',
    datasetId: '9a8c-vfzj',
    order: 'license_number',
    pageSize: 1000,
    chargeEventName: 'result-item',
    dedupeKey: (r) => r.license_number,
    buildWhere(input, q) {
        const w = [];
        if (input.counties?.length) w.push('upper(county) in (' + q.list(input.counties, (c) => c.toUpperCase().replace(/ COUNTY$/, '')) + ')');
        if (input.cities?.length) w.push('upper(city) in (' + q.list(input.cities, (c) => c.toUpperCase()) + ')');
        if (input.zipCodes?.length) w.push('zip_code in (' + q.list(input.zipCodes, (z) => String(z).slice(0, 5)) + ')');
        if (input.nameContains) w.push('(upper(entity_name) like ' + q.like(input.nameContains) + ' OR upper(dba_name) like ' + q.like(input.nameContains) + ')');
        if (Number(input.minSquareFootage) > 0) w.push('square_footage >= ' + Number(input.minSquareFootage));
        if (Number(input.maxSquareFootage) > 0) w.push('square_footage <= ' + Number(input.maxSquareFootage));
        if (input.establishmentTypeCodes?.length) w.push('(' + input.establishmentTypeCodes.map((c) => 'upper(estab_type) like ' + q.like(String(c).trim().slice(0, 1))).join(' OR ') + ')');
        return w;
    },
    transform(r) {
        const c = r.georeference?.coordinates;
        return {
            businessName: r.dba_name || r.entity_name || null,
            ownerEntityName: r.entity_name ?? null,
            dbaName: r.dba_name ?? null,
            licenseNumber: r.license_number ?? null,
            establishmentTypeCodes: r.estab_type ? [...new Set(String(r.estab_type).split(',').map((s) => s.trim()).filter(Boolean))] : [],
            squareFootage: num(r.square_footage),
            streetAddress: [clean(r.street_number), clean(r.street_name)].filter(Boolean).join(' ') || null,
            addressLine2: clean(r.address_line_2) || null,
            city: r.city ?? null,
            state: r.state ?? null,
            zipCode: r.zip_code ?? null,
            county: r.county ?? null,
            latitude: c ? c[1] : null,
            longitude: c ? c[0] : null,
            operationType: r.operation_type ?? null,
            source: 'data.ny.gov/9a8c-vfzj',
        };
    },
    delta: { storeName: 'ny-retail-food-delta', key: (i) => i.licenseNumber, maxKeys: 100000 },
};
