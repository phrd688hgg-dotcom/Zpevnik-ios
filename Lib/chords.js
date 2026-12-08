// Čisté funkce pro práci s akordy (bez závislostí)
const CH = /^[A-H][#b]?(?:m|mi|min|maj|dim|aug|sus|add|\d|\+|-|°|\(|\)|b|#)*(?:\/[A-H][#b]?)?$/;
const isChord = t => t.length <= 14 && CH.test(t);
const isChordLine = l => { const t = l.trim(); return t !== '' && t.split(/\s+/).every(isChord); };
const isHeader = l => /^\s*\{.*\}\s*$/.test(l);

function normalizeSections(text) {
  return text.split('\n').map(l => {
    const m = l.match(/^\s*\[([^\]]+)\]\s*:?\s*$/);
    if (m && !isChord(m[1].trim())) return `{${m[1].trim()}}`;
    const h = l.match(/^\s*((?:R|Ref(?:rén)?|Sloka|Verse|Chorus|Bridge|Intro|Outro|Solo|Předehra|Mezihra|Dohra)\s*\d*)\s*:\s*$/i);
    return h ? `{${h[1]}}` : l;
  }).join('\n');
}

function cleanContent(raw) {
  return raw.replace(/\r/g, '').replace(/\t/g, '    ').replace(/[\u00a0\u200b]/g, ' ')
    .split('\n').map(l => l.replace(/\s+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function linesToChordPro(raw) {
  const L = raw.split('\n'), out = [];
  for (let i = 0; i < L.length; i++) {
    const cur = L[i], nxt = L[i + 1];
    if (!isChordLine(cur)) { out.push(cur); continue; }
    const chords = []; const rx = /\S+/g; let m;
    while ((m = rx.exec(cur))) chords.push([m.index, m[0]]);
    if (nxt !== undefined && nxt.trim() !== '' && !isChordLine(nxt) && !isHeader(nxt) && !/\[[^\]]+\]/.test(nxt)) {
      let s = nxt.padEnd(cur.trimEnd().length, ' ');
      for (let j = chords.length - 1; j >= 0; j--) s = s.slice(0, chords[j][0]) + `[${chords[j][1]}]` + s.slice(chords[j][0]);
      out.push(s.trimEnd()); i++;
    } else out.push(chords.map(c => `[${c[1]}]`).join(' '));
  }
  return out.join('\n');
}

const toChordPro = raw => linesToChordPro(normalizeSections(cleanContent(raw)));
module.exports = { isChord, isChordLine, toChordPro };
