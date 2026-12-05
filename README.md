# Healthy Master Amazon Sales

Private sales dashboard with marketplace/date filters, daily sales charts, searchable product metrics, CSV export, and Amazon report request/poll/download flow. No sample business figures are used.

## Local run (Windows)

From this directory:

```powershell
node scripts/load-local-config.mjs
npm.cmd run dev
```

The loader reads the parent workspace's `Config` and writes an ignored `.dev.vars` for the local server. Neither file should be committed. Restart the dev server after credentials change.

## Data

- Uses `GET_SALES_AND_TRAFFIC_REPORT`, daily dates and SKU granularity.
- Select one marketplace: US, Canada, Mexico, UK or Belgium. These are configured choices, not verified seller participation.
- Defaults to 30 days ending two days ago to allow Amazon processing time.
- Sync requests a report or reuses a matching pending/completed report. Polls every 15 seconds for up to five minutes, then offers manual refresh.
- Reports are not real-time orders. Ordered product sales are not net profit, payouts or refunds-adjusted revenue.
- Credentials are server-only. Private Sites access and server identity checks protect the API. Local Sites preview uses its mock authentication; never expose that preview publicly.
- Hosted environment keys: `AMAZON_CLIENT_ID`, `AMAZON_CLIENT_SECRET`, `AMAZON_REFRESH_TOKEN_NA`, `AMAZON_REFRESH_TOKEN_EU`.
- No persistent copy of downloaded sales reports is stored by this app; a small in-memory cache expires after five minutes. Report history comes from Amazon.

## Markets and INR display

Use the United States / United Kingdom tabs for separate marketplace reports. Display currency can switch native USD/GBP to INR. Rates come from Frankfurter reference data, checked every five minutes while INR is selected, with rate date and check time shown. These are reference rates, not real-time trading quotes or historical transaction conversion. If rates fail, native currency remains visible. Manual cost entry always accepts the account's original currency.

The Daily ledger compares the supplied US November 2026 screenshot with Amazon's daily report. Screenshot sales total $1,036.19 versus API $1,022.20: November 15 differs by $2.00 and November 16 by $11.99. Screenshot units total 79 versus API 80. Order items and unique orders are different metrics. Ads figures remain unverified until Ads access is available. UK November API sales total £55.96; no UK reference sheet was supplied.

## Inventory, stock on hand, and advertising

Inventory and SOH pages use the paginated FBA Inventory API for the selected marketplace. They show a current snapshot, not the sales date range. SOH is explicitly calculated as fulfillable + reserved + unfulfillable quantities. Researching and inbound quantities are separate; merchant warehouse and AWD stock are excluded. Low-stock thresholds and search filter the table and CSV export. CSV includes snapshot time, marketplace, stock buckets and last update.

The overview now emphasizes **order items** (74 for the verified US November period). The distinct order count (65) remains visible as a separate detail. No API values are overwritten.

Advertising replaces the overview fee cards with spend-only and attributed-purchase cards. Live Ads is **not connected**: the seller tokens still receive Ads 401. Separate Ads authorization and report ingestion are needed. Optional manual entries are visibly labelled, scoped to marketplace/dates, and stored only in this browser; coverage and attribution window are recorded. Organic orders are deliberately unavailable because an ad-interaction-date purchase count cannot be subtracted from order-date orders or order items to yield an exact split.

## Legacy spend and fees

The redesigned overview includes separate advertising spend and Amazon fee cards. Live cost ingestion is not connected yet: read-only checks on December 3, 2026 returned Finances 403 and Ads profiles 401 in both NA and EU. Do not interpret missing costs as zero.

Finance access requires the Finance and Accounting role approved on the developer profile, selected on the app, and new seller authorization. Advertising requires Amazon Ads API authorization and the relevant advertising profiles. After access is granted, the respective report ingestion still needs to be wired and verified.

The optional manual cost form stores amounts only in browser localStorage, keyed by marketplace and the exact selected date range. Manual figures are labelled; they are not Amazon-synced totals, do not roll up across date ranges, and are not included in the product CSV export. Leave an unknown value blank; entering zero explicitly records zero.

## Walmart US

The Walmart account tab sits alongside Amazon US and UK in the shared dashboard at `/?platform=walmart`. The legacy `/walmart` URL redirects there. One sidebar serves all accounts; Walmart offers Overview, Products and Inventory. Marketplace data stays separate, and the selected sales dates are retained when switching accounts. Config accepts `Walmart client id` and `ClientSecret` (or `Walmart client secret`). `start-dashboard.cmd` loads these as server-only environment variables. Access tokens renew automatically; only normalized metrics/products/stock reach the browser, never customer contact/shipping details.

Overview fetches all pages for SellerFulfilled, WFSFulfilled and 3PLFulfilled purchase orders, deduplicated by purchase order. Date boundaries are UTC; supported history is the last 180 days. Gross product charges sum PRODUCT amounts before cancellations/refunds/fees, not net revenue. Cancelled units are explicitly identified. Catalog uses current prices; inventory shows WFS and seller ship-node records separately. Walmart Connect ads are not included. All views offer search and CSV; USD/INR applies to monetary views. Read cache is at most 60 seconds.

## Validation commands

```powershell
npx.cmd tsc --noEmit
npm.cmd run build
```

UI uses UI UX Pro Max guidance with a shared blue/teal/amber theme in `app/commerce.css`. Dropdowns use nonmodal Radix radio menus to avoid body scroll-lock layout shifts. Run `node scripts/verify-commerce-ui.mjs` with the local dev server running to verify account switching, INR, keyboard controls, menu geometry and responsive layouts.

## Inventory date comparison and Walmart charges
Inventory loads/refreshes save the first and last snapshot per UTC date and account in local D1 (`DB`, enabled in `.openai/hosting.json`). The Starting & ending stock panel compares available-to-sell units, with exact capture timestamps and CSV export. No scheduled capture runs while closed. Missing dates or missing SKU rows are unavailable, never inferred as zero. Historical API checks on 2026-12-05: Amazon inventory ledger denied access (403); Walmart WFS reconciliation endpoint returned 404. Earlier history is not backfilled. Preserve `.wrangler/state` when backing up this local dashboard.

Walmart Overview/Reports also show the current payment statement: signed WPA, net WFS charges/credits, and net commission including refund credits. Positive displayed amounts are debits, negative amounts credits. These amounts are independent of sales date filters and are not daily campaign performance spend. Missing source fields remain unavailable. API endpoint: `/api/walmart?kind=statement`.

Checks: `node scripts/verify-stock-history.mjs`, then after restarting `node scripts/verify-stock-persistence.mjs`.

## Local development diagnostics
`server.forwardConsole` is explicitly disabled to avoid Vite 8 forwarding failures when its HMR socket is unavailable. Browser console logging, application errors, and the Vinext error overlay remain active. `scripts/vite/dev-diagnostics.ts` applies only in development and prevents the overlay's stack mapper from recursively mapping its own fetch failures (including those emitted by browser extensions). No dependency files are edited. Regression: `node scripts/verify-dev-diagnostics.mjs` simulates failed HMR plus an extension-style rejected fetch while preserving the original error.
