// Výchozí ukázková píseň
const DEFAULT_DATA = {
  playlists: ['Zkušebna - Základ', 'Koncertní setlist'],
  songs: [
    {
      id: 'demo-1',
      title: 'Starý časy (Ukázka)',
      artist: 'Vlastní tvorba',
      note: 'Tempo 128 BPM | Začíná kytara + basa',
      playlist: 'Zkušebna - Základ',
      content: `{Sloka 1}
[F]Dneska už [C]nevím, kam [Dm]mám vlastně [B]jít,
[F]v hlavě mi [C]zní jen ten [B]starý známý [C]beat.
[F]Kytary [C]řvou a [Dm]bicí udávají [B]takt,
[F]tohle je [C]jediný [F]svět, co mám rád.

{Refrén}
[B]Vraťme ty [F]starý časy [C]zpět,
[Dm]kdy nám [B]patřil celej [F]svět [C]
[B]Ať to [F]hraje naplno [C]dál,
[Dm]každej [B]tón, co jsem [C]kdy [F]hrál.`
    }
  ]
};

let state = loadState();
let activeSongId = state.songs[0]?.id || null;
let transposeSteps = 0;
let fontSize = 19;
let scrollInterval = null;
let wakeLock = null;

// --- Ukládání a načítání (LocalStorage) ---
function loadState() {
  const saved = localStorage.getItem('kapelni_zpevnik_v1');
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch (e) {
      console.error('Chyba čtení dat:', e);
    }
  }
  return structuredClone(DEFAULT_DATA);
}

function saveState() {
  localStorage.setItem('kapelni_zpevnik_v1', JSON.stringify(state));
}

// --- Transpozice akordů (česká notace H / B) ---
const SCALE_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'B', 'H'];
const NOTE_MAP = {
  'C': 0, 'B#': 0,
  'C#': 1, 'Db': 1,
  'D': 2,
  'D#': 3, 'Eb': 3,
  'E': 4, 'Fb': 4,
  'F': 5, 'E#': 5,
  'F#': 6, 'Gb': 6,
  'G': 7,
  'G#': 8, 'Ab': 8,
  'A': 9,
  'B': 10, 'Bb': 10, 'A#': 10,
  'H': 11, 'Cb': 11
};

function transposeSingleNote(note, steps) {
  if (!(note in NOTE_MAP)) return note;
  const idx = (NOTE_MAP[note] + steps + 120) % 12;
  return SCALE_SHARP[idx];
}

