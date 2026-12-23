// Shared, side-effect-free interpretation of the Hermes pilot's existing text reports.
(function (root) {
  'use strict';
  const zone = 'America/New_York';
  const calendar = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  });
  const jobs = [
    { id: 'infra', title: 'Infrastructure', icon: 'server', hour: 6, match: /infrastructure|infra check|vps health/i,
      description: 'Hostinger resources, GitHub visibility and Vercel deployment status.' },
    { id: 'web', title: 'Website checks', icon: 'globe', hour: 9, match: /website|site check|application test|uptime/i,
      description: 'Homepage responses for the monitored sites. A successful response does not verify sign-in or features inside an app.' },
    { id: 'code', title: 'Code checks', icon: 'code-xml', hour: 12, match: /code (?:check|review|test)|noon|12\s?pm|api and mission tests/i,
      description: 'API and mission test results for the reviewed Arena commit.' },
    { id: 'proposal', title: 'Improvement proposal', icon: 'lightbulb', hour: 15, match: /proposal|improvement|3\s?pm|approval required/i,
      description: 'A suggested change for human review when there is enough evidence.' },
    { id: 'daily', title: 'Daily report', icon: 'file-text', hour: 18, match: /daily (?:report|brief|summary)|end.of.day/i,
      description: 'The day’s infrastructure, website, code and proposal findings, including any gaps in coverage.' }
  ];
  // Extra checks from hermes/miasi-watch.py. They raise findings but have no station or Run Record column.
  const watches = [
    { title: 'Data freshness', hour: 7, icon: 'database' },
    { title: 'Grant deadlines', hour: 8, icon: 'calendar-days' },
    { title: 'Build status', hour: 13, icon: 'git-branch' }
  ];
  // Who works the floor. Reports arrive under the name of the software that runs the agent, so each
  // agent lists every name it reports as. A new agent is one more entry here: it gets a figure with its
  // own accent color on the helmet, a bay, and rounds between the stations named in `rounds`.
  const agents = [
    { id: 'knox', name: 'Knox', role: 'Pilot', accent: '#ff951b', match: /\b(?:hermes|knox)\b/i,
      about: 'Runs the scheduled checks, watches the data and writes the briefs. He reports after each run and never deploys or approves anything.' }
  ];
  // Text Hermes writes with its model (hermes/miasi-agent.py). Prose is never read for findings.
  const writings = ['Weekly story', 'Build in public', 'Morning brief'];
  const isWatch = row => watches.some(w => w.title === row.status) || writings.includes(row.status);
  function eastern(date) {
    const parts = Object.fromEntries(calendar.formatToParts(new Date(date)).map(p => [p.type, p.value]));
    return { day: [parts.year, parts.month, parts.day].join('-'), minutes: Number(parts.hour) * 60 + Number(parts.minute) };
  }
  function offsetDay(day, days) {
    const d = new Date(day + 'T12:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0,10);
  }
  const atHour = hour => (hour % 12 || 12) + ':00 ' + (hour < 12 ? 'AM' : 'PM');
  function nextRun(job, now) {
    return (now.minutes >= job.hour * 60 ? 'Tomorrow' : 'Today') + ' · ' + atHour(job.hour);
  }
  function overdue(job, row, now) {
    // Give the scheduled task 15 minutes to report. Compare Miami calendar dates across DST.
    const due = now.minutes >= job.hour * 60 + 15 ? now.day : offsetDay(now.day, -1);
    return !row || eastern(row.created_at).day < due;
  }
  const isHermes = row => agents[0].match.test(row.agent);
  const agentName = row => agents.find(a => a.match.test(row.agent))?.name || row.agent;
  function jobId(row) {
    if (!isHermes(row) || isWatch(row)) return 'other';
    const status = String(row.status || '').replace(/[_-]/g,' ');
    const task = String(row.task || '');
    const byStatus = jobs.find(job => job.match.test(status));
    if (byStatus) return byStatus.id;
    if (/^(?:MIASI )?daily (?:report|summary|brief)/i.test(task) || /Infrastructure:.*\|\| *Websites:/i.test(task)) return 'daily';
    if (/^Arena [a-f0-9]+ \||API and mission tests/i.test(task)) return 'code';
    if (/Hostinger data|GitHub visible|Vercel (?:success|error)/i.test(task)) return 'infra';
    if (/: (?:HTTP \d{3}|connection failed)/i.test(task)) return 'web';
    return jobs.find(job => job.match.test(task.slice(0,80)))?.id || 'other';
  }

  function severity(text) {
    const clean = String(text || '')
      .replace(/\b(?:0|no|zero) (?:checks? |tests? )?(?:failed|failures?|errors?|issues?|missing|approvals?)(?: (?:needed|required))?\b/gi,'')
      .replace(/\b(?:failed|failures?|errors?|missing)\s*[:=]\s*0\b/gi,'');
    if (/\b(fail(?:s|ed|ures?)?|error[s]?|offline|down|timed? ?out|unreachable|refused|unhealthy|cancelled|HTTP\s*[45]\d\d)\b/i.test(clean)) return 'failed';
    if (/\b(missing|unavailable|not (?:yet )?(?:available|checked|reported|run|recorded|configured|verified|found|received)|unknown|skipped|no (?:verified |valid |recent |successful |matching )?(?:data|result|report|record|check|proposal|output|information)|could not|unable to|unverified|not enough data|n\/a)\b/i.test(clean)) return 'missing';
    if (/\b(approval (?:required|needed|pending)|(?:awaiting|pending|requires?|needs?) (?:your |human )?approval)\b/i.test(clean)) return 'approval';
    if (/\b(human verification required|warning|degraded|issues?|redirect|HTTP\s*3\d\d)\b/i.test(clean)) return 'review';
    return 'reported';
  }

  const splitItems = text => String(text || '').split(/\s*\|\s*|\r?\n/).map(t => t.trim()).filter(Boolean);
  function reportSections(task) {
    const blocks = String(task || '').split(/\s*\|\|\s*|\n(?=(?:#+\s*)?(?:Infrastructure|Websites?|Noon|Code checks?|3\s?PM|Proposal|Costs?|Notes?|Human verification|Approvals?)\s*:)/i);
    const sections = [];
    for (const block of blocks) {
      const line = block.trim().replace(/^#+\s*/, '');
      if (!line || /^MIASI daily report(?: for)?(?:\s*[:·-]?\s*\d{4}-\d\d-\d\d)?\s*$/i.test(line)) continue;
      const field = line.match(/^([^:\n|]{1,44}):\s*([\s\S]*)/);
      const label = field?.[1] || 'Notes';
      const job = /^engineering review/i.test(label) ? null : jobs.slice(0,4).find(j => j.match.test(label));
      const items = splitItems(field ? field[2] : line);
      sections.push({ id: job?.id || 'notes', title: job?.title || label, items: items.length ? items : ['No data reported'] });
    }
    return sections;
  }
  function details(row) {
    if (jobId(row) === 'daily') return reportSections(row.task);
    return [{ id: jobId(row), title: row.status, items: splitItems(row.task) }];
  }
  function issues(row) {
    const id = jobId(row);
    const found = [];
    const status = severity(row.status);
    const parts = details(row);
    if (!row.task?.trim() || !parts.some(p => p.items.length)) {
      found.push({ kind: 'missing', text: 'No findings were included in this report.', section: id });
    }
    for (const group of parts) {
      for (const text of group.items) {
        let kind = severity(text);
        if (group.id === 'proposal' && /approval (?:needed|required)|pending approval/i.test(text) && !/no approval/i.test(text)) {
          kind = 'approval';
        } else if (id === 'proposal' && kind === 'reported' && !/approved|rejected|declined|\bno (?:new |further )?(?:changes?|improvements?|proposals?)\b/i.test(text) && status === 'reported') {
          kind = 'approval';
        }
        if (kind !== 'reported') {
          const label = group.id === 'notes' && group.title !== 'Notes' ? group.title + ': ' : '';
          found.push({ kind, text:label + text, section: group.id });
        }
      }
    }
    if (status !== 'reported' && !found.some(f => f.kind === status)) found.unshift({ kind: status, text: row.status, section: id });
    return found;
  }
  const priorities = ['failed', 'missing', 'approval', 'review'];
  function result(row) {
    const flags = issues(row);
    const warning = priorities.find(k => flags.some(f => f.kind === k));
    if (warning) return warning;
    if (/\b(passed|success|completed|healthy)\b/i.test(row.status) ||
        (jobId(row) === 'web' && splitItems(row.task).every(s => /\bHTTP 2\d\d\b/i.test(s)))) return 'passed';
    return 'reported';
  }

  function dashboard(rows, now, decisions) {
    const latest = Object.fromEntries(jobs.map(j => [j.id, rows.find(r => jobId(r) === j.id)]));
    const alerts = [];
    const proposals = new Set();
    const add = (row, f) => {
      if (f.kind === 'approval') {
        const key = f.text.trim().toLowerCase();
        if (proposals.has(key)) return;
        proposals.add(key);
        if (decisions[row.id]) return;
      }
      alerts.push({ ...f, row });
    };
    for (const job of jobs) {
      const row = latest[job.id];
      if (overdue(job,row,now)) {
        alerts.push({ kind: 'missing', text: row ? 'No result for the latest scheduled run.' : 'No report received for this job.', section: job.id });
      }
      if (!row) continue;
      for (const f of issues(row)) {
        // A newer individual check supersedes that part of an older summary.
        if (job.id === 'daily' && latest[f.section] && f.section !== 'daily') {
          const source = latest[f.section];
          if (Date.parse(source.created_at) >= Date.parse(row.created_at) ||
              (f.kind === 'approval' && f.section === 'proposal' && eastern(source.created_at).day === eastern(row.created_at).day) ||
              issues(source).some(s => s.kind === f.kind && s.text === f.text)) continue;
        }
        add(row,f);
      }
    }
    for (const watch of watches) {
      const row = rows.find(r => isHermes(r) && r.status === watch.title);
      if (!row) continue; // Not installed yet, or no report loaded.
      if (overdue(watch,row,now)) add(row,{ kind: 'missing', text: 'No result for the latest scheduled run.', section: 'other' });
      for (const f of issues(row)) add(row,f);
    }
    for (const title of writings) {
      const row = rows.find(r => isHermes(r) && r.status === title);
      if (row && /^Could not write/.test(row.task || '')) add(row,{ kind: 'failed', text: title + ': ' + row.task, section: 'other' });
    }
    // Older distinct proposals stay open until a reviewer makes a decision.
    for (const row of rows) {
      const id = jobId(row);
      if (id === 'proposal' && row !== latest.proposal) {
        for (const f of issues(row)) if (f.kind === 'approval') add(row,f);
      }
      if (id === 'other') {
        const kind = severity(row.status);
        if (kind === 'approval' || (kind !== 'reported' && eastern(row.created_at).day === now.day)) {
          add(row,{ kind, text: row.task || row.status, section:'other' });
        }
      }
    }
    alerts.sort((a,b) => priorities.indexOf(a.kind) - priorities.indexOf(b.kind));
    return { latest, alerts };
  }
  // Which scheduled runs reported, day by day. A run counts only when its report arrived.
  function runLog(rows, now, days = 7) {
    const hits = rows.filter(isHermes).map(row => ({ row, id: jobId(row), at: eastern(row.created_at) })).filter(h => h.id !== 'other');
    // Nothing can be said about a slot that is older than the oldest loaded report.
    const first = hits.reduce((a,h) => !a || h.row.created_at < a.row.created_at ? h : a, null)?.at;
    const total = { ran: 0, due: 0, late: 0, missed: 0 };
    const list = [];
    for (let i = 0; i < days; i++) {
      const day = offsetDay(now.day, -i);
      const entry = { day, ran: 0, due: 0, cells: [] };
      for (const job of jobs) {
        const slot = job.hour * 60;
        const same = hits.filter(h => h.id === job.id && h.at.day === day);
        // Only a report from the scheduled time onward can be the scheduled run. An earlier manual
        // run must not hide a late or missing one. Five minutes of slack covers clock differences.
        const earliest = (a,h) => !a || h.row.created_at < a.row.created_at ? h : a;
        const hit = same.filter(h => h.at.minutes >= slot - 5).reduce(earliest, null);
        const early = hit ? null : same.reduce(earliest, null);
        const cell = { job, state: 'missed', row: hit?.row || null, early: early?.row || null, late: 0, extra: Math.max(0, same.length - 1) };
        if (hit) {
          cell.late = Math.max(0, hit.at.minutes - slot);
          cell.state = cell.late > 15 ? 'late' : 'ran';
        } else if (day === now.day && now.minutes < slot) cell.state = 'upcoming';
        else if (day === now.day && now.minutes < slot + 15) cell.state = 'due';
        else if (!first || day < first.day || (day === first.day && slot < first.minutes)) cell.state = 'untracked';
        if (cell.state === 'ran' || cell.state === 'late' || cell.state === 'missed') {
          entry.due++; total.due++;
          if (hit) { entry.ran++; total.ran++; }
          if (cell.state !== 'ran') total[cell.state]++;
        }
        entry.cells.push(cell);
      }
      list.push(entry);
    }
    return { ...total, days: list };
  }
  // Findings that say the same thing about several projects read as one finding.
  function grouped(alerts) {
    const out = [];
    for (const alert of alerts) {
      const pair = String(alert.text).match(/^([^:|]{1,38}):\s+(.+)$/);
      const match = pair && out.find(g => g.names.length && g.row === alert.row && g.kind === alert.kind && g.section === alert.section && g.message === pair[2]);
      if (match) match.names.push(pair[1]);
      else out.push({ ...alert, message: pair ? pair[2] : alert.text, names: pair ? [pair[1]] : [] });
    }
    return out;
  }
  // Everything on the agent's schedule, with how many of the loaded reports belong to each task.
  function tally(rows) {
    const mine = rows.filter(isHermes);
    const of = (title, test) => {
      const hits = mine.filter(test);
      return { runs: hits.length, last: hits[0] || null };
    };
    return [
      ...jobs.map(j => ({ kind: 'check', id: j.id, title: j.title, icon: j.icon, when: 'Daily, ' + atHour(j.hour), about: j.description, ...of(j.title, r => jobId(r) === j.id) })),
      ...watches.map(w => ({ kind: 'watch', title: w.title, icon: w.icon, when: 'Daily, ' + atHour(w.hour), about: 'Uses no AI model.', ...of(w.title, r => r.status === w.title) })),
      ...writings.map(t => ({ kind: 'writing', title: t, icon: 'file-text', when: t === 'Morning brief' ? 'Daily' : 'Weekly', about: 'Written by his model from facts gathered in code.', ...of(t, r => r.status === t) }))
    ];
  }
  const itemsOf = row => {
    const groups = details(row);
    return groups.flatMap(g => g.items.map(text => groups.length > 1 ? g.title + ': ' + text : text));
  };
  // Line by line, how one report differs from the run before it. Lines keep the newer report's order,
  // and a line that was replaced sits directly above its replacement when both name the same thing.
  function compare(before, after) {
    const old = itemsOf(before), fresh = itemsOf(after);
    const name = text => text.replace(/\b[a-f0-9]{7,40}\b/g,'').match(/^(.{1,60}?):\s|^([A-Za-z]+)/)?.slice(1).find(Boolean) || text;
    const gone = old.filter(t => !fresh.includes(t));
    const lines = [];
    for (const text of fresh) {
      if (old.includes(text)) { lines.push({ sign: ' ', text }); continue; }
      const i = gone.findIndex(t => name(t) === name(text));
      if (i >= 0) lines.push({ sign: '-', text: gone.splice(i,1)[0] });
      lines.push({ sign: '+', text });
    }
    return [...lines, ...gone.map(text => ({ sign: '-', text }))];
  }
  // One short phrase that says what a run found.
  function headline(row) {
    const id = jobId(row), items = itemsOf(row);
    if (id === 'web') {
      const up = items.filter(t => /\bHTTP 2\d\d\b/i.test(t)).length;
      return `${up} of ${items.length} sites up`;
    }
    const flags = issues(row);
    if (flags.length) return flags[0].text;
    if (id === 'daily') return details(row).filter(g => g.id !== 'notes').length + ' sections';
    return (items.find(t => /\bpassed\b/i.test(t)) || items[0] || row.status).split(/\.\s/)[0];
  }
  const api = { jobs, watches, writings, agents, agentName, tally, compare, headline, zone, eastern, offsetDay, atHour, nextRun, overdue, isHermes, jobId, severity, reportSections, splitItems, details, issues, result, dashboard, runLog, grouped };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Pilot = api;
})(globalThis);
