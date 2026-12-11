const guard = require("../../lib/guard.js");
const { list } = require("../../lib/activity_list.js");

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ success: false, message: "Use GET to fetch activity." });
  }
  const hit = guard.check(req, { requireKey: true });
  if (hit) return guard.reject(res, hit);
  const cfg = require("../../lib/activity.js").config();
  if (!cfg) return res.status(500).json({ success: false, message: "Supabase config missing." });
  try {
    const rows = await list(cfg, 200);
    return res.status(200).json({ success: true, activities: rows });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ success: false, message: "Could not fetch activity: " + e.message });
  }
};
