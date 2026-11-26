// Tiny Upstash Redis REST client (no dependencies).
// Works with the env vars Vercel's Upstash/KV integration injects:
//   KV_REST_API_URL + KV_REST_API_TOKEN   or   UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
export function storeConfig(env = process.env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}

// Run several Redis commands in one HTTP call. Returns the array of results.
export async function pipeline(commands, { timeoutMs = 2000, env } = {}) {
  const cfg = storeConfig(env);
  if (!cfg) throw new Error("storage not configured");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${cfg.url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error(`upstash ${r.status}`);
    const out = await r.json();
    return out.map((x) => {
      if (x && x.error) throw new Error(x.error);
      return x ? x.result : null;
    });
  } finally {
    clearTimeout(t);
  }
}

// HGETALL comes back as a flat [field, value, field, value...] array.
export function pairsToObject(arr) {
  const o = {};
  if (Array.isArray(arr)) for (let i = 0; i + 1 < arr.length; i += 2) o[arr[i]] = Number(arr[i + 1]);
  else if (arr && typeof arr === "object") for (const [k, v] of Object.entries(arr)) o[k] = Number(v);
  return o;
}
