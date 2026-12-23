// Talk to Knox. Replies come from /api/knox/chat and cite only the reports loaded in this browser.
// New reports are announced from their own text, with no model call. Voice is optional and needs a browser that offers it.
(function () {
  'use strict';
  const P = window.Pilot;
  const $ = id => document.getElementById(id);
  const KEY = 'arena-access-key';
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const canSpeak = 'speechSynthesis' in window;
  const transcript = [];
  let reports = [], seen = null, busy = false, speaking = localStorage.getItem('knox-voice') !== 'off';
  let panel, log, form, input, send, mic, voice, open;

  function build() {
    panel = $('talk');
    panel.innerHTML = `
      <header class="talk-head"><div><strong>Knox</strong><span>Pilot. Answers from loaded reports.</span></div>
        <div class="talk-tools">
          <button type="button" class="icon-btn" id="talk-voice" aria-pressed="${speaking}" aria-label="Read replies aloud"${canSpeak ? '' : ' hidden'}></button>
          <button type="button" class="icon-btn" id="talk-close" aria-label="Close">&times;</button>
        </div></header>
      <ol class="talk-log" id="talk-log" aria-live="polite"></ol>
      <form class="talk-form" id="talk-form">
        <label class="sr-only" for="talk-input">Message Knox</label>
        <input id="talk-input" maxlength="600" autocomplete="off" placeholder="Ask Knox about a report">
        <button type="button" class="icon-btn" id="talk-mic" aria-label="Speak to Knox"${SpeechRec ? '' : ' hidden'}></button>
        <button type="submit" class="angle primary" id="talk-send"><span>Send</span></button>
      </form>`;
    log = $('talk-log'); form = $('talk-form'); input = $('talk-input'); send = $('talk-send'); mic = $('talk-mic'); voice = $('talk-voice'); open = $('talk-open');
    voice.textContent = speaking ? 'Voice on' : 'Voice off';
    mic.textContent = 'Speak';
    voice.onclick = () => { speaking = !speaking; voice.setAttribute('aria-pressed', speaking); voice.textContent = speaking ? 'Voice on' : 'Voice off'; localStorage.setItem('knox-voice', speaking ? 'on' : 'off'); if (!speaking) stop(); };
    $('talk-close').onclick = () => toggle(false);
    open.onclick = () => toggle(!panel.classList.contains('open'));
    form.onsubmit = e => { e.preventDefault(); ask(input.value); };
    if (SpeechRec) mic.onclick = listen;
    addEventListener('keydown', e => { if (e.key === 'Escape' && panel.classList.contains('open')) toggle(false); });
    say('knox', reports.length ? `${reports.length} reports are loaded. Ask me about any of them.` : 'Unlock the Arena and I can talk about today\u2019s reports.');
  }

  function toggle(on) {
    panel.classList.toggle('open', on);
    panel.hidden = !on;
    open.setAttribute('aria-expanded', on);
    if (on) input.focus();
  }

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

  function say(who, text, aloud = who === 'knox') {
    add(who, text);
    if (who === 'knox') transcript.push({ role: 'knox', text });
    if (aloud && speaking) speak(text);
  }

  // Knox's own voice comes from the server. If that is not set up or fails, the browser's voice reads it instead.
  let audio = null, url = null;
  function stop() {
    if (audio) { audio.pause(); audio = null; }
    if (url) { URL.revokeObjectURL(url); url = null; }
    if (canSpeak) speechSynthesis.cancel();
  }
  async function speak(text) {
    stop();
    try {
      const res = await fetch('/api/knox/speak', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-arena-key': key() },
        body: JSON.stringify({ text })
      });
      if (!res.ok) throw new Error('voice ' + res.status);
      url = URL.createObjectURL(await res.blob());
      audio = new Audio(url);
      audio.onended = stop;
      await audio.play();
    } catch {
      stop();
      if (canSpeak) speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(text), { lang: 'en-US', rate: 1.02 }));
    }
  }

  function key() { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } }

  async function ask(text) {
    const message = String(text || '').trim();
    if (!message || busy) return;
    if (!key()) return say('knox', 'Unlock the Arena with your access key first.', false);
    busy = true; send.disabled = true; input.value = '';
    say('you', message, false);
    transcript.push({ role: 'you', text: message });
    const history = transcript.slice(-7, -1);
    say('knox', '…', false);
    const pending = log.lastElementChild;
    try {
      const res = await fetch('/api/knox/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-arena-key': key() },
        body: JSON.stringify({ message, history, reports: reports.slice(0, 60) })
      });
      const data = await res.json().catch(() => ({}));
      pending.remove();
      if (!res.ok || !data.success) {
        if (transcript.at(-1)?.role === 'you') transcript.pop();
        return say('knox', data.message || 'Knox could not answer just now.', false);
      }
      say('knox', data.reply);
    } catch {
      pending.remove();
      transcript.pop();
      say('knox', 'No connection to Knox. Your message was not sent.', false);
    } finally {
      busy = false; send.disabled = false;
    }
  }

  function listen() {
    const rec = new SpeechRec();
    rec.lang = 'en-US'; rec.interimResults = false; rec.maxAlternatives = 1;
    mic.setAttribute('aria-pressed', 'true');
    rec.onresult = e => { const text = e.results[0][0].transcript; input.value = text; ask(text); };
    rec.onerror = () => say('knox', 'I did not hear that. Try again, or type it.', false);
    rec.onend = () => mic.setAttribute('aria-pressed', 'false');
    rec.start();
  }

  function describe(row) {
    const when = new Date(row.created_at).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';
    return { at: when, check: row.status, summary: P.headline(row), detail: P.splitItems(row.task).join('; ') };
  }

  // Called by the dashboard whenever its reports change.
  function sync(rows, loaded) {
    if (!loaded || !P) return;
    const hermes = rows.filter(r => P.isHermes(r) && P.jobId(r) !== 'other');
    reports = hermes.slice(0, 60).map(describe);
    const ids = new Set(hermes.map(r => r.id));
    if (seen === null) { seen = ids; return; }
    for (const row of hermes) if (!seen.has(row.id)) {
      const d = describe(row);
      say('knox', `New report: ${d.check}, ${d.at}. ${d.summary}.`);
    }
    seen = ids;
  }

  window.KnoxChat = { sync };
  build();
})();
