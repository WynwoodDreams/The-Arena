const guard = require('../../lib/guard.js');
const activity = require('../../lib/activity.js');

// A single snapshot is one atomic record. Its cumulative counts never enter run totals.
const { snapshot: agent, talk, usage } = activity.internal;
const allowed = new Set([
  'agent.max_turns', 'agent.max_iterations', 'agent.gateway_timeout',
  'model.context_length', 'model.max_tokens', 'compression.enabled',
  'compression.threshold', 'compression.threshold_tokens',
  'compression.target_ratio', 'terminal.timeout'
]);

function normalize(value) {
  const models = value?.models;
  if (!Array.isArray(models) || models.length > 128) return null;
  const names = new Set();
  let total = 0;
  for (const row of models) {
    if (!Array.isArray(row) || row.length !== 4) return null;
    const [name, ...counts] = row;
    if (typeof name !== 'string' || !name.trim() || name.length > 160 || names.has(name)) return null;
    if (!counts.every(n => Number.isSafeInteger(n) && n >= 0)) return null;
    names.add(name);
    total += counts[1] + counts[2];
    if (!Number.isSafeInteger(total)) return null;
  }
  const settings = {};
  for (const [key, n] of Object.entries(value.settings || {})) {
    if (allowed.has(key) && (Number.isFinite(n) || typeof n === 'boolean')) settings[key] = n;
  }
  return {models, settings};
}

// Finished Hermes cron sessions, as counted by Hermes itself (hermes/miasi-usage.py). No conversation text.
function sessions(value) {
  if (!Array.isArray(value) || !value.length || value.length > 100) return null;
  const records = [];
  for (const s of value) {
    if (typeof s?.id !== 'string' || !/^[\w.:-]{1,120}$/.test(s.id)) return null;
    const start = Date.parse(s.start), end = Date.parse(s.end);
    if (!Number.isSafeInteger(s.tokens) || s.tokens < 0 || s.tokens > 2147483647 || !Number.isFinite(s.cost) || s.cost < 0 || !(end >= start)) return null;
    records.push({
      agent: usage, status: 'Cron session', model: String(s.model || '').trim().slice(0, 160) || null,
      task: JSON.stringify({ id: s.id, title: String(s.title || '').slice(0, 80), start: new Date(start).toISOString(), end: new Date(end).toISOString(), included: s.included === true }),
      execution_time_ms: Math.min(end - start, 2147483647), token_usage: s.tokens, cost: Number(s.cost.toFixed(6))
    });
  }
  return records;
}

module.exports = async function meter(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!process.env.ARENA_ACCESS_KEY || !guard.keyOk(req)) {
    return res.status(401).json({message: 'Arena key required.'});
  }
  if (!['GET','POST'].includes(req.method)) return res.status(405).json({message: 'Use GET or POST.'});
  const cfg = activity.config();
  if (!cfg) return res.status(500).json({message: 'Storage unavailable.'});
  try {
    if (req.method === 'POST') {
      if (req.body?.sessions) {
        const records = sessions(req.body.sessions);
        if (!records) return res.status(400).json({message: 'Invalid sessions.'});
        await activity.insert(cfg, records);
        return res.status(201).json({success: true, saved: records.length});
      }
      const snapshot = normalize(req.body);
      if (!snapshot) return res.status(400).json({message: 'Invalid token snapshot.'});
      await activity.insert(cfg, {
        agent, status: 'Snapshot', task: JSON.stringify(snapshot),
        execution_time_ms: 0, token_usage: 0, cost: 0
      });
      return res.status(201).json({success: true});
    }
    const latest = (name, columns, limit) => activity.rest(cfg, 'GET',
      '?agent=eq.' + name + '&select=' + columns + '&order=created_at.desc,id.desc&limit=' + limit);
    const figures = 'id,model,token_usage,cost,execution_time_ms,created_at';
    const [records, chats, runs] = await Promise.all([
      latest(agent, 'task,created_at', 1), latest(talk, figures, 1000), latest(usage, figures + ',task', 1000)
    ]);
    const extras = {chats, sessions: runs.flatMap(({task, ...row}) => { try { return [{...row, ...JSON.parse(task)}]; } catch { return []; } })};
    if (!records.length) return res.status(200).json({snapshot: null, ...extras});
    const snapshot = normalize(JSON.parse(records[0].task));
    if (!snapshot) throw new Error('Invalid stored snapshot');
    return res.status(200).json({snapshot, received: records[0].created_at, ...extras});
  } catch {
    return res.status(502).json({message: 'Could not access usage history.'});
  }
};
