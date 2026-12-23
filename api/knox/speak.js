const guard = require('../../lib/guard.js');

// Knox's voice. The page asks for audio only for text Knox has already written.
const MAX_TEXT = 600;
const DEFAULT_MODEL = 'eleven_flash_v2_5';

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Use POST to hear Knox.' });
  }
  if (!process.env.ARENA_ACCESS_KEY || !process.env.ELEVENLABS_API_KEY || !process.env.ELEVENLABS_VOICE_ID) {
    return res.status(503).json({ success: false, message: 'Knox has no voice on this server yet.' });
  }
  const hit = guard.check(req);
  if (hit) return guard.reject(res, hit);
  const text = typeof req.body?.text === 'string' ? req.body.text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, MAX_TEXT) : '';
  if (!text) return res.status(400).json({ success: false, message: 'Nothing to say.' });
  try {
    const voice = encodeURIComponent(process.env.ELEVENLABS_VOICE_ID);
    const upstream = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'audio/mpeg', 'xi-api-key': process.env.ELEVENLABS_API_KEY },
      body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL || DEFAULT_MODEL }),
      signal: AbortSignal.timeout(20000)
    });
    if (!upstream.ok) throw new Error('voice answered ' + upstream.status);
    const audio = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    return res.status(200).send(audio);
  } catch (e) {
    console.error(e);
    return res.status(502).json({ success: false, message: 'Knox could not speak just now.' });
  }
};
