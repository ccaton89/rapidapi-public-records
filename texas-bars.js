// Config-driven Socrata target. To clone Actor #2..#N, copy this folder,
// edit ONLY this file (+ input/dataset schema labels + README). src/socrata-core.js stays identical.
const TX_COUNTIES = ["Anderson","Andrews","Angelina","Aransas","Archer","Armstrong","Atascosa","Austin","Bailey","Bandera","Bastrop","Baylor","Bee","Bell","Bexar","Blanco","Borden","Bosque","Bowie","Brazoria","Brazos","Brewster","Briscoe","Brooks","Brown","Burleson","Burnet","Caldwell","Calhoun","Callahan","Cameron","Camp","Carson","Cass","Castro","Chambers","Cherokee","Childress","Clay","Cochran","Coke","Coleman","Collin","Collingsworth","Colorado","Comal","Comanche","Concho","Cooke","Coryell","Cottle","Crane","Crockett","Crosby","Culberson","Dallam","Dallas","Dawson","Deaf Smith","Delta","Denton","DeWitt","Dickens","Dimmit","Donley","Duval","Eastland","Ector","Edwards","Ellis","El Paso","Erath","Falls","Fannin","Fayette","Fisher","Floyd","Foard","Fort Bend","Franklin","Freestone","Frio","Gaines","Galveston","Garza","Gillespie","Glasscock","Goliad","Gonzales","Gray","Grayson","Gregg","Grimes","Guadalupe","Hale","Hall","Hamilton","Hansford","Hardeman","Hardin","Harris","Harrison","Hartley","Haskell","Hays","Hemphill","Henderson","Hidalgo","Hill","Hockley","Hood","Hopkins","Houston","Howard","Hudspeth","Hunt","Hutchinson","Irion","Jack","Jackson","Jasper","Jeff Davis","Jefferson","Jim Hogg","Jim Wells","Johnson","Jones","Karnes","Kaufman","Kendall","Kenedy","Kent","Kerr","Kimble","King","Kinney","Kleberg","Knox","Lamar","Lamb","Lampasas","La Salle","Lavaca","Lee","Leon","Liberty","Limestone","Lipscomb","Live Oak","Llano","Loving","Lubbock","Lynn","McCulloch","McLennan","McMullen","Madison","Marion","Martin","Mason","Matagorda","Maverick","Medina","Menard","Midland","Milam","Mills","Mitchell","Montague","Montgomery","Moore","Morris","Motley","Nacogdoches","Navarro","Newton","Nolan","Nueces","Ochiltree","Oldham","Orange","Palo Pinto","Panola","Parker","Parmer","Pecos","Polk","Potter","Presidio","Rains","Randall","Reagan","Real","Red River","Reeves","Refugio","Roberts","Robertson","Rockwall","Runnels","Rusk","Sabine","San Augustine","San Jacinto","San Patricio","San Saba","Schleicher","Scurry","Shackelford","Shelby","Sherman","Smith","Somervell","Starr","Stephens","Sterling","Stonewall","Sutton","Swisher","Tarrant","Taylor","Terrell","Terry","Throckmorton","Titus","Tom Green","Travis","Trinity","Tyler","Upshur","Upton","Uvalde","Val Verde","Van Zandt","Victoria","Walker","Waller","Ward","Washington","Webb","Wharton","Wheeler","Wichita","Wilbarger","Willacy","Williamson","Wilson","Winkler","Wise","Wood","Yoakum","Young","Zapata","Zavala"];
export const countyName = (code) => TX_COUNTIES[Number(code) - 1] ?? null;
export const countyCode = (name) => {
    const i = TX_COUNTIES.findIndex((c) => c.toLowerCase() === String(name).trim().toLowerCase().replace(/ county$/, ''));
    return i >= 0 ? String(i + 1) : null;
};

