const guard = require("../../lib/guard.js");
const activity = require("../../lib/activity.js");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ success: false, message: "Use POST to report activity." });
  }

  const hit = (!process.env.ARENA_ACCESS_KEY || !guard.keyOk(req)) ? { status: 401, body: { success: false, message: "Access key required." } } : null;
  if (hit) return guard.reject(res, hit);

  const cfg = activity.config();
  if (!cfg) return res.status(500).json({ success: false, message: "Supabase config missing." });

  const { agent, status, executionTimeMs, tokenUsage, cost } = req.body || {};
  if (activity.reserved.includes(agent)) return res.status(400).json({ success: false, message: 'Reserved agent.' });
  // Basic validation
  if (!agent || typeof agent !== "string") return res.status(400).json({ success: false, message: "Missing or invalid agent." });
  if (!status || typeof status !== "string") return res.status(400).json({ success: false, message: "Missing or invalid status." });
  const execMs = parseInt(executionTimeMs, 10);
  const tokenU = parseInt(tokenUsage, 10);
  const costN = parseFloat(cost);
  if (Number.isNaN(execMs) || Number.isNaN(tokenU) || Number.isNaN(costN)) {
    return res.status(400).json({ success: false, message: "Execution time, token usage, and cost must be numbers." });
  }

  // "none" is how a plain script says it used no AI. Leaving model out means nobody knows.
  const named = String(req.body.model || "").trim();
  const model = /^(none|no ai)$/i.test(named) ? "none" : named || null;
  // An incomplete report is still worth keeping, so the reporter is told what to add instead of being refused.
  const missing = [];
  if (!model) missing.push("model");
  if (model !== "none" && !(tokenU > 0)) missing.push("tokenUsage");
  if (model !== "none" && !(costN > 0)) missing.push("cost");
  if (!(execMs > 0)) missing.push("executionTimeMs");

  const record = {
    agent,
    status,
    task: req.body.task || null,
    model,
    execution_time_ms: execMs,
    token_usage: tokenU,
    cost: parseFloat(costN.toFixed(6)),
  };

  try {
    await activity.insert(cfg, record);
    return res.status(201).json({ success: true, missing });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ success: false, message: "Could not record activity: " + e.message });
  }
};
