// Request/response Socrata SODA core for the REST API.
// Same SoQL semantics as the verified Apify Actor core (apify-actors/_core/socrata-core.js v3):
// config.select(input) per-mode overrides, buildWhere -> $where, stable $order, optional $select/$group params,
// row dedupe, adjacent-row grouping (groupBy/merge/finalize) and postFilter. No Apify SDK, no dependencies.

const esc = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const toDate = (v, endOfDay = false) => {
    const s = String(v).trim();
    if (!/^\d{4}-\d{2}-\d{2}/.test(s)) throw Object.assign(new Error('Invalid date "' + v + '" - use YYYY-MM-DD'), { status: 400 });
    return s.slice(0, 10) + (endOfDay ? 'T23:59:59' : 'T00:00:00');
};
const like = (v) => esc('%' + String(v).toUpperCase() + '%');
const list = (arr, fn = (x) => x) => arr.map((x) => esc(fn(x))).join(',');
const quietLog = { info() {}, warning(m) { console.warn('[warn] ' + m); } };

const UPSTREAM_TIMEOUT_MS = Number(process.env.UPSTREAM_TIMEOUT_MS || 25_000);
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS || 10 * 60_000);
const CACHE_MAX = 500;
const cache = new Map(); // url -> { at, rows }

export class UpstreamError extends Error {
    constructor(message, status = 502) { super(message); this.status = status; }
}

async function fetchJson(url, attempt = 1) {
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.rows;
    const headers = { Accept: 'application/json', 'User-Agent': 'public-records-api/1.0' };
    if (process.env.SOCRATA_APP_TOKEN) headers['X-App-Token'] = process.env.SOCRATA_APP_TOKEN;
    try {
        const res = await fetch(url, { headers, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
        if (res.status === 429 || res.status >= 500) throw new Error('HTTP ' + res.status);
        if (!res.ok) {
            const body = (await res.text()).slice(0, 200);
            console.error('[upstream] ' + res.status + ' ' + body);
            throw Object.assign(new UpstreamError('Upstream data source rejected the query (HTTP ' + res.status + ')'), { fatal: true });
        }
        const rows = await res.json();
        if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
        cache.set(url, { at: Date.now(), rows });
        return rows;
    } catch (err) {
        if (err.fatal) throw err;
        if (attempt >= 3) throw new UpstreamError('Upstream data source unavailable (' + err.message + '). Please retry shortly.', 503);
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
        return fetchJson(url, attempt + 1);
    }
}

/**
 * Run one query. input uses the same field names as the Apify Actor inputs.
 * Returns { items, source: { name, url, dataset } }.
 */
export async function querySocrata(BASE_CONFIG, input, limit) {
    const CONFIG = typeof BASE_CONFIG.select === 'function' ? { ...BASE_CONFIG, ...BASE_CONFIG.select(input) } : BASE_CONFIG;
    const q = { str: esc, date: toDate, like, list, log: quietLog, today: new Date().toISOString().slice(0, 10) };
    const where = CONFIG.buildWhere(input, q);
    const groupKey = CONFIG.groupBy ? CONFIG.groupBy(input) : null;
    const base = 'https://' + CONFIG.domain + '/resource/' + CONFIG.datasetId + '.json';
    // grouped/post-filtered datasets need more raw rows per result; plain ones map 1:1
    const pageSize = groupKey || CONFIG.postFilter ? 1000 : Math.min(1000, limit);
    const maxPages = groupKey || CONFIG.postFilter ? 5 : Math.ceil(limit / pageSize);

    const items = [];
    const seen = new Set();
    let pending = null, pendingKey = null, offset = 0, exhausted = false;
    const accept = (item) => {
        if (items.length >= limit) return;
        if (CONFIG.postFilter && !CONFIG.postFilter(item, input)) return;
        items.push(item);
    };
    for (let page = 0; page < maxPages && items.length < limit; page++) {
        const params = new URLSearchParams({ $limit: String(pageSize), $offset: String(offset), $order: typeof CONFIG.order === 'function' ? CONFIG.order(input) : CONFIG.order });
        if (where.length) params.set('$where', where.join(' AND '));
        if (CONFIG.params) for (const [k, v] of Object.entries(CONFIG.params(input, q))) params.set(k, v);
        const rows = await fetchJson(base + '?' + params);
        if (!Array.isArray(rows) || rows.length === 0) { exhausted = true; break; }
        offset += rows.length;
        for (const r of rows) {
            const k = CONFIG.dedupeKey(r);
            if (seen.has(k)) continue;
            seen.add(k);
            if (groupKey) {
                const gk = groupKey(r);
                if (pending && gk === pendingKey) { CONFIG.merge(pending, r); continue; }
                if (pending) accept(CONFIG.finalize ? CONFIG.finalize(pending) : pending);
                pending = CONFIG.transform(r); pendingKey = gk;
            } else accept(CONFIG.transform(r));
        }
        if (rows.length < pageSize) { exhausted = true; break; }
    }
    // a trailing group is only complete if the source is exhausted
    if (pending && exhausted) accept(CONFIG.finalize ? CONFIG.finalize(pending) : pending);
    return {
        items: items.slice(0, limit),
        source: { name: CONFIG.sourceName, url: CONFIG.sourceUrl, dataset: CONFIG.domain + '/' + CONFIG.datasetId },
    };
}
