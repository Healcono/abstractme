// Storage, import parsing and paper picking, shared by background, popup and options.
export const ID = 'abstractme';

export function defaultSettings() {
  return { enabled: true, time: '08:30', days: [0, 1, 2, 3, 4, 5, 6], seconds: 120, keywords: [] };
}
export async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return { ...defaultSettings(), ...(settings || {}) };
}
export async function saveSettings(settings) { await chrome.storage.local.set({ settings }); }
export async function getState() {
  const { state } = await chrome.storage.local.get('state');
  return { seen: [], lastShown: '', current: null, ...(state || {}) };
}
export async function saveState(state) { await chrome.storage.local.set({ state }); }
export async function getFavs() {
  const { favs } = await chrome.storage.local.get('favs');
  return Array.isArray(favs) ? favs : [];
}
export async function saveFavs(favs) { await chrome.storage.local.set({ favs }); }

// Papers: imported set if the user imported one, otherwise the bundled file.
export async function getPapers() {
  const { papers } = await chrome.storage.local.get('papers');
  if (Array.isArray(papers) && papers.length) return papers;
  try {
    const r = await fetch(chrome.runtime.getURL('data/papers.json'));
    return importPapers(JSON.stringify(await r.json()), 'papers.json').papers;
  } catch (e) {
    return [];
  }
}

export function dayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

export function matches(paper, keywords) {
  if (!keywords.length) return true;
  const hay = norm(paper.title + ' ' + paper.abstract);
  return keywords.some((k) => hay.includes(norm(k).trim()));
}

export function pick(papers, keywords, seen, rnd = Math.random) {
  const pool = papers.filter((p) => matches(p, keywords));
  if (!pool.length) return { paper: null, reset: false };
  const unseen = pool.filter((p) => !seen.includes(p.id));
  const list = unseen.length ? unseen : pool;
  return { paper: list[Math.floor(rnd() * list.length)], reset: !unseen.length };
}

export function normalizeDoi(v) {
  if (!v) return '';
  const s = String(v).trim().replace(/^(https?:\/\/)?(dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').trim();
  return /^10\.\d{4,9}\/\S+$/.test(s) ? s : '';
}

function hash(str) {
  let x = 5381;
  for (let i = 0; i < str.length; i++) x = ((x << 5) + x + str.charCodeAt(i)) | 0;
  return (x >>> 0).toString(36);
}

export function cleanText(s) {
  return String(s || '').replace(/<[^>]*>/g, ' ').replace(/^\s*abstract[:.\s-]*/i, '').replace(/\s+/g, ' ').trim();
}

export function toPaper(o) {
  const title = cleanText(o.title);
  const abstract = cleanText(o.abstract);
  if (!title || abstract.length < 100) return null;
  const doi = normalizeDoi(o.doi);
  return {
    id: doi ? doi.toLowerCase() : 'p' + hash(title),
    title, abstract, doi,
    authors: Array.isArray(o.authors) ? o.authors.join(', ') : String(o.authors || '').trim(),
    journal: String(o.journal || '').trim(),
    year: String(o.year || '').trim().slice(0, 4)
  };
}

// RFC 4180-ish CSV parser (quotes, doubled quotes, newlines inside quotes).
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

const HEAD = {
  title: ['title', 'article title', 'display_name', 'عنوان'],
  abstract: ['abstract', 'چکیده'],
  doi: ['doi'],
  authors: ['authors', 'author', 'author(s)', 'author full names', 'نویسندگان', 'نویسنده'],
  journal: ['journal', 'source', 'source title', 'publication name', 'مجله'],
  year: ['year', 'publication year', 'pubyear', 'سال']
};

// Accepts the JSON made by tools/build_papers.py or a CSV export. Returns { papers, skipped }.
export function importPapers(text, filename = '') {
  let raw = [];
  const t = String(text).trim();
  if (filename.toLowerCase().endsWith('.json') || t.startsWith('[') || t.startsWith('{')) {
    const j = JSON.parse(t);
    raw = Array.isArray(j) ? j : j.papers || [];
  } else {
    const rows = parseCsv(t);
    const head = (rows.shift() || []).map((x) => x.trim().toLowerCase());
    const col = {};
    for (const [k, names] of Object.entries(HEAD)) col[k] = head.findIndex((h) => names.includes(h));
    if (col.title < 0 || col.abstract < 0) throw new Error('missing_columns');
    raw = rows.map((r) => Object.fromEntries(Object.keys(HEAD).map((k) => [k, col[k] >= 0 ? r[col[k]] : ''])));
  }
  const seen = new Set();
  const papers = [];
  let skipped = 0;
  for (const o of raw) {
    const p = toPaper(o);
    if (!p || seen.has(p.id)) { skipped++; continue; }
    seen.add(p.id);
    papers.push(p);
  }
  return { papers, skipped };
}

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}
