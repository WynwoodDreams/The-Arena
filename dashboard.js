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
  let kind = '', opened = new Set(), decided = null;
  const repository = 'https://github.com/WynwoodDreams/The-Arena';
  const pageSize = 7;
  const knox = P.agents[0];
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
    $('access').hidden = loaded || !!key;
    $('workspace').classList.toggle('locked',!loaded && !key);
    $('keyform').querySelector('button').disabled = busy;
    $('notice').hidden = !error;
    $('notice').textContent = error;
    $('sync').innerHTML = loaded || key ? `<span class="synced">${lastSync ? 'Synced ' + time(lastSync) + ' ET' : ''}</span>
      <button class="text-btn" data-refresh ${busy ? 'disabled' : ''}>${icon('refresh-cw')}<span>${busy ? 'Syncing' : 'Refresh'}</span></button>
      <button class="icon-btn" data-lock title="Lock Arena and forget key" aria-label="Lock Arena and forget key">${icon('lock-keyhole-open')}</button>` : '';
    $('lock').hidden = !(loaded || key);
    drawCard();
    const groups = loaded ? P.grouped(alerts) : [];
    const asks = groups.filter(g => g.kind === 'approval'), others = groups.filter(g => g.kind !== 'approval');
    for (const id of ['count','pending-count']) {
      $(id).hidden = !loaded;
      $(id).textContent = asks.length;
      $(id).classList.toggle('clear', !asks.length);
    }
    const undo = decided && review(decided) ? `<p class="decided">${icon('check')}${esc(review(decided))}, saved in this browser.<button class="text-btn" data-choice="Undo" data-stay data-id="${reportFor(decided)}">Undo</button></p>` : '';
    if (!loaded) {
      const text = error ? esc(error) : key && busy ? 'Reading Knox’s reports…' : `Proposals and findings wait here. ${accessButton()}`;
      $('findings').innerHTML = $('pending-list').innerHTML = `<p class="quiet">${text}</p>`;
      return;
    }
    // A proposal gets its decision buttons right here. Everything else opens its report.
    const ask = ({row,text}) => `<article class="ask"><strong>${esc(text)}</strong>
      <p><b>Needs approval</b><span>${esc(jobName(row))}</span><time>${stamp(row.created_at)}</time></p>
      <div class="choices"><button data-choice="Approved" data-stay data-id="${reportFor(row)}">Approve</button><button data-row="${reportFor(row)}">Review</button><button data-choice="Declined" data-stay data-id="${reportFor(row)}">Decline</button></div></article>`;
    const finding = ({row, kind, section, text, message, names}) => {
      const job = section === 'other' ? { title:P.agentName(row) + ', ' + row.status } : jobFor(section) || jobFor('daily');
      const many = names.length > 1;
      return `<button class="finding ${kind}" ${row ? 'data-row="' + reportFor(row) + '"' : 'data-job="' + job.id + '"'}>
        ${icon(symbols[kind])}
        <span class="finding-copy"><strong>${esc(many ? message : text)}</strong>
          ${many ? `<span class="chips">${names.map(n => `<span>${esc(n)}</span>`).join('')}</span>` : ''}
          <span class="finding-from"><b>${labels[kind]}</b><span>${esc(job.title)}</span><time>${row ? stamp(row.created_at) : 'Due ' + P.atHour(job.hour)}</time></span></span>
        ${icon('chevron-right')}</button>`;
    };
    const note = asks.length ? '<p class="note">Decisions are saved in this browser. Knox won’t change code.</p>' : '';
    const room = expanded ? others.length : asks.length ? 2 : 4;
    $('findings').innerHTML = undo + asks.map(ask).join('') + note + (others.length ? `<p class="queue-more">Also needs attention<b>${alerts.length - asks.length}</b></p>` : '') + others.slice(0,room).map(finding).join('') +
      (others.length > room || expanded ? `<button class="text-btn see-all" data-expand>${expanded ? 'Show fewer' : 'Show ' + (others.length - room) + ' more'} ${icon('chevron-down')}</button>` : '') +
      (groups.length ? '' : `<p class="quiet clear">${icon('circle-check')}Nothing needs you. The latest reports have no open findings.</p>`);
    $('pending-list').innerHTML = undo + (asks.length ? asks.map(ask).join('') + note : `<p class="quiet clear">${icon('circle-check')}No proposal is waiting for you.</p>`);
  }

  const compact = n => n >= 1e6 ? (n/1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n/1e3) + 'k' : n.toLocaleString('en-US');
  // What the loaded history says about the agent: the figures on his card and in his full report.
  function record() {
    const log = P.runLog(rows,now,7);
    const mine = rows.filter(P.isHermes);
    const tasks = P.tally(rows);
    const tokens = mine.reduce((sum,r) => sum + (Number.isSafeInteger(r.token_usage) && r.token_usage > 0 ? r.token_usage : 0),0);
    return { log, mine, tasks, tokens, onTime: log.ran ? Math.round((log.ran - log.late) / log.ran * 100) : null,
      extra: tasks.filter(t => t.kind !== 'check') };
  }
  // Knox's report card: who he is, how the week went, and what he has run.
  function drawCard() {
    const name = `<b>${knox.name}</b><span class="tag">${knox.role}</span>`;
    const more = `<button data-agent class="text-btn">${loaded ? 'Full report' : 'What he does'}${icon('chevron-right')}</button>`;
    if (!loaded) {
      $('shift-line').innerHTML = name + `<span>${key && busy ? 'Reading today’s reports…' : 'runs five checks a day, three hours apart.'}</span>`;
      $('card-body').innerHTML = more;
      return;
    }
    const { log, mine, tasks, tokens, onTime } = record();
    const day = log.days[0];
    const next = P.jobs.find(j => j.hour * 60 > now.minutes);
    const count = day.ran === P.jobs.length ? 'reported all five checks today.' : `has reported ${day.ran} of ${P.jobs.length} checks today.`;
    $('shift-line').innerHTML = name + `<span>${count}${next ? ` Next is the ${next.title.toLowerCase().replace(/ checks$/,' check')}${next.id === 'infra' ? ' check' : ''} at ${P.atHour(next.hour)}.` : ''}</span>` +
      (alerts.length ? `<a class="needs" href="#attention">${icon('triangle-alert')}${alerts.length} ${alerts.length === 1 ? 'needs' : 'need'} attention</a>` : '');
    const gaps = [log.missed ? log.missed + ' missed' : '', log.late ? log.late + ' late' : ''].filter(Boolean).join(', ');
    const ring = log.due ? log.ran / log.due : 0;
    $('card-body').innerHTML = `<div class="card-stats">
      <div class="ring ${log.missed ? 'short' : ''}"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16"/><circle cx="20" cy="20" r="16" pathLength="100" stroke-dasharray="${(ring*100).toFixed(1)} 100"/></svg>
        <p><b>${log.ran}<i>/${log.due}</i></b><span>scheduled runs, 7 days${gaps ? ` <em>${gaps}</em>` : ''}</span></p></div>
      <p><b>${onTime === null ? 'None yet' : onTime + '%'}</b><span>on time</span></p>
      <p><b>${tasks.length}</b><span>tasks on his schedule</span></p>
      <p><b>${mine.length}${cursor ? '+' : ''}</b><span>reports on record</span></p>
      ${tokens ? `<p><b>${compact(tokens)}</b><span>tokens used</span></p>` : ''}${more}</div>`;
  }
  // The full report: everything he is scheduled to do, and what the loaded history shows he did.
  function openAgent() {
    const { log, mine, tasks, tokens, onTime } = record();
    const models = [...new Set(mine.map(r => String(r.model || '').trim()).filter(m => m && m !== 'none'))];
    const group = (kind,title,note) => `<div class="detail-section"><h3>${title}</h3><p class="sub">${note}</p><div class="task-list">${tasks.filter(t => t.kind === kind).map(t =>
      `<button ${t.last ? 'data-row="' + reportFor(t.last) + '"' : t.id ? 'data-job="' + t.id + '"' : 'disabled'}>${icon(t.icon)}
        <span><strong>${esc(t.title)}</strong><small>${t.when} ET${loaded ? t.last ? ', last ' + stamp(t.last.created_at) : ', no report loaded' : ''}</small></span>
        ${loaded ? `<b>${t.runs}</b>` : ''}${t.last ? rowTag(t.last) : ''}</button>`).join('')}</div></div>`;
    openDrawer(detailTitle(knox.name,knox.role + ' agent. ' + knox.about) + (loaded ?
      `<dl><dt>Scheduled runs reported, 7 days</dt><dd>${log.ran} of ${log.due}</dd><dt>On time</dt><dd>${onTime === null ? 'No runs yet' : onTime + '%'}${log.late ? ', ' + log.late + ' late' : ''}</dd>
      <dt>Missed</dt><dd>${log.missed}</dd><dt>Reports on record</dt><dd>${mine.length}${cursor ? ' loaded, older ones exist' : ''}</dd>
      <dt>Tokens used</dt><dd>${tokens ? tokens.toLocaleString('en-US') : 'None reported'}</dd>${models.length ? `<dt>Models</dt><dd>${esc(models.join(', '))}</dd>` : ''}
      <dt>Open findings</dt><dd>${alerts.length}</dd></dl>` : `<p class="sub">Unlock to see his numbers. ${accessButton()}</p>`) +
      group('check','Scheduled checks','One station each on the floor. Late means more than 15 minutes after the scheduled time.') +
      group('watch','Watches','They raise findings but have no station.') +
      group('writing','Writing','Each reports its own tokens and cost.') +
      (loaded ? `<p class="sub">Counts cover the reports loaded in this browser. A run counts only when its report reached the Arena.</p>
        <button class="text-btn" data-history="">All of his activity ${icon('arrow-right')}</button>` : ''));
  }

  function itemList(items) {
    return `<ul class="readings">${items.map(text => {
      const k = P.severity(text);
      const pair = text.match(/^([^:]{1,38}):\s+(.+)$/);
      const value = pair ? `<strong>${esc(pair[1])}</strong> <span>${esc(pair[2])}</span>` : esc(text);
      return `<li class="${k} ${pair ? 'pair' : ''}">${value}</li>`;
    }).join('')}</ul>`;
  }
  const runMarks = { ran:'circle-check', late:'clock-3', missed:'circle-x', due:'refresh-cw', upcoming:'clock-3', untracked:'' };
  const resultMarks = { failed:'circle-x', missing:'circle-help', approval:'clipboard-check', review:'triangle-alert' };
  const dayName = day => displayDate(day + 'T17:00Z',{ weekday:'short' });
  const dayDate = day => displayDate(day + 'T17:00Z',{ month:'short', day:'numeric' });
  // Each station carries today's result and the six days before it, so the week reads down the floor.
  function mark(cell, day) {
    const { job, state, row, late } = cell;
    const when = dayName(day) + ' ' + dayDate(day);
    if (state === 'untracked' || state === 'upcoming' || state === 'due') {
      const text = state === 'untracked' ? 'before the loaded history' : state === 'due' ? 'due now' : 'due ' + P.atHour(job.hour);
      return `<span class="day ${state}" title="${when}: ${text}"></span>`;
    }
    if (!row) {
      // A run before the scheduled time is shown, but it does not stand in for the scheduled one.
      const early = cell.early;
      const note = 'no report' + (early ? ', ran early ' + time(early.created_at) : '');
      return `<button class="day missed" ${early ? 'data-row="' + reportFor(early) + '"' : 'data-job="' + job.id + '"'} title="${when}: ${note}" aria-label="${esc(job.title)}, ${when}: ${note}"></button>`;
    }
    const kind = review(row) ? 'reported' : P.result(row);
    const found = (review(row) || labels[kind]) + (state === 'late' ? ', ' + late + ' min late' : '');
    return `<button class="day ${kind} ${state}" data-row="${reportFor(row)}" title="${when}: ${esc(found)}" aria-label="${esc(job.title)}, ${when}: ${esc(found)}"></button>`;
  }
  function drawToday() {
    const log = loaded ? P.runLog(rows,now,7) : null;
    const day = log?.days[0];
    const next = P.jobs.find(j => j.hour * 60 > now.minutes);
    const cells = P.jobs.map((job,i) => day ? { ...day.cells[i], next:job === next } : null);
    P.jobs.forEach((job,i) => {
      const cell = cells[i], button = window.HermesFloor.buttons[i];
      const kind = cell?.row ? (review(cell.row) ? 'reported' : P.result(cell.row)) : '';
      const text = !cell ? '' : cell.row ? (review(cell.row) || labels[kind]) + (cell.state === 'late' ? `, ${cell.late} min late` : '') :
        cell.state === 'missed' ? 'No report' : cell.state === 'due' ? 'Due now' : cell.next ? 'Next' : cell.state === 'untracked' ? 'Not loaded' : '';
      button.className = button.className.replace(/ (?:failed|missing|approval|review|passed|reported|missed|is-next)\b/g,'') +
        (kind ? ' ' + kind : cell?.state === 'missed' ? ' missed' : cell?.next ? ' is-next' : '');
      const node = window.HermesFloor.nodes[i];
      node.className = (node.classList.contains('selected') ? 'selected ' : '') + (kind || (cell?.state === 'missed' ? 'missed' : cell?.next ? 'is-next' : '')) + (cell?.row ? ' in' : '');
      node.firstElementChild.innerHTML = cell?.row ? icon(resultMarks[kind] || 'check') : cell?.state === 'missed' ? icon('x') : '';
      button.querySelector('.station-state').innerHTML = `<time>${P.atHour(job.hour).replace(':00','')}</time>` +
        (text ? `<span>${cell.row ? icon(resultMarks[kind] || runMarks.ran) : ''}${esc(text)}</span>` : '');
      window.HermesFloor.weeks[i].innerHTML = log ? [...log.days].reverse().map(d => mark(d.cells[i],d.day)).join('') : '';
    });
    $('rail-day').textContent = log ? 'Past 7 days, today last' : 'Five checks a day';
    window.HermesFloor.dock.innerHTML = `<strong>Today</strong><span>${dayName(now.day)} ${dayDate(now.day)}</span>`;
    drawTelemetry();
    drawTimeline(log);
    window.HermesFloor.shift(cells.filter(Boolean));
  }
  // Reports received in each of the last 24 hours, of every kind.
  function drawTelemetry() {
    const mine = rows.filter(P.isHermes);
    const hours = Array(24).fill(0), end = Date.now();
    for (const row of mine) {
      const ago = Math.floor((end - Date.parse(row.created_at)) / 36e5);
      if (ago >= 0 && ago < 24) hours[23-ago]++;
    }
    const top = Math.max(1,...hours), total = hours.reduce((a,b) => a+b,0);
    $('telemetry').title = 'Open his full report';
    $('telemetry').innerHTML = `<i class="face"></i><span><strong>${knox.name}</strong>
      <span class="pulse" aria-hidden="true">${hours.map(n => `<i class="${n ? 'on' : ''}" style="height:${n ? 18 + 82*n/top : 8}%"></i>`).join('')}</span>
      <small>${loaded ? `${total} ${total === 1 ? 'report' : 'reports'} in the last 24 hours` : knox.role + ' agent'}</small></span>`;
  }
  // The report on the terminal against the run before it.
  function drawChanges(row) {
    const id = row && P.jobId(row);
    const before = row && rows.find(r => P.jobId(r) === id && r.created_at < row.created_at);
    const day = r => dayDate(P.eastern(r.created_at).day);
    const commit = r => id === 'code' && String(r.task || '').match(/\bArena ([a-f0-9]{7,40})\b/i)?.[1];
    $('changes-count').innerHTML = $('changes-between').textContent = $('changes-links').innerHTML = '';
    if (!before) {
      $('diff').innerHTML = `<p class="quiet">${row ? 'No earlier run of this check is loaded, so there is nothing to compare.' : 'Compares the report on the terminal with the run before it.'}</p>`;
    } else {
      const lines = P.compare(before,row);
      const plus = lines.filter(l => l.sign === '+').length, minus = lines.filter(l => l.sign === '-').length;
      $('changes-between').textContent = `${jobFor(id).title}, ${day(before)} to ${day(row)}`;
      $('changes-count').innerHTML = plus + minus ? `<b class="plus">+${plus}</b> <b class="minus">-${minus}</b>` : 'No change';
      $('diff').innerHTML = `<ol>${lines.map(l => `<li class="${l.sign === '+' ? 'plus' : l.sign === '-' ? 'minus' : ''}"><i>${l.sign}</i><span>${esc(l.text)}</span></li>`).join('')}</ol>`;
      $('changes-links').innerHTML = `<button class="text-btn" data-row="${reportFor(before)}">${icon('history')}Previous report</button>`;
    }
    const to = row && commit(row), from = before && commit(before);
    if (to) $('changes-links').innerHTML += `<a class="text-btn" target="_blank" rel="noopener noreferrer" href="${repository}/${from && from !== to ? `compare/${from}...${to}` : 'commit/' + to}">${icon('git-branch')}${from && from !== to ? 'Code diff on GitHub' : 'Commit on GitHub'}</a>`;
  }
  // Seven days on one clock. A bar starts when a report arrived and runs until the next one was due.
  function drawTimeline(log) {
    if (!log) {
      $('operations-range').textContent = '';
      $('timeline').innerHTML = `<p class="quiet">${key && busy ? 'Reading the last seven days…' : 'Seven days of runs, one row per check. ' + accessButton()}</p>`;
      return;
    }
    const days = [...log.days].reverse(), DAY = 1440, span = days.length * DAY;
    const nowAt = (days.length-1) * DAY + now.minutes;
    const at = m => (m/span*100).toFixed(3) + '%';
    $('operations-range').textContent = `${dayDate(days[0].day)} to ${dayDate(now.day)}`;
    const head = `<div class="tl-row tl-head"><span></span><div>${days.map((d,i) => `<span class="${i === days.length-1 ? 'today' : ''}"><b>${dayName(d.day)} ${dayDate(d.day)}</b><i><time>6 AM</time><time>12 PM</time><time>6 PM</time></i></span>`).join('')}</div></div>`;
    const body = P.jobs.map((job,j) => {
      const cells = days.map(d => d.cells[j]);
      const ran = cells.filter(c => c.row), good = ran.filter(c => P.result(c.row) === 'passed').length;
      const due = cells.filter(c => ['ran','late','missed'].includes(c.state)).length;
      const bars = cells.map((cell,i) => {
        const slot = i*DAY + job.hour*60, end = Math.min(slot + DAY, span);
        const when = dayName(days[i].day) + ' ' + dayDate(days[i].day);
        // Today's labels may use the rest of the day; the bar itself stops at the present.
        const place = a => `style="left:${at(a)};width:${at(end-a)};--part:${Math.min(100,Math.max(6,(nowAt-a)/(end-a)*100)).toFixed(1)}%"`;
        const edge = job.hour < 12 ? '' : i === days.length-1 ? ' edge' : i === days.length-2 ? ' near-edge' : '';
        if (cell.state === 'untracked') return '';
        if (cell.state === 'upcoming' || cell.state === 'due') return `<span class="tl-run waiting${edge}" style="left:${at(slot)};width:${at(end-slot)}"><b>${cell.state === 'due' ? 'Due now' : 'Due ' + P.atHour(job.hour).replace(':00','')}</b><i></i></span>`;
        if (!cell.row) return `<button class="tl-run missed${edge}" ${cell.early ? `data-row="${reportFor(cell.early)}"` : `data-job="${job.id}"`} ${place(slot)} aria-label="${esc(job.title)}, ${when}: no report"><b>No report</b><i></i></button>`;
        const start = i*DAY + P.eastern(cell.row.created_at).minutes;
        const found = review(cell.row) || labels[P.result(cell.row)];
        const kind = review(cell.row) ? 'reported' : P.result(cell.row);
        return `<button class="tl-run ${kind}${edge}" data-row="${reportFor(cell.row)}" ${place(start)} title="${esc(P.headline(cell.row))}" aria-label="${esc(job.title)}, ${when}: ${esc(found)}">
          <b>${esc(P.headline(cell.row))}</b><i></i><small>${icon(resultMarks[kind] || 'check')}${esc(cell.state === 'late' ? cell.late + ' min late' : found)}</small></button>`;
      }).join('');
      return `<div class="tl-row"><button class="tl-job" data-job="${job.id}">${icon(job.icon)}<span><strong>${esc(job.title)}</strong><small>Daily at ${P.atHour(job.hour).replace(':00','')}</small><em>${good ? `${good} of ${due} passed` : `${ran.length} of ${due} reported`}</em></span></button>
        <div class="tl-track">${days.map(() => '<u></u>').join('')}${bars}<s style="left:${at(nowAt)}"></s></div></div>`;
    }).join('');
    const old = $('timeline').querySelector('.tl-scroll'), left = old?.scrollLeft;
    $('timeline').innerHTML = `<div class="tl-scroll" tabindex="0" aria-label="Seven days of runs">${head}${body}</div>
      <p class="tl-key"><span class="passed">Passed</span><span class="reported">Reported</span><span class="missing">Missing data or check result</span><span class="approval">Needs approval</span><span class="failed">Failed</span><span class="missed">No report</span><span class="waiting">Not due yet</span></p>
      <p class="sub">Each bar starts when a report arrived and lasts until the next one was due. It does not show how long the run took.</p>`;
    const scroll = $('timeline').querySelector('.tl-scroll');
    scroll.scrollLeft = left ?? scroll.scrollWidth;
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
    $('agent').innerHTML = '<option value="">All agents</option>' + agents.map(a=>`<option value="${esc(a)}">${esc(P.agentName({agent:a}))}</option>`).join('');
    $('agent').value = agents.includes(selected) ? selected : '';
    const query = $('search').value.trim().toLowerCase();
    const list = rows.filter(r => (!$('agent').value || r.agent === $('agent').value) &&
      (!$('filter').value || P.jobId(r) === $('filter').value) &&
      (!kind || (kind === 'problem' ? !['passed','reported'].includes(P.result(r)) : P.result(r) === kind)) &&
      (!query || [r.agent,r.status,r.task,r.model,r.created_at,jobName(r)].join(' ').toLowerCase().includes(query)));
    // Runs of the same entry, such as session endings, fold into one row that opens on request.
    const folds = [];
    for (const row of list) {
      const fold = folds.at(-1);
      if (fold && P.jobId(row) === 'other' && fold[0].status === row.status && fold[0].task === row.task && fold[0].agent === row.agent) fold.push(row);
      else folds.push([row]);
    }
    const entries = folds.flatMap(f => f.length < 3 ? f.map(row => [row]) : opened.has(f[0].id) ? [f,...f.map(row => [row])] : [f]);
    const pages = Math.max(1,Math.ceil(entries.length / pageSize));
    page = Math.min(page,pages - 1);
    const records = entries.slice(page * pageSize, (page + 1) * pageSize).map(fold => {
      const row = fold[0], many = fold.length > 1, open = many && opened.has(row.id);
      return `<button class="log-row ${many ? 'fold' : ''}" ${many ? `data-fold="${reportFor(row)}" aria-expanded="${open}"` : `data-raw="${reportFor(row)}" aria-label="Raw log for ${esc(P.agentName(row))}, ${esc(jobName(row))}, ${stamp(row.created_at)}"`}>
        <span class="log-title"><strong>${esc(jobName(row))}${many ? ` <b>${fold.length}</b>` : ''}</strong><span>${esc(row.task || row.status)}</span></span>
        <time>${many ? stamp(fold.at(-1).created_at) + ' to ' : ''}${stamp(row.created_at)}${agents.length > 1 ? ', ' + esc(P.agentName(row)) : ''}</time>
        ${many ? icon(open ? 'chevron-down' : 'chevron-right') : rowTag(row)}</button>`;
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
    drawToday();
    drawLog();
  }

  function updateFloor() {
    window.HermesFloor?.update(rows,loaded,row=>openRow(row,true),drawChanges);
    window.KnoxChat?.sync(rows,loaded);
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
      <p>Decisions stay in this browser. Knox won’t run or deploy changes.</p>
      ${review(row) ? `<div class="row-top"><strong>${esc(review(row))}</strong><button class="text-btn" data-choice="Undo" data-id="${reportFor(row)}">Undo</button></div>` :
        `<div class="choices"><button data-choice="Approved" data-id="${reportFor(row)}">Record approval</button><button data-choice="Declined" data-id="${reportFor(row)}">Decline</button></div>`}</div>`);
  }
  function openRow(row,raw) {
    const replay = P.jobId(row) !== 'other' && window.HermesFloor ?
      `<button class="text-btn" data-replay="${reportFor(row)}">${icon('history')}Replay station</button>` : '';
    openDrawer(detailTitle(jobName(row), P.agentName(row) + ' · ' + stamp(row.created_at) + ' ET') +
      `<div class="row-top">${rowTag(row)}${raw ? `<button data-row="${reportFor(row)}" class="text-btn">${icon('file-text')}Read findings</button>` : rawButton(row)}${replay}</div>` +
      (raw ? `<div class="row-top raw-head"><h3>Raw log</h3><button class="text-btn" data-copy="${reportFor(row)}">${icon('copy')}Copy JSON</button></div>
        <pre>${esc(JSON.stringify(row,null,2))}</pre>` : rowBody(row)));
  }

  let checks = [], checking = false, checkError = '';
  function openInfrastructure() {
    const sites = window.ARENA_SITES;
    const workflows = window.ARENA_WORKFLOWS;
    const link = (url,title) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(title)}${icon('arrow-up-right')}</a>`;
    openDrawer(detailTitle('Infrastructure','Knox reports on the pilot. The manual tools below run separately.') +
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
    rows = []; page = 0; expanded = showMore = false; decided = null; opened.clear(); setKind('');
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
      window.ArenaMeter.reports(rows,row => openRow(row));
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

  function setKind(value) {
    kind = value;
    for (const b of $('kinds').children) b.setAttribute('aria-pressed',String(b.dataset.kind === kind));
  }
  // Agent Operations is its own screen. Every other link belongs to the overview.
  function setView(hash) {
    const view = hash === '#operations' ? 'operations' : 'overview';
    const changed = document.body.dataset.view !== view;
    document.body.dataset.view = view;
    if (changed) {
      if (view === 'operations') {
        scrollTo({top:0,behavior:'instant'});
        const scroll = $('timeline').querySelector('.tl-scroll');
        if (scroll) scroll.scrollLeft = scroll.scrollWidth;
      } else if (hash.length > 1) $(hash.slice(1))?.scrollIntoView({behavior:'instant'});
    }
    highlight();
  }
  function goHome() {
    if (document.body.dataset.view === 'operations') { history.pushState(null,'','#overview'); setView('#overview'); }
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
      $('drawer').close(); goHome();
      $('workspace').scrollIntoView();
      (key ? document.querySelector('[data-refresh]') : $('key')).focus({preventScroll:true});
    }
    if ('agent' in d) openAgent();
    if (d.job) openJob(d.job);
    if (row && (d.raw || d.row)) openRow(row,!!d.raw);
    if (row && d.replay) {
      $('drawer').close(); goHome();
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
      decided = 'stay' in d && d.choice !== 'Undo' ? row : null;
      draw();
      if (!('stay' in d)) openRow(row,false);
    }
    if ('kind' in d) { setKind(d.kind); page = 0; drawLog(); }
    if (d.fold) { opened.has(d.fold) ? opened.delete(d.fold) : opened.add(d.fold); drawLog(); }
    if (d.page || 'history' in d) {
      if (d.page) page += Number(d.page);
      else {
        $('drawer').close(); goHome(); setKind(''); $('filter').value = d.history; $('search').value = $('agent').value = ''; page = 0;
      }
      drawLog();
      if (!d.page) $('activity').scrollIntoView();
    }
  });

  const navLinks = Array.from($('nav').querySelectorAll('a'));
  function highlight() {
    const operations = document.body.dataset.view === 'operations';
    const links = navLinks.filter(a => (a.hash === '#operations') === operations);
    const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 3;
    const active = operations || (end && window.scrollY > 0) ? links.at(-1) :
      links.filter(a => $(a.hash.slice(1)).getBoundingClientRect().top <= 120).at(-1);
    navLinks.forEach(a => a === active ? a.setAttribute('aria-current','location') : a.removeAttribute('aria-current'));
  }
  addEventListener('hashchange',() => setView(location.hash));
  addEventListener('scroll',highlight,{passive:true});
  addEventListener('storage',e => {
    if (e.key === keyNames[0] && !e.newValue && key) lock();
  });
  function tick() {
    $('clock').textContent = displayDate(Date.now(),{hour:'numeric',minute:'2-digit',second:'2-digit',hour12:true});
    const current = P.eastern(Date.now());
    window.HermesFloor.setClock(current.minutes);
    if (current.minutes !== now.minutes || current.day !== now.day) {
      if (current.day !== now.day || P.jobs.some(j => current.minutes === j.hour * 60 || current.minutes === j.hour * 60 + 15)) draw();
      else { now = current; if (loaded && document.body.dataset.view === 'operations') drawTimeline(P.runLog(rows,now,7)); }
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
  tick(); draw(); updateFloor(); setView(location.hash);
  if (key) read(false,storage.read(keyNames[1])).finally(()=>window.HermesFloor?.offerPreview());
  else window.HermesFloor?.offerPreview();
})();
