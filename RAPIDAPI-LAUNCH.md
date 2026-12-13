# RapidAPI Launch Checklist

## 1. Deploy for free on Render (about 10 min)

1. Create a new **public or private GitHub repo** (for example `us-public-records-api`) and upload every file in this folder
   (all files are in one flat folder, so you can select them all at once in **Add file > Upload files**).
2. Go to https://dashboard.render.com, then **New + > Blueprint**, connect GitHub, pick the repo. Render reads `render.yaml`
   and creates a **Free** web service. Leave `RAPIDAPI_PROXY_SECRET` blank for now and click **Apply**.
3. When the deploy is live, open `https://<your-service>.onrender.com/health`. You should see `{"status":"ok",...}`.

Honest notes on free hosting:
- **Render Free** costs $0 but sleeps after 15 minutes without traffic; the first call after a sleep takes about 30-60 s.
  Once paid subscribers show up, upgrade to Render Starter ($7/mo) so it never sleeps.
- **Railway** gives trial credit only, then about $5/mo. **Fly.io** bills pay-as-you-go (a tiny machine is a few dollars a month).
  Use those only if Render is a problem. Config for Fly is in `fly.toml`; Railway auto-detects the `Dockerfile`.

## 2. Create the API on RapidAPI (about 15 min)

1. Go to https://rapidapi.com/provider and click **Add API Project**.
   - Name: **US Public Business Records API**
   - Category: **Data**
   - Short description: *Live Texas bar alcohol sales, NYC restaurant inspections with phone numbers, NY tobacco/vape, food store and lottery retailer data as clean JSON.*
2. **Definitions** tab: choose import, upload `openapi.yaml`. All 5 endpoints, parameters and example responses fill in automatically.
3. **Gateway** settings: set the **Base URL** to your Render URL (`https://<your-service>.onrender.com`).
4. In the gateway / security settings, copy the **X-RapidAPI-Proxy-Secret** value. In Render go to your service,
   **Environment**, add `RAPIDAPI_PROXY_SECRET` = that value, and save (Render redeploys). From then on, direct calls get `401`;
   only RapidAPI traffic works.
5. Test each endpoint from the RapidAPI **Test endpoint** button (the first call may take up to a minute if Render was asleep).

## 3. Pricing plans (Monetize tab)

| Plan | Price | Quota | Overage |
|---|---|---|---|
| Basic | Free | 100 requests / month | Hard limit |
| Pro | $9 / month | 2,500 requests / month | Hard limit |
| Ultra | $29 / month | 15,000 requests / month | Hard limit |
| Mega | $79 / month | 60,000 requests / month | Hard limit |

Each request returns up to 250 records. Mark **Pro** as the recommended plan. RapidAPI keeps a marketplace fee (currently 25%)
on paid subscriptions; set up your payout method under your provider/organization billing settings before going public.

## 4. Go public

1. **Hub Listing** tab: add a logo, the long description (copy the top of `openapi.yaml` info.description), tags:
   `leads, b2b, restaurants, texas, new york, public records, open data, lottery, tobacco, grocery`.
2. Set visibility to **Public** and save.
3. Link the listing from the GitHub showcase repo (`ccaton89/us-public-business-datasets`) README and the ToolProfit Lab post.

## Data sources (all official, public, free to reuse)

- Texas Comptroller, Mixed Beverage Gross Receipts: data.texas.gov/naix-2893
- NYC DOHMH Restaurant Inspection Results: data.cityofnewyork.us/43nn-pn8j
- NYS Tax, Registered Retail Dealers of Cigarettes/Tobacco/Vapor: data.ny.gov/55xf-9jat
- NYS Agriculture & Markets, Retail Food Stores: data.ny.gov/9a8c-vfzj
- NYS Gaming Commission, Lottery Daily Retailer Sales by Game: data.ny.gov/xyvi-fbb9 (directory: 2vvn-pdyi)
