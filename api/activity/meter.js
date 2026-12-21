const guard = require('../../lib/guard.js');
const activity = require('../../lib/activity.js');

// A single snapshot is one atomic record. Its cumulative counts never enter run totals.
const agent = 'arena-meter-v1';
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
      const snapshot = normalize(req.body);
      if (!snapshot) return res.status(400).json({message: 'Invalid token snapshot.'});
      await activity.insert(cfg, {
        agent, status: 'Snapshot', task: JSON.stringify(snapshot),
        execution_time_ms: 0, token_usage: 0, cost: 0
      });
      return res.status(201).json({success: true});
    }
    const records = await activity.rest(cfg, 'GET',
      '?agent=eq.' + agent + '&select=task,created_at&order=created_at.desc,id.desc&limit=1');
    if (!records.length) return res.status(200).json({snapshot: null});
    const snapshot = normalize(JSON.parse(records[0].task));
    if (!snapshot) throw new Error('Invalid stored snapshot');
    return res.status(200).json({snapshot, received: records[0].created_at});
  } catch {
    return res.status(502).json({message: 'Could not access usage history.'});
  }
};
