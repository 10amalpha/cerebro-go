// /stats[?days=N]  ->  read-only JSON: clicks per UTC day per slug, plus totals.
import { pipeline, pairsToObject, storeConfig } from "../lib/store.js";

export const config = { runtime: "edge" };

function json(body, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
               "Access-Control-Allow-Origin": "*" },
  });
}

export default async function handler(req) {
  const u = new URL(req.url);
  let days = parseInt(u.searchParams.get("days") || "30", 10);
  if (!Number.isFinite(days) || days < 1) days = 30;
  days = Math.min(days, 366);

  if (!storeConfig()) return json({ configured: false, note: "Attach Upstash Redis storage in Vercel and redeploy." }, 503);

  const dates = [];
  const now = Date.now();
  for (let i = 0; i < days; i++) dates.push(new Date(now - i * 86400000).toISOString().slice(0, 10));

  try {
    const res = await pipeline([["HGETALL", "clicks:total"], ...dates.map((d) => ["HGETALL", `clicks:${d}`])],
                               { timeoutMs: 5000 });
    const allTime = pairsToObject(res[0]);
    const by_day = {};
    const window = {};
    dates.forEach((d, i) => {
      const o = pairsToObject(res[i + 1]);
      if (!Object.keys(o).length) return;
      by_day[d] = o;
      for (const [s, n] of Object.entries(o)) window[s] = (window[s] || 0) + n;
    });
    const sortDesc = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]));
    const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
    return json({
      generated_at: new Date().toISOString(),
      timezone: "UTC",
      days,
      window_total: sum(window),
      window_by_slug: sortDesc(window),
      by_day,
      all_time_total: sum(allTime),
      all_time_by_slug: sortDesc(allTime),
    });
  } catch (e) {
    return json({ error: "storage read failed", detail: String(e && e.message) }, 502);
  }
}
