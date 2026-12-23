// Meter uses the dashboard's unlock/lock lifecycle. No usage or credentials in local storage.
(() => {
  'use strict';
  const el = name => document.getElementById('meter-' + name);
  const source = el('source');
  const canvas = el('waves');
  const number = (n, digits = 0) => n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const date = t => new Date(t).toLocaleString('en-US', {
    timeZone: window.Pilot.zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
  });
  const D = window.MeterData;
  const money = n => '$' + (n && n < 1 ? n.toFixed(n < .01 ? 4 : 3) : number(Number(n.toFixed(2)), 2));
  const time = ms => ms < 1000 ? Math.round(ms) + ' ms' : ms < 90000 ? (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + ' s' : (ms / 60000).toFixed(1) + ' min';
  const plural = (n, word) => number(n) + ' ' + word + (n === 1 ? '' : 's');
  const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  // has: how many runs reported this figure. Without any, the wave says so instead of showing zero.
  const measures = {
    cost: { label: 'Cost', show: money, has: 'priced' }, tokens: { label: 'Tokens', show: number, has: 'counted' },
    count: { label: 'Runs', show: number, has: 'count' }, flagged: { label: 'Problems', show: number, has: 'count' }, ms: { label: 'Run time', show: time, has: 'timed' }
  };
  const bands = { total: { label: 'Total', show: number }, input: { label: 'Input', show: number }, output: { label: 'Output', show: number } };
  const cuts = { model: 'Model', task: 'Task', day: 'Day', agent: 'Agent' };
  let key = '', version = 0, band = '', by = 'model', days = 30, selected = '', openRow = () => {};
  let listed = [], extras = {}, reports = [], saved = null, received = '', preview = null, plotted = [], hover = -1, scope = [];
  let shown = '';
  let userSelected = false, picked = false, grow = 1, growFrom = 0, growFrame = 0;
  // The budget is the operator's own number for this browser. Nothing about usage is stored.
  let budget = 0;
  try { budget = Math.max(0, Number(localStorage.getItem('arena-meter-budget')) || 0); } catch {}
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // The waves rise from the baseline whenever what they measure changes.
  function rise() {
    cancelAnimationFrame(growFrame);
    if (still.matches) { grow = 1; paint(); return; }
    growFrom = performance.now();
    const tick = now => { const t = Math.min(1,(now - growFrom) / 800); grow = 1 - (1 - t) ** 4; paint(); if (t < 1) growFrame = requestAnimationFrame(tick); };
    growFrame = requestAnimationFrame(tick);
  }
  let focusMeter = location.hash === '#meter' || location.hash.startsWith('#meter=');

  // Handle both JSON and the simple tuple representation printed by meter.snapshot().
  function parseSnapshot(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      const converted = text.replace(/'([^'\\]*)'|[()]|\b(True|False)\b/g, (token, literal) => {
        if (literal !== undefined) return JSON.stringify(literal);
        return token === '(' ? '[' : token === ')' ? ']' : token.toLowerCase();
      });
      data = JSON.parse(converted);
    }
    if (!Array.isArray(data?.models) || data.models.length > 128 ||
        !data.models.every(row => Array.isArray(row) && row.length === 4 &&
          typeof row[0] === 'string' && row[0].trim() && row[0].length <= 160 &&
          row.slice(1).every(n => Number.isSafeInteger(n) && n >= 0))) throw new Error();
    const settings = Object.fromEntries(Object.entries(data.settings || {}).filter(
      ([,value]) => Number.isFinite(value) || typeof value === 'boolean'));
    return {models:data.models, settings};
  }

  // A shared preview stays in the URL fragment until opened. Only Save sends it to Arena.
  if (location.hash.startsWith('#meter=')) {
    try {
      preview = parseSnapshot(decodeURIComponent(location.hash.slice(7)));
      source.value = 'snapshot';
    } catch { /* ignore malformed preview links */ }
    history.replaceState(null, '', '#meter');
  }

  const make = (tag, text, props) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text }, props);
  const isSnapshot = () => source.value === 'snapshot';
  const label = row => by === 'day' && !isSnapshot() ? day(row.key) : row.key;
  const measure = () => (isSnapshot() ? bands : measures)[band];
  const known = row => isSnapshot() || row[measure().has] > 0 || (band !== 'ms' && row.free === row.count);
  const figure = row => known(row) ? measure().show(row[band]) : 'Not reported';

  const left = 24;
  function paint() {
    if (!plotted.length || el('body').hidden) return;
    const width = Math.max(el('scroll').clientWidth, (by === 'day' && !isSnapshot() ? 92 : 150) * plotted.length + left * 2);
    const slot = (width - 2 * left) / plotted.length;
    const ratio = Math.min(2, devicePixelRatio || 1, 16000 / width);
    const ctx = canvas.getContext('2d');
    canvas.style.width = width + 'px';
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(240 * ratio);
    ctx.scale(ratio,ratio);
    const max = Math.max(...plotted.map(row => row[band])) || 1;
    const baseline = 203;
    for (const y of [44,97,150,baseline]) {
      ctx.fillStyle = '#222b30';
      ctx.fillRect(left,y,width-2*left,1);
    }
    plotted.forEach((row,i) => {
      const x = left + slot * i;
      const apex = x + slot * .29;
      const height = row[band] / max * 159 * grow;
      const active = row.key === selected;
      ctx.fillStyle = active ? '#00eff3' : i === hover ? '#ffffff' : '#d4dedf';
      for (let offset=0; offset<slot; offset+=4) {
        const t = offset / slot;
        const shape = t < .29 ? (1 - Math.cos(Math.PI * t / .29)) / 2
          : Math.exp(-4.3 * (t - .29)) * (1-t) / .71;
        const h = shape * height;
        for (let y=3; y<=h+1; y+=4) {
          ctx.globalAlpha = Math.min(1,.09 + .92 * (y / h) ** 1.7);
          ctx.fillRect(x+offset,baseline-y,2.5,2.5);
        }
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'center';
      ctx.font = '500 14px Plex, monospace';
      ctx.textAlign = 'left';
      const value = known(row) ? measure().show(['cost','ms'].includes(band) ? row[band] * grow : Math.round(row[band] * grow)) : 'Not reported';
      ctx.font = `500 ${known(row) ? 14 : 11}px Plex, monospace`;
      // Centered on the peak, but never past the start of its own slot.
      ctx.fillText(value,Math.max(x,apex - ctx.measureText(value).width / 2),baseline-height-13,slot-8);
      ctx.beginPath();
      ctx.arc(apex,baseline-height,4,0,Math.PI*2);
      ctx.fill();
      ctx.font = '500 11px Plex, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(label(row),x,baseline+22,slot-10);
    });
  }

  function pick(name) {
    selected = name;
    const row = plotted.find(item => item.key === name);
    el('picked').textContent = row ? label(row) : '';
    el('runs').replaceChildren();
    if (!row) { el('readout').textContent = ''; return paint(); }
    el('readout').textContent = isSnapshot() ?
      `${plural(row.count, 'session')}, ${number(row.input)} input and ${number(row.output)} output tokens` :
      [plural(row.count, 'run'), ...(row.free === row.count ? ['no AI used'] : [row.priced ? money(row.cost) + ' reported' : 'no cost reported', row.counted ? number(row.tokens) + ' tokens' : 'no tokens reported']),
        ...(row.timed ? [time(row.ms / row.timed) + ' average run'] : []), plural(row.flagged, 'problem')].join(', ');
    if (!isSnapshot()) for (const r of row.rows.slice(0, 4)) {
      // A chat or a session without a report has nothing further to open.
      const button = r.extra ? make('div') : make('button', undefined, { type: 'button', onclick: () => openRow(r.original || r) });
      const cost = Number(r.cost) > 0 ? money(Number(r.cost)) : r.token_usage > 0 ? number(r.token_usage) + ' tokens' : '';
      button.append(make('span', D.taskOf(r)), make('small', date(r.created_at) + (cost ? ', ' + cost : '')), make('em', D.flagged(r) ? 'Problem' : ''));
      el('runs').append(button);
    }
    canvas.setAttribute('aria-label', `${measure().label} by ${cuts[by].toLowerCase()}. ${label(row)}: ${figure(row)}. Use the arrow keys to move between waves.`);
    paint();
  }

  function stat(name, value, note, extra) {
    const box = make('div');
    const dd = make('dd', value);
    if (value === 'Not reported') dd.className = 'unknown';
    box.append(make('dt', name), dd, make('p', note));
    if (extra) box.append(extra);
    el('stats').append(box);
  }

  function drawStats(rows) {
    el('stats').replaceChildren();
    if (isSnapshot()) {
      const sum = k => plotted.reduce((n, row) => n + row[k], 0);
      if (!plotted.length) return;
      stat('Sessions', number(sum('count')), 'Since Hermes started counting');
      stat('Input tokens', number(sum('input')), 'What the models read');
      stat('Output tokens', number(sum('output')), 'What the models wrote');
      return;
    }
    const s = D.summarize(rows), m = D.month(reports, Date.now());
    const of = n => `From ${n} of ${plural(s.ai, 'AI run')}`;
    stat('Cost', s.priced || !s.ai ? money(s.cost) : 'Not reported', s.ai ? of(s.priced) : 'No AI runs in this range');
    const edit = make('button', budget ? 'Change budget' : 'Set a budget', { type: 'button', className: 'text-btn' });
    edit.onclick = () => {
      const form = make('form'), input = make('input', undefined, { type: 'number', min: '0', step: 'any', value: budget || '', inputMode: 'decimal' });
      input.setAttribute('aria-label', 'Monthly budget in dollars, blank for none');
      form.append(make('span', '$'), input, make('button', 'Save', { className: 'text-btn' }));
      form.onsubmit = e => {
        e.preventDefault(); budget = Math.max(0, Number(input.value) || 0);
        try { budget ? localStorage.setItem('arena-meter-budget', budget) : localStorage.removeItem('arena-meter-budget'); } catch {}
        render();
      };
      edit.replaceWith(form); input.focus();
    };
    stat('This month', m.priced ? money(m.cost) : 'Not reported', (m.priced ? 'On pace for ' + money(m.projected) : 'No cost to project yet') + (budget ? `, budget ${money(budget)}` : ''), edit);
    stat('Tokens', s.counted || !s.ai ? number(s.tokens) : 'Not reported', s.ai ? of(s.counted) : 'No AI runs in this range');
    stat('Runs', number(s.count), `${s.ai} used AI`);
    stat('Problems', number(s.flagged), s.count ? Math.round(s.flagged / s.count * 100) + '% of runs' : '');
    stat('Average run', s.timed ? time(s.ms / s.timed) : 'Not reported', s.timed ? `${time(s.ms)} in total` : 'No run times sent');
  }

  function drawDecisions(rows) {
    el('decide').hidden = isSnapshot();
    el('calls').replaceChildren();
    if (isSnapshot()) return;
    const list = D.decisions(rows, { now: Date.now(), budget, all: reports, money });
    if (!list.length) el('calls').append(make('p', 'Nothing in these reports needs a decision.'));
    for (const d of list) {
      const button = make('button', undefined, { type: 'button', className: d.level });
      button.append(make('strong', d.title), make('span', d.text));
      button.onclick = () => {
        by = d.by; picked = true;
        band = d.by === 'task' && !d.key && D.summarize(scope).priced ? 'cost' : 'count';
        if (d.key) selected = d.key;
        render();
        const i = plotted.findIndex(row => row.key === selected);
        el('scroll').scrollLeft = i / plotted.length * canvas.clientWidth - 40;
        el('controls').scrollIntoView({ block: 'nearest' });
      };
      el('calls').append(button);
    }
  }

  function drawTable() {
    const columns = isSnapshot() ? [['Sessions', r => number(r.count)], ['Input', r => number(r.input)], ['Output', r => number(r.output)]] :
      Object.entries(measures).map(([k, v]) => [v.label, r => r[v.has] || (k !== 'ms' && r.free === r.count) ? v.show(r[k]) : 'Not reported']);
    const table = make('table'), head = table.createTHead().insertRow(), body = table.createTBody();
    for (const name of [isSnapshot() ? 'Model' : cuts[by], ...columns.map(c => c[0])]) head.append(make('th', name, { scope: 'col' }));
    for (const row of plotted) {
      const line = body.insertRow();
      line.append(make('th', label(row), { scope: 'row' }), ...columns.map(c => make('td', c[1](row))));
    }
    el('table').querySelector('div').replaceChildren(table);
  }

  function segments(node, entries, current, choose, off = () => false) {
    node.replaceChildren(...entries.map(([id, text]) => {
      const button = make('button', text, { type: 'button', disabled: off(id), onclick: () => { choose(id); picked = true; render(); node.querySelector(`[data-id=${id}]`)?.focus(); } });
      button.dataset.id = id;
      button.setAttribute('aria-pressed', String(id === current));
      if (off(id)) button.title = 'No report in this range carries this figure';
      return button;
    }));
  }

  function render() {
    if (!key) return;
    const snapshotMode = isSnapshot(), snapshot = preview || saved;
    el('body').hidden = false;
    el('lock').hidden = true;
    el('tools').hidden = false;
    el('range').hidden = el('by').hidden = snapshotMode;
    el('confirm').hidden = !preview || !snapshotMode;
    for (const button of el('range').children) button.setAttribute('aria-pressed', String(Number(button.dataset.days) === days));
    const rows = scope = D.within(reports, days, Date.now());
    const s = D.summarize(rows);
    if (snapshotMode) {
      if (!bands[band]) band = 'total';
      plotted = (snapshot?.models || []).map(([key,count,input,output]) => ({key,count,input,output,total:input+output}));
    } else {
      // Open on what matters most among the figures the reports really carry.
      if (!measures[band] || !picked || !s[measures[band].has]) band = ['cost','tokens','count'].find(k => s[measures[k].has]) || 'count';
      plotted = D.groups(rows, by, Date.now());
    }
    if (snapshotMode || by !== 'day') plotted.sort((a,b) => b[band] - a[band] || b.count - a.count);
    segments(el('bands'), Object.entries(snapshotMode ? bands : measures).map(([k,v]) => [k,v.label]), band, id => { band = id; }, id => !snapshotMode && !s[measures[id].has]);
    const agents = new Set(reports.map(window.Pilot.agentName)).size;
    segments(el('by'), Object.entries(cuts).filter(([k]) => k !== 'agent' || agents > 1).map(([k,v]) => [k,'By ' + v.toLowerCase()]), by, id => { by = id; });
    drawStats(rows);
    drawDecisions(rows);
    const oldest = rows.at(-1);
    el('stamp').textContent = snapshotMode ?
      (preview ? 'Snapshot preview, not saved' : saved ? 'Received ' + date(received) + ' ET' : 'Awaiting Hermes snapshot') :
      (oldest ? `Runs from ${date(oldest.created_at)} to ${date(rows[0].created_at)} ET` : 'No reports in this range');
    const rules = Object.entries(snapshotMode && snapshot ? snapshot.settings : {}).map(([k,v]) => k + ' = ' + v);
    el('settings').textContent = rules.length ? 'Guardrails: ' + rules.join(', ') : '';
    const empty = !plotted.length;
    el('scroll').hidden = el('table').hidden = el('controls').hidden = empty;
    el('lower').hidden = empty;
    el('empty').hidden = !empty;
    el('empty').textContent = snapshotMode ? 'Import a Hermes snapshot to see input and output tokens by model.' : 'No reports in this range. Choose a longer one.';
    if (empty) return;
    if (!plotted.some(row => row.key === selected)) selected = (by === 'day' && !snapshotMode ? plotted.at(-1) : plotted[0]).key;
    drawTable();
    pick(selected);
    const drawn = source.value + by + band + plotted.map(row => row.key + row[band]).join();
    if (drawn !== shown) {
      shown = drawn; rise();
      if (by === 'day' && !snapshotMode) el('scroll').scrollLeft = canvas.clientWidth;
    }
  }

  const at = event => Math.floor((event.offsetX-left)/(canvas.clientWidth-2*left)*plotted.length);
  canvas.onclick = event => { const row = plotted[at(event)]; if (row) pick(row.key); };
  canvas.onpointermove = event => {
    if (event.pointerType === 'touch') return;
    const i = at(event), row = plotted[i], tip = el('tip');
    tip.hidden = !row;
    if (!row) return canvas.onpointerleave();
    tip.replaceChildren(make('strong', figure(row)), make('span', label(row)), make('span', isSnapshot() ? plural(row.count, 'session') : `${plural(row.count, 'run')}, ${plural(row.flagged, 'problem')}`));
    const box = el('scroll');
    tip.style.left = Math.max(box.scrollLeft + 8, Math.min(event.offsetX + 16, box.scrollLeft + box.clientWidth - tip.offsetWidth - 8)) + 'px';
    if (i !== hover) { hover = i; paint(); }
  };
  canvas.onpointerleave = () => { el('tip').hidden = true; if (hover !== -1) { hover = -1; paint(); } };
  canvas.onkeydown = event => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const next = step && plotted[plotted.findIndex(row => row.key === selected) + step];
    if (!next) return;
    event.preventDefault();
    pick(next.key);
    el('scroll').scrollLeft = plotted.indexOf(next) / plotted.length * canvas.clientWidth - 40;
  };
  new ResizeObserver(paint).observe(el('scroll'));
  source.onchange = () => { userSelected = true; render(); };
  el('range').onclick = event => { if (event.target.dataset.days) { days = Number(event.target.dataset.days); render(); } };
  el('import').onclick = () => {
    el('editor').hidden = !el('editor').hidden;
    if (!el('editor').hidden) el('data').focus();
  };
  el('preview').onclick = () => {
    try {
      preview = parseSnapshot(el('data').value);
      el('data').value = '';
      el('editor').hidden = true;
      el('message').textContent = '';
      source.value = 'snapshot';
      render();
    } catch {
      el('message').textContent = 'Paste the full Hermes snapshot including models and settings.';
    }
  };
  el('cancel').onclick = () => {
    preview = null;
    el('message').textContent = '';
    if (!saved) source.value = 'reports';
    render();
  };
  const endpoint = '/api/activity/meter';
  async function refresh(accessKey) {
    key = accessKey;
    const request = ++version;
    try {
      const response = await fetch(endpoint, {headers:{'x-arena-key':key},cache:'no-store',signal:AbortSignal.timeout(10000)});
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (request !== version) return;
      saved = data.snapshot;
      received = data.received;
      extras = { sessions: data.sessions, chats: data.chats };
      reports = D.attach(listed, extras);
      if (saved && !userSelected) source.value = 'snapshot';
      render();
    } catch {
      if (request === version) el('stamp').textContent = 'Snapshot refresh unavailable';
    }
  }
  el('save').onclick = async () => {
    if (!preview || !key) return;
    const activeKey = key, snapshot = preview;
    el('save').disabled = true;
    try {
      const response = await fetch(endpoint, {method:'POST', headers:{'x-arena-key':key,'Content-Type':'application/json'},
        body:JSON.stringify(snapshot), signal:AbortSignal.timeout(15000)});
      if (!response.ok) throw new Error();
      if (key !== activeKey || preview !== snapshot) return;
      saved = snapshot;
      received = Date.now();
      preview = null;
      render();
      await refresh(key);
    } catch {
      if (key === activeKey) el('message').textContent = 'Save failed. Check your connection and retry.';
    } finally { el('save').disabled = false; }
  };

  window.ArenaMeter = {
    refresh,
    reports(rows, open) {
      openRow = open;
      listed = D.mine(rows);
      reports = D.attach(listed, extras);
      render();
      if (focusMeter) {
        focusMeter = false;
        requestAnimationFrame(() => document.getElementById('meter').scrollIntoView());
      }
    },
    lock() {
      version++;
      key = selected = received = '';
      saved = preview = null;
      listed = reports = plotted = scope = [];
      extras = {};
      userSelected = picked = false; shown = '';
      band = ''; by = 'model'; days = 30;
      source.value = 'reports';
      el('lock').hidden = false;
      el('tools').hidden = el('body').hidden = el('editor').hidden = true;
      el('data').value = '';
      for (const id of ['stats','bands','by','picked','readout','runs','calls','empty','settings','stamp','message','tip']) el(id).replaceChildren();
      el('table').querySelector('div').replaceChildren(); el('table').open = false;
      canvas.width = 0;
    }
  };
})();
