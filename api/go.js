// /go/<slug>  ->  count one click (UTC date + slug only) and 302 to the Substack post.
// Adds utm_source=cerebro10ampro when the incoming query has no utm_source (approved by Hernán, 26 Nov 2026).
// No IP, user agent, referrer or cookies are read or stored.
import { pipeline } from "../lib/store.js";

export const config = { runtime: "edge" };

const POST_BASE = "https://www.10am.pro/p/";
const FALLBACK = "https://www.10am.pro";
const DEFAULT_UTM_SOURCE = "cerebro10ampro";
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function redirect(location) {
  return new Response(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer-when-downgrade" },
  });
}

export function parse(reqUrl) {
  const u = new URL(reqUrl);
  let slug = null;
  const m = u.pathname.match(/^\/go\/([^/]*)\/?$/);
  if (m) slug = decodeURIComponent(m[1]);
  else slug = u.searchParams.get("__slug") || u.searchParams.get("slug"); // set by the vercel.json rewrite
  // Vercel adds the rewrite params (__slug and the named :slug) to the query: never forward them.
  u.searchParams.delete("__slug");
  u.searchParams.delete("slug");
  // Tag Cerebro traffic for Substack unless the member's link already has a utm_source (kept as is).
  if (!u.searchParams.has("utm_source")) u.searchParams.append("utm_source", DEFAULT_UTM_SOURCE);
  const qs = u.searchParams.toString();
  return { slug, query: qs ? `?${qs}` : "" };
}

export default async function handler(req) {
  let slug, query;
  try {
    ({ slug, query } = parse(req.url));
  } catch {
    return redirect(FALLBACK);
  }
  if (!slug || slug.length > 200 || !SLUG_RE.test(slug)) return redirect(FALLBACK);

  // HEAD (link previewers, uptime checks) gets the same redirect but is not counted.
  if (req.method === "HEAD") return redirect(POST_BASE + slug + query);

  const day = new Date().toISOString().slice(0, 10); // UTC YYYY-MM-DD
  try {
    await pipeline([
      ["HINCRBY", `clicks:${day}`, slug, 1],
      ["HINCRBY", "clicks:total", slug, 1],
      ["SADD", "clicks:days", day],
    ], { timeoutMs: 1500 });
  } catch (e) {
    // Logging failed or storage not attached: still redirect.
    console.error("click log failed:", e && e.message);
  }
  return redirect(POST_BASE + slug + query);
}
