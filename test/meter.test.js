const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../meter-data.js');
const now = Date.parse('2026-12-23T17:00:00Z');
const money = n => '$' + n.toFixed(2);
const row = (day, extra = {}) => ({ id: day + Math.random(), agent: 'Hermes', status: 'Morning brief', task: 'Good morning.', model: 'm', token_usage: 0, cost: 0, execution_time_ms: 0, created_at: `2026-12-${day}T13:00:00Z`, ...extra });
const titles = (rows, extra = {}) => D.decisions(rows, { now, money, ...extra }).map(d => d.title).join('\n');

test('a figure nobody reported stays unknown', () => {
  const s = D.summarize([row(23), row(22, { cost: 0.5, token_usage: 100 })]);
  assert.deepEqual([s.ai, s.priced, s.counted, s.timed, s.cost], [2, 1, 1, 0, 0.5]);
  assert.match(titles([row(23), row(22, { cost: 0.5 })]), /Cost is missing for 1 of 2 AI runs/);
});

test('plain scripts are not blamed for naming no model', () => {
  const none = { model: null, status: 'Data freshness', task: 'Arrest Intelligence: updated today' };
  assert.equal(titles([row(23, none)]), '');
  assert.match(titles([row(23, { ...none, status: 'Website check', task: 'A: HTTP 200' })]), /1 run named no model/);
});

test('ranges use Miami days and empty days stay in the picture', () => {
  assert.equal(D.within([row(23), row(17), row(16)], 7, now).length, 2);
  assert.deepEqual(D.groups([row(23), row(21)], 'day', now).map(g => g.count), [1, 0, 1]);
});

test('the same problem three reports in a row is worth a decision', () => {
  const infra = (d, task) => row(d, { model: null, status: 'Infrastructure check', task });
  const bad = 'Hostinger data unavailable | GitHub visible: 14 repositories';
  assert.match(titles([infra(23, bad), infra(22, bad), infra(21, bad)]), /Infrastructure: the same problem 3 reports in a row/);
  assert.doesNotMatch(titles([infra(23, bad), infra(22, 'GitHub visible: 14 repositories'), infra(21, bad)]), /in a row/);
});

test('budget and cost jumps compare reported money only', () => {
  const rows = [row(23, { cost: 4 }), row(12, { cost: 1 })];
  assert.match(titles(rows, { budget: 4 }), /Over budget: \$5.00 of \$4.00/);
  assert.match(titles(rows, { budget: 6 }), /On pace for \$6.74/);
  assert.doesNotMatch(titles(rows, { budget: 9 }), /budget/);
  assert.match(titles(rows), /Morning brief costs 4.0 times more per run/);
});

test('no AI is a known cost of nothing, not a missing one', () => {
  const none = row(23, { model: 'none', status: 'Website check', task: 'A: HTTP 200' });
  assert.equal(titles([none]), '');
  assert.deepEqual(D.groups([none], 'model', now).map(g => [g.key, g.free, g.ai]), [['No AI used', 1, 0]]);
});

test('a session fills in the report it wrote and nothing else', () => {
  const infra = row(23, { model: 'openai/gpt-oss-20b', status: 'Infrastructure check', task: 'ok' });
  const script = row(23, { model: null, status: 'Website check', task: 'A: HTTP 200' });
  const s = { id: 'cron_1', title: 'Infra', model: 'gpt-oss-20b', start: '2026-12-23T12:59:00Z', end: '2026-12-23T13:01:00Z', token_usage: 5000, cost: 0.002, execution_time_ms: 120000 };
  const out = D.attach([script, infra], { sessions: [s, s], chats: [{ id: 'c', model: 'h', token_usage: 9, cost: 0.001, created_at: '2026-12-23T14:00:00Z' }] });
  assert.equal(out.length, 3);
  assert.deepEqual([D.summarize(out).cost.toFixed(3), D.summarize(out).tokens], ['0.003', 5009]);
  assert.equal(out.find(r => r.original).original, infra);
  assert.equal(out.find(r => r.status === 'Website check').token_usage, 0);
  assert.equal(D.summarize(out).flagged, 0);
  // A session with no matching report still counts as spending.
  assert.equal(D.attach([script], { sessions: [s] }).filter(r => r.extra).length, 1);
});
