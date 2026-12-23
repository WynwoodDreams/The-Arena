const guard = require('../../lib/guard.js');
const knox = require('../../lib/knox-chat.js');
const activity = require('../../lib/activity.js');

// Counts what the answer used. What was said is not stored, and a failed save never costs the operator the answer.
async function track(used, ms) {
  const cfg = activity.config();
  if (!cfg) return;
  const save = activity.insert(cfg, {
    agent: activity.internal.talk, status: 'Chat', task: null, model: knox.MODEL,
    execution_time_ms: ms, token_usage: used.tokens, cost: Number(used.cost.toFixed(6))
  }).catch(e => console.error('Chat usage not saved:', e.message));
  await Promise.race([save, new Promise(done => setTimeout(done, 2500).unref())]);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Use POST to talk to Knox.' });
  }
  // Knox costs money to answer, so the key is required even when the other routes would let it pass.
  if (!process.env.ARENA_ACCESS_KEY || !process.env.ANTHROPIC_API_KEY) {
    return res.status(503).json({ success: false, message: 'Knox is not set up on this server yet.' });
  }
  const hit = guard.check(req);
  if (hit) return guard.reject(res, hit);
  const parsed = knox.parse(req.body);
  if (parsed.error) return res.status(400).json({ success: false, message: parsed.error });
  try {
    const started = Date.now();
    const used = await knox.ask({ key: process.env.ANTHROPIC_API_KEY, reports: parsed.reports, messages: parsed.history });
    await track(used, Date.now() - started);
    const { reply } = used;
    if (!reply) throw new Error('empty reply');
    return res.status(200).json({ success: true, reply });
  } catch (e) {
    console.error(e);
    return res.status(502).json({ success: false, message: 'Knox could not answer just now. Try again in a moment.' });
  }
};
