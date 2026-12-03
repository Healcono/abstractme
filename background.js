import { ID, getSettings, getState, saveState, getFavs, saveFavs, getPapers, pick, dayKey } from './shared.js';

const ICON = 'icons/icon-128.png';
const mins = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

function nextWhen(time, now = new Date()) {
  const d = new Date(now);
  d.setHours(Math.floor(mins(time) / 60), mins(time) % 60, 0, 0);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

async function schedule() {
  const s = await getSettings();
  await chrome.alarms.clear('daily:' + ID);
  if (s.enabled) await chrome.alarms.create('daily:' + ID, { when: nextWhen(s.time) });
}

async function ensure() {
  const s = await getSettings();
  if (!s.enabled) return;
  if (!(await chrome.alarms.get('daily:' + ID))) await chrome.alarms.create('daily:' + ID, { when: nextWhen(s.time) });
  // Browser was closed at the usual time: show once today, shortly after start.
  const st = await getState();
  const now = new Date();
  if (st.lastShown !== dayKey(now) && s.days.includes(now.getDay()) && now.getHours() * 60 + now.getMinutes() >= mins(s.time)) {
    await chrome.alarms.create('catch:' + ID, { delayInMinutes: 1 });
  }
}

async function tryShow(retry) {
  const s = await getSettings();
  if (!s.enabled) return;
  const st = await getState();
  const now = new Date();
  if (st.lastShown === dayKey(now) || !s.days.includes(now.getDay())) return;
  let busy = (await chrome.idle.queryState(120)) !== 'active';
  try {
    const w = await chrome.windows.getLastFocused();
    if (w && w.state === 'fullscreen') busy = true;
  } catch (e) { /* ignore */ }
  if (busy) {
    if (retry < 8) await chrome.alarms.create('retry:' + ID + ':' + (retry + 1), { delayInMinutes: 30 });
    return;
  }
  const payload = await nextPayload(s, true);
  if (payload.empty) return;
  await display(payload);
}

async function nextPayload(s, markShown) {
  const st = await getState();
  const { paper, reset } = pick(await getPapers(), s.keywords, st.seen);
  if (!paper) return { empty: true };
  st.seen = reset ? [paper.id] : [...st.seen, paper.id];
  st.current = paper.id;
  if (markShown) st.lastShown = dayKey();
  await saveState(st);
  const favs = await getFavs();
  return { empty: false, seconds: s.seconds, paper: { ...paper, faved: favs.includes(paper.id) } };
}

async function display(payload) {
  try {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs[0];
    if (tab && tab.id != null && /^https?:/i.test(tab.url || '')) {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      await chrome.tabs.sendMessage(tab.id, { type: 'show', payload });
      return;
    }
  } catch (e) { /* fall through */ }
  const p = payload.paper;
  chrome.notifications.create('n:' + ID + ':' + Date.now(), {
    type: 'basic', iconUrl: ICON, title: p.title.slice(0, 120),
    message: p.abstract.slice(0, 220) + '…', buttons: [{ title: 'Another' }]
  });
}

async function toggleFav(id) {
  const favs = await getFavs();
  const i = favs.indexOf(id);
  if (i >= 0) favs.splice(i, 1); else favs.push(id);
  await saveFavs(favs);
  return i < 0;
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  const [kind, id, n] = alarm.name.split(':');
  if (id !== ID) return;
  if (kind === 'daily') { await tryShow(0); await schedule(); }
  else if (kind === 'catch') await tryShow(8);
  else if (kind === 'retry') await tryShow(Number(n) || 0);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === 'next') sendResponse(await nextPayload(await getSettings(), false));
    else if (msg.type === 'fav') sendResponse({ faved: await toggleFav(msg.id) });
    else if (msg.type === 'test') {
      const p = await nextPayload(await getSettings(), false);
      if (!p.empty) await display(p);
      sendResponse({ empty: p.empty });
    } else sendResponse({ ok: true });
  })();
  return true;
});

chrome.notifications.onButtonClicked.addListener(async (nid) => {
  chrome.notifications.clear(nid);
  const p = await nextPayload(await getSettings(), false);
  if (!p.empty) await display(p);
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) schedule();
});
chrome.runtime.onInstalled.addListener(async (d) => {
  await schedule();
  if (d.reason === 'install') chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(() => { ensure(); });
ensure();
