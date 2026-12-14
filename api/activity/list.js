const guard = require("../../lib/guard.js");
const { list, before, cursorFor } = require("../../lib/activity_list.js");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ success: false, message: "Use GET to fetch activity." });
  }
  const hit = (!process.env.ARENA_ACCESS_KEY || !guard.keyOk(req)) ? { status: 401, body: { success: false, message: "Access key required." } } : null;
  if (hit) return guard.reject(res, hit);
  const filter = before(req.query?.before);
  if (filter === null) return res.status(400).json({ success: false, message: "Invalid activity cursor." });
  const cfg = require("../../lib/activity.js").config();
  if (!cfg) return res.status(500).json({ success: false, message: "Supabase config missing." });
  try {
    const rows = await list(cfg, 201, filter);
    const next = rows.length > 200 ? cursorFor(rows[199]) : null;
    return res.status(200).json({ success: true, activities: rows.slice(0, 200), next });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ success: false, message: "Could not fetch activity: " + e.message });
  }
};
