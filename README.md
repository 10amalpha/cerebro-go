# cerebro-go

Click-counting redirects for **Cerebro 10ampro** at `cerebro.10am.pro` (Vercel, no dependencies).

| Path | What it does |
|---|---|
| `/` and any other path | 302 → https://x.ai/bot/G5Ao4Qzd2AFKPmN1LNAD4 (the Cerebro download page, same as before) |
| `/go/<slug>` | Counts one click (UTC date + slug only) and 302 → `https://www.10am.pro/p/<slug>`, keeping the query string as is (e.g. `?utm_source=cerebro10ampro`). Invalid slugs → https://www.10am.pro. If storage is down it still redirects. |
| `/stats?days=N` | Read-only JSON: clicks per UTC day per slug for the last N days (default 30, max 366) plus all-time totals. |

**Privacy:** no IP, user agent, referrer or cookies are read or stored. Only `clicks:<YYYY-MM-DD>` → `{slug: count}`, `clicks:total` → `{slug: count}` and `clicks:days`.

## Deploy

1. Vercel → Add New → Project → import `10amalpha/cerebro-go` → Deploy (no settings needed).
2. Project → Storage → Upstash for Redis (Marketplace) → create/connect → Redeploy.
   Env vars `KV_REST_API_URL`/`KV_REST_API_TOKEN` or `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` are both supported.
3. Project → Settings → Domains → add `cerebro.10am.pro` and create the DNS record Vercel shows.

## Test locally

```
node test/local.mjs
```
Uses an in-memory mock of the Upstash REST API and emulates the `vercel.json` rewrites.
