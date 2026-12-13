// US Public Business Records REST API - zero dependencies (Node >= 20 built-in http + fetch).
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { querySocrata } from './socrata.js';
import { CONFIG as TEXAS_BARS } from './texas-bars.js';
import { CONFIG as NYC_RESTAURANTS } from './nyc-restaurants.js';
import { CONFIG as NY_TOBACCO } from './ny-tobacco-vape.js';
import { CONFIG as NY_FOOD } from './ny-retail-food.js';
import { CONFIG as NY_LOTTERY } from './ny-lottery.js';

const PORT = Number(process.env.PORT || 3000);
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 250;

class BadRequest extends Error { constructor(m) { super(m); this.status = 400; } }

// ---------- validators ----------
const text = (name, max = 80) => (v) => {
    const s = String(v).trim();
    if (!s || s.length > max || !/^[\p{L}\p{N} .,'&\-\/#()]+$/u.test(s)) throw new BadRequest('"' + name + '" must be 1-' + max + ' letters, numbers, spaces or basic punctuation');
    return s;
};
const zip5 = (name) => (v) => { const s = String(v).trim(); if (!/^\d{5}$/.test(s)) throw new BadRequest('"' + name + '" must be a 5-digit ZIP code'); return s; };
const zipPrefix = (v) => { const s = String(v).trim(); if (!/^\d{1,5}$/.test(s)) throw new BadRequest('"zipPrefix" must be 1-5 digits'); return s; };
const nonNeg = (name, max = 1e12) => (v) => { const n = Number(v); if (String(v).trim() === '' || !Number.isFinite(n) || n < 0 || n > max) throw new BadRequest('"' + name + '" must be a number between 0 and ' + max); return n; };
const oneOf = (name, values) => (v) => { const s = String(v).trim().toUpperCase(); const hit = values.find((x) => x.toUpperCase() === s); if (!hit) throw new BadRequest('"' + name + '" must be one of: ' + values.join(', ')); return hit; };
const parseLimit = (v) => {
    if (v == null) return DEFAULT_LIMIT;
    if (!/^\d+$/.test(String(v).trim())) throw new BadRequest('"limit" must be an integer between 1 and ' + MAX_LIMIT);
    const n = Number(v);
    if (n < 1 || n > MAX_LIMIT) throw new BadRequest('"limit" must be an integer between 1 and ' + MAX_LIMIT);
    return n;
};

// ---------- routes: query params -> Apify Actor input field names ----------
const ROUTES = {
    '/v1/texas-bars': {
        summary: 'Texas bar & restaurant monthly alcohol sales (TABC Mixed Beverage Gross Receipts)',
        config: TEXAS_BARS,
        params: { city: text('city'), zip: zip5('zip'), minReceipts: nonNeg('minReceipts') },
        toInput: (p) => ({ cities: p.city ? [p.city] : undefined, zipCodes: p.zip ? [p.zip] : undefined, minTotalReceipts: p.minReceipts }),
    },
    '/v1/nyc-restaurants': {
        summary: 'NYC restaurant health inspections with phone, grade and violations (DOHMH)',
        config: NYC_RESTAURANTS,
        params: {
            borough: oneOf('borough', ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island']),
            zip: zip5('zip'), cuisine: text('cuisine', 60), grade: oneOf('grade', ['A', 'B', 'C', 'N', 'P', 'Z']),
        },
        toInput: (p) => ({ boroughs: p.borough ? [p.borough] : undefined, zipCodes: p.zip ? [p.zip] : undefined, cuisines: p.cuisine ? [p.cuisine] : undefined, grades: p.grade ? [p.grade] : undefined }),
    },
    '/v1/ny-tobacco-vape': {
        summary: 'New York State registered cigarette, tobacco & vape retailers',
        config: NY_TOBACCO,
        params: { city: text('city'), zipPrefix },
        toInput: (p) => ({ cities: p.city ? [p.city] : undefined, zipPrefixes: p.zipPrefix ? [p.zipPrefix] : undefined }),
    },
    '/v1/ny-retail-food': {
        summary: 'New York State licensed retail food stores (Agriculture & Markets)',
        config: NY_FOOD,
        params: { county: text('county', 40), city: text('city'), zip: zip5('zip'), minSqFt: nonNeg('minSqFt', 10_000_000) },
        toInput: (p) => ({ counties: p.county ? [p.county] : undefined, cities: p.city ? [p.city] : undefined, zipCodes: p.zip ? [p.zip] : undefined, minSquareFootage: p.minSqFt }),
    },
    '/v1/ny-lottery': {
        summary: 'New York Lottery retailers ranked by draw-game sales over the last 30 days',
        config: NY_LOTTERY,
        params: { city: text('city'), zip: zip5('zip'), mode: oneOf('mode', ['storeTotals', 'retailers']) },
        toInput: (p) => ({ mode: p.mode || 'storeTotals', cities: p.city ? [p.city] : undefined, zipCodes: p.zip ? [p.zip] : undefined }),
    },
};

// ---------- helpers ----------
const send = (res, status, body) => {
    const json = JSON.stringify(body);
    res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(json),
        'Cache-Control': status === 200 ? 'public, max-age=300' : 'no-store',
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
    });
    res.end(json);
};
const err = (res, status, message) => send(res, status, { error: { status, message } });

const PROXY_SECRET = process.env.RAPIDAPI_PROXY_SECRET || '';
const secretOk = (got) => {
    if (!PROXY_SECRET) return true;
    const a = Buffer.from(String(got || ''));
    const b = Buffer.from(PROXY_SECRET);
    return a.length === b.length && timingSafeEqual(a, b);
};

// ---------- server ----------
export const server = http.createServer(async (req, res) => {
    const started = Date.now();
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { return err(res, 400, 'Malformed URL'); }
    const path = url.pathname.replace(/\/+$/, '') || '/';
    try {
        if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': '*' }); return res.end(); }
        if (req.method !== 'GET' && req.method !== 'HEAD') return err(res, 405, 'Method not allowed - use GET');
        if (path === '/health' || path === '/') {
            return send(res, 200, { status: 'ok', endpoints: Object.entries(ROUTES).map(([p, r]) => ({ path: p, summary: r.summary, params: [...Object.keys(r.params), 'limit'] })) });
        }
        if (!secretOk(req.headers['x-rapidapi-proxy-secret'])) return err(res, 401, 'Unauthorized - call this API through RapidAPI');
        const route = ROUTES[path];
        if (!route) return err(res, 404, 'Not found. See GET /health for available endpoints.');

        const p = {};
        for (const [name, check] of Object.entries(route.params)) {
            const v = url.searchParams.get(name);
            if (v != null && v !== '') p[name] = check(v);
        }
        const limit = parseLimit(url.searchParams.get('limit') ?? undefined);
        const { items, source } = await querySocrata(route.config, route.toInput(p), limit);
        send(res, 200, { count: items.length, source, data: items });
    } catch (e) {
        const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
        if (status >= 500) console.error('[error] ' + path + ': ' + (e.stack || e.message));
        err(res, status, status === 500 ? 'Internal server error' : e.message);
    } finally {
        if (process.env.LOG_REQUESTS !== '0') console.log(req.method + ' ' + path + ' ' + res.statusCode + ' ' + (Date.now() - started) + 'ms');
    }
});

server.requestTimeout = 60_000;
server.listen(PORT, () => console.log('Public Records API listening on :' + PORT + (PROXY_SECRET ? ' (RapidAPI proxy secret enforced)' : '')));
const shutdown = (sig) => { console.log(sig + ' received, shutting down'); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
