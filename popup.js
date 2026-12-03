import { getSettings, getState, getFavs, getPapers, pick, h } from './shared.js';

const app = document.getElementById('app');
let payload = null;

function card(p, favs) {
  const faved = favs.includes(p.id);
  return h('div', { class: 'card' },
    h('p', { class: 'kick' }, 'Abstractme'),
    h('h2', { class: 't' }, p.title),
    h('p', { class: 'm' }, [p.authors, p.journal, p.year].filter(Boolean).join(' · ')),
    h('div', { class: 'a', tabindex: '0' }, p.abstract),
    p.doi ? h('p', { class: 'sub' }, 'DOI: ', h('a', { href: 'https://doi.org/' + p.doi, target: '_blank', rel: 'noopener noreferrer' }, p.doi)) : null,
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'heart' + (faved ? ' on' : ''), 'aria-label': faved ? 'Remove from favorites' : 'Favorite',
        onclick: async () => { await chrome.runtime.sendMessage({ type: 'fav', id: p.id }); render(); } }, faved ? '♥' : '♡'),
      h('button', { type: 'button', class: 'primary', onclick: async () => { payload = await chrome.runtime.sendMessage({ type: 'next' }); render(); } }, 'Another')));
}

async function render() {
  const s = await getSettings();
  const st = await getState();
  const favs = await getFavs();
  if (!payload) {
    const papers = await getPapers();
    const cur = papers.find((x) => x.id === st.current);
    payload = cur ? { empty: false, paper: cur } : (() => { const { paper } = pick(papers, s.keywords, st.seen); return { empty: !paper, paper }; })();
  }
  app.replaceChildren(
    payload.empty || !payload.paper
      ? h('div', { class: 'card' }, 'No paper matches your keywords. Change them in settings, or import a papers file.')
      : card(payload.paper, favs),
    h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => chrome.runtime.openOptionsPage() }, 'Settings')));
}
render();
