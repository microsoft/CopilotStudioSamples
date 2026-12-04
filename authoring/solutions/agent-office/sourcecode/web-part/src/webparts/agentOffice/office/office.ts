/* eslint-disable */
// @ts-nocheck
// Agent Office engine: the pixel-art scene, the demo simulator and the reader of the AgentStatus list.
// UI texts are written in English here; pl.ts holds the Polish versions.
import { OFFICE_CSS, FONTS_HREF } from './officeCss';
import { PL } from './pl';

export interface IStatusItem {
  id: number; agentId: string; state: string; task: string; trigger: string; runId: string; actionUrl: string; created: number;
}
export interface IOfficeHost {
  loadConfig(): Promise<any | null>;
  saveConfig(cfg: any): Promise<void>;
  fetchStatusItems(listName: string, top: number): Promise<IStatusItem[]>;
}

let dict: Record<string, string> = {}, locale = 'en-GB';
const tr = (s: string, ...args) => (dict[s] || s).replace(/\{(\d)\}/g, (_, i) => String(args[i]));
// Translates every string inside a plain data object. Technical values have no entry in the dictionary and stay as they are.
const localize = o => typeof o === 'string' ? tr(o) : Array.isArray(o) ? o.map(localize)
  : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, localize(v)])) : o;

const W = 384, H = 240, LX = 290, SPEED = 42;

const STATES_SRC = {
  working:          { label: 'Working',                short: 'Working',      cls: 'work',     ic: '>' },
  waiting_approval: { label: 'Waiting for your approval', short: 'Approval',     cls: 'approval', ic: '!' },
  waiting_chat:     { label: 'Wants to talk to you',    short: 'Wants to talk', cls: 'chat',     ic: '?' },
  error:            { label: 'Error',                   short: 'Error',         cls: 'error',    ic: '×' },
  idle:             { label: 'Free',                  short: 'Free',        cls: 'idle',     ic: 'z' }
};
const ORDER = ['working', 'waiting_approval', 'waiting_chat', 'error', 'idle'];
const ATTN = ['waiting_approval', 'waiting_chat', 'error'];
let STATES = STATES_SRC, SCRIPTS: any, STYLES = [];
const KIND_OF = { working: 'step', waiting_approval: 'wait', waiting_chat: 'chat', error: 'error', idle: 'done' };

const SCRIPTS_SRC = {
  mail: { name: 'E-mail → SharePoint', trigger: 'E-mail from anna@contoso.com · “Invoice 09/2026”',
    steps: ['Reading the message “Invoice 09/2026”', 'Found 2 attachments', 'Creating the folder /Customers/Contoso/2026-09 in SharePoint', 'Uploading invoice_0926.pdf', 'Uploading summary.xlsx', 'Marking the e-mail as processed'] },
  contract: { name: 'Contracts (approval)', trigger: 'New file in the Contracts library · NDA_Contoso.docx',
    steps: ['Opening NDA_Contoso.docx', 'Comparing it with the contract template', 'Found 2 deviations from the template', 'Preparing a summary of the changes'],
    wait: { state: 'waiting_approval', task: 'Waiting for approval: send the NDA to Contoso with 2 changes?' },
    after: ['Sending the NDA for signature', 'Archiving in /Contracts/2026'] },
  hr: { name: 'HR (conversation)', trigger: 'Teams message from Alex',
    steps: ['Reading Alex’s leave request', 'Checking the leave balance (14 days)', 'Checking the team calendar'],
    wait: { state: 'waiting_chat', task: 'Wants to talk: Alex asks for 5 days off in the trade fair week. Agree?' },
    after: ['Replying to Alex in Teams', 'Adding the leave to the team calendar'] },
  report: { name: 'Report (error)', trigger: 'Schedule · every day at 8:00',
    steps: ['Getting data from the Sales Q3 list', 'Calculating totals for 4 regions', 'Saving the report in the Reports library'],
    error: 'Error 403: no permission to the Reports library',
    after: ['Trying to save the report again', 'Saved Report_Q3.pdf', 'Sending the link to the sales team'] },
  calendar: { name: 'Calendar', trigger: 'E-mail: meeting request from Fabrikam',
    steps: ['Reading the meeting request', 'Looking for free slots in 3 calendars', 'Suggesting Tuesday, 10:00', 'Sending a Teams meeting invitation'] },
  invoice: { name: 'Invoices (approval)', trigger: 'E-mail to the invoice mailbox · 3 attachments',
    steps: ['Reading 3 PDF invoices', 'Extracting amounts and tax numbers', 'The invoice for 12,400 is above the limit'],
    wait: { state: 'waiting_approval', task: 'Waiting for approval: payment of 12,400 to Northwind' },
    after: ['Saving invoices in /Finance/2026-09', 'Handing over to accounting'] }
};

const SKINS = ['#f5d0b0', '#e3b08a', '#b97a55', '#7d4f35'];
const HAIRS = ['#2b2233', '#6b3f23', '#c9873a', '#e8d27a', '#b54a3a', '#9aa0b8'];
const SHIRTS = ['#4f86d9', '#5fb37a', '#d9644f', '#9b6bd1', '#e0b040', '#3fb5b0', '#e07aa8'];
const STYLES_SRC = [['short', 'Short'], ['long', 'Long'], ['bun', 'Bun'], ['spiky', 'Spiky'], ['bald', 'Bald']];
const SEEDS = [2, 5, 3, 4, 0, 1, 1, 0];

const DEFAULT_AGENTS = [
  { name: 'Mia', agentName: 'Mail Agent',    role: 'Files e-mails and attachments in SharePoint', desk: 0, demo: 'mail',     look: { skin: 0, hair: 1, hairStyle: 'long',  shirt: 0 } },
  { name: 'Tom', agentName: 'Contracts Agent',     role: 'Reviews contracts and NDAs',                        desk: 1, demo: 'contract', look: { skin: 1, hair: 0, hairStyle: 'short', shirt: 3 } },
  { name: 'Ada',   agentName: 'HR Assistant',     role: 'Leave requests and team questions',          desk: 2, demo: 'hr',       look: { skin: 0, hair: 3, hairStyle: 'bun',   shirt: 6 } },
  { name: 'Jack',  agentName: 'Reports Agent',   role: 'Daily sales reports',                 desk: 4, demo: 'report',   look: { skin: 2, hair: 0, hairStyle: 'spiky', shirt: 2 } },
  { name: 'Eve',   agentName: 'Calendar Agent', role: 'Books meetings with customers',                desk: 5, demo: 'calendar', look: { skin: 3, hair: 0, hairStyle: 'long',  shirt: 5 } },
  { name: 'Leon',  agentName: 'Invoice Agent',   role: 'Invoices from e-mail → SharePoint, approval above the limit', desk: 6, demo: 'invoice', agentId: 'invoice-agent', look: { skin: 1, hair: 5, hairStyle: 'bald', shirt: 1 } }
];

const DESKS = Array.from({ length: 8 }, (_, i) => {
  const col = i % 4, row = (i / 4) | 0, cx = 36 + col * 64, deskY = row ? 176 : 96;
  return { i, row, cx, deskY, seat: { x: cx + 8, y: deskY - 14 }, lane: row ? 134 : 52 };
});
const LOUNGE = [
  { x: 310, y: 190, pose: 'sofa' }, { x: 328, y: 190, pose: 'sofa' }, { x: 346, y: 190, pose: 'sofa' },
  { x: 330, y: 134, pose: 'stand' }, { x: 314, y: 134, pose: 'stand' }, { x: 298, y: 160, pose: 'stand' },
  { x: 360, y: 190, pose: 'sofa' }, { x: 316, y: 160, pose: 'stand' }
];
const RACK = [{ x: 312, y: 72, pose: 'stand' }, { x: 342, y: 72, pose: 'stand' }, { x: 327, y: 88, pose: 'stand' }, { x: 300, y: 92, pose: 'stand' },
  { x: 356, y: 92, pose: 'stand' }, { x: 314, y: 104, pose: 'stand' }, { x: 340, y: 104, pose: 'stand' }, { x: 327, y: 116, pose: 'stand' }];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rnd = (a, b) => a + Math.random() * (b - a);
