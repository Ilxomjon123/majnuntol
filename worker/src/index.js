// Majnuntol Osti — guest feedback → Telegram
// Secrets (set by the GitHub Action): BOT_TOKEN, CHAT_ID
const ALLOWED = ['https://ilxomjon123.github.io'];
const hits = new Map(); // best-effort per-isolate rate limit

const cors = (origin) => ({
  'Access-Control-Allow-Origin': ALLOWED.includes(origin) ? origin : ALLOWED[0],
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
});
const json = (body, status, origin) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors(origin) } });
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max);

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (url.pathname === '/health') return json({ ok: true }, 200, origin);
    if (url.pathname !== '/feedback' || req.method !== 'POST') return json({ ok: false, error: 'not_found' }, 404, origin);
    if (!ALLOWED.includes(origin)) return json({ ok: false, error: 'forbidden' }, 403, origin);
    if (!env.BOT_TOKEN || !env.CHAT_ID) return json({ ok: false, error: 'not_configured' }, 503, origin);

    const ip = req.headers.get('CF-Connecting-IP') || 'x';
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
    if (list.length >= 5) return json({ ok: false, error: 'rate_limited' }, 429, origin);
    list.push(now); hits.set(ip, list);

    let b;
    try { b = await req.json(); } catch { return json({ ok: false, error: 'bad_json' }, 400, origin); }
    if (b.website) return json({ ok: true }, 200, origin); // honeypot: bots fill hidden field
    const rating = Math.round(Number(b.rating));
    if (!(rating >= 1 && rating <= 5)) return json({ ok: false, error: 'rating' }, 400, origin);
    const text = clean(b.text, 1000);
    const tags = Array.isArray(b.tags) ? b.tags.slice(0, 8).map((t) => clean(t, 40)).filter(Boolean) : [];
    const table = clean(b.table, 4).replace(/\D/g, '');
    const name = clean(b.name, 60);
    const phone = clean(b.phone, 20).replace(/[^\d+ ]/g, '');

    const time = new Date().toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent' });
    const lines = [
      `<b>${'★'.repeat(rating)}${'☆'.repeat(5 - rating)}</b>  ${rating}/5`,
      table && `Stol: <b>${esc(table)}</b>`,
      tags.length && `Belgilar: ${tags.map(esc).join(', ')}`,
      text && `\n${esc(text)}`,
      (name || phone) && `\n👤 ${esc([name, phone].filter(Boolean).join(' · '))}`,
      `\n<i>${esc(time)} · onlayn menyu</i>`,
    ].filter(Boolean);

    const tg = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.CHAT_ID, text: lines.join('\n'), parse_mode: 'HTML', disable_web_page_preview: true }),
    });
    if (!tg.ok) return json({ ok: false, error: 'telegram' }, 502, origin);
    return json({ ok: true }, 200, origin);
  },
};
