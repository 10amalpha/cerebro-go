// Local test: emulates vercel.json rewrites + a mock Upstash REST server (in memory).
// Run: node test/local.mjs
import http from "node:http";
import fs from "node:fs";
import go from "../api/go.js";
import stats from "../api/stats.js";
import home from "../api/home.js";

// --- mock Upstash /pipeline
const db = new Map();
const mock = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.headers.authorization !== "Bearer test-token") { res.writeHead(401); return res.end("{}"); }
    const out = JSON.parse(body).map(([cmd, key, ...a]) => {
      if (cmd === "HINCRBY") { const h = db.get(key) || {}; h[a[0]] = (h[a[0]] || 0) + Number(a[1]); db.set(key, h); return { result: h[a[0]] }; }
      if (cmd === "SADD") { const s = db.get(key) || new Set(); s.add(a[0]); db.set(key, s); return { result: 1 }; }
      if (cmd === "HGETALL") { const h = db.get(key) || {}; return { result: Object.entries(h).flat().map(String) }; }
      return { error: "unknown" };
    });
    res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(out));
  });
});
await new Promise((r) => mock.listen(0, r));
process.env.KV_REST_API_URL = `http://127.0.0.1:${mock.address().port}`;
process.env.KV_REST_API_TOKEN = "test-token";

// --- emulate vercel.json rewrites (path-to-regexp subset used here)
const { rewrites, redirects = [] } = JSON.parse(fs.readFileSync(new URL("../vercel.json", import.meta.url)));
const handlers = { "/api/go": go, "/api/stats": stats, "/api/home": home };
function compile(source) {
  const names = [];
  const rx = new RegExp("^" + source.replace(/:(\w+)/g, (_, n) => (names.push(n), "([^/]+)")) + "$");
  return { rx, names };
}
function route(path, method = "GET") {
  const u = new URL("https://cerebro.10am.pro" + path);
  for (const { source, destination, statusCode } of redirects) {   // Vercel runs redirects first
    if (compile(source).rx.test(u.pathname))
      return new Response(null, { status: statusCode, headers: { Location: destination } });
  }
  for (const { source, destination } of rewrites) {
    const { rx, names } = compile(source);
    const m = u.pathname.match(rx);
    if (!m) continue;
    let dest = destination;
    names.forEach((n, i) => (dest = dest.replace(":" + n, m[i + 1])));
    const d = new URL(dest, u.origin);
    for (const [k, v] of u.searchParams) d.searchParams.append(k, v); // Vercel merges the original query
    names.forEach((n, i) => d.searchParams.set(n, m[i + 1]));           // ...and adds named params (live bug 1)
    return handlers[d.pathname](new Request(d.toString(), { method }));
  }
}
async function show(path, method = "GET") {
  const r = await route(path, method);
  const loc = r.headers.get("location");
  console.log(`${method} ${path}\n  -> ${r.status}${loc ? " Location: " + loc : ""}`);
  return r;
}

let fail = 0;
const expect = (c, msg) => { if (!c) { fail++; console.log("  FAIL: " + msg); } };
const SLUG = "palantir-q3-2026-once-you-go-palantir";

let r = await show(`/go/${SLUG}?utm_source=cerebro10ampro`);
expect(r.status === 302 && r.headers.get("location") === `https://www.10am.pro/p/${SLUG}?utm_source=cerebro10ampro`, "go redirect");
r = await show(`/go/${SLUG}`);
expect(r.headers.get("location") === `https://www.10am.pro/p/${SLUG}?utm_source=cerebro10ampro`, "no query -> utm added");
r = await show(`/go/${SLUG}?utm_source=x&utm_medium=bot&ref=1`);
expect(r.headers.get("location") === `https://www.10am.pro/p/${SLUG}?utm_source=x&utm_medium=bot&ref=1`, "existing utm_source kept, other params kept");
r = await show(`/go/${SLUG}?ref=1`);
expect(r.headers.get("location") === `https://www.10am.pro/p/${SLUG}?ref=1&utm_source=cerebro10ampro`, "other params kept + utm added");
r = await show(`/go/${SLUG}?utm_source=cerebro10ampro`, "HEAD");
expect(r.status === 302 && r.headers.get("location") === `https://www.10am.pro/p/${SLUG}?utm_source=cerebro10ampro`, "HEAD go redirects (not counted)");
r = await show("/go/Bad_Slug!?utm_source=x");
expect(r.headers.get("location") === "https://www.10am.pro", "invalid slug");
r = await show("/go/a/b");
expect(r.headers.get("location") === "https://www.10am.pro", "nested path");
r = await show("/");
expect(r.status === 302 && r.headers.get("location") === "https://x.ai/bot/G5Ao4Qzd2AFKPmN1LNAD4", "home");
r = await show("/", "HEAD");
expect(r.status === 302 && r.headers.get("location") === "https://x.ai/bot/G5Ao4Qzd2AFKPmN1LNAD4", "HEAD home");
r = await show("/anything/else");
expect(r.headers.get("location") === "https://x.ai/bot/G5Ao4Qzd2AFKPmN1LNAD4", "unknown path");
r = await show("/anything/else", "HEAD");
expect(r.status === 302 && r.headers.get("location") === "https://x.ai/bot/G5Ao4Qzd2AFKPmN1LNAD4", "HEAD unknown path");
r = await show("/gopher");
expect(r.headers.get("location") === "https://x.ai/bot/G5Ao4Qzd2AFKPmN1LNAD4", "/gopher is not /go");

r = await show("/stats?days=7");
const s = await r.json();
console.log("  body:", JSON.stringify(s));
const today = new Date().toISOString().slice(0, 10);
expect(s.by_day[today]?.[SLUG] === 4 && s.all_time_total === 4, "stats count (4 GET clicks; HEAD and invalid not counted)");

// storage down -> still redirects
process.env.KV_REST_API_URL = "http://127.0.0.1:1";
r = await show(`/go/${SLUG}?utm_source=cerebro10ampro`);
expect(r.status === 302 && r.headers.get("location").endsWith(`${SLUG}?utm_source=cerebro10ampro`), "redirect when storage down");
delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
r = await show(`/go/${SLUG}`);
expect(r.status === 302, "redirect when storage not attached");
r = await show("/stats");
expect(r.status === 503, "stats without storage");

mock.close();
console.log(fail ? `\n${fail} FAILED` : "\nALL TESTS PASSED");
process.exit(fail ? 1 : 0);
