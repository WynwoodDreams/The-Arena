// Run with: npm test
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

function fakeRes() {
  const res = { headers: {}, statusCode: 0, body: null };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}
function req(extra = {}) {
  const { headers, ...rest } = extra;
  return { method: "POST", ...rest, headers: { host: "arena.test", origin: "https://arena.test", ...headers } };
}
const realFetch = global.fetch;
const env = { ...process.env };
beforeEach(() => { delete require.cache[require.resolve("../api/monitor/run.js")]; });
afterEach(() => { global.fetch = realFetch; process.env = { ...env }; });

test("guard: missing origin is rejected", () => {
  const guard = require("../lib/guard.js");
  assert.equal(guard.check({ headers: { host: "a" } }).status, 403);
  assert.equal(guard.check({ headers: { host: "a", origin: "https://evil" } }).status, 403);
  assert.equal(guard.check({ headers: { host: "a", origin: "https://a" } }), null);
});

test("guard: access key required only when configured", () => {
  const guard = require("../lib/guard.js");
  process.env.ARENA_ACCESS_KEY = "secret";
  assert.equal(guard.check(req()).status, 401);
  assert.equal(guard.check(req({ headers: { "x-arena-key": "wrong" } })).status, 401);
  assert.equal(guard.check(req({ headers: { "x-arena-key": "secret" } })), null);
  assert.equal(guard.check(req(), { requireKey: false }), null);
});

test("scout: forwards to n8n and answers Started", async () => {
  process.env.N8N_SCOUT_WEBHOOK_URL = "https://n8n.test/webhook/scout";
  let called = null;
  global.fetch = async (url, opts) => { called = { url, opts }; return { ok: true, status: 200 }; };
  const res = fakeRes();
  await require("../api/scout/run.js")(req(), res);
  assert.equal(res.statusCode, 202);
  assert.equal(res.body.status, "Started");
  assert.equal(called.url, "https://n8n.test/webhook/scout");
});

test("scout: rejects a request without the page origin before touching n8n", async () => {
  process.env.N8N_SCOUT_WEBHOOK_URL = "https://n8n.test/webhook/scout";
  let called = false;
  global.fetch = async () => { called = true; return { ok: true }; };
  const res = fakeRes();
  await require("../api/scout/run.js")({ method: "POST", headers: { host: "arena.test" } }, res);
  assert.equal(res.statusCode, 403);
  assert.equal(called, false);
});

test("flow: derives the Grant Radar path from the Scout host", async () => {
  delete process.env.N8N_GRANT_RADAR_WEBHOOK_URL;
  process.env.N8N_SCOUT_WEBHOOK_URL = "https://n8n.test/webhook/scout";
  let url = null;
  global.fetch = async (u) => { url = u; return { ok: true, status: 200 }; };
  const res = fakeRes();
  await require("../api/flow/run.js")(req(), res);
  assert.equal(res.statusCode, 202);
  assert.equal(url, "https://n8n.test/webhook/agent-arena-grant-radar");
});

test("flow: starts Agent Ideas on the Scout host and rejects unknown workflows", async () => {
  delete process.env.N8N_AGENT_IDEAS_WEBHOOK_URL;
  process.env.N8N_SCOUT_WEBHOOK_URL = "https://n8n.test/webhook/agent-arena-scout";
  let url = null, sent = null;
  global.fetch = async (u, o) => { url = u; sent = JSON.parse(o.body); return { ok: true, status: 200 }; };
  const handler = require("../api/flow/run.js");
  const a = fakeRes(); await handler(req({ body: { workflow: "agent-ideas" } }), a);
  assert.equal(a.statusCode, 202);
  assert.equal(url, "https://n8n.test/webhook/agent-arena-agent-ideas");
  assert.equal(sent.workflow, "agent-ideas");
  const b = fakeRes(); await handler(req({ body: { workflow: "ai-jobs-monitor" } }), b);
  assert.equal(b.statusCode, 400, "Scout-driven workflow is not startable from Flow");
  const c = fakeRes(); await handler(req({ body: { workflow: "../etc" } }), c);
  assert.equal(c.statusCode, 400);
  delete process.env.N8N_JEV_GATE_AI_JOBS_MONITOR_WEBHOOK_URL;
  const d = fakeRes(); await handler(req({ body: { workflow: "jev-gate-ai-jobs-monitor" } }), d);
  assert.equal(d.statusCode, 202);
  assert.equal(url, "https://n8n.test/webhook/agent-arena-jev-gate-ai-jobs-monitor");
  assert.equal(sent.workflow, "jev-gate-ai-jobs-monitor");
});

