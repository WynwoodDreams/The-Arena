// Stable descending pagination, including records with the same creation time.
const activity = require("./activity.js");

function cursorFor(row) {
  return row.created_at + "|" + row.id;
}

function before(cursor) {
  if (cursor === undefined) return "";
  if (typeof cursor !== "string" || cursor.length > 96) return null;
  const [time, id, ...extra] = cursor.split("|");
  if (extra.length || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(time)
      || !Number.isFinite(Date.parse(time)) || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return null;
  return "&or=" + encodeURIComponent(`(created_at.lt.${time},and(created_at.eq.${time},id.lt.${id}))`);
}

async function list(cfg, limit = 200, filter = "") {
  const rows = await activity.rest(cfg, "GET", "?select=*&agent=not.in.(" + activity.reserved.join(",") + ")&order=created_at.desc,id.desc&limit=" + limit + filter);
  return Array.isArray(rows) ? rows : [];
}

module.exports = { list, before, cursorFor };
