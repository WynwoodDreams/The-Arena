const test = require('node:test');
const assert = require('node:assert/strict');

process.env.ARENA_ACCESS_KEY = 'test';
process.env.ELEVENLABS_API_KEY = 'el-test-not-real';
process.env.ELEVENLABS_VOICE_ID = 'voice-test';
const handler = require('../api/knox/speak.js');

function call(req, fetchImpl) {
  globalThis.fetch = fetchImpl;
  return new Promise(async resolve => {
    const out = { status: 200, body: null, headers: {} };
    const res = { setHeader: (k, v) => { out.headers[k] = v; return res; }, status: s => { out.status = s; return res; },
      json: b => { out.body = b; resolve(out); return res; }, send: b => { out.body = b; resolve(out); return res; } };
    await handler(req, res);
    resolve(out);
  });
}
const origin = { origin: 'https://the-arena.example', host: 'the-arena.example', 'x-arena-key': 'test' };
const ok = { method: 'POST', headers: origin, body: { text: 'All eight sites are up.' } };
const audioFetch = async (url, opts) => ({ ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer, _url: url, _opts: opts });

test('speaks Knox text with the key, voice and model from the server', async () => {
  let seen;
  const r = await call(ok, async (url, opts) => { seen = { url, opts }; return audioFetch(url, opts); });
  assert.equal(r.status, 200);
  assert.equal(r.headers['Content-Type'], 'audio/mpeg');
  assert.match(seen.url, /text-to-speech\/voice-test/);
  assert.equal(seen.opts.headers['xi-api-key'], 'el-test-not-real');
  assert.equal(JSON.parse(seen.opts.body).text, 'All eight sites are up.');
});

test('refuses without the Arena key, the wrong origin or a bad method', async () => {
  assert.equal((await call({ ...ok, headers: { ...origin, 'x-arena-key': 'no' } }, audioFetch)).status, 401);
  assert.equal((await call({ ...ok, headers: { ...origin, origin: 'https://evil.example' } }, audioFetch)).status, 403);
  assert.equal((await call({ method: 'GET', headers: origin }, audioFetch)).status, 405);
});

test('empty text is refused and long text is cut', async () => {
  assert.equal((await call({ ...ok, body: { text: '  ' } }, audioFetch)).status, 400);
  let sent;
  await call({ ...ok, body: { text: 'x'.repeat(5000) } }, async (u, o) => { sent = JSON.parse(o.body).text; return audioFetch(u, o); });
  assert.equal(sent.length, 600);
});

test('a failed voice request answers 502 without the key', async () => {
  const r = await call(ok, async () => ({ ok: false, status: 401 }));
  assert.equal(r.status, 502);
  assert.doesNotMatch(JSON.stringify(r.body), /el-test/);
});

test('no voice configured answers 503', async () => {
  const saved = process.env.ELEVENLABS_VOICE_ID;
  delete process.env.ELEVENLABS_VOICE_ID;
  assert.equal((await call(ok, audioFetch)).status, 503);
  process.env.ELEVENLABS_VOICE_ID = saved;
});