const safeUrl = u => /^https:\/\//i.test(u || '') ? u : '';
const str = (v, d, max) => typeof v === 'string' ? v.slice(0, max) : d;
const pick = (v, arr) => Number.isInteger(v) && v >= 0 && v < arr.length ? v : 0;
const newUid = () => 'a' + Math.random().toString(36).slice(2, 9);

function normalize(c) {
  c = c || {};
  const used = new Set();
  const agents = (Array.isArray(c.agents) ? c.agents : []).slice(0, 8).map((a, i) => {
    a = a || {};
    const o = {
      uid: typeof a.uid === 'string' && a.uid ? a.uid.slice(0, 20) : newUid(),
      name: str(a.name, tr('Character {0}', i + 1), 24), agentName: str(a.agentName, '', 80), role: str(a.role, '', 140),
      agentId: str(a.agentId, '', 80).trim(), envId: str(a.envId, '', 120), chatUrl: str(a.chatUrl, '', 800),
      demo: SCRIPTS[a.demo] ? a.demo : 'mail', live: a.live === true,
      look: { skin: pick(a.look?.skin, SKINS), hair: pick(a.look?.hair, HAIRS), shirt: pick(a.look?.shirt, SHIRTS),
        hairStyle: STYLES.some(s => s[0] === a.look?.hairStyle) ? a.look.hairStyle : 'short' }
    };
    let d = Number.isInteger(a.desk) ? a.desk : -1;
    if (d < 0 || d > 7 || used.has(d)) d = [0, 1, 2, 3, 4, 5, 6, 7].find(k => !used.has(k));
    used.add(d); o.desk = d;
    return o;
  });
  const uids = new Set();
  agents.forEach(a => { while (uids.has(a.uid)) a.uid = newUid(); uids.add(a.uid); });
  return {
    officeName: str(c.officeName, tr('My agent office'), 60),
    demoAll: c.demoAll === true,
    listName: str(c.listName, 'AgentStatus', 80) || 'AgentStatus',
    refreshSec: Math.min(300, Math.max(5, parseInt(c.refreshSec, 10) || 10)),
    staleMin: Math.min(240, Math.max(2, parseInt(c.staleMin, 10) || 15)),
    agents
  };
}
function defaultConfig() {
  return normalize({ officeName: tr('My agent office'), listName: 'AgentStatus', refreshSec: 10,
    agents: localize(DEFAULT_AGENTS).map((a, i) => ({ ...a, uid: 'a' + (i + 1) })) });
}

const markup = () => `
<div class="wrap">
  <header class="hud">
    <div class="brand">
      <div class="logo" aria-hidden="true"></div>
      <div><h1 data-r="officeName"></h1><p class="sub" data-r="modeLine"></p></div>
    </div>
    <div class="hud-right">
      <div class="stats" data-r="stats"></div>
      <button class="btn" type="button" data-r="openCfg">${tr('Office settings')}</button>
    </div>
  </header>
  <div class="attn px" data-r="attn" aria-live="polite"></div>
  <div class="banner" data-r="errBanner" hidden></div>
  <div class="main">
    <div class="left">
      <div class="stage">
        <canvas data-r="office" width="384" height="240" aria-label="${tr('View of the office with agents at their desks')}"></canvas>
        <div class="overlay" data-r="overlay"></div>
      </div>
      <p class="stage-note">${tr('Click a character to see what it is doing. Click a free desk to hire another agent. A green square next to a name marks an agent connected live.')}</p>
      <section class="feed px"><h2>${tr('Office log')}</h2><ol data-r="feed"></ol></section>
    </div>
    <aside class="panel px" data-r="panel" aria-live="polite"></aside>
  </div>
</div>
<div class="drawer" data-r="drawer" hidden>
  <div class="scrim" data-close></div>
  <div class="sheet" role="dialog" aria-modal="true" aria-label="${tr('Office settings')}">
    <div class="sheet-head"><h2>${tr('Office settings')}</h2><span class="saved" data-r="savedMsg" aria-live="polite"></span><button class="btn ghost sm" type="button" data-close>${tr('Close')}</button></div>
    <div class="sheet-body" data-r="drawerBody"></div>
  </div>
</div>`;

