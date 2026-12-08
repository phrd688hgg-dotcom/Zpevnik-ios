const express = require('express');
const axios = require('axios');
const cheerio = require('cheerio');
const path = require('path');
const fs = require('fs');
const { isChord, isChordLine, toChordPro } = require('./lib/chords');

const app = express();
const PORT = process.env.PORT || 3000;
const SOURCES = JSON.parse(fs.readFileSync(path.join(__dirname, 'sources.json'), 'utf8')).sources;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const hostOk = h => SOURCES.some(s => h === s.domain || h.endsWith('.' + s.domain));

const http = axios.create({
  timeout: 12000, maxRedirects: 3, maxContentLength: 3 * 1024 * 1024,
  headers: { 'User-Agent': UA, 'Accept-Language': 'cs,en;q=0.8' },
  beforeRedirect: o => { if (!hostOk(o.hostname)) throw new Error('Přesměrování na nepovolenou doménu.'); }
});

// Jednoduchý limit dotazů na IP (ochrana při nasazení na internet)
const hits = new Map();
setInterval(() => hits.clear(), 10 * 60 * 1000).unref();
app.use('/api', (req, res, next) => {
  const now = Date.now(), a = (hits.get(req.ip) || []).filter(t => now - t < 60000);
  if (a.length >= 40) return res.status(429).json({ error: 'Příliš mnoho dotazů, zkus to za minutu.' });
  a.push(now); hits.set(req.ip, a); next();
});

app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, p) => { if (p.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache'); }
}));

// --- Vyhledávání ---
async function searchSource(src, q) {
  if (src.searchUrl && src.resultSelector) {
    const url = src.searchUrl.replace('{q}', encodeURIComponent(q));
    const $ = cheerio.load((await http.get(url)).data);
    const out = [];
    $(src.resultSelector).each((_, el) => {
      const h = $(el).attr('href'); if (!h) return;
      out.push({ title: $(el).text().trim() || h, url: new URL(h, url).href, source: src.name });
    });
    return out;
  }
  const r = await axios.get('https://html.duckduckgo.com/html/', {
    params: { q: `site:${src.domain} ${q}`, kl: 'cz-cs' }, headers: { 'User-Agent': UA }, timeout: 10000
  });
  const $ = cheerio.load(r.data), out = [];
  $('.result').each((_, el) => {
    const a = $(el).find('a.result__a').first(), title = a.text().trim();
    let href = a.attr('href') || ''; if (!title || !href) return;
    try {
      const u = new URL(href, 'https://duckduckgo.com'); href = u.searchParams.get('uddg') || u.href;
      const host = new URL(href).hostname;
      if (!hostOk(host) || new URL(href).pathname.length < 2) return;
    } catch { return; }
    out.push({ title, url: href, source: src.name, snippet: $(el).find('.result__snippet').text().trim() });
  });
  if (!out.length && /anomaly|captcha/i.test(r.data)) throw new Error('vyhledávač dočasně omezil dotazy');
  return out;
}

app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  if (q.length < 2) return res.status(400).json({ error: 'Zadej aspoň 2 znaky.' });
  const settled = await Promise.allSettled(SOURCES.map(s => searchSource(s, q)));
  const seen = new Set(), results = [], errors = [];
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') r.value.slice(0, 6).forEach(x => { if (!seen.has(x.url)) { seen.add(x.url); results.push(x); } });
    else errors.push(`${SOURCES[i].name}: ${r.reason.message}`);
  });
  res.json({ results, errors });
});

// --- Stažení a naparsování jedné písně ---
function extractSong(html) {
  const $ = cheerio.load(html);
  let title = $('meta[property="og:title"]').attr('content') || $('h1').first().text() || $('title').text() || '';
  title = title.replace(/\s+/g, ' ').split(/\s*[|•]\s*/)[0]
    .replace(/\s*[-–—:]\s*(text\s*(a|&)\s*)?(akordy|chords|text)\b.*$/i, '').trim();
  $('script,style,noscript,nav,header,footer,aside,form,iframe,svg,button,select').remove();
  $('[class*=chord],[class*=akord],sup').each((_, el) => {
    const t = $(el).text().trim(); if (t && isChord(t)) $(el).replaceWith(`[${t}]`);
  });
  $('br').replaceWith('\n');
  $('div,p,li,tr,h1,h2,h3,h4').each((_, el) => { $(el).append('\n'); });

  const cand = []; let max = 0;
  $('pre,div,article,section,main,td,p,body').slice(0, 4000).each((_, el) => {
    const text = $(el).text();
    if (text.length < 30 || text.length > 80000) return;
    let score = 0;
    for (const l of text.split('\n')) if (isChordLine(l) || /\[[A-H][^\]\s]{0,12}\]/.test(l)) score++;
    if (score >= 2) { cand.push({ text, score }); max = Math.max(max, score); }
  });
  const best = cand.filter(c => c.score >= max * 0.95).sort((a, b) => a.text.length - b.text.length)[0];
  if (!best) throw new Error('Na stránce jsem nenašel text s akordy (možná se načítá skriptem). Vlož text ručně.');
  return { title: title || 'Neznámá píseň', content: toChordPro(best.text) };
}

app.get('/api/fetch-song', async (req, res) => {
  let u;
  try { u = new URL(String(req.query.url || '')); } catch { return res.status(400).json({ error: 'Neplatný odkaz.' }); }
  if (!/^https?:$/.test(u.protocol) || (u.port && !['80', '443'].includes(u.port)) || !hostOk(u.hostname))
    return res.status(400).json({ error: 'Tento web není povolený. Přidej ho do sources.json.' });
  try {
    const r = await http.get(u.href);
    res.json({ ...extractSong(r.data), artist: '', sourceUrl: u.href });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Stažení se nepodařilo.' });
  }
});

app.listen(PORT, () => console.log(`Zpěvník běží na http://localhost:${PORT}`));