test("monitor: checks every site once, then serves the cache", async () => {
  let hits = 0;
  global.fetch = async () => { hits++; return { ok: true, status: 200, headers: { get: () => null }, body: { cancel: async () => {} } }; };
  const handler = require("../api/monitor/run.js");
  const a = fakeRes(); await handler(req(), a);
  const b = fakeRes(); await handler(req(), b);
  assert.equal(a.statusCode, 200);
  assert.equal(a.body.sites.length, require("../connections.js").length);
  assert.equal(a.body.cached, false);
  assert.equal(b.body.cached, true);
  assert.equal(hits, require("../connections.js").length);
});

test("portfolio.json holds only public fields", () => {
  const j = require("../board/portfolio.json");
  assert.equal(j.app, "my-arena-portfolio");
  for (const [id, p] of Object.entries(j.items)) {
    assert.match(id, /^[A-Za-z0-9_.~:@+-]{1,200}$/);
    for (const k of ["tasks", "notes", "people", "files"]) assert.equal(k in p, false, `${id} must not carry ${k}`);
  }
});

test("analytics: reports online now per site and a total from the 5-minute window", async () => {
  process.env.VERCEL_ANALYTICS_TOKEN = "t"; process.env.ARENA_ACCESS_KEY = "k";
  const sites = require("../lib/analytics-sites.js");
  global.fetch = async (u) => {
    const url = new URL(u);
    const minutes = (Date.parse(url.searchParams.get("until")) - Date.parse(url.searchParams.get("since"))) / 60000;
    const short = minutes <= 5;
    if (url.searchParams.get("projectId") === sites[0].project) return { ok: true, json: async () => ({ data: short ? { visitors: 3, pageviews: 4 } : { visitors: 100, pageviews: 150 } }) };
    return { ok: false, status: 404, json: async () => ({ error: { code: "web_analytics_not_enabled" } }) };
  };
  const res = fakeRes();
  await require("../api/analytics/sites.js")(req({ headers: { "x-arena-key": "k" }, body: {} }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.onlineWindowMinutes, 5);
  assert.equal(res.body.sites[0].online, 3);
  assert.equal(res.body.sites[0].visitors, 100);
  assert.equal(res.body.sites[1].online, null);
  assert.equal(res.body.totalOnline, 3);
  assert.equal(res.body.onlineSites, 1);
});

test("projects: lists recent commits with line counts and keeps unknown counts null", async () => {
  const projects = require("../api/projects/status");
  global.fetch = async (url) => {
    const json = /\/commits\?per_page=/.test(url)
      ? [1, 2, 3].map(n => ({ sha: "abcdef" + n + "0000000", commit: { message: "Change " + n + "\n\nbody", committer: { date: "2026-10-0" + n + "T00:00:00Z" }, author: { name: "Dev" } }, author: { login: "dev", avatar_url: "https://avatars.githubusercontent.com/u/1" } }))
      : /\/status$/.test(url) ? { statuses: [{ context: "Vercel", state: "success", target_url: "https://vercel.com/x" }] }
      : /\/commits\//.test(url) ? { stats: { additions: 10, deletions: 4 } }
      : {};
    return { ok: true, status: 200, json: async () => json };
  };
  delete process.env.GITHUB_TOKEN;
  const res = fakeRes();
  await projects({ method: "GET" }, res);
  assert.equal(res.statusCode, 200);
  const cob = res.body.projects.find(p => p.id === "cob");
  assert.equal(cob.recentCommits.length, 3);
  assert.equal(cob.lastCommit.sha, "abcdef1");
  assert.equal(cob.recentCommits[0].author, "dev");
  assert.equal(cob.recentCommits[0].additions, 10);
  assert.equal(cob.recentCommits[2].additions, null, "only two commits are detailed without a token");
  assert.equal(cob.recentCommits[0].fullSha, undefined);
  assert.deepEqual(cob.codeActivity, { commits: 3, counted: 2, additions: 20, deletions: 8 });
  assert.equal(cob.deployment.status, "success");
  const bb = res.body.projects.find(p => p.id === "buildersbench");
  assert.equal(bb.source, "github");
  assert.equal(bb.repository, "https://github.com/WynwoodDreams/4Projects");
});

test("decisions: reports unconfigured without touching the network", async () => {
  const sync = require("../api/decisions/sync");
  delete process.env.SUPABASE_URL; delete process.env.SUPABASE_SERVICE_ROLE_KEY; delete process.env.ARENA_ACCESS_KEY;
  let hits = 0; global.fetch = async () => { hits++; throw new Error("must not be called"); };
  const res = fakeRes();
  await sync(req({ body: { decisions: [] } }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.configured, false);
  assert.equal(hits, 0);
});

test("decisions: cleans input, keeps settled rows settled, and returns the shared list", async () => {
  const sync = require("../api/decisions/sync");
  process.env.SUPABASE_URL = "https://example.supabase.co"; process.env.SUPABASE_SERVICE_ROLE_KEY = "service"; delete process.env.ARENA_ACCESS_KEY;
  const id1 = "11111111-1111-4111-8111-111111111111", id2 = "22222222-2222-4222-8222-222222222222";
  const calls = [];
  global.fetch = async (url, opts) => {
    calls.push({ url: String(url), method: opts.method, body: opts.body ? JSON.parse(opts.body) : null, auth: opts.headers.Authorization });
    if (opts.method === "GET" && /id=in/.test(url)) return { ok: true, status: 200, json: async () => [{ id: id2, status: "rejected" }] };
    if (opts.method === "POST") return { ok: true, status: 204 };
    return { ok: true, status: 200, json: async () => [{ id: id2, key: "health-cob", agent: "monitor", kind: "issue", title: "Opportunity Board · HTTP 503", detail: "", status: "rejected", note: "flaky host", created_at: "2026-10-10T00:00:00.000Z", decided_at: "2026-10-11T00:00:00.000Z", updated_at: "2026-10-11T00:00:00.000Z" }] };
  };
  const res = fakeRes();
  await sync(req({ body: { decisions: [
    { id: id1, key: "manual", agent: "forge", kind: "approval", title: "Merge skill PR", detail: "x", status: "pending", createdAt: "2026-10-12T00:00:00.000Z" },
    { id: id2, key: "health-cob", agent: "monitor", kind: "issue", title: "Opportunity Board needs attention", status: "pending", createdAt: "2026-10-10T00:00:00.000Z" },
    { id: "not-a-uuid", agent: "monitor", kind: "issue", title: "bad", status: "pending", createdAt: "2026-10-10T00:00:00.000Z" },
    { id: id1, agent: "hacker", kind: "issue", title: "bad agent", status: "pending", createdAt: "2026-10-10T00:00:00.000Z" }
  ] } }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.pushed, 2, "two valid rows after cleaning");
  const upsert = calls.find(c => c.method === "POST");
  assert.equal(upsert.body.length, 1, "the stale pending copy of a rejected decision is not written");
  assert.equal(upsert.body[0].id, id1);
  assert.equal(upsert.auth, "Bearer service");
  assert.equal(res.body.decisions[0].note, "flaky host");
  assert.equal(res.body.decisions[0].status, "rejected");
});

test("decisions: writes need the access key when one is configured", async () => {
  const sync = require("../api/decisions/sync");
  process.env.ARENA_ACCESS_KEY = "secret";
  const res = fakeRes();
  await sync(req({ body: { decisions: [] } }), res);
  assert.equal(res.statusCode, 401);
});

test("projects: private repositories expose only commit time and deploy state", async () => {
  const projects = require("../api/projects/status");
  global.fetch = async (url) => {
    const json = /\/commits\?per_page=/.test(url)
      ? [{ sha: "abcdef10000000", commit: { message: "secret plan", committer: { date: "2026-10-01T00:00:00Z" }, author: { name: "Dev" } }, author: { login: "dev" } }]
      : /\/status$/.test(url) ? { statuses: [{ context: "Vercel", state: "success", target_url: "https://vercel.com/secret" }] }
      : /\/commits\//.test(url) ? { stats: { additions: 10, deletions: 4 } }
      : { private: !/\/COB$/i.test(url) };
    return { ok: true, status: 200, json: async () => json };
  };
  process.env.GITHUB_TOKEN = "test-token";
  const res = fakeRes();
  try {
    await projects({ method: "GET" }, res);
  } finally {
    delete process.env.GITHUB_TOKEN;
  }
  const hidden = res.body.projects.find(p => p.private);
  assert.deepEqual(hidden.lastCommit, { at: "2026-10-01T00:00:00Z" });
  assert.deepEqual(hidden.recentCommits, []);
  assert.equal(hidden.codeActivity, null);
  assert.deepEqual(hidden.deployment, { provider: "Vercel", status: "success", url: null });
  assert.doesNotMatch(JSON.stringify(hidden), /secret|abcdef1|"dev"/);
  const open = res.body.projects.find(p => p.id === "cob");
  assert.equal(open.recentCommits[0].message, "secret plan");
});
