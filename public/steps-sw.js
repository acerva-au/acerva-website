// Stepping stones service worker: makes /steps installable and shows questions pushed from GitHub.
// An issue comment starting "/ask" (a question) or "/tell" (news) is pushed here by the wedding repo's Ask workflow.
// Answering posts an issue comment with the signed-in person's GitHub token, kept in IndexedDB
// because a service worker can't read localStorage.
const REPO = 'acerva-au/a-well-registered-life';
const VERSION = 14; // bump with steps.html

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(Promise.all([self.clients.claim(), put('swv', VERSION)])));
// A fetch handler is what lets Chrome offer "Install app". Pages go to the network as normal.
self.addEventListener('fetch', () => {});

function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('steps', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function put(key, v) {
  const d = await db();
  return new Promise(res => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, key); t.oncomplete = res; t.onerror = res; });
}
async function get(key) {
  const d = await db();
  return new Promise(res => { const q = d.transaction('kv').objectStore('kv').get(key); q.onsuccess = () => res(q.result); q.onerror = () => res(null); });
}

self.addEventListener('push', e => {
  // A push must always show something: if the payload can't be read, say so rather than stay silent.
  let a = { q: 'New in Stepping stones', o: [] };
  try { a = e.data.json(); } catch (_) {}
  // Android shows at most two buttons; tapping the notification itself opens every option.
  // Recorded so the app can tell "never reached this phone" from "arrived but wasn't shown".
  const seen = put('lastPush', Date.now());
  e.waitUntil(seen.then(() => self.registration.showNotification(a.q, {
    body: a.t ? `#${a.i} ${a.t}` : '',
    tag: 'ask-' + a.c,
    icon: '/steps-icon-192.png',
    badge: '/steps-icon-192.png',
    data: a,
    actions: (a.o || []).slice(0, 2).map((o, k) => ({ action: 'o' + k, title: o })),
  })).then(() => put('lastShown', Date.now()), err => put('lastShown', 'failed: ' + err.message)));
});


self.addEventListener('notificationclick', e => {
  const a = e.notification.data || {};
  e.notification.close();
  const k = /^o(\d)$/.exec(e.action || '');
  if (k) {
    e.waitUntil((async () => {
      const token = await get('token');
      if (token && await answer(token, a, a.o[+k[1]])) return;
      await openApp(a); // no token or GitHub said no: answer in the app instead
    })());
  } else e.waitUntil(openApp(a.o?.length ? a : null));
});

// The browser replaced this phone's subscription: subscribe again and save it, as the page does on open.
self.addEventListener('pushsubscriptionchange', e => e.waitUntil((async () => {
  const token = await get('token');
  const key = e.oldSubscription?.options?.applicationServerKey;
  if (!token || !key) return;
  const sub = e.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const h = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' };
  const me = (await (await fetch('https://api.github.com/user', { headers: h })).json()).login.toLowerCase();
  const url = `https://api.github.com/repos/${REPO}/contents/.steps/push/${me}.json`;
  const old = await fetch(url, { headers: h }).then(r => r.ok ? r.json() : null);
  await fetch(url, { method: 'PUT', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({
    message: `Stepping stones: questions on ${me}'s phone`,
    content: btoa(JSON.stringify([sub.toJSON()], null, 1)), ...(old?.sha ? { sha: old.sha } : {}) }) });
})()));

async function answer(token, a, choice) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/issues/${a.i}/comments`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: `**Answer:** ${choice}\n\n<sub>To “${a.q}” · ask ${a.c}</sub>` }),
  });
  return r.ok;
}

async function openApp(a) {
  const url = a ? `/steps?ask=${a.i}-${a.c}` : '/steps';
  const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => new URL(c.url).pathname === '/steps');
  if (open) { await open.focus(); return open.navigate(url); }
  return self.clients.openWindow(url);
}
