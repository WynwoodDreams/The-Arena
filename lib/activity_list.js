// Read activity records from Supabase
const activity = require("./activity.js");

async function list(cfg, limit = 200) {
  const rows = await activity.rest(cfg, "GET", "?select=*&order=created_at.desc&limit=" + limit);
  return Array.isArray(rows) ? rows : [];
}

module.exports = { list };
