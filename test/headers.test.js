const test = require('node:test');
const assert = require('node:assert/strict');
const headers = Object.fromEntries(require('../vercel.json').headers[0].headers.map(h => [h.key, h.value]));

test('the site may use its own microphone and play the audio Knox sends', () => {
  assert.match(headers['Permissions-Policy'], /microphone=\(self\)/);
  assert.match(headers['Content-Security-Policy'], /media-src 'self' blob: data:/);
});
