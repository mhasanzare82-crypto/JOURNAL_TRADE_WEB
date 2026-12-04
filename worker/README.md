# Journal Trade — LBank Cloudflare Worker

This Worker is a narrow, read-only server-side proxy for the public LBank market-data API.

## Supported browser contract

The web application sends one JSON POST to `/api/lbank`:

- `{ "path": "/api/v3/market/symbols", "params": { "category": "linear" } }`
- `{ "path": "/api/v3/market/tickers-full", "params": { "category": "linear" } }`
- `{ "path": "/api/v3/market/kline", "params": { "category": "linear", "symbol": "GOLDUSDT", "interval": "15m", "limit": 300 } }`

The Worker validates the path and parameters, creates the LBank `ex-timestamp` in nanoseconds on the server, and forwards exactly one POST to `https://openapi.lbank.com`. It does not accept arbitrary upstream URLs, credentials, or caller-supplied headers.

## Local validation

Run with Node.js 22 or newer:

```sh
node worker/test.mjs
node web/lbank-feed.test.js
node web/check.js
```

The browser integration checks run the actual Worker handler in a local HTTP server and use Node's server-side fetch to contact LBank, avoiding browser CORS restrictions.

## Cloudflare deployment

1. Add repository secret `CLOUDFLARE_API_TOKEN` with permission to deploy Workers.
2. Add repository variable `CLOUDFLARE_ACCOUNT_ID`.
3. Run **Deploy LBank Cloudflare Worker** from GitHub Actions on the `main` branch.
4. Copy the deployed `workers.dev` URL shown in the deployment log, without a trailing slash.
5. Add repository variable `LBANK_PROXY_URL` with that HTTPS URL.
6. Run the web deployment workflow again, or merge the web changes after the variable is configured.

The Pages workflow deliberately refuses to publish a live build if `LBANK_PROXY_URL` is missing or is not HTTPS. This prevents a deployment that silently falls back to browser-to-LBank requests.

No API key or private LBank credential is needed: the Worker only forwards public market-data endpoints.
