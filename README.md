# US Public Business Records API

Zero-dependency Node.js (>= 20) REST API that serves live, cleaned records from 5 official government open-data
datasets. Same Socrata dataset IDs, filters and field mappings as the published Apify Actors (litinup on Apify Store).

| Endpoint | Query params | Source dataset |
|---|---|---|
| `GET /health` | none (no auth) | none |
| `GET /v1/texas-bars` | `city`, `zip`, `minReceipts`, `limit` | data.texas.gov `naix-2893` (TX Mixed Beverage Gross Receipts) |
| `GET /v1/nyc-restaurants` | `borough`, `zip`, `cuisine`, `grade`, `limit` | data.cityofnewyork.us `43nn-pn8j` (DOHMH inspections) |
| `GET /v1/ny-tobacco-vape` | `city`, `zipPrefix`, `limit` | data.ny.gov `55xf-9jat` (tobacco/vape retail dealers) |
| `GET /v1/ny-retail-food` | `county`, `city`, `zip`, `minSqFt`, `limit` | data.ny.gov `9a8c-vfzj` (retail food stores) |
| `GET /v1/ny-lottery` | `city`, `zip`, `mode` (storeTotals / retailers), `limit` | data.ny.gov `xyvi-fbb9` (30-day sales) / `2vvn-pdyi` (directory) |

`limit` defaults to 25, max 250. Every success response is `{ "count": n, "source": { name, url, dataset }, "data": [...] }`.
Errors are `{ "error": { "status", "message" } }` with 400 (bad param), 401 (missing/wrong RapidAPI secret),
404, 405 or 503 (government portal temporarily down).

## Run locally

```bash
node server.js                 # http://localhost:3000/health
curl "http://localhost:3000/v1/texas-bars?city=Austin&minReceipts=50000&limit=5"
```

## Environment variables

| Var | Purpose |
|---|---|
| `PORT` | Listen port (default 3000; Render/Railway/Fly set it automatically) |
| `RAPIDAPI_PROXY_SECRET` | If set, every `/v1/*` call must carry a matching `X-RapidAPI-Proxy-Secret` header (RapidAPI adds it). `/health` stays open. |
| `SOCRATA_APP_TOKEN` | Optional free Socrata app token for higher upstream rate limits |
| `CACHE_TTL_MS` | Upstream response cache, default 600000 (10 min) |
| `UPSTREAM_TIMEOUT_MS` | Upstream timeout, default 25000 |

## Files

- `server.js` routes, validation, auth, JSON envelope
- `socrata.js` SoQL query core (paging, dedupe, grouping, retries, cache)
- `texas-bars.js`, `nyc-restaurants.js`, `ny-tobacco-vape.js`, `ny-retail-food.js`, `ny-lottery.js` dataset configs (verbatim from the Apify Actors)
- `openapi.yaml` OpenAPI 3.0.3 spec for RapidAPI Studio import
- `Dockerfile`, `render.yaml`, `fly.toml` hosting configs
- `RAPIDAPI-LAUNCH.md` deploy + listing checklist

All files sit in one flat folder on purpose, so they can be uploaded to GitHub from a phone in one go.
