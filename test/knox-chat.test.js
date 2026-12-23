const test = require('node:test');
const assert = require('node:assert/strict');
const knox = require('../lib/knox-chat.js');

test('parse keeps a short message and drops empty input', () => {
  assert.equal(knox.parse({ message: '   ' }).error, 'Say something first.');
  assert.equal(knox.parse(null).error, 'Send a JSON body.');
  const p = knox.parse({ message: 'How are the sites?' });
  assert.deepEqual(p.history, [{ role: 'user', content: 'How are the sites?' }]);
});

test('parse limits length, strips control characters and caps reports', () => {
  const long = 'x'.repeat(5000);
  assert.equal(knox.parse({ message: long }).history[0].content.length, knox.LIMITS.message);
  const p = knox.parse({ message: 'hi\u0000there', reports: Array.from({ length: 100 }, (_, i) => ({ at: 'a', check: 'c' + i, summary: 's' })) });
  assert.equal(p.message, 'hi there');
  assert.equal(p.reports.length, knox.LIMITS.reports);
  assert.equal(knox.parse({ message: 'x', reports: [{ check: '', summary: 's' }] }).reports.length, 0);
});

test('history alternates and opens with the operator', () => {
  const p = knox.parse({ message: 'and now?', history: [
    { role: 'knox', text: 'Hello.' }, { role: 'you', text: 'a' }, { role: 'you', text: 'b' }, { role: 'knox', text: 'c' }, { role: 'you', text: 'd' }
  ] });
  // The opening Knox turn is dropped, a repeated operator turn is skipped, and the trailing operator turn is replaced by the new message.
  assert.deepEqual(p.history.map(t => t.role), ['user', 'assistant', 'user']);
  assert.deepEqual(p.history.map(t => t.content), ['a', 'c', 'and now?']);
});

test('system prompt carries the reports and the limits on what Knox may do', () => {
  const s = knox.system([{ at: 'Dec 23, 9:00 AM ET', check: 'Website checks', summary: '8 of 8 sites up', detail: 'Miami SI: HTTP 200' }]);
  assert.match(s, /Website checks \| 8 of 8 sites up \| Miami SI: HTTP 200/);
  assert.match(s, /cannot approve, decline, deploy, run a job/);
  assert.match(knox.system([]), /No reports are loaded/);
});

test('ask sends the key, the model and the reports, and returns plain text', async () => {
  let sent;
  const fetchImpl = async (url, opts) => { sent = { url, opts, body: JSON.parse(opts.body) }; return { ok: true, json: async () => ({ content: [{ type: 'text', text: ' All eight are up. ' }], usage: { input_tokens: 3000, output_tokens: 100 } }) }; };
  const out = await knox.ask({ key: 'k', reports: [], messages: [{ role: 'user', content: 'hi' }], fetchImpl });
  assert.deepEqual([out.reply, out.tokens, out.cost.toFixed(6)], ['All eight are up.', 3100, '0.000350']);
  assert.equal(sent.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(sent.opts.headers['x-api-key'], 'k');
  assert.equal(sent.body.model, 'claude-haiku-5-5');
  assert.ok(sent.body.max_tokens <= knox.LIMITS.reply);
});

test('ask throws when the model refuses', async () => {
  await assert.rejects(knox.ask({ key: 'k', reports: [], messages: [], fetchImpl: async () => ({ ok: false, status: 500 }) }), /500/);
});

test('an answer still arrives when its usage cannot be saved, and what was said is never stored', async () => {
  const route = require('../api/knox/chat.js'), real = global.fetch, env = { ...process.env };
  Object.assign(process.env, { ARENA_ACCESS_KEY: 'k', ANTHROPIC_API_KEY: 'a', MIASI_SUPABASE_URL: 'https://db.invalid', MIASI_SUPABASE_SECRET_KEY: 's' });
  let saved = '', fail = false;
  global.fetch = async (url, options) => {
    if (String(url).includes('anthropic')) return Response.json({ content: [{ type: 'text', text: 'secret reply' }], usage: { input_tokens: 10, output_tokens: 2 } });
    saved = options.body;
    return fail ? Response.json({}, { status: 500 }) : new Response(null, { status: 201 });
  };
  const error = console.error; console.error = () => {};
  try {
    for (fail of [false, true]) {
      const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
      await route({ method: 'POST', headers: { host: 'a', origin: 'https://a', 'x-arena-key': 'k' }, body: { message: 'secret question', reports: [] } }, res);
      assert.deepEqual([res.code, res.body.reply], [200, 'secret reply']);
      assert.equal(JSON.parse(saved)[0].token_usage, 12);
      assert.doesNotMatch(saved, /secret/);
    }
  } finally { global.fetch = real; process.env = env; console.error = error; }
});
