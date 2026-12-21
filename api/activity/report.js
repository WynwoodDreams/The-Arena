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
  if (agent === 'arena-meter-v1') return res.status(400).json({ success: false, message: 'Reserved agent.' });
  // Basic validation
  if (!agent || typeof agent !== "string") return res.status(400).json({ success: false, message: "Missing or invalid agent." });
  if (!status || typeof status !== "string") return res.status(400).json({ success: false, message: "Missing or invalid status." });
  const execMs = parseInt(executionTimeMs, 10);
  const tokenU = parseInt(tokenUsage, 10);
  const costN = parseFloat(cost);
  if (Number.isNaN(execMs) || Number.isNaN(tokenU) || Number.isNaN(costN)) {
    return res.status(400).json({ success: false, message: "Execution time, token usage, and cost must be numbers." });
  }

  const record = {
    agent,
    status,
    task: req.body.task || null,
    model: req.body.model || null,
    execution_time_ms: execMs,
    token_usage: tokenU,
    cost: parseFloat(costN.toFixed(6)),
  };

  try {
    await activity.insert(cfg, record);
    return res.status(201).json({ success: true });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ success: false, message: "Could not record activity: " + e.message });
  }
};
