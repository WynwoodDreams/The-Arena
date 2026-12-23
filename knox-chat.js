// Talk to Knox. Replies come from /api/knox/chat and cite only the reports loaded in this browser.
// New reports are announced from their own text, with no model call. Voice is optional and needs a browser that offers it.
(function () {
  'use strict';
  const P = window.Pilot;
  const $ = id => document.getElementById(id);
  const KEY = 'arena-access-key';
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const canSpeak = 'speechSynthesis' in window;
  const phone = matchMedia('(max-width:780px)');
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#${name}"></use></svg>`;
  const starters = ['Summarize today', 'What needs my attention?', 'Any issues with your work?'];
  const transcript = [];
  let reports = [], seen = null, newest = '', busy = false, greeted = false, unread = 0, rec = null, speaking = true;
  try { speaking = localStorage.getItem('knox-voice') !== 'off'; } catch {}
  let panel, log, input, send, mic, voice, asks, openers;

  function build() {
    panel = $('talk');
    panel.innerHTML = `
      <header class="talk-head"><i class="talk-face" aria-hidden="true"></i><div><strong>Knox</strong><span id="talk-state">Answers from loaded reports</span></div>
        <button type="button" id="talk-voice"></button>
        <button type="button" id="talk-close" aria-label="Close chat">${icon('x')}</button></header>
      <ol class="talk-log" id="talk-log" aria-live="polite"></ol>
      <div class="talk-asks" id="talk-asks">${starters.map(t => `<button type="button">${t}</button>`).join('')}</div>
      <form class="talk-form" id="talk-form">
        <button type="button" id="talk-mic" aria-pressed="false" aria-label="Speak to Knox"${SpeechRec ? '' : ' hidden'}>${icon('mic')}</button>
        <input id="talk-input" aria-label="Message Knox" maxlength="600" autocomplete="off" enterkeyhint="send" placeholder="Message Knox">
        <button type="submit" id="talk-send" aria-label="Send">${icon('arrow-up')}</button>
      </form>`;
    log = $('talk-log'); input = $('talk-input'); send = $('talk-send'); mic = $('talk-mic'); voice = $('talk-voice'); asks = $('talk-asks');
    openers = [$('talk-open'), $('talk-fab')];
    voice.onclick = () => { speaking = !speaking; try { localStorage.setItem('knox-voice', speaking ? 'on' : 'off'); } catch {} drawVoice(); if (speaking) prime(); else stop(); };
    drawVoice();
    $('talk-close').onclick = () => toggle(false);
    openers.forEach(b => { b.onclick = () => toggle(panel.hidden); });
    asks.onclick = e => { const b = e.target.closest('button'); if (b) { prime(); ask(b.textContent); } };
    $('talk-form').onsubmit = e => { e.preventDefault(); prime(); ask(input.value); };
    mic.onclick = listen;
    addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) toggle(false); });
    // The sheet follows the part of the screen the keyboard leaves free.
    const fit = () => { const v = window.visualViewport; panel.style.setProperty('--vh', v.height + 'px'); panel.style.setProperty('--top', v.offsetTop + 'px'); log.scrollTop = log.scrollHeight; };
    if (window.visualViewport) { visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); fit(); }
  }

  function drawVoice() { voice.textContent = speaking ? 'Voice on' : 'Voice off'; voice.setAttribute('aria-pressed', speaking); }
  function state(text) { $('talk-state').textContent = text || 'Answers from loaded reports'; }

  function toggle(on) {
    panel.hidden = !on;
    document.documentElement.classList.toggle('talking', on);
    openers.forEach(b => b.setAttribute('aria-expanded', on));
    if (!on) { rec?.abort(); stop(); openers.find(b => b.offsetParent || getComputedStyle(b).position === 'fixed' && b.offsetWidth)?.focus(); return; }
    unread = 0; badge();
    prime();
    if (!greeted) { greeted = true; add('knox', reports.length ? 'What do you want to know about my reports?' : 'Unlock the Arena first, then I can talk about my reports.'); }
    log.scrollTop = log.scrollHeight;
    // On a phone, focusing the field would cover half the chat with the keyboard before it is needed.
    if (!phone.matches) input.focus(); else $('talk-close').focus({ preventScroll: true });
  }

  function badge() { $('talk-fab').dataset.unread = unread || ''; $('talk-fab').setAttribute('aria-label', unread ? `Talk to Knox, ${unread} new` : 'Talk to Knox'); }

  function add(who, text) {
    const li = document.createElement('li');
    li.className = who;
    const b = document.createElement('b');
    b.textContent = who === 'knox' ? 'Knox' : 'You';
    const p = document.createElement('p');
    p.textContent = text;
    li.append(b, p);
    log.append(li);
    log.scrollTop = log.scrollHeight;
  }

  // Knox's own voice comes from the server. If that is not set up or fails, the browser's voice reads it instead.
  // Phones only allow sound that a tap started, so one player is unlocked on the first tap and used for every reply.
  const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
  const player = new Audio();
  let primed = false, url = null, turn = 0;
  function prime() {
    if (primed || !speaking) return;
    primed = true;
    player.src = SILENCE;
    player.play().catch(() => {});
    if (canSpeak) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  }
  function stop() {
    turn++;
    player.pause();
    if (url) { URL.revokeObjectURL(url); url = null; }
    if (canSpeak) speechSynthesis.cancel();
  }
  async function speak(text) {
    if (!speaking) return;
    stop();
    const mine = turn;
    try {
      const res = await fetch('/api/knox/speak', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-arena-key': key() },
        body: JSON.stringify({ text })
      });
      if (!res.ok) throw new Error('voice ' + res.status);
      const blob = await res.blob();
      if (mine !== turn) return;
      player.src = url = URL.createObjectURL(blob);
      await player.play();
    } catch {
      // Muted, closed or replaced while it loaded: stay quiet.
      if (mine === turn && canSpeak) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(text), { lang: 'en-US', rate: 1.02 }));
    }
  }

  function key() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }

  async function ask(text) {
    const message = String(text || '').trim();
    if (!message || busy) return;
    if (!key() || !reports.length) return add('knox', 'Unlock the Arena first, then I can talk about my reports.');
    busy = true; send.disabled = true; input.value = ''; asks.hidden = true;
    stop();
    add('you', message);
    const history = transcript.slice(-6);
    state('Reading the reports');
    try {
      const res = await fetch('/api/knox/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-arena-key': key() },
        body: JSON.stringify({ message, history, reports })
      });
      const data = await res.json().catch(() => ({}));
      if (!key()) return; // Locked while he was answering.
      if (!res.ok || !data.success) { input.value = message; return add('knox', data.message || 'I could not answer just now. Try again in a moment.'); }
      transcript.push({ role: 'you', text: message }, { role: 'knox', text: data.reply });
      add('knox', data.reply);
      if (!panel.hidden) speak(data.reply);
    } catch {
      input.value = message;
      add('knox', 'No connection. Your message was not sent.');
    } finally {
      busy = false; send.disabled = false; state();
    }
  }

  // Tap to talk, tap again to stop. The words appear as they are heard and are sent when you pause.
  function listen() {
    if (rec) return rec.stop();
    prime(); stop();
    const r = rec = new SpeechRec();
    let heard = '', problem = '';
    r.lang = 'en-US'; r.interimResults = true;
    r.onresult = e => { heard = [...e.results].map(x => x[0].transcript).join(''); input.value = heard; };
    r.onerror = e => { problem = e.error; };
    r.onend = () => {
      rec = null; mic.setAttribute('aria-pressed', 'false'); state();
      if (problem === 'aborted') return;
      if (heard.trim()) return ask(heard);
      add('knox', /not-allowed|service/.test(problem) ? 'The microphone is blocked. Allow it for this site in your browser settings, or type instead.' : 'I did not hear anything. Tap the mic and try again, or type it.');
    };
    mic.setAttribute('aria-pressed', 'true'); state('Listening');
    try { r.start(); } catch { r.onend(); }
  }

  function describe(row) {
    const when = new Date(row.created_at).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';
    return { at: when, check: row.status, summary: P.headline(row), detail: P.splitItems(row.task).join('; ') };
  }

  const extras = new Set([...P.watches.map(w => w.title), ...P.writings]);
  // Called by the dashboard whenever its reports change.
  function sync(rows, loaded) {
    if (!loaded) {
      // Locked: nothing from the reports stays on screen.
      if (seen) { log.replaceChildren(); transcript.length = 0; asks.hidden = false; greeted = false; unread = 0; badge(); toggle(false); }
      reports = []; seen = null; newest = '';
      return;
    }
    const mine = rows.filter(r => P.isHermes(r) && (P.jobId(r) !== 'other' || extras.has(r.status)));
    reports = mine.slice(0, 60).map(describe);
    // Older history loaded on request is not news.
    const fresh = seen ? mine.filter(r => !seen.has(r.id) && r.created_at > newest) : [];
    seen = new Set(mine.map(r => r.id));
    newest = mine[0]?.created_at || newest;
    if (!fresh.length) return;
    const text = fresh.reverse().map(describe).map(d => `New report: ${d.check}. ${d.summary}.`).join(' ');
    add('knox', text);
    transcript.push({ role: 'knox', text });
    if (panel.hidden) { unread += fresh.length; badge(); }
    if (primed) speak(text);
  }

  window.KnoxChat = { sync };
  build();
})();
