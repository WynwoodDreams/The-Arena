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
  const fetchImpl = async (url, opts) => { sent = { url, opts, body: JSON.parse(opts.body) }; return { ok: true, json: async () => ({ content: [{ type: 'text', text: ' All eight are up. ' }] }) }; };
  const out = await knox.ask({ key: 'k', reports: [], messages: [{ role: 'user', content: 'hi' }], fetchImpl });
  assert.equal(out, 'All eight are up.');
  assert.equal(sent.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(sent.opts.headers['x-api-key'], 'k');
  assert.equal(sent.body.model, 'claude-haiku-5-5');
  assert.ok(sent.body.max_tokens <= knox.LIMITS.reply);
});

test('ask throws when the model refuses', async () => {
  await assert.rejects(knox.ask({ key: 'k', reports: [], messages: [], fetchImpl: async () => ({ ok: false, status: 500 }) }), /500/);
});
