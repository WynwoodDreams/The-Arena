// Minimal interface to the arena_activity_reports table.
// Provides config, rest helper, and insert helper.

const crypto = require("crypto");

function config() {
  const url = process.env.MIASI_SUPABASE_URL;
  const key = process.env.MIASI_SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    return { base: parsed.origin + "/rest/v1/arena_activity_reports", key };
  } catch { return null; }
}

async function rest(cfg, method, query, body, prefer) {
  const headers = {
    apikey: cfg.key,
    Accept: "application/json",
  };
  if (body) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(cfg.base + (query || ""), { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Supabase returned HTTP " + response.status);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

async function insert(cfg, record) {
  // record should be an object with fields matching table columns
  // Ensure run_id is unique per report to avoid duplicates
  if (!record.run_id) {
    record.run_id = crypto.randomUUID();
  }
  await rest(cfg, "POST", "", [record], "return=minimal,resolution=append-duplicates");
}

module.exports = { config, rest, insert };