export function mountOffice(root: HTMLElement, host: IOfficeHost, culture = 'en-US'): () => void {
  const polish = /^pl/i.test(culture);
  dict = polish ? PL : {};
  locale = polish ? 'pl-PL' : 'en-GB';
  STATES = localize(STATES_SRC); SCRIPTS = localize(SCRIPTS_SRC); STYLES = localize(STYLES_SRC);

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.querySelector('link[data-bo-fonts]')) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONTS_HREF; l.setAttribute('data-bo-fonts', '1'); document.head.appendChild(l);
  }
  root.innerHTML = `<style>${OFFICE_CSS}</style><div class="bo">${markup()}</div>`;
  const bo = root.querySelector('.bo');
  const R = n => bo.querySelector(`[data-r="${n}"]`);
  const timers = [];
  let raf = 0, disposed = false;

  let cfg = defaultConfig();
  const byUid = uid => cfg.agents.find(a => a.uid === uid);
  const nameOf = a => (a.name || '').trim() || tr('No name');
  const isLive = a => !cfg.demoAll && a.live && !!a.agentId;

  /* ---------- status: simulator + list ---------- */
  const status = new Map(), sim = new Map();
  let feed = [];
  const seenItems = new Set();
  let dirty = true, lastPollOk = null, pollErr = '';

  function st(uid) {
    if (!status.has(uid)) status.set(uid, { state: 'idle', task: tr('Waiting for the next task'), trigger: '', since: Date.now(), runId: '', actionUrl: '', steps: [] });
    return status.get(uid);
  }
  function simOf(a) { if (!sim.has(a.uid)) sim.set(a.uid, { phase: 'idle', idx: 0, nextAt: Date.now() + rnd(3000, 7000) }); return sim.get(a.uid); }
  function pushStep(a, text, kind, t) {
    const s = st(a.uid);
    s.steps.push({ t, text, kind });
    if (s.steps.length > 14) s.steps.shift();
    feed.unshift({ t, uid: a.uid, text, kind });
    if (feed.length > 40) feed.pop();
    dirty = true;
  }
  function setState(a, state, task, kind, t) {
    const s = st(a.uid);
    if (s.state !== state) s.since = t;
    s.state = state; s.task = task;
    pushStep(a, task, kind, t);
  }
  function finish(a, m, t) {
    const s = st(a.uid);
    s.state = 'idle'; s.task = tr('Waiting for the next task'); s.since = t;
    pushStep(a, tr('Task finished'), 'done', t);
    m.phase = 'idle'; m.nextAt = t + rnd(9000, 20000);
  }
  function advance(a, t) {
    const m = simOf(a), sc = SCRIPTS[a.demo] || SCRIPTS.mail, s = st(a.uid);
    if (m.phase === 'idle') {
      s.steps = []; s.trigger = sc.trigger; s.runId = 'demo-' + Math.random().toString(16).slice(2, 8);
      m.phase = 'steps'; m.idx = 0;
      setState(a, 'working', sc.steps[0], 'step', t); m.nextAt = t + rnd(3500, 6500);
    } else if (m.phase === 'steps') {
      m.idx++;
      if (m.idx < sc.steps.length) { setState(a, 'working', sc.steps[m.idx], 'step', t); m.nextAt = t + rnd(3500, 6500); }
      else if (sc.wait) { m.phase = 'wait'; setState(a, sc.wait.state, sc.wait.task, sc.wait.state === 'waiting_chat' ? 'chat' : 'wait', t); m.nextAt = Infinity; }
      else if (sc.error) { m.phase = 'error'; setState(a, 'error', sc.error, 'error', t); m.nextAt = t + rnd(18000, 26000); }
      else finish(a, m, t);
    } else if (m.phase === 'error') {
      m.phase = 'after'; m.idx = -1; advance(a, t);
    } else if (m.phase === 'after') {
      m.idx++;
      const after = sc.after || [];
      if (m.idx < after.length) { setState(a, 'working', after[m.idx], 'step', t); m.nextAt = t + rnd(3500, 6000); }
      else finish(a, m, t);
    }
  }
  function resolve(a, decision) {
    const m = simOf(a); if (m.phase !== 'wait') return;
    const t = Date.now();
    pushStep(a, { approve: tr('You approved, carrying on'), reject: tr('You rejected, cancelling the task'), reply: tr('You replied, carrying on') }[decision], 'user', t);
    if (decision === 'reject') { finish(a, m, t); return; }
    m.phase = 'after'; m.idx = -1; advance(a, t);
  }
  function fastForward(a, n) {
    const m = simOf(a), now = Date.now(), t0 = now - n * 5200;
    for (let k = 0; k < n; k++) { if (m.phase === 'wait' || m.phase === 'error') break; advance(a, t0 + k * 5200); }
    if (m.nextAt !== Infinity && m.nextAt < now) m.nextAt = now + rnd(1500, 5000);
    if (n === 0) m.nextAt = now + rnd(6000, 14000);
  }
  function resetAgent(a, seed) {
    sim.delete(a.uid); status.delete(a.uid);
    feed = feed.filter(f => f.uid !== a.uid);
    if (isLive(a)) { st(a.uid).task = tr('Connecting to the status list…'); poll(); }
    else { simOf(a); fastForward(a, seed); }
    dirty = true;
  }
  function seedAll() {
    status.clear(); sim.clear(); feed = []; seenItems.clear();
    cfg.agents.forEach((a, i) => { if (isLive(a)) st(a.uid).task = tr('Connecting to the status list…'); else fastForward(a, SEEDS[i % SEEDS.length]); });
    feed.sort((x, y) => y.t - x.t);
    poll();
  }
  timers.push(setInterval(() => {
    const now = Date.now();
    cfg.agents.forEach(a => { if (isLive(a)) return; const m = simOf(a); if (now >= m.nextAt) advance(a, now); });
  }, 250));

  // The newest row of an agent is its state; rows with the same RunId make up the timeline.
  function applyItems(items) {
    const live = cfg.agents.filter(isLive);
    const byAgent = new Map();
    items.forEach(it => { const k = (it.agentId || '').toLowerCase(); if (!byAgent.has(k)) byAgent.set(k, []); byAgent.get(k).push(it); });
    const firstPoll = seenItems.size === 0;
    live.forEach(a => {
      const list = byAgent.get(a.agentId.toLowerCase()) || [];
      if (!list.length) {
        status.set(a.uid, { state: 'idle', task: tr('No entries on the list yet. Waiting for the first task.'), trigger: '', since: Date.now(), runId: '', actionUrl: '', steps: [] });
        return;
      }
      const cur = list[0];
      let state = STATES[cur.state] ? cur.state : 'working';
      // An agent that has been "working" for long without a new step is most likely stuck (no credits, a failed flow).
      const quietMin = Math.floor((Date.now() - cur.created) / 60000);
      const stale = state === 'working' && quietMin >= cfg.staleMin;
      if (stale) state = 'error';
      let since = cur.created;
      for (const it of list) { if ((STATES[it.state] ? it.state : 'working') !== state) break; since = it.created; }
      const steps = list.filter(it => it.runId && it.runId === cur.runId).slice(0, 14).reverse()
        .map(it => ({ t: it.created, text: it.task, kind: KIND_OF[it.state] || 'step' }));
      const task = stale ? tr('No progress for {0} min. Last step: “{1}”. Check the agent and flow run history.', quietMin, cur.task) : (cur.task || STATES[state].label);
      status.set(a.uid, { state, task, trigger: cur.trigger, since, runId: cur.runId, actionUrl: cur.actionUrl, steps: steps.length ? steps : [{ t: cur.created, text: cur.task, kind: KIND_OF[state] }] });
      list.slice(0, firstPoll ? 15 : 50).forEach(it => {
        if (seenItems.has(it.id)) return;
        feed.push({ t: it.created, uid: a.uid, text: it.task, kind: KIND_OF[it.state] || 'step' });
      });
    });
    items.forEach(it => seenItems.add(it.id));
    feed.sort((x, y) => y.t - x.t);
    if (feed.length > 40) feed.length = 40;
    dirty = true;
  }
  let polling = false;
  async function poll() {
    if (polling || disposed || !cfg.agents.some(isLive)) return;
    polling = true;
    try {
      const items = await host.fetchStatusItems(cfg.listName, 300);
      applyItems(items); lastPollOk = Date.now(); pollErr = '';
    } catch (e) {
      pollErr = tr('Cannot read the list “{0}”: {1}. Check the list name in the settings.', cfg.listName, e && e.message ? e.message : e);
    }
    polling = false; dirty = true;
  }
  let pollTimer = 0;
  function schedulePoll() { clearInterval(pollTimer); pollTimer = setInterval(poll, cfg.refreshSec * 1000); }

  /* ---------- movement ---------- */
  const rtm = new Map();
  const desiredKind = state => state === 'idle' ? 'lounge' : state === 'error' ? 'rack' : 'desk';
  function allocate(a, kind) {
    if (kind === 'desk') { const d = DESKS[a.desk]; return { kind, i: d.i, x: d.seat.x, y: d.seat.y, lane: d.lane, pose: 'sit' }; }
    const list = kind === 'lounge' ? LOUNGE : RACK;
    const taken = new Set();
    rtm.forEach((r, uid) => { if (uid !== a.uid && r.place && r.place.kind === kind) taken.add(r.place.i); });
    let i = list.findIndex((_, k) => !taken.has(k)); if (i < 0) i = 0;
    const p = list[i];
    return { kind, i, x: p.x, y: p.y, lane: p.y, pose: p.pose };
  }
  function route(from, to) {
    const pts = [{ x: from.x, y: from.lane }, { x: LX, y: from.lane }, { x: LX, y: to.lane }, { x: to.x, y: to.lane }, { x: to.x, y: to.y }];
    return pts.filter((p, k) => k === 0 ? (p.x !== from.x || p.y !== from.y) : (p.x !== pts[k - 1].x || p.y !== pts[k - 1].y));
  }
  function rt(a) {
    let r = rtm.get(a.uid);
    if (!r) { r = { x: 0, y: 0, path: [], place: null }; rtm.set(a.uid, r); r.place = allocate(a, desiredKind(st(a.uid).state)); r.x = r.place.x; r.y = r.place.y; }
    return r;
  }
  function tickMove(dt) {
    cfg.agents.forEach(a => {
      const r = rt(a), want = desiredKind(st(a.uid).state);
      if (!r.path.length && (r.place.kind !== want || (want === 'desk' && r.place.i !== a.desk))) {
        const np = allocate(a, want);
        if (reduced) { r.x = np.x; r.y = np.y; r.path = []; }
        else r.path = route({ x: r.x, y: r.y, lane: r.place.lane }, np);
        r.place = np;
      }
      let step = SPEED * dt;
      while (r.path.length && step > 0) {
        const p = r.path[0], dx = p.x - r.x, dy = p.y - r.y, d = Math.hypot(dx, dy);
        if (d <= step) { r.x = p.x; r.y = p.y; r.path.shift(); step -= d; }
        else { r.x += dx / d * step; r.y += dy / d * step; step = 0; }
      }
    });
  }
  const poseOf = a => { const r = rt(a); return r.path.length ? 'walk' : r.place.pose; };

  /* ---------- drawing ---------- */
  const canvas = R('office'), ctx = canvas.getContext('2d');
  let g = ctx;
  const P = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16), k = 1 + f;
    const c = v => Math.max(0, Math.min(255, Math.round(v * k)));
    return '#' + ((1 << 24) | (c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).slice(1);
  }
  function seedOf(uid) { let h = 0; for (const ch of uid) h = (h * 31 + ch.charCodeAt(0)) % 997; return h / 97; }
  const lookOf = a => ({ skin: SKINS[a.look.skin], hair: HAIRS[a.look.hair], shirt: SHIRTS[a.look.shirt], style: a.look.hairStyle });

  function drawChar(x, y, a, pose, t, state) {
    x = Math.round(x); y = Math.round(y);
    const L = lookOf(a), sd = shade(L.shirt, -0.28), eye = '#1d1b2a', pants = '#2e2b48', shoe = '#1b1929';
    const ph = pose === 'walk' ? Math.floor(t * 7) % 2 : 0;
    if (pose === 'walk') y -= ph;
    if (pose === 'walk' || pose === 'stand') {
      const ll = pose === 'walk' ? 5 - ph : 5, lr = pose === 'walk' ? 4 + ph : 5;
      P(x - 4, y + 16, 3, ll, pants); P(x - 4, y + 16 + ll, 3, 1, shoe);
      P(x + 1, y + 16, 3, lr, pants); P(x + 1, y + 16 + lr, 3, 1, shoe);
    }
    P(x - 5, y + 8, 10, 8, L.shirt); P(x - 5, y + 14, 10, 2, sd); P(x - 1, y + 8, 2, 1, shade(L.shirt, 0.3));
    const wave = (pose === 'sit' || pose === 'bust') && (state === 'waiting_approval' || state === 'waiting_chat');
    P(x - 6, y + 9, 1, 6, sd);
    if (wave) { const wx = x + 6 + (reduced ? 0 : Math.floor(t * 3) % 2); P(x + 5, y + 9, 1, 2, sd); P(wx, y - 1, 1, 10, sd); P(wx, y - 3, 1, 2, L.skin); }
    else P(x + 5, y + 9, 1, 6, sd);
    if (pose === 'walk' || pose === 'stand') { P(x - 6, y + 15, 1, 1, L.skin); if (!wave) P(x + 5, y + 15, 1, 1, L.skin); }
    if (pose === 'stand' && state === 'idle') { P(x + 5, y + 12, 3, 3, '#e8e2d0'); P(x + 8, y + 13, 1, 1, '#e8e2d0'); }
    P(x - 4, y, 8, 8, L.skin);
    const hc = L.hair;
    switch (L.style) {
      case 'long': P(x - 4, y - 1, 8, 3, hc); P(x - 5, y, 1, 10, hc); P(x + 4, y, 1, 10, hc); P(x - 4, y + 2, 1, 2, hc); P(x + 3, y + 2, 1, 2, hc); break;
      case 'bun': P(x - 4, y - 1, 8, 3, hc); P(x - 4, y + 2, 1, 2, hc); P(x + 3, y + 2, 1, 2, hc); P(x - 2, y - 4, 4, 3, hc); break;
      case 'spiky': P(x - 4, y - 1, 8, 2, hc); P(x - 4, y - 3, 2, 2, hc); P(x - 1, y - 3, 2, 2, hc); P(x + 2, y - 3, 2, 2, hc); P(x - 4, y + 1, 1, 2, hc); P(x + 3, y + 1, 1, 2, hc); break;
      case 'bald': P(x - 4, y + 2, 1, 3, hc); P(x + 3, y + 2, 1, 3, hc); P(x - 1, y + 1, 2, 1, shade(L.skin, 0.12)); break;
      default: P(x - 4, y - 1, 8, 3, hc); P(x - 4, y + 2, 1, 2, hc); P(x + 3, y + 2, 1, 2, hc);
    }
    const blink = !reduced && ((t + seedOf(a.uid)) % 4.3) < 0.13;
    if (pose === 'sofa' || blink) { P(x - 3, y + 5, 2, 1, eye); P(x + 1, y + 5, 2, 1, eye); }
    else { P(x - 2, y + 4, 1, 2, eye); P(x + 1, y + 4, 1, 2, eye); }
    if (state === 'waiting_chat' && Math.floor(t * 4) % 2) P(x - 1, y + 6, 2, 1, '#9c4f45');
    if (state === 'error') { P(x - 1, y + 6, 2, 1, '#7a4038'); if (Math.floor(t * 2) % 2) P(x + 5, y + 1, 1, 2, '#9ad8ff'); }
  }
  function plant(x, y) {
    P(x + 2, y + 12, 8, 8, '#9b5b3a'); P(x + 1, y + 11, 10, 2, '#b06a44');
    P(x + 4, y + 2, 4, 10, '#3b7a42'); P(x, y + 4, 5, 5, '#4f9a55'); P(x + 7, y + 3, 5, 6, '#4f9a55'); P(x + 3, y, 5, 4, '#5fb065');
  }
  function drawRoom(t, now) {
    P(0, 0, W, 48, '#4f5f86'); P(0, 0, W, 3, '#3d4a6b'); P(0, 42, W, 2, '#44537a'); P(0, 44, W, 4, '#2c3550');
    for (let y = 48, row = 0; y < H; y += 8, row++) {
      P(0, y, W, 8, row % 2 ? '#b98a55' : '#b0824f');
      P(0, y + 7, W, 1, '#98693f');
      for (let sx = (row * 29) % 48; sx < W; sx += 48) P(sx, y, 1, 7, '#8f6538');
    }
    const hr = now.getHours(), day = hr >= 7 && hr < 19;
    [[16, 8], [196, 8]].forEach(([wx, wy], k) => {
      P(wx, wy, 44, 30, '#2c3550'); P(wx + 2, wy + 2, 40, 26, day ? '#9fd0ff' : '#1e2856');
      if (day) { P(wx + 8 + k * 14, wy + 8, 10, 3, '#eaf5ff'); P(wx + 10 + k * 14, wy + 6, 6, 2, '#eaf5ff'); }
      else { P(wx + 7, wy + 7, 1, 1, '#fff6c8'); P(wx + 30, wy + 12, 1, 1, '#fff6c8'); P(wx + 18, wy + 20, 1, 1, '#fff6c8'); P(wx + 33, wy + 5, 3, 3, '#f3eab8'); }
      P(wx + 21, wy + 2, 2, 26, '#2c3550'); P(wx + 2, wy + 14, 40, 2, '#2c3550'); P(wx - 1, wy + 30, 46, 3, '#3a4668');
    });
    P(94, 6, 88, 34, '#aab0bf'); P(96, 8, 84, 30, '#eef0f5');
    P(102, 12, 30, 2, '#4f86d9'); P(102, 17, 22, 1, '#8a8fa8'); P(102, 20, 26, 1, '#8a8fa8');
    [8, 12, 6, 15, 11].forEach((h, k) => P(142 + k * 6, 34 - h, 4, h, k === 3 ? '#63d68e' : '#9b6bd1'));
    P(140, 34, 34, 1, '#4a4f60'); P(100, 38, 18, 2, '#c0564b');
    P(258, 10, 15, 15, '#2c3550'); P(259, 11, 13, 13, '#eef0f5');
    const hand = (f, len, c) => { const ang = f * Math.PI * 2 - Math.PI / 2; for (let k = 0; k <= len; k++) P(Math.round(265 + Math.cos(ang) * k), Math.round(17 + Math.sin(ang) * k), 1, 1, c); };
    hand(((hr % 12) + now.getMinutes() / 60) / 12, 3, '#2b2233'); hand(now.getMinutes() / 60, 5, '#c0564b');
    const anyErr = cfg.agents.some(a => st(a.uid).state === 'error');
    [300, 330].forEach((rx, k) => {
      P(rx, 16, 26, 54, '#1f2231'); P(rx + 1, 17, 24, 52, '#2b2f42');
      for (let s = 0; s < 6; s++) {
        P(rx + 3, 20 + s * 8, 20, 6, '#353a52'); P(rx + 5, 22 + s * 8, 8, 1, '#23263a');
        const on = Math.floor(t * 3 + s * 1.7 + k * 2.3) % 3 !== 0;
        const red = anyErr && (s + k) % 3 === 0 && Math.floor(t * 4) % 2;
        P(rx + 17, 22 + s * 8, 2, 2, red ? '#ff5a5a' : on ? '#63d68e' : '#2e5a40');
        P(rx + 20, 22 + s * 8, 1, 2, on ? '#66b8ff' : '#27405c');
      }
    });
    P(284, 176, 92, 58, '#5d4775'); P(288, 180, 84, 50, '#6c5588'); P(291, 183, 78, 44, '#5d4775');
    P(344, 146, 30, 16, '#7a5433'); P(344, 146, 30, 3, '#9a6d44'); P(344, 161, 30, 1, '#5a3c23');
    P(350, 132, 12, 15, '#3a3f52'); P(351, 133, 10, 4, '#4a5068'); P(352, 138, 3, 2, Math.floor(t * 2) % 2 ? '#ff6b6b' : '#7a2e2e'); P(354, 142, 4, 3, '#1b1929');
    P(365, 141, 4, 5, '#e8e2d0');
    plant(262, 50); plant(4, 214); plant(362, 52);
    P(298, 198, 64, 10, '#933f37'); P(298, 198, 64, 2, '#a84a41');
  }
  function drawSofaFront() {
    P(298, 206, 64, 8, '#c0564b'); P(298, 206, 64, 1, '#d46a5e'); P(298, 214, 64, 5, '#933f37');
    P(293, 200, 6, 19, '#a84a41'); P(361, 200, 6, 19, '#a84a41'); P(300, 219, 3, 3, '#4a3120'); P(357, 219, 3, 3, '#4a3120');
  }
  function drawChair(d) { const x = d.seat.x - 7; P(x, d.deskY - 10, 14, 10, '#3b4263'); P(x, d.deskY - 10, 14, 1, '#4d557a'); }
  function drawDesk(d) {
    const x = d.cx - 22, y = d.deskY;
    P(x, y, 44, 6, '#9a6d44'); P(x, y, 44, 1, '#b3845a'); P(x, y + 6, 44, 10, '#7a5433'); P(x, y + 15, 44, 1, '#5a3c23');
    P(x + 2, y + 16, 3, 3, '#4a3120'); P(x + 39, y + 16, 3, 3, '#4a3120'); P(x + 16, y + 9, 12, 1, '#5a3c23');
    P(d.cx + 2, y + 2, 12, 2, '#3a3f52'); P(d.cx + 3, y + 2, 10, 1, '#4a5068');
    P(x + 38, y + 1, 3, 3, '#e8e2d0'); P(x + 41, y + 2, 1, 1, '#e8e2d0');
  }
  function drawMonitor(d, mode, t) {
    const mx = d.cx - 20, my = d.deskY - 13;
    P(mx + 7, my + 12, 4, 2, '#262a38'); P(mx + 5, my + 13, 8, 1, '#1c1f2a');
    P(mx, my, 18, 12, '#262a38');
    const bg = { working: '#12301f', waiting_approval: '#3a2a0c', waiting_chat: '#0f2640', error: '#3e1212', away: '#101320', off: '#0b0d16' }[mode] || '#0b0d16';
    P(mx + 1, my + 1, 16, 10, bg);
    const f = reduced ? 0 : Math.floor(t * 3);
    if (mode === 'working') { for (let k = 0; k < 3; k++) P(mx + 2, my + 2 + k * 3, 4 + ((k * 7 + f) * 13) % 11, 1, k === 1 ? '#63d68e' : '#9ff0bf'); }
    else if (mode === 'waiting_approval') { if (f % 2 === 0 || reduced) { P(mx + 8, my + 2, 2, 5, '#ffcb52'); P(mx + 8, my + 8, 2, 2, '#ffcb52'); } }
    else if (mode === 'waiting_chat') { for (let k = 0; k < 3; k++) P(mx + 4 + k * 4, my + 5 - (k === f % 3 ? 1 : 0), 2, 2, '#8ccbff'); }
    else if (mode === 'error') { for (let k = 0; k < 6; k++) { P(mx + 6 + k, my + 2 + k, 1, 1, '#ff6b6b'); P(mx + 11 - k, my + 2 + k, 1, 1, '#ff6b6b'); } }
    else if (mode === 'away') { const p = (t * 4) % 24, px = p < 12 ? p : 24 - p; P(mx + 2 + Math.floor(px), my + 5, 2, 2, '#4a5078'); }
  }
  function draw(t) {
    g = ctx; ctx.imageSmoothingEnabled = false;
    drawRoom(t, new Date());
    const seated = new Map(), sofa = [], movers = [];
    cfg.agents.forEach(a => { const p = poseOf(a); if (p === 'sit') seated.set(rt(a).place.i, a); else if (p === 'sofa') sofa.push(a); else movers.push(a); });
    DESKS.forEach(d => {
      const owner = cfg.agents.find(a => a.desk === d.i), occ = seated.get(d.i);
      drawChair(d);
      if (occ) drawChar(rt(occ).x, rt(occ).y, occ, 'sit', t, st(occ.uid).state);
      drawDesk(d);
      let mode = 'off';
      if (owner) { const s = st(owner.uid).state; mode = occ === owner ? s : (s === 'error' ? 'error' : 'away'); }
      drawMonitor(d, mode, t);
      if (occ) {
        const s = st(occ.uid).state, x = Math.round(rt(occ).x), y = d.deskY;
        const f = s === 'working' && !reduced ? Math.floor(t * 8) % 2 : 0;
        P(x - 4, y + 1 - f, 2, 2, lookOf(occ).skin);
        if (!(s === 'waiting_approval' || s === 'waiting_chat')) P(x + 2, y + (f ? 1 : 0), 2, 2, lookOf(occ).skin);
      }
    });
    sofa.forEach(a => drawChar(rt(a).x, rt(a).y, a, 'sofa', t, st(a.uid).state));
    drawSofaFront();
    movers.sort((p, q) => rt(p).y - rt(q).y).forEach(a => drawChar(rt(a).x, rt(a).y, a, poseOf(a), t, st(a.uid).state));
  }
  function drawPortrait(cv, a) {
    const c = cv.getContext('2d'); g = c; c.imageSmoothingEnabled = false;
    P(0, 0, cv.width, cv.height, '#2c2850'); P(0, cv.height - 6, cv.width, 6, '#3b4263');
    drawChar(12, 8, a, 'bust', 1, cfg.agents.includes(a) ? st(a.uid).state : 'idle');
    g = ctx;
  }

  /* ---------- overlay ---------- */
  const overlay = R('overlay');
  const pct = (x, y) => `left:${(x / W * 100).toFixed(3)}%;top:${(y / H * 100).toFixed(3)}%`;
  function buildOverlay() {
    const used = new Set(cfg.agents.map(a => a.desk));
    let html = `<div class="zone" style="${pct(327, 4)}">${tr('Server room')}</div><div class="zone" style="${pct(330, 228)}">${tr('Coffee corner')}</div>`;
    DESKS.forEach(d => { if (!used.has(d.i)) html += `<button type="button" class="free" data-desk="${d.i}" style="${pct(d.cx, d.deskY + 10)}">+<span> ${tr('Free desk')}</span></button>`; });
    cfg.agents.forEach(a => {
      html += `<div class="actor" data-act="${a.uid}"><div class="bubble"><span class="ic"></span><span class="txt"></span></div><span class="tag">${isLive(a) ? '<i class="lv" aria-hidden="true"></i>' : ''}${esc(nameOf(a))}</span><button type="button" class="hit" data-uid="${a.uid}"></button></div>`;
    });
    overlay.innerHTML = html;
    updateBubbles();
  }
  const actorEl = uid => overlay.querySelector(`[data-act="${uid}"]`);
  function updateBubbles() {
    cfg.agents.forEach(a => {
      const el = actorEl(a.uid); if (!el) return;
      const s = st(a.uid), S = STATES[s.state], b = el.querySelector('.bubble');
      b.dataset.s = s.state;
      b.querySelector('.ic').textContent = S.ic;
      b.querySelector('.txt').textContent = s.state === 'working' ? s.task : S.short;
      el.classList.toggle('sel', a.uid === selected);
      el.querySelector('.hit').setAttribute('aria-label', `${nameOf(a)}: ${S.label}. ${s.task}`);
    });
  }
  function placeActors() {
    cfg.agents.forEach(a => {
      const el = actorEl(a.uid); if (!el) return;
      const r = rt(a), p = poseOf(a);
      el.style.left = (r.x / W * 100) + '%'; el.style.top = (r.y / H * 100) + '%';
      el.style.setProperty('--tagY', p === 'sit' ? 25 : p === 'sofa' ? 30 : 24);
    });
  }
  overlay.addEventListener('click', e => {
    const hit = e.target.closest('.hit'); if (hit) { select(hit.dataset.uid); return; }
    const free = e.target.closest('.free'); if (free) addAgent(parseInt(free.dataset.desk, 10));
  });

  /* ---------- UI ---------- */
  let selected = null;
  const fmtTime = t => new Date(t).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  function fmtDur(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    if (s < 60) return s + ' s';
    if (s < 3600) return Math.floor(s / 60) + ' min ' + (s % 60) + ' s';
    if (s < 86400) return Math.floor(s / 3600) + ' h ' + Math.floor((s % 3600) / 60) + ' min';
    return Math.floor(s / 86400) + ' d ' + Math.floor((s % 86400) / 3600) + ' h';
  }
  function select(uid) { selected = uid; dirty = true; if (bo.classList.contains('narrow')) R('panel').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); }

  function renderHud() {
    R('officeName').textContent = cfg.officeName || tr('My agent office');
    const nLive = cfg.agents.filter(isLive).length, nDemo = cfg.agents.length - nLive;
    R('modeLine').innerHTML = cfg.demoAll
      ? tr('Demo mode for the whole office · simulated data')
      : `${nLive ? '<span class="live-dot" aria-hidden="true"></span>' : ''}${tr('Live')}: <b>${nLive}</b> · Demo: ${nDemo} · ${tr('list “{0}”, refreshed every {1} s', esc(cfg.listName), cfg.refreshSec)}${lastPollOk ? ' · ' + tr('last read {0}', fmtTime(lastPollOk)) : ''}`;
    const eb = R('errBanner'); eb.hidden = !pollErr; eb.textContent = pollErr;
    const counts = Object.fromEntries(ORDER.map(k => [k, 0]));
    cfg.agents.forEach(a => counts[st(a.uid).state]++);
    R('stats').innerHTML = ORDER.map(k => `<button type="button" class="pill s-${STATES[k].cls}" data-state="${k}">${STATES[k].short} <b>${counts[k]}</b></button>`).join('');
  }
  R('stats').addEventListener('click', e => {
    const p = e.target.closest('[data-state]'); if (!p) return;
    const a = cfg.agents.find(x => st(x.uid).state === p.dataset.state); if (a) select(a.uid);
  });
  function renderAttn() {
    const list = cfg.agents.filter(a => ATTN.includes(st(a.uid).state))
      .sort((p, q) => ATTN.indexOf(st(p.uid).state) - ATTN.indexOf(st(q.uid).state) || st(p.uid).since - st(q.uid).since);
    const el = R('attn');
    if (!list.length) { el.innerHTML = `<span class="label">${tr('Needs your attention')}</span><span class="attn-empty">${tr('Nobody is waiting for you.')}</span>`; return; }
    el.innerHTML = `<span class="label">${tr('Needs your attention')}</span>` + list.map(a => {
      const s = st(a.uid), S = STATES[s.state];
      return `<button type="button" class="attn-item s-${S.cls}" data-uid="${a.uid}"><span class="ic">${S.ic}</span><span class="t"><strong>${esc(nameOf(a))} · ${esc(S.label)}</strong><span>${esc(s.task)} · ${tr('for')} <span data-since="${s.since}">${fmtDur(Date.now() - s.since)}</span></span></span></button>`;
    }).join('');
  }
  R('attn').addEventListener('click', e => { const b = e.target.closest('[data-uid]'); if (b) select(b.dataset.uid); });
  function renderFeed() {
    const cls = k => k === 'wait' || k === 'user' ? 'approval' : k === 'chat' ? 'chat' : k === 'error' ? 'error' : k === 'done' ? 'idle' : 'work';
    R('feed').innerHTML = feed.slice(0, 30).map(f => {
      const a = byUid(f.uid); if (!a) return '';
      return `<li><time>${fmtTime(f.t)}</time><span class="who s-${cls(f.kind)}">${esc(nameOf(a))}</span><span>${esc(f.text)}</span></li>`;
    }).join('') || `<li><span></span><span></span><span class="hint">${tr('Nothing has happened yet.')}</span></li>`;
  }
  function renderPanel() {
    const panel = R('panel');
    let a = byUid(selected);
    if (!a) { a = cfg.agents.find(x => ATTN.includes(st(x.uid).state)) || cfg.agents.find(isLive) || cfg.agents[0]; selected = a ? a.uid : null; }
    if (!a) {
      panel.innerHTML = `<h2>${tr('The office is empty')}</h2><p class="hint">${tr('Add the first character and assign a Copilot Studio agent to it.')}</p><div class="actions"><button type="button" class="btn" data-act="add">${tr('Add character')}</button></div>`;
      return;
    }
    const s = st(a.uid), S = STATES[s.state], chat = safeUrl(a.chatUrl), live = isLive(a);
    // The approval lives in the agent's environment, so the link always goes there, whatever the flow saved.
    const envId = (a.envId || '').trim();
    let action = safeUrl(s.actionUrl);
    if (envId && /^[\w-]+$/.test(envId)) {
      action = action && /\/environments\/[^/]+\/approvals\//.test(action)
        ? action.replace(/\/environments\/[^/]+\/approvals\//, `/environments/${envId}/approvals/`)
        : action || `https://make.powerautomate.com/environments/${envId}/approvals/received`;
    }
    let actions = '';
    if (s.state === 'waiting_approval') {
      actions = (action ? `<a class="btn" href="${esc(action)}" target="_blank" rel="noopener">${tr('Open approval')}</a>` : '')
        + (live ? '' : `<button type="button" class="btn" data-act="approve">${tr('Approve')}</button><button type="button" class="btn ghost" data-act="reject">${tr('Reject')}</button>`);
    } else if (s.state === 'waiting_chat') {
      actions = (chat ? `<a class="btn" href="${esc(chat)}" target="_blank" rel="noopener">${tr('Open the Teams chat')}</a>` : '')
        + (live ? '' : `<button type="button" class="btn${chat ? ' ghost' : ''}" data-act="reply">${tr('Reply')}</button>`);
    } else if (chat) actions = `<a class="btn ghost" href="${esc(chat)}" target="_blank" rel="noopener">${tr('Talk to the agent')}</a>`;
    const hint = (s.state === 'waiting_approval' || s.state === 'waiting_chat')
      ? (live ? `<p class="hint">${s.state === 'waiting_approval' ? tr('The approval was sent to Teams and Outlook. Once you decide, the agent finishes the job on its own.') : tr('The agent needs your answer. Open the chat to continue.')}</p>`
              : `<p class="hint">${tr('This character runs in demo mode, so your decision only affects the simulation.')}</p>`) : '';
    const steps = s.steps.slice().reverse();
    panel.innerHTML = `
      <div class="p-head">
        <canvas class="portrait" width="24" height="28" data-portrait="${a.uid}"></canvas>
        <div>
          <h2>${esc(nameOf(a))}</h2>
          <div class="role">${esc(a.agentName || tr('Unnamed agent'))}${a.role ? ' · ' + esc(a.role) : ''}</div>
          <div class="pills"><span class="pill s-${S.cls}">${esc(S.label)}</span><span class="pill ${live ? 's-work' : 's-idle'}">${live ? tr('Live') : 'Demo'}</span></div>
        </div>
      </div>
      <section class="now">
        <div class="label">${tr('Now')}</div>
        <p>${esc(s.task)}</p>
        <dl class="kv">
          <dt>${tr('Started by')}</dt><dd>${esc(s.trigger || '—')}</dd>
          <dt>${tr('In this state')}</dt><dd>${tr('for')} <span data-since="${s.since}">${fmtDur(Date.now() - s.since)}</span></dd>
          ${s.runId ? `<dt>${tr('Run')}</dt><dd class="mono">${esc(s.runId.length > 42 ? '…' + s.runId.slice(-40) : s.runId)}</dd>` : ''}
        </dl>
      </section>
      ${actions ? `<div class="actions">${actions}</div>` : ''}
      ${hint}
      <section>
        <div class="label">${tr('Steps in this run')}</div>
        ${steps.length ? `<ol class="timeline">${steps.map((x, k) => `<li class="k-${x.kind}${k === 0 ? ' last' : ''}"><span>${esc(x.text)}</span><time>${fmtTime(x.t)}</time></li>`).join('')}</ol>` : `<p class="hint">${tr('No steps. The agent is waiting for a task.')}</p>`}
      </section>
      <section class="conn">
        <div class="label">${tr('Copilot Studio connection')}</div>
        <dl class="kv">
          <dt>${tr('Source')}</dt><dd>${live ? tr('List “{0}” (live)', esc(cfg.listName)) : cfg.demoAll ? tr('Simulation (whole office in demo)') : a.live && !a.agentId ? `<span class="warn">${tr('No agent ID, running the demo')}</span>` : tr('Simulation (demo)')}</dd>
          <dt>${tr('Agent ID')}</dt><dd>${a.agentId ? `<span class="mono">${esc(a.agentId)}</span>` : `<span class="warn">${tr('Not connected')}</span>`}</dd>
          <dt>${tr('Environment')}</dt><dd>${a.envId ? `<span class="mono">${esc(a.envId)}</span>` : '—'}</dd>
          <dt>${tr('Desk')}</dt><dd>${a.desk + 1}</dd>
        </dl>
        <div class="actions"><button type="button" class="btn ghost sm" data-act="edit">${tr('Edit character')}</button></div>
      </section>`;
    const pc = panel.querySelector('[data-portrait]'); if (pc) drawPortrait(pc, a);
  }
  R('panel').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'add') { addAgent(); return; }
    const a = byUid(selected); if (!a) return;
    if (b.dataset.act === 'edit') openDrawer(a.uid);
    else if (!isLive(a)) resolve(a, b.dataset.act);
  });
  function renderAll() { renderHud(); renderAttn(); renderFeed(); renderPanel(); updateBubbles(); }
  timers.push(setInterval(() => {
    const now = Date.now();
    bo.querySelectorAll('[data-since]').forEach(el => { el.textContent = fmtDur(now - Number(el.dataset.since)); });
  }, 1000));

  /* ---------- saving settings ---------- */
  let saveTimer = 0;
  function save() {
    const j = bo.querySelector('#bo-cfg-json'); if (j) j.value = JSON.stringify(cfg, null, 2);
    clearTimeout(saveTimer);
    const m = R('savedMsg'); m.textContent = tr('Saving…');
    saveTimer = setTimeout(async () => {
      try { await host.saveConfig(cfg); m.textContent = tr('Saved in the site'); }
      catch (e) { m.textContent = tr('Could not save:') + ' ' + (e && e.message ? e.message : e); }
    }, 700);
  }

  /* ---------- settings drawer ---------- */
  const drawer = R('drawer'), body = R('drawerBody');
  let lastFocus = null;
  function openDrawer(focusUid) {
    lastFocus = document.activeElement;
    renderDrawer(); drawer.hidden = false;
    const card = focusUid && body.querySelector(`[data-card="${focusUid}"]`);
    if (card) { card.scrollIntoView({ block: 'start' }); card.classList.add('flash'); setTimeout(() => card.classList.remove('flash'), 1400); card.querySelector('input')?.focus({ preventScroll: true }); }
    else body.querySelector('input')?.focus();
  }
  function closeDrawer() { drawer.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  drawer.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeDrawer(); });
  const onKey = e => { if (e.key === 'Escape' && !drawer.hidden) closeDrawer(); };
  document.addEventListener('keydown', onKey);
  R('openCfg').addEventListener('click', () => openDrawer());

  function swatches(a, key, arr, label) {
    return `<div class="sws" role="group" aria-label="${label}">${arr.map((c, i) => `<button type="button" class="sw" data-look="${key}" data-v="${i}" style="--c:${c}" aria-pressed="${a.look[key] === i}" aria-label="${label} ${i + 1}"></button>`).join('')}</div>`;
  }
  function agentCard(a) {
    const deskOpts = DESKS.map(d => { const o = cfg.agents.find(x => x.desk === d.i && x !== a); return `<option value="${d.i}"${a.desk === d.i ? ' selected' : ''}>${tr('Desk')} ${d.i + 1}${o ? ' ' + tr('(swap with {0})', esc(nameOf(o))) : ''}</option>`; }).join('');
    const demoOpts = Object.entries(SCRIPTS).map(([k, v]) => `<option value="${k}"${a.demo === k ? ' selected' : ''}>${esc(v.name)}</option>`).join('');
    const styleOpts = STYLES.map(([k, v]) => `<option value="${k}"${a.look.hairStyle === k ? ' selected' : ''}>${v}</option>`).join('');
    const f = (k, label, extra = '', cls = '') => `<label class="fld ${cls}"><span>${label}</span><input data-f="${k}" value="${esc(a[k])}" ${extra}></label>`;
    return `<article class="acard${isLive(a) ? ' is-live' : ''}" data-card="${a.uid}">
      <div class="acard-head">
        <canvas class="mini" width="24" height="28" data-portrait="${a.uid}"></canvas>
        <div><strong data-name>${esc(nameOf(a))}</strong><span>${tr('Desk')} ${a.desk + 1} · ${isLive(a) ? tr('live') : 'demo'}</span></div>
        <button type="button" class="btn danger sm" data-act="remove">${tr('Remove')}</button>
      </div>
      <label class="check"><input type="checkbox" data-f="live" ${a.live ? 'checked' : ''}><span><strong>${tr('Live')}</strong>: ${tr('read this agent’s status from the list “{0}”. Needs an agent ID.', esc(cfg.listName))}</span></label>
      <div class="grid2">
        ${f('name', tr('Character name'), 'maxlength="24"')}
        ${f('agentName', tr('Agent name in Copilot Studio'), 'maxlength="80"')}
        ${f('role', tr('What it does'), 'maxlength="140"', 'wide')}
        <label class="fld"><span>${tr('Agent ID')}</span><input class="mono" data-f="agentId" value="${esc(a.agentId)}" placeholder="invoice-agent" spellcheck="false"><small>${tr('The same value the agent writes to the AgentId column')}</small></label>
        <label class="fld"><span>${tr('Environment ID')}</span><input class="mono" data-f="envId" value="${esc(a.envId)}" placeholder="00000000-0000-0000-0000-000000000000" spellcheck="false"></label>
        <label class="fld wide"><span>${tr('Link to a chat with the agent (Teams)')}</span><input data-f="chatUrl" value="${esc(a.chatUrl)}" placeholder="https://teams.microsoft.com/l/chat/…" spellcheck="false"></label>
        <label class="fld"><span>${tr('Desk')}</span><select data-f="desk">${deskOpts}</select></label>
        <label class="fld"><span>${tr('Demo scenario (when not live)')}</span><select data-f="demo">${demoOpts}</select></label>
      </div>
      <div class="looks">
        <span>${tr('Skin')}</span>${swatches(a, 'skin', SKINS, tr('Skin'))}
        <span>${tr('Hair')}</span>${swatches(a, 'hair', HAIRS, tr('Hair colour'))}
        <span>${tr('Hairstyle')}</span><select data-look-sel="hairStyle" style="max-width:200px">${styleOpts}</select>
        <span>${tr('Shirt')}</span>${swatches(a, 'shirt', SHIRTS, tr('Shirt'))}
      </div>
    </article>`;
  }
  function renderDrawer() {
    body.innerHTML = `
      <section class="cfg-sec">
        <h3>${tr('Office')}</h3>
        <label class="fld"><span>${tr('Office name')}</span><input data-g="officeName" value="${esc(cfg.officeName)}" maxlength="60"></label>
      </section>
      <section class="cfg-sec">
        <h3>${tr('Mode')}</h3>
        <label class="check"><input type="checkbox" data-g="demoAll" ${cfg.demoAll ? 'checked' : ''}><span><strong>${tr('Demo mode for the whole office')}</strong>: ${tr('all characters play scripted scenarios and the status list is ignored. Useful for presentations.')}</span></label>
        <div class="grid2">
          <label class="fld"><span>${tr('Status list')}</span><input data-g="listName" value="${esc(cfg.listName)}"></label>
          <label class="fld"><span>${tr('Refresh (seconds)')}</span><input data-g="refreshSec" type="number" min="5" max="300" value="${cfg.refreshSec}"></label>
          <label class="fld wide"><span>${tr('Treat an agent as stuck after (minutes without a new step)')}</span><input data-g="staleMin" type="number" min="2" max="240" value="${cfg.staleMin}"><small>${tr('The character then goes to the server room and reports it is stuck.')}</small></label>
        </div>
      </section>
      <section class="cfg-sec">
        <div class="sec-head"><h3>${tr('Characters and agents')} (${cfg.agents.length}/8)</h3><button type="button" class="btn sm" data-act="add" ${cfg.agents.length >= 8 ? 'disabled' : ''}>${tr('Add character')}</button></div>
        ${cfg.agents.map(agentCard).join('') || `<p class="hint">${tr('No characters.')}</p>`}
      </section>
      <section class="cfg-sec">
        <h3>${tr('Settings backup')}</h3>
        <p class="hint">${tr('Settings are saved automatically in the site (Site Assets › agent-office-config.json). You can copy or paste them below.')}</p>
        <textarea id="bo-cfg-json" readonly aria-label="${tr('Settings as JSON')}">${esc(JSON.stringify(cfg, null, 2))}</textarea>
        <div class="row"><button type="button" class="btn ghost sm" data-act="copy">${tr('Copy settings')}</button><span class="msg" data-m="copy" aria-live="polite"></span></div>
        <label class="fld"><span>${tr('Paste settings to load them')}</span><textarea data-import spellcheck="false" placeholder='{ "officeName": "…", "agents": [ … ] }'></textarea></label>
        <div class="row"><button type="button" class="btn ghost sm" data-act="import">${tr('Load settings')}</button><button type="button" class="btn danger sm" data-act="reset">${tr('Restore the sample office')}</button><span class="msg" data-m="import" aria-live="polite"></span></div>
      </section>`;
    body.querySelectorAll('[data-portrait]').forEach(cv => { const a = byUid(cv.dataset.portrait); if (a) drawPortrait(cv, a); });
  }
  function structural() { save(); buildOverlay(); dirty = true; const top = body.scrollTop; renderDrawer(); body.scrollTop = top; }

  body.addEventListener('input', e => {
    const el = e.target;
    if (el.dataset.g === 'officeName' || el.dataset.g === 'listName') { cfg[el.dataset.g] = el.value.slice(0, 80); save(); dirty = true; return; }
    if (el.dataset.g === 'staleMin') { cfg.staleMin = Math.min(240, Math.max(2, parseInt(el.value, 10) || 15)); save(); poll(); return; }
    if (el.dataset.g === 'refreshSec') { cfg.refreshSec = Math.min(300, Math.max(5, parseInt(el.value, 10) || 10)); save(); schedulePoll(); dirty = true; return; }
    const card = el.closest('.acard'); if (!card) return;
    const a = byUid(card.dataset.card); if (!a) return;
    const k = el.dataset.f;
    if (['name', 'agentName', 'role', 'agentId', 'envId', 'chatUrl'].includes(k)) {
      a[k] = k === 'agentId' ? el.value.trim() : el.value;
      if (k === 'name') { card.querySelector('[data-name]').textContent = nameOf(a); buildOverlay(); }
      save(); dirty = true;
    }
  });
  body.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.g === 'demoAll') { cfg.demoAll = el.checked; cfg.agents.forEach((a, i) => resetAgent(a, SEEDS[i % SEEDS.length])); structural(); return; }
    if (el.dataset.g === 'listName') { seenItems.clear(); cfg.agents.filter(isLive).forEach(a => resetAgent(a, 0)); return; }
    const card = el.closest('.acard'); if (!card) return;
    const a = byUid(card.dataset.card); if (!a) return;
    if (el.dataset.f === 'live') { a.live = el.checked; seenItems.clear(); resetAgent(a, 0); structural(); }
    else if (el.dataset.f === 'agentId') { if (a.live) { seenItems.clear(); resetAgent(a, 0); structural(); } }
    else if (el.dataset.f === 'desk') {
      const d = parseInt(el.value, 10), other = cfg.agents.find(x => x.desk === d && x !== a);
      if (other) other.desk = a.desk;
      a.desk = d; structural();
    } else if (el.dataset.f === 'demo') { a.demo = el.value; if (!isLive(a)) resetAgent(a, 0); save(); }
    else if (el.dataset.lookSel) { a.look.hairStyle = el.value; save(); card.querySelectorAll('[data-portrait]').forEach(cv => drawPortrait(cv, a)); dirty = true; }
  });
  body.addEventListener('click', e => {
    const sw = e.target.closest('.sw');
    if (sw) {
      const card = sw.closest('.acard'), a = byUid(card.dataset.card); if (!a) return;
      a.look[sw.dataset.look] = parseInt(sw.dataset.v, 10); save();
      card.querySelectorAll(`.sw[data-look="${sw.dataset.look}"]`).forEach(b => b.setAttribute('aria-pressed', String(b === sw)));
      card.querySelectorAll('[data-portrait]').forEach(cv => drawPortrait(cv, a)); dirty = true;
      return;
    }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    const confirmTwice = (label) => {
      if (b.dataset.confirm === '1') return true;
      b.dataset.confirm = '1'; const orig = b.textContent; b.textContent = label;
      setTimeout(() => { if (b.isConnected) { b.dataset.confirm = ''; b.textContent = orig; } }, 4000);
      return false;
    };
    if (act === 'add') addAgent();
    else if (act === 'remove') {
      if (!confirmTwice(tr('Click again to remove'))) return;
      const uid = b.closest('.acard').dataset.card;
      cfg.agents = cfg.agents.filter(a => a.uid !== uid);
      rtm.delete(uid); sim.delete(uid); status.delete(uid); feed = feed.filter(f => f.uid !== uid);
      if (selected === uid) selected = null;
      structural();
    } else if (act === 'copy') {
      const ta = bo.querySelector('#bo-cfg-json'), msg = body.querySelector('[data-m="copy"]');
      const fallback = () => { ta.focus(); ta.select(); msg.textContent = tr('Text selected. Copy it with Cmd+C / Ctrl+C.'); };
      try { navigator.clipboard.writeText(ta.value).then(() => { msg.textContent = tr('Copied.'); }, fallback); } catch (err) { fallback(); }
    } else if (act === 'import') {
      const msg = body.querySelector('[data-m="import"]');
      try {
        const c = JSON.parse(body.querySelector('[data-import]').value);
        if (!c || !Array.isArray(c.agents)) throw new Error('shape');
        cfg = normalize(c); rtm.clear(); selected = null; seedAll(); schedulePoll(); structural();
        body.querySelector('[data-m="import"]').textContent = tr('Loaded characters: {0}', cfg.agents.length);
      } catch (err) { msg.textContent = tr('This does not look like office settings. Paste the whole text copied with “Copy settings”.'); }
    } else if (act === 'reset') {
      if (!confirmTwice(tr('Click again to restore'))) return;
      cfg = defaultConfig(); rtm.clear(); selected = null; seedAll(); schedulePoll(); structural();
    }
  });
  function addAgent(desk?) {
    if (cfg.agents.length >= 8) { openDrawer(); return; }
    const used = new Set(cfg.agents.map(a => a.desk));
    const d = Number.isInteger(desk) && !used.has(desk) ? desk : [0, 1, 2, 3, 4, 5, 6, 7].find(k => !used.has(k));
    const a = { uid: newUid(), name: tr('New character'), agentName: '', role: '', agentId: '', envId: '', chatUrl: '', desk: d, demo: 'mail', live: false,
      look: { skin: (Math.random() * SKINS.length) | 0, hair: (Math.random() * HAIRS.length) | 0, shirt: (Math.random() * SHIRTS.length) | 0, hairStyle: STYLES[(Math.random() * STYLES.length) | 0][0] } };
    cfg.agents.push(a); resetAgent(a, 0); selected = a.uid;
    save(); buildOverlay(); dirty = true;
    openDrawer(a.uid);
  }

  /* ---------- layout and loop ---------- */
  const ro = new ResizeObserver(() => { bo.classList.toggle('narrow', bo.clientWidth < 980); });
  ro.observe(bo);
  let last = performance.now();
  function frame(now) {
    if (disposed) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    tickMove(dt); draw(now / 1000); placeActors();
    if (dirty) { dirty = false; renderAll(); }
    raf = requestAnimationFrame(frame);
  }

  seedAll(); buildOverlay(); schedulePoll();
  raf = requestAnimationFrame(frame);

  host.loadConfig().then(saved => {
    if (disposed || !saved || !Array.isArray(saved.agents)) return;
    cfg = normalize(saved); rtm.clear(); selected = null; seedAll(); buildOverlay(); schedulePoll(); dirty = true;
  }).catch(() => { /* settings cannot be read: the sample office stays */ });

  return () => {
    disposed = true; cancelAnimationFrame(raf); timers.forEach(clearInterval); clearInterval(pollTimer); clearTimeout(saveTimer);
    ro.disconnect(); document.removeEventListener('keydown', onKey); root.innerHTML = '';
  };
}