function transposeChord(chordStr, steps) {
  if (steps === 0) return chordStr;
  // Podpora lomítkových akordů např. C/G nebo Dmi7/F#
  return chordStr.split('/').map(part => {
    const match = part.match(/^([A-H][#b]?)(.*)$/);
    if (!match) return part;
    const [, root, suffix] = match;
    return transposeSingleNote(root, steps) + suffix;
  }).join('/');
}

// --- Převod textu s akordy nad řádkem na ChordPro ---
function convertPlainToChordPro(raw) {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  const chordLineRegex = /^(\s*([A-H][#b]?(m|mi|min|maj|dim|aug|sus|add)?[0-9]*(\/[A-H][#b]?)?)\s*)+$/;

  for (let i = 0; i < lines.length; i++) {
    const cur = lines[i];
    const nxt = lines[i + 1];
    if (cur.trim() && chordLineRegex.test(cur) && nxt !== undefined && !chordLineRegex.test(nxt)) {
      const chords = [];
      const rx = /\S+/g;
      let m;
      while ((m = rx.exec(cur)) !== null) {
        chords.push({ pos: m.index, chord: m[0] });
      }
      let merged = nxt.length < cur.length ? nxt.padEnd(cur.length, ' ') : nxt;
      for (let j = chords.length - 1; j >= 0; j--) {
        merged = merged.slice(0, chords[j].pos) + `[${chords[j].chord}]` + merged.slice(chords[j].pos);
      }
      out.push(merged.trimEnd());
      i++;
    } else if (cur.trim() && chordLineRegex.test(cur)) {
      out.push(cur.replace(/(\S+)/g, '[$1]').trimEnd());
    } else {
      out.push(cur);
    }
  }
  return out.join('\n');
}

// --- Vykreslení písně na pódium ---
function renderActiveSong() {
  const song = state.songs.find(s => s.id === activeSongId);
  const titleEl = document.getElementById('current-title');
  const artistEl = document.getElementById('current-artist');
  const noteBar = document.getElementById('song-note-bar');
  const sheet = document.getElementById('song-sheet');
  const editBtn = document.getElementById('btn-edit-song');

  document.getElementById('transpose-value').textContent = transposeSteps > 0 ? `+${transposeSteps}` : transposeSteps;
  sheet.style.fontSize = `${fontSize}px`;

  if (!song) {
    titleEl.textContent = 'Vyberte píseň';
    artistEl.textContent = '';
    noteBar.style.display = 'none';
    editBtn.style.display = 'none';
    sheet.innerHTML = '<p class="placeholder-text">Vyberte píseň ze seznamu vlevo nebo přidejte novou.</p>';
    return;
  }

  titleEl.textContent = song.title;
  artistEl.textContent = song.artist || '';
  editBtn.style.display = 'inline-block';

  if (song.note && song.note.trim()) {
    noteBar.textContent = `📌 ${song.note}`;
    noteBar.style.display = 'block';
  } else {
    noteBar.style.display = 'none';
  }

  const lines = song.content.split('\n');
  sheet.innerHTML = '';

  lines.forEach(line => {
    const trimmed = line.trim();
    if (!trimmed) {
      const empty = document.createElement('div');
      empty.className = 'song-line empty-line';
      sheet.appendChild(empty);
      return;
    }

    // Nadpisy sekcí např. {Refrén} nebo [Sloka 1] bez textu
    if (/^\{.*\}$/.test(trimmed)) {
      const sec = document.createElement('div');
      sec.className = 'section-header';
      sec.textContent = trimmed.slice(1, -1);
      sheet.appendChild(sec);
      return;
    }

    const lineDiv = document.createElement('div');
    lineDiv.className = 'song-line';

    // Rozdělení podle [Akord]
    const parts = line.split(/(\[[^\]]+\])/g);
    let pendingChord = '';

    parts.forEach(part => {
      if (!part) return;
      if (part.startsWith('[') && part.endsWith(']')) {
        if (pendingChord) {
          // Dva akordy těsně za sebou
          lineDiv.appendChild(createSegment(pendingChord, ' '));
        }
        pendingChord = transposeChord(part.slice(1, -1), transposeSteps);
      } else {
        lineDiv.appendChild(createSegment(pendingChord, part));
        pendingChord = '';
      }
    });

    if (pendingChord) {
      lineDiv.appendChild(createSegment(pendingChord, ' '));
    }

    sheet.appendChild(lineDiv);
  });
}

function createSegment(chord, lyric) {
  const seg = document.createElement('span');
  seg.className = 'segment';

  const chordSpan = document.createElement('span');
  chordSpan.className = 'chord';
  chordSpan.textContent = chord || ' ';

  const lyricSpan = document.createElement('span');
  lyricSpan.className = 'lyric';
  lyricSpan.textContent = lyric;

  seg.appendChild(chordSpan);
  seg.appendChild(lyricSpan);
  return seg;
}

// --- Vykreslení seznamu písní a playlistů ---
function renderSidebar() {
  const playlistSelect = document.getElementById('playlist-select');
  const modalPlaylistSelect = document.getElementById('song-playlist-input');
  const currentFilter = playlistSelect.value;
  const searchQuery = document.getElementById('search-input').value.toLowerCase();

  // Aktualizace dropdownů playlistů
  playlistSelect.innerHTML = '<option value="ALL">Všechny písně (' + state.songs.length + ')</option>';
  modalPlaylistSelect.innerHTML = '<option value="">-- Bez playlistu --</option>';

  state.playlists.forEach(pl => {
    const opt1 = document.createElement('option');
    opt1.value = pl;
    opt1.textContent = pl;
    playlistSelect.appendChild(opt1);

    const opt2 = document.createElement('option');
    opt2.value = pl;
    opt2.textContent = pl;
    modalPlaylistSelect.appendChild(opt2);
  });

  if (state.playlists.includes(currentFilter)) {
    playlistSelect.value = currentFilter;
  }

  document.getElementById('btn-delete-playlist').style.display =
    playlistSelect.value !== 'ALL' ? 'inline-block' : 'none';

  // Filtrování písní
  const listEl = document.getElementById('song-list');
  listEl.innerHTML = '';

  const filtered = state.songs.filter(s => {
    const matchesPl = playlistSelect.value === 'ALL' || s.playlist === playlistSelect.value;
    const matchesSearch =
      s.title.toLowerCase().includes(searchQuery) ||
      (s.artist && s.artist.toLowerCase().includes(searchQuery));
    return matchesPl && matchesSearch;
  });

  filtered.forEach(song => {
    const li = document.createElement('li');
    if (song.id === activeSongId) li.classList.add('active');
    li.innerHTML = `
      <div class="item-title">${escapeHtml(song.title)}</div>
      <div class="item-artist">${escapeHtml(song.artist || '')}${song.playlist ? ' • ' + escapeHtml(song.playlist) : ''}</div>
    `;
    li.onclick = () => {
      activeSongId = song.id;
      transposeSteps = 0;
      stopAutoScroll();
      document.getElementById('song-viewport').scrollTop = 0;
      renderSidebar();
      renderActiveSong();
      if (window.innerWidth <= 768) {
        document.getElementById('sidebar').classList.add('collapsed');
      }
    };
    listEl.appendChild(li);
  });
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, m => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}

// --- Auto-scroll ---
function toggleAutoScroll() {
  if (scrollInterval) {
    stopAutoScroll();
  } else {
    const btn = document.getElementById('btn-scroll-toggle');
    btn.textContent = '⏸ Stop scroll';
    btn.classList.add('active');
    const viewport = document.getElementById('song-viewport');
    scrollInterval = setInterval(() => {
      const speed = Number(document.getElementById('scroll-speed').value);
      viewport.scrollTop += speed * 0.5;
    }, 50);
  }
}

function stopAutoScroll() {
  if (scrollInterval) {
    clearInterval(scrollInterval);
    scrollInterval = null;
  }
  const btn = document.getElementById('btn-scroll-toggle');
  btn.textContent = '▶ Auto-scroll';
  btn.classList.remove('active');
}

// --- Wake Lock (Zámek zhasnutí displeje) ---
async function toggleWakeLock() {
  const btn = document.getElementById('btn-wakelock');
  if (!('wakeLock' in navigator)) {
    alert('Váš prohlížeč nepodporuje Wake Lock API (vyžaduje HTTPS nebo localhost).');
    return;
  }
  if (wakeLock) {
    await wakeLock.release();
    wakeLock = null;
    btn.textContent = '☀ Displej: OFF';
    btn.classList.remove('active');
  } else {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      btn.textContent = '☀ Displej: ON';
      btn.classList.add('active');
    } catch (err) {
      alert('Nelze aktivovat zámek obrazovky: ' + err.message);
    }
  }
}

// --- Modální okno: Přidání / Úprava / Stažení z URL ---
function openSongModal(songToEdit = null) {
  const modal = document.getElementById('song-modal');
  document.getElementById('fetch-status').textContent = '';
  document.getElementById('fetch-url-input').value = '';
  document.getElementById('web-search-input').value = '';
  document.getElementById('web-results').innerHTML = '';
  document.getElementById('song-source-input').value = songToEdit ? (songToEdit.sourceUrl || '') : '';

  if (songToEdit) {
    document.getElementById('modal-title').textContent = 'Upravit píseň';
    document.getElementById('song-id').value = songToEdit.id;
    document.getElementById('song-title-input').value = songToEdit.title;
    document.getElementById('song-artist-input').value = songToEdit.artist || '';
    document.getElementById('song-note-input').value = songToEdit.note || '';
    document.getElementById('song-playlist-input').value = songToEdit.playlist || '';
    document.getElementById('song-content-input').value = songToEdit.content;
    document.getElementById('btn-delete-song').style.display = 'inline-block';
  } else {
    document.getElementById('modal-title').textContent = 'Přidat novou píseň';
    document.getElementById('song-id').value = '';
    document.getElementById('song-title-input').value = '';
    document.getElementById('song-artist-input').value = '';
    document.getElementById('song-note-input').value = '';
    document.getElementById('song-playlist-input').value =
      document.getElementById('playlist-select').value !== 'ALL'
        ? document.getElementById('playlist-select').value
        : '';
    document.getElementById('song-content-input').value = '';
    document.getElementById('btn-delete-song').style.display = 'none';
  }
  modal.style.display = 'flex';
}

// --- Události (Event Listeners) ---
document.getElementById('btn-toggle-sidebar').onclick = () => {
  document.getElementById('sidebar').classList.toggle('collapsed');
};

document.getElementById('btn-trans-up').onclick = () => { transposeSteps++; renderActiveSong(); };
document.getElementById('btn-trans-down').onclick = () => { transposeSteps--; renderActiveSong(); };
document.getElementById('btn-font-up').onclick = () => { fontSize = Math.min(36, fontSize + 2); renderActiveSong(); };
document.getElementById('btn-font-down').onclick = () => { fontSize = Math.max(12, fontSize - 2); renderActiveSong(); };
document.getElementById('btn-scroll-toggle').onclick = toggleAutoScroll;
document.getElementById('btn-wakelock').onclick = toggleWakeLock;

document.getElementById('btn-theme').onclick = () => {
  document.body.classList.toggle('light-mode');
};

document.getElementById('search-input').oninput = renderSidebar;
document.getElementById('playlist-select').onchange = renderSidebar;

document.getElementById('btn-new-playlist').onclick = () => {
  const name = prompt('Název nového playlistu / setlistu:');
  if (name && name.trim() && !state.playlists.includes(name.trim())) {
    state.playlists.push(name.trim());
    saveState();
    renderSidebar();
    document.getElementById('playlist-select').value = name.trim();
    renderSidebar();
  }
};

document.getElementById('btn-delete-playlist').onclick = () => {
  const current = document.getElementById('playlist-select').value;
  if (current === 'ALL') return;
  if (confirm(`Opravdu smazat playlist "${current}"? (Písně zůstanou v knihovně)`)) {
    state.playlists = state.playlists.filter(p => p !== current);
    state.songs.forEach(s => { if (s.playlist === current) s.playlist = ''; });
    saveState();
    document.getElementById('playlist-select').value = 'ALL';
    renderSidebar();
  }
};

document.getElementById('btn-new-song').onclick = () => openSongModal(null);
document.getElementById('btn-edit-song').onclick = () => {
  const song = state.songs.find(s => s.id === activeSongId);
  if (song) openSongModal(song);
};
document.getElementById('btn-close-modal').onclick = () => {
  document.getElementById('song-modal').style.display = 'none';
};

document.getElementById('btn-convert-format').onclick = () => {
  const ta = document.getElementById('song-content-input');
  ta.value = convertPlainToChordPro(ta.value);
};

// Stažení písně přes Node.js backend
async function fetchSong(url) {
  const status = document.getElementById('fetch-status');
  status.textContent = 'Stahuji a zpracovávám...';
  try {
    const res = await fetch(`/api/fetch-song?url=${encodeURIComponent(url)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Chyba serveru');
    document.getElementById('song-title-input').value = data.title || '';
    document.getElementById('song-artist-input').value = data.artist || '';
    document.getElementById('song-content-input').value = data.content || '';
    document.getElementById('song-source-input').value = data.sourceUrl || '';
    status.textContent = '✅ Staženo. Zkontroluj text a akordy a klikni na Uložit.';
    document.getElementById('song-content-input').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (err) {
    status.textContent = `❌ ${err.message} (Běží server přes npm start?)`;
  }
}

async function runWebSearch() {
  const q = document.getElementById('web-search-input').value.trim();
  const list = document.getElementById('web-results');
  const status = document.getElementById('fetch-status');
  if (q.length < 2) return;
  list.innerHTML = '';
  status.textContent = 'Hledám na internetu...';
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Chyba serveru');
    data.results.forEach(r => {
      const li = document.createElement('li');
      const t = document.createElement('div'); t.className = 'wr-title'; t.textContent = r.title;
      const src = document.createElement('small'); src.textContent = r.source;
      li.append(t, src);
      li.onclick = () => fetchSong(r.url);
      list.appendChild(li);
    });
    status.textContent = data.results.length
      ? `Nalezeno ${data.results.length}. Klepni na výsledek pro stažení.`
      : 'Nic nenalezeno.' + (data.errors.length ? ' (' + data.errors.join('; ') + ')' : '');
  } catch (err) {
    status.textContent = `❌ ${err.message}`;
  }
}

document.getElementById('btn-web-search').onclick = runWebSearch;
document.getElementById('web-search-input').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); runWebSearch(); } };
document.getElementById('btn-fetch-url').onclick = () => {
  const url = document.getElementById('fetch-url-input').value.trim();
  if (url) fetchSong(url);
};
document.getElementById('btn-web-open').onclick = () => {
  const q = document.getElementById('search-input').value.trim();
  openSongModal(null);
  document.getElementById('web-search-input').value = q;
  if (q.length >= 2) runWebSearch();
};

document.getElementById('song-form').onsubmit = (e) => {
  e.preventDefault();
  const id = document.getElementById('song-id').value;
  const songObj = {
    id: id || 'song-' + Date.now(),
    title: document.getElementById('song-title-input').value.trim(),
    artist: document.getElementById('song-artist-input').value.trim(),
    note: document.getElementById('song-note-input').value.trim(),
    playlist: document.getElementById('song-playlist-input').value,
    sourceUrl: document.getElementById('song-source-input').value,
    content: document.getElementById('song-content-input').value
  };

  if (id) {
    const idx = state.songs.findIndex(s => s.id === id);
    if (idx !== -1) state.songs[idx] = songObj;
  } else {
    state.songs.unshift(songObj);
  }

  activeSongId = songObj.id;
  saveState();
  document.getElementById('song-modal').style.display = 'none';
  renderSidebar();
  renderActiveSong();
};

document.getElementById('btn-delete-song').onclick = () => {
  const id = document.getElementById('song-id').value;
  if (id && confirm('Opravdu smazat tuto píseň?')) {
    state.songs = state.songs.filter(s => s.id !== id);
    activeSongId = state.songs[0]?.id || null;
    saveState();
    document.getElementById('song-modal').style.display = 'none';
    renderSidebar();
    renderActiveSong();
  }
};

// Export a Import JSON zálohy
document.getElementById('btn-export').onclick = () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `zpevnik-zaloha-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
};

document.getElementById('import-file').onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const imported = JSON.parse(reader.result);
      if (Array.isArray(imported.songs)) {
        state = imported;
        activeSongId = state.songs[0]?.id || null;
        saveState();
        renderSidebar();
        renderActiveSong();
        alert('Záloha byla úspěšně nahrána.');
      }
    } catch (err) {
      alert('Neplatný JSON soubor.');
    }
  };
  reader.readAsText(file);
};

// Inicializace
renderSidebar();
renderActiveSong();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
