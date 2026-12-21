(() => {
  'use strict';
  const P = window.Pilot;
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#${name}"></use></svg>`;
  document.querySelectorAll('[data-icon]').forEach(el => el.outerHTML = icon(el.dataset.icon));
  const jobFor = id => P.jobs.find(j => j.id === id);
  const labels = { failed:'Failed', missing:'Missing data', approval:'Needs approval', review:'Check result', passed:'Passed', reported:'Reported' };
  const symbols = { failed:'circle-x', missing:'circle-help', approval:'clipboard-check', review:'triangle-alert', passed:'circle-check', reported:'activity' };
  const displayDate = (d, opts) => new Date(d).toLocaleString('en-US',{ timeZone:P.zone, ...opts });
  const stamp = date => displayDate(date,{ month:'short', day:'numeric', hour:'numeric', minute:'2-digit' });
  const longDate = date => displayDate(date,{ month:'short', day:'numeric', year:'numeric' });
  const time = date => displayDate(date,{ hour:'numeric', minute:'2-digit' });
  const storage = {
    read(key) { try { return localStorage.getItem(key); } catch { return null; } },
    write(key,value) { try { localStorage.setItem(key,value); return true; } catch { return false; } },
    erase(key) { try { localStorage.removeItem(key); } catch {} }
  };
  const keyNames = ['arena-access-key','arenaKey'];
  const decisionKey = 'arena-hermes-reviews-v1';
  let decisions = {};
  try { decisions = JSON.parse(storage.read(decisionKey)) || {}; } catch {}
  let rows = [], alerts = [], latest = {}, cursor = null, page = 0;
  let key = '', busy = false, loaded = false, lastSync = null, error = '', expanded = false;
  let now = P.eastern(new Date()), requestId = 0, showMore = false;
  const pageSize = 10;
  const reportFor = row => esc(row.id);
  const tag = (kind,label) => `<span class="state ${kind}">${icon(symbols[kind])}${esc(label || labels[kind])}</span>`;
  const review = row => decisions[row.id]?.choice;
  const rowTag = row => review(row) ? tag('reported',review(row)) : tag(P.result(row));
  const jobName = row => jobFor(P.jobId(row))?.title || row.status;
  const rawButton = row => `<button class="text-btn" data-raw="${reportFor(row)}">${icon('square-terminal')}Raw log</button>`;
  const accessButton = () => `<button data-unlock class="text-btn">${icon('lock-keyhole')}Unlock reports</button>`;
  const openDrawer = html => {
    $('detail').innerHTML = html;
    if (!$('drawer').open) $('drawer').showModal();
    $('drawer').scrollTop = 0;
    $('close').focus({preventScroll:true});
  };
  const detailTitle = (name,subtitle) => `<h2 id="dialog-title">${esc(name)}</h2><p class="sub">${esc(subtitle)}</p>`;
  function drawAttention() {
    $('count').hidden = !loaded;
    $('count').textContent = alerts.length;
    $('count').classList.toggle('clear', !alerts.length);
    $('access').hidden = loaded || !!key;
    $('keyform').querySelector('button').disabled = busy;
    $('notice').hidden = !error;
    $('notice').textContent = error;
    $('sync').innerHTML = loaded || key ? `<span class="mono wide">${lastSync ? 'Synced ' + time(lastSync) + ' ET' : ''}</span>
      <button class="text-btn" data-refresh ${busy ? 'disabled' : ''}>${icon('refresh-cw')}${busy ? 'Syncing' : 'Refresh'}</button>
      <button class="icon-btn" data-lock title="Lock Arena and forget key" aria-label="Lock Arena and forget key">${icon('lock-keyhole-open')}</button>` :
      `<span class="mono">${icon('lock-keyhole')}Private</span>`;
    $('synced').textContent = lastSync && (loaded || key) ? 'Synced ' + time(lastSync) + ' ET ·' : '';
    $('lock').hidden = !(loaded || key);
    const recent = rows.find(P.isHermes);
    $('recent').innerHTML = recent ? 'Latest · ' + esc(jobName(recent)) + ' <span>' + stamp(recent.created_at) + ' ET</span>' :
      loaded ? 'Awaiting first report' : P.jobs.length + ' scheduled jobs';
    if (!loaded) {
      $('findings').innerHTML = key && busy ? '<div class="panel padded">Reading Hermes reports…</div>' : '';
      return;
    }
    if (!alerts.length) {
      $('findings').innerHTML = `<div class="panel success padded">${icon('circle-check')}No open findings in the latest reports.</div>`;
      return;
    }
    const groups = P.grouped(alerts);
    const items = (expanded ? groups : groups.slice(0,4)).map(({row, kind, section, text, message, names}) => {
      const job = section === 'other' ? { title:row.agent + ' · ' + row.status } : jobFor(section) || jobFor('daily');
      const many = names.length > 1;
      return `<button class="finding ${kind}" ${row ? 'data-row="' + reportFor(row) + '"' : 'data-job="' + job.id + '"'}>
        <span class="finding-label">${icon(symbols[kind])}${labels[kind]}</span>
        <span class="finding-time">${row ? stamp(row.created_at) : P.atHour(job.hour) + ' ET'}</span>
        <span class="finding-copy"><strong>${esc(job.title)}${many ? ` <span class="mono">${names.length} affected</span>` : ''}</strong><span>${esc(many ? message : text)}</span></span>
        ${many ? `<span class="chips">${names.map(n => `<span>${esc(n)}</span>`).join('')}</span>` : ''}
        <span class="review-link">${kind === 'approval' ? 'Review' : 'Details'} ${icon('chevron-right')}</span></button>`;
    }).join('');
    $('findings').innerHTML = `<div class="panel">${items}</div>` + (groups.length > 4 ?
      `<button class="text-btn see-all" data-expand>${expanded ? 'Show fewer' : 'Show ' + (groups.length - 4) + ' more'} ${icon('chevron-down')}</button>` : '');
  }

  function itemList(items) {
    return `<ul class="readings">${items.map(text => {
      const k = P.severity(text);
      const pair = text.match(/^([^:]{1,38}):\s+(.+)$/);
      const value = pair ? `<strong>${esc(pair[1])}</strong> <span>${esc(pair[2])}</span>` : esc(text);
      return `<li class="${k} ${pair ? 'pair' : ''}">${value}</li>`;
    }).join('')}</ul>`;
  }
  function briefBlock(group) {
    const job = jobFor(group.id);
    const items = group.id === 'web' || group.id === 'infra' ?
      [...group.items].sort((a,b) => Number(P.severity(a) === 'reported') - Number(P.severity(b) === 'reported')) : group.items;
    const first = items.slice(0,3), extra = items.slice(3);
    return `<article><h3>${icon(job?.icon || 'file-text')}${esc(group.title)}</h3>
      ${itemList(first)}
      ${extra.length ? `<details><summary>${extra.length} more results</summary>${itemList(extra)}</details>` : ''}</article>`;
  }
  function drawBrief() {
    const row = latest.daily;
    const date = row ? P.eastern(row.created_at).day : now.day;
    const dated = date !== now.day;
    $('brief-controls').innerHTML = `<span class="mono">${dated ? 'Latest · ' : ''}${longDate(row?.created_at || Date.now())}</span>` +
      (row ? rawButton(row) : '');
    if (!row) {
      $('summary').innerHTML = `<div class="empty-brief"><div><strong>${loaded ? 'Waiting for the first daily report' : 'Hermes daily report'}</strong>
        <p>${loaded ? 'No daily report in the loaded history. Individual check results appear below.' : 'Infrastructure, website results, code checks and proposals in one report.'}</p></div>
        <span class="mono">${icon('clock-3')}Scheduled · 6:00 PM ET</span></div>`;
      return;
    }
    const sections = P.reportSections(row.task);
    const groups = sections.filter(s => s.id !== 'notes');
    const notes = sections.filter(s => s.id === 'notes');
    $('summary').innerHTML = (dated ?
      `<div class="report-date">Showing ${longDate(row.created_at)}. ${now.minutes < 1095 ? 'Today’s report is scheduled for 6:00 PM ET.' : 'Today’s report has not arrived.'}</div>` : '') +
      (groups.length ? `<div class="brief-grid">${groups.map(briefBlock).join('')}</div>` : '') +
      (notes.length ? `<div class="notes">${notes.map(n => `<p><strong>${esc(n.title)}</strong> ${esc(n.items.join(' · '))}</p>`).join('')}</div>` : '') +
      (!sections.length ? '<p class="padded">No findings included. Open the raw log for details.</p>' : '');
  }
  const runMarks = { ran:'circle-check', late:'clock-3', missed:'circle-x', due:'refresh-cw', upcoming:'clock-3', untracked:'' };
  const dayName = day => displayDate(day + 'T17:00Z',{ weekday:'short' });
  const dayDate = day => displayDate(day + 'T17:00Z',{ month:'short', day:'numeric' });
  function runCell(cell, day, isNext) {
    const { job, state, row, late } = cell;
    const when = dayName(day) + ' ' + dayDate(day) + ', ' + job.title;
    if (state === 'untracked') return `<td><span class="run untracked" title="Before the loaded history" aria-label="${esc(when)}: before the loaded history">—</span></td>`;
    if (!row) {
      const text = state === 'missed' ? 'No report' : state === 'due' ? 'Due now' : 'Scheduled';
      // A run before the scheduled time is shown, but it does not stand in for the scheduled one.
      const early = state === 'missed' && cell.early;
      const note = early ? 'Ran early ' + time(early.created_at) : 'Due ' + P.atHour(job.hour);
      return `<td><button class="run ${state} ${isNext ? 'next' : ''}" ${early ? 'data-row="' + reportFor(early) + '"' : 'data-job="' + job.id + '"'} aria-label="${esc(when)}: ${state === 'missed' ? 'no report at the scheduled time, ' + note.toLowerCase() : text.toLowerCase() + ' ' + P.atHour(job.hour)}">
        <span class="run-time">${icon(runMarks[state])}<b>${state === 'missed' ? 'No report' : P.atHour(job.hour)}</b></span>
        <small>${state === 'missed' ? note : text}</small></button></td>`;
    }
    const kind = review(row) ? 'reported' : P.result(row);
    const found = review(row) || labels[kind];
    return `<td><button class="run ${state} ${kind}" data-row="${reportFor(row)}" aria-label="${esc(when)}: reported ${time(row.created_at)}${state === 'late' ? ', ' + late + ' minutes late' : ''}, ${esc(found)}">
      <span class="run-time">${icon(runMarks[state])}<b>${time(row.created_at)}</b></span>
      <small>${state === 'late' ? '<em>Late</em> · ' : ''}${esc(found)}</small></button></td>`;
  }
  function drawRuns() {
    const next = P.jobs.find(j => j.hour * 60 > now.minutes) || P.jobs[0];
    const head = `<thead><tr><th scope="col"><span class="mono">Day</span></th>${P.jobs.map(job =>
      `<th scope="col" class="${job === next ? 'up-next' : ''}"><button data-job="${job.id}" title="${esc(job.description)}">
        ${icon(job.icon)}<strong>${job.title}</strong><span class="mono">${P.atHour(job.hour)}${job === next ? '<span class="wide"> · Next</span>' : ''}</span></button></th>`).join('')}
      <th scope="col" class="tally"><span class="mono">Ran</span></th></tr></thead>`;
    const nextTile = `<button class="tile next-tile" data-job="${next.id}"><span class="mono">Next up</span>
      <span class="tile-main">${icon(next.icon)}<strong>${next.title}</strong></span><span class="tile-sub">${P.nextRun(next,now)} ET</span></button>`;
    if (!loaded) {
      $('scoreboard').innerHTML = `<div class="tile"><span class="mono">Scheduled runs</span><b>${P.jobs.length}<i> a day</i></b>
        <span class="tile-sub">Unlock to see which ones reported.</span></div>` + nextTile;
      $('runs').innerHTML = `<div class="run-scroll"><table class="run-table">${head}</table></div>
        <div class="log-lock">${icon('calendar-days')}<span>Seven days of scheduled runs</span>${key && busy ? '' : accessButton()}</div>`;
      return;
    }
    const log = P.runLog(rows,now,7);
    const body = log.days.map((d,i) => `<tr class="${i ? '' : 'today'}"><th scope="row"><strong>${i ? dayName(d.day) : 'Today'}</strong><span class="mono">${dayDate(d.day)}</span></th>
      ${d.cells.map(c => runCell(c,d.day,!i && c.job === next && c.state === 'upcoming')).join('')}
      <td class="tally ${d.due && d.ran < d.due ? 'short' : ''}">${d.due ? d.ran + '/' + d.due : '—'}</td></tr>`).join('');
    const gaps = [log.missed ? log.missed + ' missed' : '', log.late ? log.late + ' late' : ''].filter(Boolean);
    const ticks = [...log.days].reverse().map(d => `<i class="${!d.due ? '' : d.ran < d.due ? 'short' : 'full'}" title="${dayName(d.day)} ${dayDate(d.day)} · ${d.due ? d.ran + ' of ' + d.due + ' reported' : 'nothing due'}"></i>`).join('');
    $('scoreboard').innerHTML = `<div class="tile ${log.missed ? 'short' : log.due ? 'full' : ''}"><span class="mono">Runs reported · 7 days</span>
      <b>${log.ran}<i>/${log.due}</i></b><span class="tile-sub">${gaps.length ? `<em>${gaps.join(' · ')}</em>` : log.due ? 'None missed or late' : 'No runs due yet'}</span>
      <span class="ticks" aria-hidden="true">${ticks}</span></div>` + nextTile;
    $('runs').innerHTML = `<div class="run-scroll"><table class="run-table">${head}<tbody>${body}</tbody></table></div>
      <div class="run-key"><span>${icon('circle-check')}Reported on time</span><span class="late">${icon('clock-3')}More than 15 min late</span>
        <span class="missed">${icon('circle-x')}No report</span>
        ${log.days.some(d => d.cells.some(c => c.state === 'untracked')) ? `<span>— Before the oldest ${cursor ? 'loaded' : 'recorded'} report</span>` : ''}<span>A run counts only when Hermes’s report reached the Arena.</span></div>`;
  }
  function drawLog() {
    $('filters').hidden = !loaded;
    $('paging').innerHTML = '';
    if (!loaded) {
      $('records').innerHTML = `<div class="log-lock">${icon('square-terminal')}<span>Report history and raw logs</span>${accessButton()}</div>`;
      return;
    }
    const agents = [...new Set(rows.map(r => r.agent))];
    const selected = $('agent').value;
    $('agent').hidden = agents.length <= 1;
    $('agent').innerHTML = '<option value="">All agents</option>' + agents.map(a=>`<option>${esc(a)}</option>`).join('');
    $('agent').value = agents.includes(selected) ? selected : '';
    const query = $('search').value.trim().toLowerCase();
    const list = rows.filter(r => (!$('agent').value || r.agent === $('agent').value) &&
      (!$('filter').value || P.jobId(r) === $('filter').value) &&
      (!query || [r.agent,r.status,r.task,r.model,r.created_at,jobName(r)].join(' ').toLowerCase().includes(query)));
    const pages = Math.max(1,Math.ceil(list.length / pageSize));
    page = Math.min(page,pages - 1);
    const records = list.slice(page * pageSize, (page + 1) * pageSize).map(row => {
      const summary = row.task || row.status;
      return `<button class="log-row" data-raw="${reportFor(row)}" aria-label="Raw log for ${esc(row.agent)} · ${esc(jobName(row))} · ${stamp(row.created_at)}">
        <time>${stamp(row.created_at)}</time><span class="agent-name">${esc(row.agent)}</span>
        <span class="log-title"><strong>${esc(jobName(row))}</strong><span>${esc(summary)}</span></span>
        ${rowTag(row)}${icon('chevron-right')}</button>`;
    }).join('');
    $('records').innerHTML = records || `<p class="padded">${rows.length ? 'No matching results in the loaded history.' : 'No activity has been reported yet.'}</p>`;
    $('paging').innerHTML = `<span>${list.length} ${list.length === 1 ? 'record' : 'records'} ${cursor ? 'loaded' : ''}</span>
      ${cursor ? `<button data-older class="text-btn" ${busy ? 'disabled' : ''}>Load older history</button>` : ''}
      ${pages > 1 ? `<button class="icon-btn" aria-label="Previous page" data-page="-1" ${!page ? 'disabled' : ''}>${icon('chevron-left')}</button>
      ${page+1} / ${pages}<button class="icon-btn" aria-label="Next page" data-page="1" ${page+1 >= pages ? 'disabled' : ''}>${icon('chevron-right')}</button>` : ''}`;
  }
  function draw() {
    now = P.eastern(new Date());
    ({ latest,alerts } = loaded ? P.dashboard(rows,now,decisions) : { latest:{}, alerts:[] });
    drawAttention();
    drawBrief();
    drawRuns();
    drawLog();
  }

  function updateFloor() {
    window.HermesFloor?.update(rows,loaded,row=>openRow(row,true));
  }

  function openJob(id) {
    const job = jobFor(id);
    const row = latest[id];
    openDrawer(detailTitle(job.title,job.description) +
      `<dl><dt>Daily schedule</dt><dd>${P.atHour(job.hour)} ET</dd><dt>Next run</dt><dd>${P.nextRun(job,now)} ET</dd>
      <dt>Last report</dt><dd>${row ? stamp(row.created_at) + ' ET' : loaded ? 'No report' : 'Locked'}</dd></dl>` +
      (row ? `<div class="row-top">${rowTag(row)}${rawButton(row)}</div>${rowBody(row)}
      <button class="text-btn" data-history="${id}">View job history ${icon('arrow-right')}</button>` : loaded ? '' : accessButton()));
  }
  function rowBody(row) {
    const body = P.details(row).map(g => `<div class="detail-section"><h3>${esc(g.title)}</h3>${itemList(g.items)}</div>`).join('');
    const isProposal = P.issues(row).some(f => f.kind === 'approval');
    // Daily reports can quote a proposal. Use the original decision when it is present.
    if (isProposal && P.jobId(row) === 'daily') {
      const original = rows.find(r => P.jobId(r) === 'proposal' &&
        P.eastern(r.created_at).day === P.eastern(row.created_at).day && P.issues(r).some(f => f.kind === 'approval'));
      if (original) return body + `<button data-row="${reportFor(original)}" class="text-btn">Review original proposal ${icon('arrow-right')}</button>`;
    }
    return body + (!isProposal ? '' : `<div class="review-box"><h3>Proposal review</h3>
      <p>Decisions stay in this browser. Hermes won’t run or deploy changes.</p>
      ${review(row) ? `<div class="row-top"><strong>${esc(review(row))}</strong><button class="text-btn" data-choice="Undo" data-id="${reportFor(row)}">Undo</button></div>` :
        `<div class="choices"><button data-choice="Approved" data-id="${reportFor(row)}">Record approval</button><button data-choice="Declined" data-id="${reportFor(row)}">Decline</button></div>`}</div>`);
  }
  function openRow(row,raw) {
    const replay = P.jobId(row) !== 'other' && window.HermesFloor ?
      `<button class="text-btn" data-replay="${reportFor(row)}">${icon('history')}Replay station</button>` : '';
    openDrawer(detailTitle(jobName(row), row.agent + ' · ' + stamp(row.created_at) + ' ET') +
      `<div class="row-top">${rowTag(row)}${raw ? `<button data-row="${reportFor(row)}" class="text-btn">${icon('file-text')}Read findings</button>` : rawButton(row)}${replay}</div>` +
      (raw ? `<div class="row-top raw-head"><h3>Raw log</h3><button class="text-btn" data-copy="${reportFor(row)}">${icon('copy')}Copy JSON</button></div>
        <pre>${esc(JSON.stringify(row,null,2))}</pre>` : rowBody(row)));
  }

  let checks = [], checking = false, checkError = '';
  function openInfrastructure() {
    const sites = window.ARENA_SITES;
    const workflows = window.ARENA_WORKFLOWS;
    const link = (url,title) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(title)}${icon('arrow-up-right')}</a>`;
    openDrawer(detailTitle('Infrastructure','Hermes monitors the pilot. Manual tools below run separately.') +
      `<div class="tool-links"><a href="/tools.html">${icon('panels-top-left')}Operations room ${icon('arrow-right')}</a>
      <a href="/tools.html#command-suite">${icon('git-branch')}Projects & deployments ${icon('arrow-right')}</a>
      <a href="/board/">${icon('layers')}Portfolio board ${icon('arrow-right')}</a></div>
      <div class="row-top"><h3>Websites & apps · ${sites.length}</h3>
      <button class="text-btn" data-check ${checking ? 'disabled' : ''}>${icon('refresh-cw')}${checking ? 'Checking…' : 'Check now'}</button></div>
      <p class="sub">Homepage availability only. ${checks.length ? 'Checked ' + stamp(checks[0].checkedAt) + ' ET.' : ''}${esc(checkError)}</p>
      <div class="site-list">${sites.map(s => {
        const hit = checks.find(c => c.id === s.id);
        return `<div>${link(s.url,s.name)}${hit ? tag(hit.status === 'Online' ? 'passed' : 'review',hit.httpStatus ? 'HTTP ' + hit.httpStatus : hit.status) : ''}
          ${s.repository ? link(s.repository,'Repo') : ''}</div>`;
      }).join('')}</div>
      <h3>Registered workflows · ${workflows.length}</h3><p class="sub">Run from the operations room. Registration alone does not confirm n8n availability.</p>
      <div class="workflow-list">${workflows.map(w => `<div>${icon('workflow')}${esc(w.name)}</div>`).join('')}</div>`);
  }
  async function checkSites() {
    if (checking) return;
    checking = true; checkError = ''; openInfrastructure();
    try {
      const response = await fetch('/api/monitor/run',{ method:'POST',signal:AbortSignal.timeout(18000) });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.sites)) throw new Error();
      checks = data.sites;
    } catch { checkError = ' The manual check could not finish.'; }
    checking = false;
    if ($('drawer').open && $('detail').querySelector('[data-check]')) openInfrastructure();
  }
  function lock() {
    ++requestId;
    window.ArenaMeter.lock();
    keyNames.forEach(name => storage.erase(name));
    busy = loaded = false;
    key = error = ''; lastSync = cursor = null;
    rows = []; page = 0; expanded = showMore = false;
    $('drawer').close(); $('detail').replaceChildren();
    $('key').value = $('search').value = $('filter').value = '';
    $('agent').replaceChildren(); $('agent').hidden = true;
    draw(); updateFloor();
  }
  async function read(older = false, fallback = '') {
    if (!key || busy) return;
    const id = ++requestId;
    busy = true;
    drawAttention();
    try {
      const url = '/api/activity/list' + (older ? '?before=' + encodeURIComponent(cursor) : '');
      const response = await fetch(url, { headers:{'x-arena-key':key}, cache:'no-store', signal:AbortSignal.timeout(15000) });
      if (id !== requestId) return;
      if (response.status === 401 || response.status === 403) {
        if (fallback && fallback !== key) {
          key = fallback; busy = false; return read();
        }
        lock(); error = 'Access key rejected. Enter your Arena key again.'; drawAttention(); return;
      }
      const data = await response.json();
      if (id !== requestId) return;
      if (!response.ok || !data.success || !Array.isArray(data.activities)) throw new Error();
      const records = data.activities;
      if (!older) window.ArenaMeter.refresh(key);
      if (loaded && !older && records.length && records[0].id === rows[0]?.id && !error) {
        lastSync = new Date();
        busy = false;
        drawAttention();
        return;
      }
      if (older || showMore) {
        const merged = new Map(rows.map(row => [row.id,row]));
        records.forEach(r => merged.set(r.id,r));
        rows = [...merged.values()].sort((a,b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
      } else rows = records;
      if (older || !showMore) cursor = data.next || null;
      if (older) showMore = true;
      else lastSync = new Date();
      loaded = true;
      window.ArenaMeter.reports(rows);
      error = storage.write(keyNames[0],key) ? '' : 'Browser storage unavailable. Your key will only work for this session.';
      storage.erase(keyNames[1]);
      $('key').value = '';
    } catch {
      if (id !== requestId) return;
      error = older ? 'Could not load older records. Please try again.' :
        'Could not refresh reports. ' + (loaded ? 'Showing the last successful sync.' : 'Retry or use the lock button to change your key.');
    } finally {
      if (id === requestId && busy) { busy = false; draw(); updateFloor(); }
    }
  }

  function setMenu(open) {
    $('menu').setAttribute('aria-expanded',String(open));
    $('nav').classList.toggle('visible',open);
  }
  $('menu').onclick = () => setMenu($('menu').getAttribute('aria-expanded') !== 'true');
  $('infrastructure').onclick = openInfrastructure;
  $('close').onclick = () => $('drawer').close();
  $('drawer').onclick = e => { if (e.target === $('drawer') && e.clientX < $('drawer').getBoundingClientRect().left) $('drawer').close(); };
  $('lock').onclick = lock;
  $('keyform').onsubmit = e => {
    e.preventDefault();
    if (!busy && $('key').value.trim()) {
      key = $('key').value.trim(); error = ''; read();
    }
  };
  $('filter').innerHTML = '<option value="">All jobs</option>' + P.jobs.map(j=>`<option value="${j.id}">${j.title}</option>`).join('') + '<option value="other">Other</option>';
  for (const name of ['search','filter','agent']) $(name).oninput = () => { page = 0; drawLog(); };
  document.addEventListener('keydown',e => { if(e.key === 'Escape') setMenu(false); });
  document.addEventListener('click', async e => {
    if (!e.target.closest('#menu')) setMenu(false);
    const button = e.target.closest('button');
    if (!button) return;
    const d = button.dataset;
    const row = rows.find(r => r.id === (d.row || d.raw || d.id || d.copy || d.replay));
    if ('refresh' in d) read();
    if ('lock' in d) lock();
    if ('older' in d) await read(true);
    if ('expand' in d) { expanded = !expanded; drawAttention(); }
    if ('check' in d) checkSites();
    if ('unlock' in d) {
      $('drawer').close();
      $('attention').scrollIntoView();
      (key ? document.querySelector('[data-refresh]') : $('key')).focus({preventScroll:true});
    }
    if (d.job) openJob(d.job);
    if (row && (d.raw || d.row)) openRow(row,!!d.raw);
    if (row && d.replay) {
      $('drawer').close();
      window.HermesFloor.replay(row);
    }
    if (row && d.copy) {
      try { await navigator.clipboard.writeText(JSON.stringify(row,null,2)); button.textContent = 'Copied'; }
      catch { button.textContent = 'Select text to copy'; }
    }
    if (row && d.choice) {
      if (d.choice === 'Undo') delete decisions[row.id];
      else decisions[row.id] = { choice:d.choice, at:new Date().toISOString() };
      if (!storage.write(decisionKey,JSON.stringify(decisions))) error = 'Review saved for this session only.';
      draw(); openRow(row,false);
    }
    if (d.page || d.history) {
      if (d.page) page += Number(d.page);
      else {
        $('drawer').close(); $('filter').value = d.history; $('search').value = $('agent').value = ''; page = 0;
      }
      drawLog(); $('activity').scrollIntoView();
    }
  });

  const navLinks = Array.from($('nav').querySelectorAll('a'));
  function highlight() {
    const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 3;
    const active = end && window.scrollY > 0 ? navLinks.at(-1) :
      navLinks.filter(a => $(a.hash.slice(1)).getBoundingClientRect().top <= 120).at(-1);
    navLinks.forEach(a => a === active ? a.setAttribute('aria-current','location') : a.removeAttribute('aria-current'));
  }
  addEventListener('scroll',highlight,{passive:true});
  addEventListener('storage',e => {
    if (e.key === keyNames[0] && !e.newValue && key) lock();
  });
  function tick() {
    $('clock').textContent = displayDate(Date.now(),{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:true});
    const current = P.eastern(Date.now());
    if (current.minutes !== now.minutes || current.day !== now.day) {
      if (current.day !== now.day || P.jobs.some(j => current.minutes === j.hour * 60 || current.minutes === j.hour * 60 + 15)) draw();
      else now = current;
    }
  }
  let lastAttempt = 0;
  function refreshVisible() {
    if (document.hidden || !key || busy) return;
    const local = P.eastern(Date.now());
    // Check briefly at a faster cadence when a scheduled result is due.
    // Leave the normal cadence intact after it arrives, and back off on errors.
    const due = loaded && !error && P.jobs.some(job => {
      const elapsed = local.minutes - job.hour * 60;
      if (elapsed < 0 || elapsed >= 2) return false;
      if (!latest[job.id]) return true;
      const last = P.eastern(latest[job.id].created_at);
      return last.day < local.day || last.minutes < job.hour * 60;
    });
    const nowMs = Date.now();
    if (nowMs - Math.max(lastAttempt, lastSync?.getTime() || 0) >= (due ? 8500 : 55000)) {
      lastAttempt = nowMs;
      read();
    }
  }
  document.addEventListener('visibilitychange', refreshVisible);
  setInterval(refreshVisible,5000);
  setInterval(tick,1000);
  key = storage.read(keyNames[0]) || storage.read(keyNames[1]) || '';
  tick(); draw(); updateFloor(); highlight();
  if (key) read(false,storage.read(keyNames[1])).finally(()=>window.HermesFloor?.offerPreview());
  else window.HermesFloor?.offerPreview();
})();
