// Meter uses the dashboard's unlock/lock lifecycle. No usage or credentials in local storage.
(() => {
  'use strict';
  const el = name => document.getElementById('meter-' + name);
  const source = el('source');
  const canvas = el('waves');
  const number = n => n.toLocaleString('en-US');
  const date = t => new Date(t).toLocaleString('en-US', {
    timeZone: window.Pilot.zone, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
  });
  let key = '', version = 0, band = 'total', selected = '';
  let reports = [], saved = null, received = '', preview = null, plotted = [];
  let shown = '';
  let userSelected = false, picked = false, grow = 1, growFrom = 0, growFrame = 0;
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

  function byModel() {
    const grouped = new Map();
    for (const row of reports) {
      const name = String(row.model || '').trim() || 'Unspecified model';
      const entry = grouped.get(name) || {name, count:0, total:0};
      entry.count++;
      entry.total += row.token_usage;
      grouped.set(name, entry);
    }
    return [...grouped.values()].sort((a,b) => b.total - a.total);
  }

  const left = 24;
  function paint() {
    if (!plotted.length || el('body').hidden) return;
    const width = Math.max(el('scroll').clientWidth, 150 * plotted.length + left * 2);
    const slot = (width - 2 * left) / plotted.length;
    const ratio = Math.min(2, devicePixelRatio || 1, 16000 / width);
    const ctx = canvas.getContext('2d');
    canvas.style.width = width + 'px';
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(240 * ratio);
    ctx.scale(ratio,ratio);
    const max = Math.max(1,...plotted.map(row => row[band]));
    const baseline = 203;
    for (const y of [44,97,150,baseline]) {
      ctx.fillStyle = '#222b30';
      ctx.fillRect(left,y,width-2*left,1);
    }
    plotted.forEach((row,i) => {
      const x = left + slot * i;
      const apex = x + slot * .29;
      const height = row[band] / max * 159 * grow;
      const active = row.name === selected;
      ctx.fillStyle = active ? '#00eff3' : '#d4dedf';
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
      ctx.fillText(number(Math.round(row[band] * grow)),apex,baseline-height-13,slot*.55);
      ctx.beginPath();
      ctx.arc(apex,baseline-height,4,0,Math.PI*2);
      ctx.fill();
      ctx.font = '500 11px Plex, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(row.name,x,baseline+22,slot-10);
    });
  }

  function selectModel(name) {
    selected = name;
    for (const button of el('models').children) {
      button.setAttribute('aria-pressed', String(button.textContent === name));
    }
    const row = plotted.find(item => item.name === name);
    if (row) {
      const detail = row.input === undefined ? number(row.count) + ' reports' :
        number(row.count) + ' sessions · ' + number(row.input) + ' input · ' + number(row.output) + ' output';
      el('readout').textContent = row.name + ' · ' + detail + ' · ' + number(row.total) + ' tokens';
    }
    paint();
  }

  function render() {
    if (!key) return;
    const snapshotMode = source.value === 'snapshot';
    const snapshot = preview || saved;
    if (snapshotMode ? band === 'count' : band !== 'count') band = 'total';
    el('body').hidden = false;
    el('lock').hidden = true;
    el('tools').hidden = false;
    el('confirm').hidden = !preview || !snapshotMode;
    plotted = snapshotMode ? (snapshot?.models || []).map(([name,count,input,output]) =>
      ({name,count,input,output,total:input+output})) : byModel();
    // Reports that carry no token counts still say which model wrote them, so the waves count reports.
    const noTokens = !snapshotMode && plotted.length && !plotted.some(row => row.total);
    if (noTokens && !picked) band = 'count';
    el('bands').hidden = snapshotMode ? !snapshot : !plotted.length;
    for (const button of el('bands').children) {
      const b = button.dataset.band;
      button.hidden = snapshotMode ? b === 'count' : b === 'input' || b === 'output';
      if (b === 'total') button.textContent = snapshotMode ? 'Total' : 'Tokens';
      button.setAttribute('aria-pressed',String(b === band));
    }
    const total = plotted.reduce((sum,row) => sum + row[band],0);
    const count = plotted.reduce((sum,row) => sum + row.count,0);
    el('unit').textContent = (band === 'count' ? 'Reports by model, ' : (band === 'total' ? 'Tokens' : band === 'input' ? 'Input tokens' : 'Output tokens') + ' across ') + number(count) + (snapshotMode ? ' sessions' : ' loaded reports');
    el('total').textContent = plotted.length ? number(total) : 'None yet';
    el('stamp').textContent = snapshotMode ?
      (preview ? 'Snapshot preview · Unsaved' : saved ? 'Received ' + date(received) + ' ET' : 'Awaiting Hermes snapshot') :
      (reports.length ? 'Knox’s reports, latest ' + date(reports[0].created_at) + ' ET' : 'Arena reports');
    el('settings').textContent = noTokens && band === 'count' ? 'These reports carry no token counts, so the waves show how many reports each model wrote. Import a snapshot for token totals.' : '';
    if (snapshotMode && snapshot) {
      const rules = Object.entries(snapshot.settings).map(([k,v]) => k + ' = ' + v);
      el('settings').textContent = rules.length ? 'Guardrails · ' + rules.join(' · ') : 'No supported guardrail values in this snapshot.';
    }
    el('scroll').hidden = !total;
    el('models').replaceChildren();
    if (!plotted.length || !total) {
      el('readout').textContent = snapshotMode ?
        (snapshot ? 'No tokens in this selection.' : 'Import a Hermes snapshot to see input and output by model.') :
        'No positive token counts in Knox’s loaded reports. Import a snapshot to see session totals.';
      return;
    }
    if (!plotted.some(row => row.name === selected)) selected = plotted[0].name;
    for (const row of plotted) {
      const button = document.createElement('button');
      button.textContent = row.name;
      button.onclick = () => selectModel(row.name);
      el('models').append(button);
    }
    selectModel(selected);
    const drawn = source.value + band + plotted.map(row => row.name + row[band]).join();
    if (drawn !== shown) { shown = drawn; rise(); }
  }

  canvas.onclick = event => {
    const i = Math.floor((event.offsetX-left)/(canvas.clientWidth-2*left)*plotted.length);
    if (plotted[i]) selectModel(plotted[i].name);
  };
  new ResizeObserver(paint).observe(el('scroll'));
  source.onchange = () => { userSelected = true; render(); };
  el('bands').onclick = event => {
    if (event.target.dataset.band) { band = event.target.dataset.band; picked = true; render(); }
  };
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
    reports(rows) {
      reports = rows.filter(row => window.Pilot.isHermes(row) && Number.isSafeInteger(row.token_usage) && row.token_usage >= 0);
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
      reports = plotted = [];
      userSelected = picked = false; shown = '';
      band = 'total';
      source.value = 'reports';
      el('lock').hidden = false;
      el('tools').hidden = el('body').hidden = el('editor').hidden = true;
      el('data').value = '';
      for (const id of ['unit','models','readout','total','settings','stamp','message']) el(id).replaceChildren();
      canvas.width = 0;
    }
  };
})();
