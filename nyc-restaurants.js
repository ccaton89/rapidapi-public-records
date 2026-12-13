// Actor #2 config - NYC DOHMH Restaurant Inspection Results (data.cityofnewyork.us/43nn-pn8j)
const num = (v) => (v == null || v === '' ? null : Number(v));
const day = (v) => (v ? String(v).slice(0, 10) : null);
const phone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6) : (p || null); };
const NEW_DATE = '1900-01-01T00:00:00';

export const CONFIG = {
    sourceName: 'NYC Department of Health - Restaurant Inspection Results',
    sourceUrl: 'https://data.cityofnewyork.us/Health/DOHMH-New-York-City-Restaurant-Inspection-Results/43nn-pn8j',
    domain: 'data.cityofnewyork.us',
    datasetId: '43nn-pn8j',
    order: (input) => (input.newRestaurantsOnly ? 'camis DESC, violation_code' : 'inspection_date DESC, camis, inspection_type, violation_code'),
    pageSize: 1000,
    chargeEventName: 'result-item',
    dedupeKey: (r) => [r.camis, r.inspection_date, r.inspection_type, r.violation_code, r.violation_description].join('|'),
    buildWhere(input, q) {
        const w = [];
        if (input.newRestaurantsOnly) {
            w.push("inspection_date = '" + NEW_DATE + "'");
        } else {
            if (input.inspectedFrom) w.push("inspection_date >= '" + q.date(input.inspectedFrom) + "'");
            else w.push("inspection_date > '" + NEW_DATE + "'");
            if (input.inspectedTo) w.push("inspection_date <= '" + q.date(input.inspectedTo, true) + "'");
        }
        if (input.boroughs?.length) w.push('upper(boro) in (' + q.list(input.boroughs, (b) => b.toUpperCase()) + ')');
        if (input.zipCodes?.length) w.push('zipcode in (' + q.list(input.zipCodes, (z) => String(z).slice(0, 5)) + ')');
        if (input.cuisines?.length) w.push('(' + input.cuisines.map((c) => 'upper(cuisine_description) like ' + q.like(c)).join(' OR ') + ')');
        if (input.nameContains) w.push('upper(dba) like ' + q.like(input.nameContains));
        if (Number(input.minScore) > 0) w.push('score >= ' + Number(input.minScore));
        return w;
    },
    groupBy: (input) => (input.oneRowPerViolation ? null : (r) => [r.camis, r.inspection_date, r.inspection_type].join('|')),
    transform(r) {
        return {
            restaurantName: r.dba ?? null,
            camis: r.camis ?? null,
            phone: phone(r.phone),
            cuisine: r.cuisine_description ?? null,
            borough: r.boro ?? null,
            address: [r.building, r.street].filter(Boolean).join(' ').trim() || null,
            zipCode: r.zipcode ?? null,
            inspectionDate: r.inspection_date?.startsWith('1900') ? null : day(r.inspection_date),
            notYetInspected: !!r.inspection_date?.startsWith('1900'),
            inspectionType: r.inspection_type ?? null,
            action: r.action ?? null,
            score: num(r.score),
            grade: r.grade ?? null,
            gradeDate: day(r.grade_date),
            criticalViolationCount: r.critical_flag === 'Critical' ? 1 : 0,
            violationCount: r.violation_code ? 1 : 0,
            violations: r.violation_code ? [{ code: r.violation_code, description: r.violation_description ?? null, critical: r.critical_flag === 'Critical' }] : [],
            latitude: num(r.latitude) || null,
            longitude: num(r.longitude) || null,
            bbl: r.bbl ?? null,
            bin: r.bin ?? null,
            communityBoard: r.community_board ?? null,
            councilDistrict: r.council_district ?? null,
            recordDate: day(r.record_date),
            source: 'data.cityofnewyork.us/43nn-pn8j',
        };
    },
    merge(item, r) {
        if (r.violation_code) {
            item.violations.push({ code: r.violation_code, description: r.violation_description ?? null, critical: r.critical_flag === 'Critical' });
            item.violationCount += 1;
            if (r.critical_flag === 'Critical') item.criticalViolationCount += 1;
        }
        if (!item.grade && r.grade) { item.grade = r.grade; item.gradeDate = day(r.grade_date); }
        if (item.score == null && r.score) item.score = num(r.score);
    },
    postFilter(item, input) {
        if (input.grades?.length && !input.grades.map((g) => g.toUpperCase()).includes(String(item.grade || '').toUpperCase())) return false;
        if (input.criticalOnly && item.criticalViolationCount === 0) return false;
        return true;
    },
};
