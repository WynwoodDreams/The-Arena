// Knox's chat. He answers only from the reports the operator's browser has loaded.
// Nothing here runs a job, approves a proposal or changes code.
const MODEL = 'claude-haiku-5-5';
// Dollars per million tokens for MODEL at Anthropic's list price, December 2026. Change both together.
const PRICE = { input: 0.10, output: 0.50 };
const LIMITS = { message: 600, turns: 6, reports: 60, text: 240, reply: 400 };

function clean(value, max) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';
}

// Checks the browser's request and keeps only what the model may see, within fixed limits.
function parse(body) {
  if (!body || typeof body !== 'object') return { error: 'Send a JSON body.' };
  const message = clean(body.message, LIMITS.message);
  if (!message) return { error: 'Say something first.' };
  const turns = (Array.isArray(body.history) ? body.history : []).slice(-LIMITS.turns).flatMap(t => {
    const role = t?.role === 'knox' ? 'assistant' : t?.role === 'you' ? 'user' : null;
    const text = clean(t?.text, LIMITS.message);
    return role && text ? [{ role, content: text }] : [];
  });
  // The API wants turns that alternate and open with the operator.
  const history = [];
  for (const turn of turns) if (history.at(-1)?.role !== turn.role) history.push(turn);
  while (history.length && history[0].role !== 'user') history.shift();
  if (history.at(-1)?.role === 'user') history.pop();
  const reports = (Array.isArray(body.reports) ? body.reports : []).slice(0, LIMITS.reports).map(r => ({
    at: clean(r?.at, 60), check: clean(r?.check, 80), summary: clean(r?.summary, LIMITS.text), detail: clean(r?.detail, LIMITS.text)
  })).filter(r => r.check && r.summary);
  return { message, history: [...history, { role: 'user', content: message }], reports };
}

function system(reports) {
  const lines = reports.length
    ? reports.map((r, i) => `${i + 1}. ${r.at} | ${r.check} | ${r.summary}${r.detail ? ' | ' + r.detail : ''}`).join('\n')
    : 'No reports are loaded in the operator\u2019s browser.';
  return [
    'You are Knox, the pilot agent of the Arena for Miami Superintelligence. You run five scheduled checks a day and write reports on what they find.',
    'You are talking with the operator. Answer only from the REPORTS below, which are every report loaded in their browser.',
    'If the reports do not show the answer, say so plainly. Do not guess, and do not invent results, times, numbers or names.',
    'Never say a job is running now. You can only talk about reports that have arrived.',
    'You cannot approve, decline, deploy, run a job or change code. If asked to, say the operator decides in the approval queue.',
    'Speak plainly and briefly, in at most four sentences, with no lists, headings or markdown. Your reply is read aloud.',
    '',
    'REPORTS (newest first):',
    lines
  ].join('\n');
}

// Asks the model and returns what it said with what it cost. A short reply needs no thinking, which would
// be billed and would eat into the reply limit. fetchImpl is injectable so tests never reach the network.
async function ask({ key, reports, messages, fetchImpl = fetch }) {
  const res = await fetchImpl('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: MODEL, max_tokens: LIMITS.reply, thinking: { type: 'disabled' }, system: system(reports), messages }),
    signal: AbortSignal.timeout(25000)
  });
  if (!res.ok) throw new Error('model answered ' + res.status);
  const data = await res.json();
  const input = Number(data.usage?.input_tokens) || 0, output = Number(data.usage?.output_tokens) || 0;
  return {
    reply: (data.content || []).filter(p => p.type === 'text').map(p => p.text).join('').trim().slice(0, 2000),
    tokens: input + output,
    cost: (input * PRICE.input + output * PRICE.output) / 1e6
  };
}

module.exports = { MODEL, PRICE, LIMITS, parse, system, ask };
