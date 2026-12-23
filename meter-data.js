// What the Meter works out from the reports: totals, groups for the waves, and what is worth a decision.
// Side-effect free. A figure a report did not carry stays unknown; it is never counted as zero.
(function (root) {
  'use strict';
  const P = typeof module === 'object' && module.exports ? require('./pilot.js') : root.Pilot;
  const DAY = 86400000;
  const amount = value => { const n = Number(value); return Number.isFinite(n) && n > 0 ? n : 0; };
  const modelOf = row => String(row.model || '').trim();
  const taskOf = row => P.jobs.find(j => j.id === P.jobId(row))?.title || String(row.status || 'Untitled');
  // Extra checks are plain scripts (hermes/miasi-watch.py), so a missing model is expected there.
  const isScript = row => P.watches.some(w => w.title === row.status);
  const isAi = row => !!modelOf(row) || amount(row.token_usage) > 0 || amount(row.cost) > 0;
  function flagged(row) {
    if (P.writings.includes(row.status)) return /^could not write/i.test(row.task || '');
    return !['passed', 'reported'].includes(P.result(row));
  }
  const mine = rows => rows.filter(row => P.agents.some(a => a.match.test(row.agent)));

  function summarize(rows) {
    const s = { count: rows.length, cost: 0, tokens: 0, ms: 0, priced: 0, counted: 0, timed: 0, ai: 0, flagged: 0 };
    for (const row of rows) {
      const cost = amount(row.cost), tokens = amount(row.token_usage), ms = amount(row.execution_time_ms);
      s.cost += cost; s.tokens += tokens; s.ms += ms;
      if (cost) s.priced++;
      if (tokens) s.counted++;
      if (ms) s.timed++;
      if (isAi(row)) s.ai++;
      if (flagged(row)) s.flagged++;
    }
    return s;
  }

  function within(rows, days, now) {
    if (!days) return rows;
    const from = P.offsetDay(P.eastern(now).day, 1 - days);
    return rows.filter(row => P.eastern(row.created_at).day >= from);
  }

  function groups(rows, by, now) {
    const found = new Map();
    const name = { model: r => modelOf(r) || 'No model named', task: taskOf, agent: P.agentName, day: r => P.eastern(r.created_at).day }[by];
    if (by === 'day' && rows.length) {
      // A day without reports is part of the picture.
      const first = rows.map(name).sort()[0];
      for (let d = first; d <= P.eastern(now).day; d = P.offsetDay(d, 1)) found.set(d, []);
    }
    for (const row of rows) { const k = name(row); if (!found.has(k)) found.set(k, []); found.get(k).push(row); }
    return [...found].map(([key, list]) => ({ key, rows: list, ...summarize(list) }));
  }

  const plain = text => text.replace(/\d+/g, '#').toLowerCase();
  // The same finding in report after report means a fix, or dropping it from the check.
  function repeats(rows) {
    const out = [];
    for (const g of groups(rows, 'task')) {
      if (g.key === 'Daily report' || P.writings.includes(g.key)) continue;
      const list = g.rows.map(r => P.issues(r).filter(f => f.kind !== 'approval'));
      let best = null;
      for (const issue of list[0]) {
        let run = 0;
        while (run < list.length && list[run].some(f => plain(f.text) === plain(issue.text))) run++;
        if (run >= 3 && (!best || run > best.run)) best = { run, text: issue.text };
      }
      if (best) out.push({ task: g.key, ...best });
    }
    return out.sort((a, b) => b.run - a.run);
  }

  function month(rows, now) {
    const today = P.eastern(now).day, from = today.slice(0, 7);
    const spent = summarize(rows.filter(r => P.eastern(r.created_at).day.startsWith(from)));
    const [y, m, d] = today.split('-').map(Number);
    return { ...spent, projected: spent.cost / d * new Date(Date.UTC(y, m, 0)).getUTCDate() };
  }

  // Newest first in, most pressing first out. Each entry names the group of waves that shows it.
  function decisions(rows, { now, budget = 0, all = rows, money }) {
    const out = [];
    const total = summarize(rows), spent = month(all, now);
    const runs = n => n + (n === 1 ? ' run' : ' runs');
    if (budget && spent.cost > budget) {
      out.push({ level: 'high', title: `Over budget: ${money(spent.cost)} of ${money(budget)} this month`, text: 'Pause or trim the task that costs most.', by: 'task' });
    } else if (budget && spent.projected > budget) {
      out.push({ level: 'high', title: `On pace for ${money(spent.projected)} against a ${money(budget)} budget`, text: 'Based on the cost reported so far this month.', by: 'task' });
    }
    const unpriced = rows.filter(r => isAi(r) && !amount(r.cost));
    if (unpriced.length) {
      out.push({ level: 'high', title: `Cost is missing for ${unpriced.length} of ${total.ai} AI runs`,
        text: 'They used a model but reported no cost. Have the reporter send tokens and cost.', by: 'model', key: modelOf(unpriced[0]) || 'No model named' });
    }
    for (const r of repeats(rows).slice(0, 2)) {
      out.push({ level: 'mid', title: `${r.task}: the same problem ${r.run} reports in a row`, text: r.text, by: 'task', key: r.task });
    }
    const week = groups(all.filter(r => now - new Date(r.created_at) < 7 * DAY), 'task');
    const before = groups(all.filter(r => { const age = now - new Date(r.created_at); return age >= 7 * DAY && age < 14 * DAY; }), 'task');
    const jumps = [];
    for (const g of week) {
      const old = before.find(b => b.key === g.key);
      if (old?.priced && g.priced && g.cost / g.priced > 1.5 * old.cost / old.priced) {
        jumps.push({ added: g.cost - g.priced * old.cost / old.priced, level: 'mid', title: `${g.key} costs ${(g.cost / g.priced / (old.cost / old.priced)).toFixed(1)} times more per run`,
          text: `${money(g.cost / g.priced)} a run in the last 7 days, ${money(old.cost / old.priced)} the week before.`, by: 'task', key: g.key });
      }
    }
    // Only the two that add the most money, so the list stays short enough to act on.
    out.push(...jumps.sort((a, b) => b.added - a.added).slice(0, 2));
    const nameless = rows.filter(r => !isAi(r) && !isScript(r));
    if (nameless.length) {
      out.push({ level: 'low', title: `${runs(nameless.length)} named no model`, text: 'Could be free scripts or untracked AI. Have each check say which.', by: 'model', key: 'No model named' });
    }
    return out;
  }

  const api = { summarize, within, groups, repeats, month, decisions, mine, taskOf, flagged, isAi };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MeterData = api;
})(typeof window === 'undefined' ? globalThis : window);