export const CONFIG = {
    sourceName: 'Texas Comptroller - Mixed Beverage Gross Receipts',
    sourceUrl: 'https://data.texas.gov/dataset/Mixed-Beverage-Gross-Receipts/naix-2893',
    domain: 'data.texas.gov',
    datasetId: 'naix-2893',
    dateField: 'obligation_end_date_yyyymmdd',
    // stable ordering so offset pagination never skips/duplicates
    order: 'obligation_end_date_yyyymmdd DESC, total_receipts DESC, taxpayer_number, location_number',
    pageSize: 1000,
    chargeEventName: 'result-item',
    dedupeKey: (r) => [r.taxpayer_number, r.location_number, r.tabc_permit_number, r.obligation_end_date_yyyymmdd].join('|'),

    // input -> SoQL $where clauses
    buildWhere(input, q) {
        const w = [];
        if (input.periodFrom) w.push(`obligation_end_date_yyyymmdd >= '${q.date(input.periodFrom)}'`);
        if (input.periodTo) w.push(`obligation_end_date_yyyymmdd <= '${q.date(input.periodTo, true)}'`);
        if (input.cities?.length) w.push(`upper(location_city) in (${input.cities.map((c) => q.str(c.toUpperCase())).join(',')})`);
        if (input.zipCodes?.length) w.push(`location_zip in (${input.zipCodes.map((z) => q.str(String(z).slice(0, 5))).join(',')})`);
        if (input.counties?.length) {
            const codes = input.counties.map(countyCode).filter(Boolean);
            const bad = input.counties.filter((c) => !countyCode(c));
            if (bad.length) q.log.warning(`Unknown Texas county name(s) ignored: ${bad.join(', ')}`);
            if (codes.length) w.push(`location_county in (${codes.map(q.str).join(',')})`);
        }
        if (input.nameContains) w.push(`(upper(location_name) like ${q.str('%' + input.nameContains.toUpperCase() + '%')} OR upper(taxpayer_name) like ${q.str('%' + input.nameContains.toUpperCase() + '%')})`);
        if (input.permitNumbers?.length) w.push(`tabc_permit_number in (${input.permitNumbers.map((p) => q.str(String(p).toUpperCase())).join(',')})`);
        const min = Number(input.minTotalReceipts ?? 0);
        if (min > 0) w.push(`total_receipts >= ${min}`);
        else if (!input.includeZeroReceipts) w.push('total_receipts > 0');
        if (input.newLocationsSince) w.push(`responsibility_begin_date_yyyymmdd >= '${q.date(input.newLocationsSince)}'`);
        return w;
    },

    // raw Socrata row -> clean output item
    transform(r) {
        const num = (v) => (v == null || v === '' ? null : Number(v));
        const day = (v) => (v ? String(v).slice(0, 10) : null);
        return {
            locationName: r.location_name ?? null,
            taxpayerName: r.taxpayer_name ?? null,
            tabcPermitNumber: r.tabc_permit_number ?? null,
            reportingPeriodEnd: day(r.obligation_end_date_yyyymmdd),
            totalReceipts: num(r.total_receipts),
            liquorReceipts: num(r.liquor_receipts),
            wineReceipts: num(r.wine_receipts),
            beerReceipts: num(r.beer_receipts),
            coverChargeReceipts: num(r.cover_charge_receipts),
            locationAddress: r.location_address ?? null,
            locationCity: r.location_city ?? null,
            locationState: r.location_state ?? null,
            locationZip: r.location_zip ?? null,
            locationCounty: countyName(r.location_county),
            insideCityLimits: r.inside_outside_city_limits_code_y_n === 'Y',
            locationOpenedDate: day(r.responsibility_begin_date_yyyymmdd),
            taxpayerNumber: r.taxpayer_number ?? null,
            locationNumber: r.location_number ?? null,
            taxpayerAddress: r.taxpayer_address ?? null,
            taxpayerCity: r.taxpayer_city ?? null,
            taxpayerState: r.taxpayer_state ?? null,
            taxpayerZip: r.taxpayer_zip ?? null,
            source: 'data.texas.gov/naix-2893',
        };
    },
};
