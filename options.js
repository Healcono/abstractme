import { getSettings, saveSettings, getFavs, saveFavs, getPapers, importPapers, h } from './shared.js';

const app = document.getElementById('app');
const toast = document.getElementById('toast');
let settings, favs, papers, status = '', saveTimer, toastTimer;

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await saveSettings(settings);
    toast.textContent = 'Saved'; toast.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 1400);
  }, 400);
}
const clampInt = (v, a, b, f) => { const n = parseInt(v, 10); return Number.isNaN(n) ? f : Math.min(b, Math.max(a, n)); };
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

async function onFile(e) {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const { papers: ps, skipped } = importPapers(await f.text(), f.name);
    if (!ps.length) { status = 'No usable papers found. Each paper needs a title and an abstract of at least 100 characters.'; return render(); }
    await chrome.storage.local.set({ papers: ps });
    await chrome.storage.local.remove('state');
    status = `Imported ${ps.length} papers (${skipped} skipped: missing abstract, too short, or duplicate).`;
  } catch (err) {
    status = err.message === 'missing_columns' ? 'The CSV needs at least “title” and “abstract” columns.' : 'Could not read this file. Use the JSON made by the build script, or a CSV.';
  }
  papers = await getPapers();
  render();
}

function render() {
  const byId = new Map(papers.map((p) => [p.id, p]));
  const shown = favs.map((id) => byId.get(id)).filter(Boolean);
  const kw = h('textarea', { id: 'kw', 'aria-label': 'Keywords', placeholder: 'e.g. diabetes, epidemiology, nanoparticles',
    onchange: (e) => { settings.keywords = e.target.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean); save(); } }, settings.keywords.join(', '));
  app.replaceChildren(
    h('h1', {}, 'Abstractme'),
    h('section', { class: 'section' }, h('h2', {}, 'Your keywords'),
      h('p', { class: 'sub' }, 'Only papers whose title or abstract contains one of these words are shown. Leave empty to see everything.'), kw,
      h('p', { class: 'sub' }, `${papers.length} papers available.`)),
    h('section', { class: 'section' }, h('h2', {}, 'Daily time'),
      h('div', { class: 'field' }, h('label', { for: 'on' }, 'Show one abstract a day'),
        h('input', { id: 'on', type: 'checkbox', checked: settings.enabled, onchange: (e) => { settings.enabled = e.target.checked; save(); } })),
      h('div', { class: 'field' }, h('label', { for: 'time' }, 'At'),
        h('input', { id: 'time', type: 'time', value: settings.time, onchange: (e) => { if (e.target.value) { settings.time = e.target.value; save(); } } })),
      h('div', { class: 'field' }, h('label', {}, 'Days'), h('div', { class: 'days' }, DAYS.map((n, d) => h('label', {},
        h('input', { type: 'checkbox', checked: settings.days.includes(d), onchange: (e) => {
          const set = new Set(settings.days); if (e.target.checked) set.add(d); else set.delete(d); settings.days = [...set].sort(); save(); } }), n)))),
      h('div', { class: 'field' }, h('label', { for: 'sec' }, 'Show for (seconds)'),
        h('input', { id: 'sec', type: 'number', min: 20, max: 600, value: settings.seconds, style: 'width:90px',
          onchange: (e) => { settings.seconds = clampInt(e.target.value, 20, 600, 120); e.target.value = settings.seconds; save(); } })),
      h('button', { type: 'button', onclick: () => chrome.runtime.sendMessage({ type: 'test' }) }, 'Show one now')),
    h('section', { class: 'section' }, h('h2', {}, 'Papers file'),
      h('p', { class: 'sub' }, 'Import the JSON made by the build script, or a CSV export with title and abstract columns (DOI, authors, journal and year columns are used if present). The file stays on this device.'),
      h('input', { type: 'file', accept: '.json,.csv,.txt', 'aria-label': 'Papers file', onchange: onFile }),
      status ? h('p', { class: 'status' }, status) : null),
    h('section', { class: 'section' }, h('h2', {}, 'Favorites'),
      shown.length ? shown.map((p) => h('div', { class: 'favrow' }, h('b', {}, p.title),
        h('div', { class: 'sub' }, [p.authors, p.journal, p.year].filter(Boolean).join(' · ')),
        p.doi ? h('div', { class: 'sub' }, 'DOI: ', h('a', { href: 'https://doi.org/' + p.doi, target: '_blank', rel: 'noopener noreferrer' }, p.doi)) : null,
        h('button', { type: 'button', onclick: async () => { favs = favs.filter((x) => x !== p.id); await saveFavs(favs); render(); } }, 'Remove')))
        : h('p', { class: 'sub' }, 'Nothing yet. Tap ♡ on an abstract.')),
    h('p', { class: 'privacy' }, 'Abstractme is an unofficial tool and is not affiliated with any university or publisher. Abstracts belong to their authors and publishers and are shown only to help you decide what to read; use the DOI to reach the full paper. Everything stays on your device and nothing is sent anywhere. Abstractme is not medical advice.'));
}
(async () => { settings = await getSettings(); favs = await getFavs(); papers = await getPapers(); render(); })();
