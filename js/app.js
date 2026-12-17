/* Chaparral Middle School: bells, my classes, and campus map.
   Plain JavaScript, no build step. Data lives in data/ (bells.json, calendar.txt, map.json, campus.json, and rooms.txt).
   Everything a student types is kept in this browser's localStorage only. */
'use strict';

const TZ = 'America/Los_Angeles';
const STORE_KEY = 'cms.classes.v1';
const M_PER_PX = 0.07;        // rough map scale (a classroom is about 136 px wide, about 9.5 m)
const WALK_M_PER_S = 1.2;

/* ---------- tiny DOM helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function sv(tag, attrs) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  return e;
}
function listJoin(a) {
  if (a.length < 3) return a.join(' and ');
  return a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1];
}

/* ---------- clock (always America/Los_Angeles) ---------- */
const params = new URLSearchParams(location.search);
const isLocalDev = /^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$|\.test$/.test(location.hostname);
let fake = null;
if (isLocalDev && params.get('now')) {
  const m = params.get('now').match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d))?)?$/);
  if (m) fake = { base: Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 7), +(m[5] || 0), +(m[6] || 0)), t0: Date.now(), speed: +(params.get('speed') || 1) };
}
const laFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
function isoUTC(d) { return d.toISOString().slice(0, 10); }
function now() {
  if (fake) {
    const d = new Date(fake.base + (Date.now() - fake.t0) * fake.speed);
    return { date: isoUTC(d), secs: d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds() + d.getUTCMilliseconds() / 1000 };
  }
  const real = new Date(), p = {};
  for (const x of laFmt.formatToParts(real)) p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, secs: (+p.hour % 24) * 3600 + +p.minute * 60 + +p.second + real.getMilliseconds() / 1000 };
}
function addDays(ds, n) { const [y, m, d] = ds.split('-').map(Number); return isoUTC(new Date(Date.UTC(y, m - 1, d + n))); }
function weekday(ds) { const [y, m, d] = ds.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(ds, opt = {}) {
  const [y, m, d] = ds.split('-').map(Number);
  const wd = DAYS[weekday(ds)];
  return `${opt.short ? wd.slice(0, 3) : wd}, ${MONTHS[m - 1]} ${d}${opt.year ? ', ' + y : ''}`;
}
function relDay(ds, today) {
  if (ds === today) return 'Today';
  if (ds === addDays(today, 1)) return 'Tomorrow';
  return fmtDate(ds);
}
function toSecs(hm) { const [h, m] = hm.split(':').map(Number); return h * 3600 + m * 60; }
function fmtTime(secs) {
  let h = Math.floor(secs / 3600), m = Math.floor(secs % 3600 / 60);
  const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, '0')} ${ap}`;
}
function fmtClock(secs) {
  secs = Math.max(0, Math.ceil(secs));
  const h = Math.floor(secs / 3600), m = Math.floor(secs % 3600 / 60), s = secs % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
function fmtWords(secs) {
  const mins = Math.ceil(secs / 60);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

/* ---------- state ---------- */
const S = { bells: null, cal: null, map: null, classes: loadClasses(), shared: null, tab: 'now', bellsDate: null, bellsType: null };

function emptyClasses() { return { p: Array.from({ length: 6 }, () => ({ name: '', teacher: '', room: '' })), adv: '', advT: '' }; }
function loadClasses() {
  try {
    const c = JSON.parse(localStorage.getItem(STORE_KEY));
    if (c && Array.isArray(c.p) && c.p.length === 6) return c;
  } catch (e) { /* ignore */ }
  return emptyClasses();
}
function saveClasses() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S.classes)); } catch (e) { /* private mode */ } }
function hasClasses(c = S.classes) { return c.p.some(x => x.name || x.room || x.teacher) || !!c.adv || !!c.advT; }

/* ---------- teacher mode (trial): one room, a prep period, and optional class names, kept on this device only ---------- */
const TEACH_KEY = 'cms.teacher.v1', TIP_KEY = 'cms.tip.v1';
const T = (() => {
  const d = { on: false, room: '', prep: 0, names: ['', '', '', '', '', ''] };
  try { const t = JSON.parse(localStorage.getItem(TEACH_KEY)); if (t && Array.isArray(t.names) && t.names.length === 6) return { ...d, ...t }; } catch (e) { /* ignore */ }
  return d;
})();
function saveTeacher() { try { localStorage.setItem(TEACH_KEY, JSON.stringify(T)); } catch (e) { /* private mode */ } }
/* the schedule the app follows: a student's six classes, or in teacher mode the teacher's room every period except prep */
function myClasses() {
  if (!T.on) return S.classes;
  return { p: T.names.map((nm, i) => i + 1 === +T.prep ? { name: 'Prep', teacher: '', room: '' } : { name: nm || '', teacher: '', room: T.room }), adv: T.room, advT: '' };
}
function isSetUp() { return T.on ? !!T.room : hasClasses(); }

/* ---------- data ---------- */
async function getText(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.text();
}
function parseCalendar(txt) {
  const cal = { days: {}, semesters: [], year: '' };
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const t = line.split(/\s+/);
    if (t[0] === '@year') { cal.year = t[1]; continue; }
    if (t[0] === '@semester') { cal.semesters.push({ n: t[1], start: t[2], end: t[3] }); continue; }
    const code = (t[1] || '').toUpperCase(), note = t.slice(2).join(' ');
    if (t[0].includes('..')) {
      const [a, b] = t[0].split('..');
      for (let d = a; d <= b; d = addDays(d, 1)) cal.days[d] = { code, note };
    } else cal.days[t[0]] = { code, note };
  }
  const dates = Object.keys(cal.days).sort();
  cal.first = dates[0]; cal.last = dates[dates.length - 1];
  return cal;
}

/* ---------- schedule logic ---------- */
const SCHED_SHORT = { block: 'Block Day', lateStart: 'Late Start', sixPeriod: 'Six Period Day', minimum: 'Minimum Day', promotion: 'Promotion Day' };
function resolveRow(r, dc) {
  const o = { start: toSecs(r.start), end: toSecs(r.end), kind: r.kind || 'class', label: r.label || '', note: r.note || '' };
  if (r.slot) {
    const i = +r.slot.replace('block', '') - 1;
    o.sub = r.label;
    o.period = dc && dc.rotation ? dc.rotation[i] : null;
    o.label = o.period ? `Period ${o.period}` : r.label;
  } else if (r.period) { o.period = r.period; o.label = `Period ${r.period}`; }
  return o;
}
function dayInfo(ds) {
  const e = S.cal.days[ds], wd = weekday(ds);
  if (!e) {
    if (wd === 0 || wd === 6) return { date: ds, off: true, reason: 'Weekend' };
    if (ds < S.cal.first || ds > S.cal.last) return { date: ds, off: true, reason: 'No school scheduled', outside: true };
    return { date: ds, off: true, reason: 'No school' };
  }
  const dc = S.bells.dayCodes[e.code];
  if (!dc) return { date: ds, off: true, reason: `Unknown day code "${e.code}"`, note: e.note };
  if (!dc.schedule) return { date: ds, off: true, reason: e.note || 'No school', code: e.code };
  const sch = S.bells.schedules[dc.schedule];
  return { date: ds, off: false, code: e.code, note: e.note, key: dc.schedule, name: sch.name, rotation: dc.rotation || null, rows: sch.rows.map(r => resolveRow(r, dc)) };
}
function dayTitle(info) {
  if (info.off) return info.reason;
  if (info.rotation) return `${info.code} Block Day: Periods ${listJoin(info.rotation.map(String))}`;
  return SCHED_SHORT[info.key] || info.name;
}
function nextSchoolDay(from) {
  for (let i = 0, d = from; i < 200; i++, d = addDays(d, 1)) {
    const info = dayInfo(d);
    if (!info.off) return info;
  }
  return null;
}
function status(n) {
  const info = rainyDay(dayInfo(n.date));
  if (info.off) return { state: 'off', info, next: nextSchoolDay(addDays(n.date, 1)) };
  const rows = info.rows, t = n.secs, last = rows[rows.length - 1];
  if (t < rows[0].start) return { state: 'before', info, nextIdx: 0, nextRow: rows[0], until: rows[0].start - t };
  if (t >= last.end) return { state: 'after', info, next: nextSchoolDay(addDays(n.date, 1)) };
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (t >= r.start && t < r.end) return { state: 'in', info, idx: i, row: r, nextIdx: i + 1 < rows.length ? i + 1 : -1, nextRow: rows[i + 1] || null, left: r.end - t, frac: (t - r.start) / (r.end - r.start) };
    if (t < r.start) {
      const p = rows[i - 1];
      return { state: 'passing', info, prevRow: p, nextIdx: i, nextRow: r, until: r.start - t, frac: (t - p.end) / (r.start - p.end) };
    }
  }
}
/* on a rainy day (switch on, today only) Now, the map, and quick-find follow the student's rainy lunch group;
   with no known group (no room for the class after lunch, or a room not on the seating chart) they keep the regular bells */
function rainyDay(info) {
  if (info.off || !rainyOn() || info.date !== now().date || !rainySched(info.key)) return info;
  const L = rainyLunchFor(info.key, info.rotation);
  if (!L.spot) return { ...info, rainyNoGroup: L };
  /* lunch rows become a stop at the lunch spot; the transition is a stop at the room of the class after lunch (drop your things there) */
  const rows = rainyRows(info.key, info.rotation, L.spot.group).map(r => r.kind === 'lunch' ? { ...r, place: L.spot.place, ep: L.spot.ep } : r.kind === 'transition' ? { ...r, dropRoom: L.room } : r);
  return { ...info, rainy: L.spot, rows };
}
function classFor(row, c = myClasses()) {
  if (!row) return null;
  if (row.period) { const x = c.p[row.period - 1]; return { name: x.name, teacher: x.teacher, room: x.room }; }
  if (row.kind === 'advocacy' && c.adv) return { name: 'Advocacy', teacher: c.advT || '', room: c.adv };
  return null;
}
/* ---------- rainy day: shown only when someone turns the switch on, and only for that day ---------- */
const RAINY_KEY = 'cms.rainy.v1';
let rainyDate = (() => { try { return localStorage.getItem(RAINY_KEY) || ''; } catch (e) { return ''; } })();
function rainyOn() { return !!rainyDate && rainyDate === now().date; }
function setRainy(on) {
  rainyDate = on ? now().date : '';
  try { if (on) localStorage.setItem(RAINY_KEY, rainyDate); else localStorage.removeItem(RAINY_KEY); } catch (e) { /* private mode: on until the page closes */ }
}
function rainySched(key) { const R = S.bells.rainy; return R && R.schedules[key] || null; }
function lunchSpot(room) {
  room = String(room || '').trim().replace(/^room\s*/i, '');
  return room && S.bells.rainy.lunchSpots.find(s => s.rooms.includes(room)) || null;
}
/* the class after lunch decides the lunch group: 3rd Block on block days (its period comes from the rotation), Period 5 otherwise */
function rainyLunchFor(key, rotation, c = myClasses()) {
  const what = key === 'block' ? '3rd Block' : '5th Period';
  const period = key === 'block' ? (rotation ? rotation[2] : null) : 5;
  const room = period ? (c.p[period - 1].room || '').trim() : '';
  return { what, period, room, spot: lunchSpot(room) };
}
function rainyRows(key, rotation, group) {
  const sch = rainySched(key), dc = rotation ? { rotation } : null;
  return [...sch.rows, ...(group ? sch['g' + group] : [])].map(r => resolveRow(r, dc));
}
function spotText(s) { return `${s.group === 1 ? '1st' : '2nd'} lunch in the ${s.place}`; }
function roomOf(row, c = myClasses()) { if (row.dropRoom) return row.dropRoom; const x = classFor(row, c); return x && x.room ? x.room.trim() : ''; }
/* where the student walks from and to for the row at index k (first route of the day starts at the front) */
function legFor(rows, k, c = myClasses()) {
  for (let j = k; j < rows.length; j++) {
    const to = rows[j].ep || roomOf(rows[j], c);
    if (!to) continue;
    let from = '', fromName = '';
    for (let i = j - 1; i >= 0 && !from; i--) {
      if (rows[i].ep) { from = rows[i].ep; fromName = 'the ' + rows[i].place; } /* rainy day lunch spot */
      else from = roomOf(rows[i], c);
    }
    return { row: rows[j], idx: j, to, from: from || 'front', fromName, place: rows[j].place || '' };
  }
  return null;
}

/* ---------- header ---------- */
function renderHeader() {
  const n = now(), info = dayInfo(n.date);
  $('#headerDay').textContent = `${fmtDate(n.date)} · ${info.off ? info.reason : dayTitle(info).split(':')[0]}`;
  if (fake) { const tc = $('#testClock'); tc.hidden = false; tc.textContent = 'TEST ' + fmtTime(n.secs); }
}

/* ---------- Now view ---------- */
let nowKey = '';
function renderNow(force) {
  const n = now(), st = status(n), v = $('#view-now');
  const key = [n.date, st.state, st.idx, st.nextIdx, S.tab, rainyOn(), JSON.stringify(S.classes), JSON.stringify(T), tipSeen()].join('|');
  if (!force && key === nowKey) { tickNow(st); return; }
  nowKey = key;
  v.replaceChildren();
  /* the tip goes just under the countdown card, so the countdown stays at the top */
  if (!tipSeen()) { v.append(firstTip()); queueMicrotask(() => { const tp = v.querySelector('.tip'), h = v.querySelector('.hero'); if (tp && h) h.after(tp); }); }
  if ((st.info.rainy || st.info.rainyNoGroup) && st.state !== 'after') {
    const lunch = st.info.rainy && st.info.rows.find(r => r.kind === 'lunch'), L = st.info.rainyNoGroup;
    v.append(el('div', { class: 'hint rainy-hint' }, el('b', { text: '☂ Rainy day schedule is on. ' }),
      lunch ? `${T.on ? 'Your class eats' : 'Your lunch'}: ${spotText(st.info.rainy)}, ${fmtTime(lunch.start)} to ${fmtTime(lunch.end)}. The times below are the rainy times. `
        : L && L.room ? `Room ${L.room}${T.on ? '' : ` (your ${L.what})`} is not on the rainy day seating chart, so the times below are the regular bells. ${T.on ? 'Check with the office where your class eats.' : `Ask your ${L.what} teacher where to eat.`} `
        : T.on && T.room ? `You have prep for ${L.what}, so no class goes to lunch with you. The times below are the regular bells. `
        : `Add your ${T.on ? 'room' : L.what + ' room'} in My Classes to see your rainy lunch. Until then, the times below are the regular bells. `,
      el('a', { href: '#', onclick: (e) => { e.preventDefault(); S.bellsDate = null; S.bellsType = null; showTab('bells'); } }, 'See the rainy times')));
  }

  if (st.state === 'off' || st.state === 'after') {
    const hero = el('div', { class: 'card hero' },
      el('h2', { text: st.state === 'off' ? fmtDate(n.date) : 'School is out' }),
      el('div', { class: 'big', text: st.state === 'off' ? (/^no school/i.test(st.info.reason) ? st.info.reason : `No school: ${st.info.reason}`) : 'See you next school day!' }));
    v.append(hero);
    if (st.next) {
      const first = st.next.rows[0];
      v.append(el('div', { class: 'card' },
        el('h2', { text: 'Next school day' }),
        el('div', { class: 'daytitle', text: relDay(st.next.date, n.date) }),
        el('div', { class: 'muted', text: `${dayTitle(st.next)}${st.next.note ? ' · ' + st.next.note : ''}` }),
        el('p', {}, `First bell at `, el('b', { text: fmtTime(first.start) }), `, school ends at `, el('b', { text: fmtTime(st.next.rows[st.next.rows.length - 1].end) }), '.'),
        el('button', { class: 'btn secondary', onclick: () => { S.bellsDate = st.next.date; S.bellsType = null; showTab('bells'); } }, 'See that bell schedule')));
      const leg = legFor(st.next.rows, 0);
      if (leg && !T.on) v.append(nextRoomCard(leg, `First class ${relDay(st.next.date, n.date).toLowerCase() === 'tomorrow' ? 'tomorrow' : 'that day'}`, st.next));
    } else {
      v.append(el('div', { class: 'card' }, el('p', { text: 'There are no more school days on this calendar. Check back when the new calendar is posted.' })));
    }
    if (!isSetUp() && tipSeen()) v.append(setupHint());
    return;
  }

  const info = st.info;
  if (st.state === 'in') {
    const r = st.row, cls = classFor(r);
    v.append(el('div', { class: 'card hero' },
      el('h2', { text: (info.rainy ? '☂ Rainy ' : '') + (info.rotation ? `${info.code} Block Day` : SCHED_SHORT[info.key]) }),
      el('div', { class: 'big', text: r.label + (r.sub ? ` · ${r.sub}` : '') }),
      cls && (cls.name || cls.room) ? el('div', { class: 'subline', text: [cls.name, cls.room && 'Room ' + cls.room, cls.teacher].filter(Boolean).join(' · ') })
        : r.kind === 'lunch' && info.rainy ? el('div', { class: 'subline', text: `In the ${info.rainy.place}` })
        : r.note ? el('div', { class: 'subline', text: r.note }) : null,
      el('div', { class: 'countdown', 'data-bind': 'left', text: fmtClock(st.left) }),
      el('div', { class: 'countdown-label', text: `left · ends at ${fmtTime(r.end)}` }),
      el('div', { class: 'bar', role: 'progressbar', 'aria-label': 'Time passed in this period' }, el('div', { 'data-bind': 'bar', style: `width:${(st.frac * 100).toFixed(1)}%` })),
      el('div', { class: 'bar-ends' }, el('span', { text: fmtTime(r.start) }), el('span', { text: fmtTime(r.end) }))));
    if (T.on) v.append(projectorBtn());
    if (st.nextRow) {
      v.append(el('div', { class: 'card' }, el('h2', { text: 'Up next' }),
        el('div', { class: 'daytitle', text: `${st.nextRow.label}${st.nextRow.sub ? ' · ' + st.nextRow.sub : ''}${st.nextRow.kind === 'lunch' && info.rainy ? ' in the ' + info.rainy.place : ''} at ${fmtTime(st.nextRow.start)}` }),
        st.nextRow.note ? el('p', { class: 'muted small', text: st.nextRow.note }) : null));
      const leg = legFor(info.rows, st.nextIdx);
      if (leg && !T.on) v.append(nextRoomCard(leg, 'Your next room', info));
    } else {
      v.append(el('div', { class: 'card' }, el('h2', { text: 'Up next' }), el('div', { class: 'daytitle', text: `School ends at ${fmtTime(r.end)}` })));
    }
  } else {
    // before school or passing
    const nr = st.nextRow;
    v.append(el('div', { class: 'card hero' },
      el('h2', { text: st.state === 'before' ? `Today · ${info.rotation ? info.code + ' Block Day' : SCHED_SHORT[info.key]}` : 'Passing period' }),
      el('div', { class: 'big', text: st.state === 'before' ? `School starts at ${fmtTime(nr.start)}` : `Next: ${nr.label}${nr.sub ? ' · ' + nr.sub : ''}` }),
      info.note ? el('div', { class: 'subline', text: info.note }) : null,
      el('div', { class: 'countdown', 'data-bind': 'left', text: fmtClock(st.until) }),
      el('div', { class: 'countdown-label', text: st.state === 'before' ? `until the first bell` : `until ${nr.label} starts at ${fmtTime(nr.start)}` }),
      st.state === 'passing' ? el('div', { class: 'bar' }, el('div', { 'data-bind': 'bar', style: `width:${(st.frac * 100).toFixed(1)}%` })) : null));
    if (T.on) v.append(projectorBtn());
    const leg = legFor(info.rows, st.nextIdx);
    if (leg && !T.on) v.append(nextRoomCard(leg, st.state === 'before' ? 'First class' : 'Go to', info));
    else if (T.on && nr && classFor(nr)) { const c = classFor(nr); v.append(el('div', { class: 'card' }, el('h2', { text: 'Up next' }), el('div', { class: 'daytitle', text: `${nr.label}${c.name ? ' · ' + c.name : ''}${c.room ? ' · Room ' + c.room : ''}` }))); }
  }
  if (info.rotation && st.state !== 'after') v.append(el('p', { class: 'muted small', text: `Today's blocks: Periods ${listJoin(info.rotation.map(String))}. Advocacy is after 1st Block.` }));
  if (!isSetUp() && tipSeen()) v.append(setupHint());
}
function tickNow(st) {
  const left = $('#view-now [data-bind=left]'), bar = $('#view-now [data-bind=bar]');
  if (left) left.textContent = fmtClock(st.state === 'in' ? st.left : st.until);
  if (bar && st.frac != null) bar.style.width = (st.frac * 100).toFixed(1) + '%';
}
function nextRoomCard(leg, title, info) {
  const cls = classFor(leg.row), room = leg.place ? true : findRoom(leg.to);
  const fromName = leg.fromName || (leg.from === 'front' ? 'the front of campus' : 'Room ' + leg.from);
  return el('div', { class: 'card next-card' },
    el('h2', { text: leg.place ? 'Rainy day lunch spot' : title }),
    el('div', { class: 'room', text: leg.place || `Room ${leg.to}` }),
    el('dl', { class: 'kv' },
      el('dt', { text: leg.place ? 'For' : 'Class' }), el('dd', { text: (cls && cls.name) || leg.row.label }),
      cls && cls.teacher ? [el('dt', { text: 'Teacher' }), el('dd', { text: cls.teacher })] : null,
      el('dt', { text: 'When' }), el('dd', { text: `${leg.row.label} at ${fmtTime(leg.row.start)}` })),
    room ? null : el('p', { class: 'hint', text: `Room "${leg.to}" is not on the campus map. Check the room number in My Classes.` }),
    el('div', { class: 'row', style: 'margin-top:12px' },
      el('button', { class: 'btn', disabled: !room, onclick: () => { showTab('map'); MapView.route(endpointOfRoom(leg.from), endpointOfRoom(leg.to)); } },
        leg.from === leg.to ? 'Show on map' : `Route from ${fromName}`)));
}
function projectorBtn() {
  return el('button', { class: 'btn proj-btn', onclick: () => Projector.open() }, '⛶ Projector countdown');
}
/* first-run tip: shown on Now until someone taps a button on it */
function tipSeen() { try { return !!localStorage.getItem(TIP_KEY); } catch (e) { return true; } }
function closeTip(then) { try { localStorage.setItem(TIP_KEY, '1'); } catch (e) { /* private mode */ } nowKey = ''; if (then) then(); else renderNow(true); }
function firstTip() {
  const installed = window.matchMedia && matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return el('div', { class: 'card tip' },
    el('h2', { text: 'Welcome to CMS Bells' }),
    el('ul', { class: 'tip-list' },
      el('li', {}, el('b', { text: 'Now' }), ' shows the period you are in and counts down to the next bell.'),
      el('li', {}, el('b', { text: 'My Classes' }), ' tells the app your rooms, so Now can show where to go next and a walking route.'),
      el('li', {}, el('b', { text: 'Teachers' }), ': turn on Teacher mode in My Classes for your room, your prep, and a projector countdown.'),
      installed ? null : el('li', {}, el('b', { text: 'Keep it' }), ': on iPhone tap Share, then Add to Home Screen. It works offline.')),
    el('div', { class: 'row' },
      isSetUp() ? null : el('button', { class: 'btn small', onclick: () => closeTip(() => showTab('classes')) }, 'Add my classes'),
      el('button', { class: 'btn secondary small', onclick: () => closeTip() }, 'Got it')));
}
function setupHint() {
  if (T.on) return el('div', { class: 'hint' }, 'Add your room and prep period in ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); showTab('classes'); } }, 'My Classes'), ' (Teacher mode).');
  return el('div', { class: 'hint' }, 'Add your classes in ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); showTab('classes'); } }, 'My Classes'), ' to see which room to go to next. They stay on this device only.');
}

/* ---------- Bells view ---------- */
function renderBells() {
  const v = $('#view-bells'), n = now();
  const ds = S.bellsDate || n.date;
  v.replaceChildren();
  const dateInput = el('input', { type: 'date', value: ds, 'aria-label': 'Pick a date', onchange: (e) => { if (e.target.value) { S.bellsDate = e.target.value; S.bellsType = null; renderBells(); } } });
  v.append(el('div', { class: 'datebar' },
    el('button', { class: 'iconbtn', 'aria-label': 'Previous day', onclick: () => { S.bellsDate = addDays(ds, -1); S.bellsType = null; renderBells(); } }, '‹'),
    dateInput,
    el('button', { class: 'iconbtn', 'aria-label': 'Next day', onclick: () => { S.bellsDate = addDays(ds, 1); S.bellsType = null; renderBells(); } }, '›'),
    el('button', { class: 'btn secondary small', onclick: () => { S.bellsDate = null; S.bellsType = null; renderBells(); } }, 'Today')));

  /* "This date" plus one "Other schedules" picker (Block, Late Start, Six Period, Minimum, and Promotion) */
  const types = [['block', 'Block'], ['lateStart', 'Late Start'], ['sixPeriod', 'Six Period'], ['minimum', 'Minimum'], ['promotion', 'Promotion']];
  v.append(el('div', { class: 'seg seg2', role: 'group', 'aria-label': 'Schedule type' },
    el('button', { 'aria-pressed': String(!S.bellsType), onclick: () => { S.bellsType = null; renderBells(); } }, 'This date'),
    el('label', { class: 'seg-pick' + (S.bellsType ? ' on' : '') },
      el('span', { text: S.bellsType ? types.find(t => t[0] === S.bellsType)[1] : 'Other schedules' }), el('span', { class: 'caret', 'aria-hidden': 'true', text: '▾' }),
      el('select', { 'aria-label': 'Other schedules', onchange: (e) => { S.bellsType = e.target.value || null; renderBells(); } },
        el('option', { value: '', disabled: true, selected: !S.bellsType }, 'Other schedules'),
        types.map(([k, label]) => el('option', { value: k, selected: S.bellsType === k }, label))))));

  /* rainy day switch: off by default, and it never turns itself on (it stays on for the rest of the day it was turned on) */
  const rainy = rainyOn();
  v.append(el('button', { class: 'rainy-switch', role: 'switch', 'aria-checked': String(rainy), onclick: () => { setRainy(!rainy); nowKey = ''; renderBells(); } },
    el('span', { class: 'rs-text' }, el('span', { class: 'rs-title', text: '☂ Rainy day schedule' }),
      rainy ? el('span', { class: 'rs-sub', text: 'On for today only. Tap to turn off.' }) : null),
    el('span', { class: 'rs-track', 'aria-hidden': 'true' }, el('span', { class: 'rs-knob' }))));

  const card = el('div', { class: 'card' + (rainy ? ' rainy-card' : '') });
  let rows = null, isToday = false, key = null, rotation = null, mine = true;
  if (S.bellsType) {
    key = S.bellsType;
    const sch = S.bells.schedules[key];
    card.append(el('div', { class: 'daytitle', text: rainy && rainySched(key) ? rainySched(key).name : sch.name }));
    let dc = null;
    if (key === 'block') {
      /* which periods meet in each block depends on the day: pick one (it starts on the next block day) to see your classes */
      const codes = Object.keys(S.bells.dayCodes).filter(c => S.bells.dayCodes[c].rotation);
      if (!S.bellsRot) { for (let i = 0, d = n.date; i < 40; i++, d = addDays(d, 1)) { const x = dayInfo(d); if (x.rotation) { S.bellsRot = x.code; break; } } }
      if (!codes.includes(S.bellsRot)) S.bellsRot = codes[0];
      dc = S.bells.dayCodes[S.bellsRot]; rotation = dc.rotation;
      card.append(el('div', { class: 'muted small', text: 'Which periods meet in each block depends on the day. Pick one:' }),
        el('div', { class: 'seg rot', role: 'group', 'aria-label': 'Block day' }, codes.map(c =>
          el('button', { 'aria-pressed': String(S.bellsRot === c), onclick: () => { S.bellsRot = c; renderBells(); } }, c))));
    }
    rows = sch.rows.map(r => resolveRow(r, dc));
  } else {
    const info = dayInfo(ds);
    isToday = ds === n.date;
    card.append(el('div', { class: 'daytitle', text: `${relDay(ds, n.date) === 'Today' ? 'Today, ' : ''}${fmtDate(ds, { year: true })}` }),
      el('div', { class: 'muted', text: (rainy && !info.off && rainySched(info.key) ? '☂ Rainy Day · ' : '') + dayTitle(info) + (info.note && !info.off ? ' · ' + info.note : '') }));
    if (info.off) {
      const nx = nextSchoolDay(addDays(ds, 1));
      card.append(el('p', { text: info.outside ? `This date is outside the ${S.cal.year} calendar.` : 'No school on this day.' }),
        nx ? el('button', { class: 'btn secondary small', onclick: () => { S.bellsDate = nx.date; renderBells(); } }, `Next school day: ${fmtDate(nx.date, { short: true })}`) : '');
    } else { rows = info.rows; key = info.key; rotation = info.rotation; }
  }
  if (rows && rainy && rainySched(key)) renderRainy(card, key, rotation, mine, isToday, n);
  else if (rows) {
    if (rainy) card.append(el('p', { class: 'hint', text: `There is no rainy day version of the ${SCHED_SHORT[key]} schedule, because it has no lunch. Use the regular times.` }));
    card.append(schedTable(rows, isToday ? n : null, mine));
  }
  v.append(card);
  if (rows && rainy && rainySched(key)) v.append(rainyRulesCard());

  // coming up: next 10 school days, special ones marked
  const up = el('ul', { class: 'upcoming' });
  let d = n.date, count = 0;
  for (let i = 0; i < 60 && count < 10; i++, d = addDays(d, 1)) {
    const info = dayInfo(d), e = S.cal.days[d];
    if (info.off && !(e && e.code === 'OFF')) continue;
    const sameOff = (x) => S.cal.days[x] && S.cal.days[x].code === 'OFF' && S.cal.days[x].note === e.note;
    if (info.off && d !== n.date && sameOff(addDays(d, -1))) continue;   // a break shows once
    let label = relDay(d, n.date) === 'Today' ? 'Today' : fmtDate(d, { short: true });
    if (info.off) {   // a multi-day break: "Dec 21–Jan 4"
      let z = d; while (sameOff(addDays(z, 1))) z = addDays(z, 1);
      const md = (x) => fmtDate(x).split(', ')[1];
      if (z !== d) label = (d === n.date ? 'Today' : md(d)) + '–' + md(z);
    }
    count++;
    const special = !info.off && !info.rotation;
    up.append(el('li', {},
      el('span', { class: 'd', text: label }),
      el('span', {}, el('span', { class: 'chip' + (info.off ? ' off' : special ? ' special' : ' day-' + info.code[0].toLowerCase()), text: info.off ? 'No school' : info.code }), ' ',
        info.off ? info.reason : (special ? SCHED_SHORT[info.key] : `Periods ${listJoin(info.rotation.map(String))}`) + (info.note ? ` · ${info.note}` : ''))));
  }
  v.append(el('div', { class: 'card' }, el('h2', { text: 'Coming up' }), up));
  v.append(el('p', { class: 'muted small', text: `Calendar ${S.cal.year}. ${S.bells.updated}. Times are Pacific time.` }));
}

/* one schedule table; n (today's clock) marks the current and past rows; mine adds the student's class under each period */
function schedTable(rows, n, mine) {
  const tb = el('tbody');
  for (const r of rows) {
    const cls = mine ? classFor(r) : null;
    const state = !n ? '' : (n.secs >= r.start && n.secs < r.end) ? 'current' : n.secs >= r.end ? 'past' : '';
    tb.append(el('tr', { class: [state, r.kind !== 'class' ? 'minor' : '', 'k-' + r.kind].join(' ').trim(), 'aria-current': state === 'current' ? 'time' : null },
      el('td', { class: 't', text: `${fmtTime(r.start)} – ${fmtTime(r.end)}` }),
      el('td', {}, el('div', { class: 'lbl', text: r.label + (r.sub && r.period ? ` · ${r.sub}` : '') }),
        cls && (cls.name || cls.room) ? el('div', { class: 'cls', text: [cls.name, cls.room && 'Room ' + cls.room, cls.teacher].filter(Boolean).join(' · ') }) : null,
        r.note ? el('div', { class: 'cls note', text: r.note }) : null)));
  }
  return el('table', { class: 'sched' }, tb);
}
function rainyGroupRows(key, rotation, g) { const dc = rotation ? { rotation } : null; return rainySched(key)['g' + g].map(r => resolveRow(r, dc)); }
function renderRainy(card, key, rotation, mine, isToday, n) {
  const L = mine ? rainyLunchFor(key, rotation) : { what: key === 'block' ? '3rd Block' : '5th Period' }, spot = L.spot || null;
  const clock = isToday ? n : null;
  const box = el('div', { class: 'rainy-lunch' });
  if (spot) {
    box.append(el('div', { class: 'rl-k', text: 'Your rainy day lunch' }),
      el('div', { class: 'rl-big', text: `${spot.group === 1 ? '1st' : '2nd'} lunch · ${spot.place}` }),
      el('div', { class: 'small', text: `Your class after lunch (${L.what}${key === 'block' ? ', Period ' + L.period : ''}) is in Room ${L.room}.` }),
      findRoom(L.room) ? el('button', { class: 'btn small', style: 'margin-top:8px', onclick: () => { showTab('map'); MapView.route('room:' + L.room, spot.ep); } }, `Route from Room ${L.room} to the ${spot.place}`) : null);
  } else {
    let why = S.bells.rainy.afterLunch;
    if (mine && L.period && L.room) why = `Room ${L.room} (your ${L.what}) is not on the rainy day seating chart. Ask your ${L.what} teacher where to eat.`;
    else if (mine && L.period) why += ` Add your Period ${L.period} room in My Classes and the app will tell you.`;
    box.append(el('div', { class: 'rl-k', text: 'Which lunch is mine?' }), el('div', { class: 'small', text: why }));
  }
  box.append(roomLookup());
  card.append(box);
  if (spot) {
    const other = spot.group === 1 ? 2 : 1;
    card.append(schedTable(rainyRows(key, rotation, spot.group), clock, mine),
      el('details', { class: 'other-group' }, el('summary', { text: `See the ${other === 1 ? '1st' : '2nd'} lunch times` }), schedTable(rainyGroupRows(key, rotation, other), clock, false)));
  } else {
    card.append(schedTable(rainyRows(key, rotation, 0), clock, mine),
      el('h3', { class: 'grp g1', text: '1st lunch' }), schedTable(rainyGroupRows(key, rotation, 1), clock, mine),
      el('h3', { class: 'grp g2', text: '2nd lunch' }), schedTable(rainyGroupRows(key, rotation, 2), clock, mine));
  }
}
/* anyone (a teacher too) can type a room to see where that class eats */
function roomLookup() {
  const out = el('div', { class: 'rl-out', 'aria-live': 'polite' });
  const inp = el('input', { inputmode: 'numeric', autocomplete: 'off', placeholder: 'e.g. 302', 'aria-label': 'Room of the class after lunch' });
  inp.addEventListener('input', () => {
    const q = inp.value.trim().replace(/^room\s*/i, ''), s = lunchSpot(q);
    out.textContent = !q ? '' : s ? `Room ${q}: ${spotText(s)}.` : findRoom(q) ? `Room ${q} is not on the rainy day seating chart. Ask your teacher or the office.` : q.length >= 3 ? `No Room ${q} on the map.` : '';
  });
  return el('label', { class: 'rl-look' }, el('span', { text: 'Check a room (the class after lunch)' }), inp, out);
}
function rainyRulesCard() {
  const R = S.bells.rainy;
  return el('div', { class: 'card' }, el('h2', { text: 'Rainy day lunch rules' }),
    el('ul', { class: 'rules' }, R.rules.map(t => el('li', { text: t }))),
    el('p', { class: 'muted small', text: `${R.updated}. The school announces rainy days; this switch never turns on by itself.` }));
}

/* ---------- My Classes view ---------- */
function renderClasses() {
  const v = $('#view-classes');
  v.replaceChildren();
  const teacherList = el('datalist', { id: 'teacherList' }), roomList = el('datalist', { id: 'roomList' });
  for (const r of S.map.rooms) {
    roomList.append(el('option', { value: r.id }, r.name || r.teachers.join(', ')));
    if (S.map.showTeacherNames) for (const t of r.teachers) teacherList.append(el('option', { value: t }, 'Room ' + r.id));
  }
  v.append(teacherList, roomList);
  const mode = el('div', { class: 'seg', role: 'group', 'aria-label': 'Who is using this device' },
    el('button', { 'aria-pressed': String(!T.on), onclick: () => { T.on = false; saveTeacher(); nowKey = ''; renderClasses(); } }, 'Student'),
    el('button', { 'aria-pressed': String(T.on), onclick: () => { T.on = true; saveTeacher(); nowKey = ''; renderClasses(); } }, 'Teacher'));
  v.append(el('div', { class: 'card' },
    el('h2', { text: T.on ? 'My Classes · Teacher mode' : 'My Classes' }), mode,
    el('p', { class: 'small muted', text: T.on ? 'Add your room and your prep period. Class names are optional. This is saved only on this device: no account, and nothing is sent anywhere.'
      : 'Type your class, teacher, and room for each period. This is saved only on this device: no account, and nothing is sent anywhere.' })));
  if (T.on) { renderTeacherForm(v); return; }

  const note = el('div', { class: 'saved-note', 'aria-live': 'polite' });
  let t;
  const needClasses = [];   // buttons that need at least one class
  const changed = () => {
    saveClasses(); note.textContent = 'Saved on this device.'; clearTimeout(t); t = setTimeout(() => note.textContent = '', 1800); nowKey = '';
    for (const b of needClasses) b.disabled = !hasClasses();
  };
  /* a room the map does not know: red outline plus a line of text (the outline alone hides under the focus ring) */
  const roomCheck = (input, msg) => {
    const run = (final) => {
      const v = input.value.trim(), bad = !!v && !findRoom(v);
      if (bad && !final && !input.classList.contains('bad')) return;   // still typing: wait until they leave the field
      input.classList.toggle('bad', bad); input.setAttribute('aria-invalid', String(bad));
      msg.textContent = bad ? `No Room ${v.replace(/^room\s*/i, '')} on the map. Check the number, or leave it blank.` : '';
    };
    input.addEventListener('change', () => run(true));
    input.addEventListener('blur', () => run(true));
    return () => run(false);
  };
  const form = el('div', { class: 'pform' });
  S.classes.p.forEach((c, i) => {
    const roomIn = el('input', { value: c.room, list: 'roomList', inputmode: 'numeric', autocomplete: 'off', 'aria-label': `Period ${i + 1} room`, placeholder: 'e.g. 302' });
    const teachIn = el('input', { value: c.teacher, list: S.map.showTeacherNames ? 'teacherList' : null, autocomplete: 'off', 'aria-label': `Period ${i + 1} teacher`, placeholder: 'Last name' });
    const nameIn = el('input', { value: c.name, autocomplete: 'off', 'aria-label': `Period ${i + 1} class`, placeholder: 'e.g. Science' });
    const roomMsg = el('div', { class: 'field-msg', 'aria-live': 'polite' });
    const check = roomCheck(roomIn, roomMsg);
    nameIn.addEventListener('input', () => { c.name = nameIn.value; changed(); });
    teachIn.addEventListener('input', () => {
      c.teacher = teachIn.value;
      const hit = S.map.showTeacherNames && findTeacher(teachIn.value, true);
      if (hit && !roomIn.value) { roomIn.value = c.room = hit.id; check(); }
      changed();
    });
    roomIn.addEventListener('input', () => { c.room = roomIn.value.trim(); check(); changed(); });
    roomIn.dispatchEvent(new Event('change'));
    form.append(el('div', { class: 'prow' }, el('div', { class: 'ph', text: `Period ${i + 1}` }),
      el('div', { class: 'fields' },
        el('label', {}, 'Class', nameIn), el('label', {}, 'Teacher', teachIn), el('label', {}, 'Room', roomIn)), roomMsg));
  });
  /* Advocacy is the homeroom class: every teacher has one, so typing the teacher fills in the room */
  const advIn = el('input', { value: S.classes.adv, list: 'roomList', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Advocacy room', placeholder: 'e.g. 302' });
  const advTeachIn = el('input', { value: S.classes.advT || '', list: S.map.showTeacherNames ? 'teacherList' : null, autocomplete: 'off', 'aria-label': 'Advocacy teacher', placeholder: 'Last name' });
  const advMsg = el('div', { class: 'field-msg', 'aria-live': 'polite' }), advCheck = roomCheck(advIn, advMsg);
  advTeachIn.addEventListener('input', () => {
    S.classes.advT = advTeachIn.value;
    const hit = S.map.showTeacherNames && findTeacher(advTeachIn.value, true);
    if (hit && !advIn.value) { advIn.value = S.classes.adv = hit.id; advCheck(); }
    changed();
  });
  advIn.addEventListener('input', () => { S.classes.adv = advIn.value.trim(); advCheck(); changed(); });
  advIn.dispatchEvent(new Event('change'));
  form.append(el('div', { class: 'prow' }, el('div', { class: 'ph', text: 'Advocacy (homeroom, block days after 1st Block)' }),
    el('div', { class: 'fields' }, el('label', {}, 'Teacher', advTeachIn), el('label', {}, 'Room', advIn)), advMsg));
  v.append(form, note);

  needClasses.push(
    el('button', { class: 'btn', disabled: !hasClasses(), onclick: () => OpenHouse.start(S.classes) }, 'Start Open House mode'),
    el('button', { class: 'btn secondary', disabled: !hasClasses(), onclick: shareSchedule }, 'Share my schedule'));
  v.append(el('div', { class: 'card', style: 'margin-top:12px' },
    el('h2', { text: 'Open House and Back to School Night' }),
    el('p', { class: 'small', text: 'Parents can step through Periods 1 to 6 with a walking route for each, starting at the front of campus.' }),
    el('div', { class: 'row' }, ...needClasses),
    el('p', { class: 'small muted', text: 'Sharing makes a link with your classes inside it. Anyone with the link can see them, so share it only with your family.' })));

  v.append(el('div', { class: 'row', style: 'margin:6px 0 20px' },
    el('button', { class: 'btn ghost small', onclick: () => { if (confirm('Clear all your classes from this device?')) { S.classes = emptyClasses(); saveClasses(); nowKey = ''; renderClasses(); } } }, 'Clear my classes')));
}

/* teacher mode form: my room, prep period, and optional class names (students' classes stay saved underneath) */
function renderTeacherForm(v) {
  const note = el('div', { class: 'saved-note', 'aria-live': 'polite' });
  let t;
  const changed = () => { saveTeacher(); note.textContent = 'Saved on this device.'; clearTimeout(t); t = setTimeout(() => note.textContent = '', 1800); nowKey = ''; };
  const roomIn = el('input', { value: T.room, list: 'roomList', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'My room', placeholder: 'e.g. 302' });
  const roomMsg = el('div', { class: 'field-msg', 'aria-live': 'polite' });
  const check = () => { const x = roomIn.value.trim(), bad = !!x && !findRoom(x); roomIn.classList.toggle('bad', bad); roomMsg.textContent = bad ? `No Room ${x} on the map. Check the number.` : ''; };
  roomIn.addEventListener('input', () => { T.room = roomIn.value.trim().replace(/^room\s*/i, ''); changed(); });
  roomIn.addEventListener('change', check); roomIn.addEventListener('blur', check); check();
  const prepIn = el('select', { 'aria-label': 'Prep period', onchange: (e) => { T.prep = +e.target.value; changed(); renderTeacherNames(); } },
    el('option', { value: '0', selected: !+T.prep }, 'None'), [1, 2, 3, 4, 5, 6].map(i => el('option', { value: String(i), selected: +T.prep === i }, `Period ${i}`)));
  const names = el('div', { class: 'tnames' });
  const renderTeacherNames = () => {
    names.replaceChildren(...T.names.map((nm, i) => {
      if (i + 1 === +T.prep) return el('label', { class: 'tn prep' }, `Period ${i + 1}`, el('input', { value: 'Prep', disabled: true }));
      const inp = el('input', { value: nm, autocomplete: 'off', placeholder: 'e.g. Science 7', 'aria-label': `Period ${i + 1} class name` });
      inp.addEventListener('input', () => { T.names[i] = inp.value; changed(); });
      return el('label', { class: 'tn' }, `Period ${i + 1}`, inp);
    }));
  };
  renderTeacherNames();
  v.append(el('div', { class: 'pform' },
    el('div', { class: 'prow' }, el('div', { class: 'ph', text: 'My room and prep' }),
      el('div', { class: 'fields tfields' }, el('label', {}, 'Room', roomIn), el('label', {}, 'Prep period', prepIn)), roomMsg,
      el('p', { class: 'small muted', text: 'Advocacy is in your room too. On a rainy day, Now shows where your class eats.' })),
    el('div', { class: 'prow' }, el('div', { class: 'ph', text: 'Class names (optional, shown on Now and the projector)' }), names)), note);
  v.append(el('div', { class: 'card', style: 'margin-top:12px' },
    el('h2', { text: 'Projector countdown' }),
    el('p', { class: 'small', text: 'A full-screen clock for your classroom screen: the period, your class, a big countdown to the bell, and what is next. It keeps the screen awake where the browser allows it. Press Esc or ✕ to close.' }),
    el('button', { class: 'btn', onclick: () => Projector.open() }, '⛶ Open the projector countdown')));
  v.append(el('p', { class: 'small muted', style: 'margin:6px 0 20px' }, 'Your student classes are kept. Tap Student above to go back.'));
}

/* share link: classes travel in the #hash only (never a query string, so they are not sent to the server) */
function b64urlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = ''; for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, ch => ch.charCodeAt(0)));
}
function shareLink(c) {
  const data = { v: 1, p: c.p.map(x => [x.name || '', x.teacher || '', x.room || '']), a: c.adv || '', at: c.advT || '' };
  return location.origin + location.pathname + '#oh=' + b64urlEncode(JSON.stringify(data));
}
function readShared() {
  const m = location.hash.match(/^#oh=([A-Za-z0-9_-]+)$/);
  if (!m) return null;
  try {
    const d = JSON.parse(b64urlDecode(m[1]));
    if (d.v !== 1 || !Array.isArray(d.p) || d.p.length !== 6) return null;
    const s = (x) => String(x || '').slice(0, 60);
    return { p: d.p.map(x => ({ name: s(x[0]), teacher: s(x[1]), room: s(x[2]) })), adv: s(d.a), advT: s(d.at) };
  } catch (e) { return null; }
}
async function shareSchedule() {
  const url = shareLink(S.classes);
  if (navigator.share) {
    try { await navigator.share({ title: 'My Chaparral schedule', text: 'My class schedule for Open House', url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); alert('Link copied. Paste it in a message to your family.'); }
  catch (e) { prompt('Copy this link:', url); }
}
/* the map fills the screen, so it must know how tall the shared-schedule banner is */
function sizeBanner() { const b = $('#sharedBanner'); document.documentElement.style.setProperty('--banner-h', b.hidden ? '0px' : b.offsetHeight + 'px'); }
window.addEventListener('resize', sizeBanner);
function showSharedBanner() {
  const b = $('#sharedBanner');
  if (!S.shared) { b.hidden = true; sizeBanner(); return; }
  b.hidden = false;
  b.replaceChildren(
    el('span', { class: 'grow' }, el('b', { text: 'Shared schedule. ' }), 'You opened a link with a student\'s classes.'),
    OpenHouse.on ? '' : el('button', { class: 'btn small', onclick: () => OpenHouse.start(S.shared) }, 'Open House tour'),
    el('button', { class: 'btn secondary small', onclick: () => {
      if (hasClasses() && !confirm('Replace the classes saved on this device with the shared schedule?')) return;
      S.classes = JSON.parse(JSON.stringify(S.shared)); saveClasses(); closeShared(); nowKey = ''; refresh();
    } }, 'Save to this device'),
    el('button', { class: 'btn ghost small', 'aria-label': 'Close', onclick: closeShared }, '✕'));
  sizeBanner();
}
function closeShared() { S.shared = null; history.replaceState(null, '', location.pathname + location.search); showSharedBanner(); }

/* ---------- rooms, places, and teacher lookup ---------- */
function findRoom(id) { id = String(id || '').trim().replace(/^room\s*/i, ''); return S.map.rooms.find(r => r.id === id) || null; }
function lastName(t) { return t.replace(/^[A-Z]\.\s*/, '').toLowerCase(); }
function findTeacher(q, exact) {
  q = q.trim().toLowerCase().replace(/^(mr|mrs|ms|miss|dr)\.?\s+/, '');
  if (!q) return null;
  for (const r of S.map.rooms) for (const t of r.teachers) {
    const full = t.toLowerCase(), ln = lastName(t);
    if (exact ? (full === q || ln === q) : (ln.startsWith(q) || full.startsWith(q))) return r;
  }
  return null;
}
/* text shown in the From and To boxes */
function epLabel(ep) {
  const E = endpoint(ep); if (!E) return '';
  const r = ep.startsWith('room:') && findRoom(ep.slice(5));
  return r && S.map.showTeacherNames && r.teachers.length ? `${E.name} · ${r.teachers[0]}` : E.name;
}
function endpointOfRoom(id) { return id === 'front' ? 'place:front' : id.startsWith('place:') ? id : 'room:' + id; }
function search(q) {
  q = q.trim().toLowerCase().replace(/^(mr|mrs|ms|miss|dr)\.?\s+/, '').replace(/^room\s*/, '');
  if (!q) return [];
  const out = [], named = [];
  for (const r of S.map.rooms) {
    if (r.id.startsWith(q)) out.push({ ep: 'room:' + r.id, text: `Room ${r.id}${r.name ? ' · ' + r.name : ''}${S.map.showTeacherNames && r.teachers.length ? ' · ' + r.teachers.join(', ') : ''}` });
    else if (S.map.showTeacherNames) for (const t of r.teachers) if (lastName(t).startsWith(q) || t.toLowerCase().startsWith(q)) out.push({ ep: 'room:' + r.id, text: `${t} · Room ${r.id}` });
    if (r.name && r.name.toLowerCase().includes(q) && !out.some(o => o.ep === 'room:' + r.id)) named.push({ ep: 'room:' + r.id, text: `${r.name} · Room ${r.id}` });
  }
  for (const p of S.map.places) if (p.label.toLowerCase().includes(q) || p.search.split(' ').some(w => w.startsWith(q))) out.push({ ep: 'place:' + p.id, text: p.label });
  return out.concat(named).slice(0, 10);
}

/* ---------- graph routing (Dijkstra) ---------- */
const Graph = {
  adj: null,
  build(map) {
    this.adj = {};
    for (const id in map.nodes) this.adj[id] = [];
    for (const [a, b] of map.edges) {
      const w = Math.hypot(map.nodes[a][0] - map.nodes[b][0], map.nodes[a][1] - map.nodes[b][1]);
      this.adj[a].push([b, w]); this.adj[b].push([a, w]);
    }
  },
  shortest(src, dst) {
    const dist = { [src]: 0 }, prev = {}, done = new Set(), q = [[0, src]];
    while (q.length) {
      let bi = 0; for (let i = 1; i < q.length; i++) if (q[i][0] < q[bi][0]) bi = i;
      const [d, u] = q.splice(bi, 1)[0];
      if (done.has(u)) continue; done.add(u);
      if (u === dst) break;
      for (const [v, w] of this.adj[u]) {
        const nd = d + w;
        if (dist[v] === undefined || nd < dist[v]) { dist[v] = nd; prev[v] = u; q.push([nd, v]); }
      }
    }
    if (dist[dst] === undefined) return null;
    const path = [dst]; while (path[0] !== src) path.unshift(prev[path[0]]);
    return { path, length: dist[dst] };
  },
};
function endpoint(ep) {
  if (!ep) return null;
  const [kind, id] = ep.split(':');
  if (kind === 'room') { const r = findRoom(id); return r && { ep, x: r.x, y: r.y, node: r.node, name: `Room ${r.id}`, detail: [r.name, S.map.showTeacherNames ? r.teachers.join(', ') : ''].filter(Boolean).join(' · ') }; }
  const p = S.map.places.find(x => x.id === id);
  return p && { ep, x: p.x, y: p.y, node: p.node, name: p.label, detail: '' };
}
function computeRoute(a, b) {
  const A = endpoint(a), B = endpoint(b);
  if (!A || !B) return null;
  const r = Graph.shortest(A.node, B.node);
  if (!r) return null;
  const pts = [[A.x, A.y], ...r.path.map(id => S.map.nodes[id]), [B.x, B.y]];
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { A, B, pts, len, mins: Math.max(1, Math.round(len * M_PER_PX / WALK_M_PER_S / 60)) };
}
function nearestRestroom(fromEp) {
  let best = null;
  for (const p of S.map.places.filter(p => p.kind === 'restroom')) {
    const r = computeRoute(fromEp, 'place:' + p.id);
    if (r && (!best || r.len < best.len)) best = { ep: 'place:' + p.id, len: r.len };
  }
  return best && best.ep;
}
/* where the student probably is right now (for quick-find routes) */
function currentSpot() {
  const n = now(), st = status(n);
  if (st.state === 'in' && st.row.ep) return st.row.ep;
  if (st.state === 'in') { const r = roomOf(st.row); if (r && findRoom(r)) return 'room:' + r; }
  if (st.state === 'passing') {
    for (let i = st.nextIdx - 1; i >= 0; i--) { if (st.info.rows[i].ep) return st.info.rows[i].ep; const r = roomOf(st.info.rows[i]); if (r && findRoom(r)) return 'room:' + r; }
  }
  return 'place:front';
}

/* ---------- rooms.txt: ID | NAME | TEACHERS (names and teachers shown on the map) ---------- */
function parseRooms(text) {
  const out = {};
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith('#')) continue;
    const [id, name = '', teachers = ''] = line.split('|').map(x => x.trim());
    if (id) out[id] = { name: name || null, teachers: teachers.split(',').map(t => t.trim()).filter(Boolean) };
  }
  return out;
}

/* ---------- the campus drawing (data/campus.json), in the same pixels as map.json ---------- */
const CAMPUS_STYLE = {
  room: { class: '#fdf8f0', pe: '#e6eefa', office: '#edf3e8', library: '#f1eafa', restroom: '#b9b2aa', mpr: '#fff1d1', stage: '#f3dcbc', food: '#fde3d3', storage: '#e8e5e0' },
  area: { paved: ['#efede8', 'none'], grass: ['#bfe0a6', '#8dbb70'], tables: ['#e8d6b2', '#b59a68'], stage: ['#ddd2c1', '#9a8c76'],
    field: ['#c6e3ae', '#8dbb70'], track: ['#e4c7a0', '#b48a5a'], blacktop: ['#c4c0b9', '#9a958d'], courtpad: ['#ebe7df', '#b5afa4'], court: ['#d0756a', '#a1534a'], bcourt: ['#b3aea6', '#fbfaf7'] },
  ink: '#2d2a27', hall: '#dcd8d2', door: '#f6f2ec',
};
function drawCampus(C) {
  const st = CAMPUS_STYLE, g = sv('g', { 'font-family': 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', 'pointer-events': 'none' });
  const pts = (a) => a.map(p => p.join(',')).join(' ');
  for (const a of C.areas || []) {
    const [f, s] = st.area[a.kind] || ['#eee', 'none'];
    g.append(sv('polygon', { points: pts(a.pts), fill: f, stroke: s, 'stroke-width': 6, 'stroke-linejoin': 'round' }));
    if (a.kind === 'bcourt') {   // a basketball court: half-court line, center circle, and a key at each end
      const xs = a.pts.map(p => p[0]), ys = a.pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, kw = (x1 - x0) * 0.32, kh = (y1 - y0) * 0.2;
      const ln = { fill: 'none', stroke: s, 'stroke-width': 4 };
      g.append(sv('line', { x1: x0, y1: cy, x2: x1, y2: cy, ...ln }), sv('circle', { cx, cy, r: kw * 0.6, ...ln }),
        sv('rect', { x: cx - kw / 2, y: y0, width: kw, height: kh, ...ln }), sv('rect', { x: cx - kw / 2, y: y1 - kh, width: kw, height: kh, ...ln }));
    }
    if (a.kind === 'tables') {   // rows of little tables, leaving the middle row free for the label
      const xs = a.pts.map(p => p[0]), ys = a.pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const nx = Math.max(1, Math.floor((x1 - x0) / 90)), ny = Math.max(1, Math.floor((y1 - y0) / 64)), dx = (x1 - x0) / nx, dy = (y1 - y0) / ny;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const cx = x0 + dx * (i + 0.5), cy = y0 + dy * (j + 0.5);
        if (Math.abs(cy - (a.ly ?? -1e9)) < dy * 0.6) continue;
        g.append(sv('rect', { x: cx - 30, y: cy - 12, width: 60, height: 24, rx: 5, fill: '#cdb68a', stroke: s, 'stroke-width': 3 }));
      }
    }
  }
  for (const b of C.buildings) g.append(sv('polygon', { points: pts(b.pts), fill: st.ink, stroke: st.ink, 'stroke-width': 22, 'stroke-linejoin': 'round' }));
  for (const b of C.buildings) g.append(sv('polygon', { points: pts(b.pts), fill: st.hall }));   // overlapping footprints show one outline
  for (const r of C.rooms) {
    if (r.kind === 'steps') {   // stage steps: three nested outlines, open on the stage (right) side
      const xs = r.pts.map(p => p[0]), ys = r.pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      g.append(sv('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, fill: st.room.stage }));
      for (let i = 0; i < 3; i++) { const k = i * 13; g.append(sv('polyline', { points: pts([[x1, y0 + k], [x0 + k, y0 + k], [x0 + k, y1 - k], [x1, y1 - k]]), fill: 'none', stroke: st.ink, 'stroke-width': 3.5, 'stroke-linejoin': 'round' })); }
      continue;
    }
    g.append(sv('polygon', { points: pts(r.pts), fill: st.room[r.kind] || '#fff', stroke: st.ink, 'stroke-width': 5, 'stroke-linejoin': 'round' }));
  }
  for (const d of C.doors || []) {   // a gap in the wall and a thin door swing (two leaves for a double door)
    const w = d.w * 0.6, h = w / (d.d || 1), s = d.s || 1, e = sv('g', { transform: `translate(${d.x} ${d.y}) rotate(${d.a})` });   // 60% size, like the small marks on the school's map
    e.append(sv('rect', { x: -w / 2, y: -15, width: w, height: 30, fill: st.door }));
    const leaf = (x0, dir) => { const x1 = x0 + dir * h; e.append(sv('path', { d: `M${x0} 0 V${s * h} A${h} ${h} 0 0 ${(dir > 0) === (s > 0) ? 0 : 1} ${x1} 0`, fill: 'none', stroke: st.ink, 'stroke-width': 2.5 })); };
    if (d.d) { leaf(-w / 2, 1); leaf(w / 2, -1); } else leaf(-w / 2, 1);
    g.append(e);
  }
  const meas = document.createElement('canvas').getContext('2d');
  const textW = (t, fs, b) => { meas.font = `${b ? 700 : 400} ${fs}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`; return meas.measureText(t).width; };
  const TEACH = 24;   // every teacher name is drawn at this one size; only the room number and room name shrink
  const label = (x, y, lines, maxW, maxH, fixW = maxW, mid = -1) => {   // mid: move this line halfway toward y (where a turned room is widest)   // lines: [text, size, bold, fixed]; shrink until it fits the room
    let k = 1;
    const w = (t, fs, b) => textW(t, fs, b);   // measured, so a long room name never reaches the walls
    const sz = (fs, f) => f ? fs : fs * k;
    for (let i = 0; i < 12; i++) {
      const fw = Math.max(0, ...lines.filter(l => !l[3]).map(([t, fs, b]) => w(t, fs * k, b))), fh = lines.reduce((s, l) => s + sz(l[1], l[3]) * 1.15, 0);
      if (fw <= maxW && fh <= maxH) break;
      k *= 0.9;
    }
    const tot = lines.reduce((s, l) => s + sz(l[1], l[3]) * 1.15, 0);
    let yy = y - tot / 2;
    if (mid >= 0) yy = (yy + y - lines.slice(0, mid).reduce((s, l) => s + sz(l[1], l[3]) * 1.15, 0) - sz(lines[mid][1], lines[mid][3]) * 1.15 / 2) / 2;   // halfway, so the top line stays off the far wall
    for (const [t, fs0, b, f] of lines) {
      const fs = sz(fs0, f);
      yy += fs * 1.15;
      const e = sv('text', { x, y: (yy - fs * 0.25).toFixed(1), 'text-anchor': 'middle', 'font-size': fs.toFixed(1), 'font-weight': b ? 700 : 400, fill: st.ink });
      if (f && textW(t, fs) > fixW) { e.setAttribute('textLength', fixW.toFixed(0)); e.setAttribute('lengthAdjust', 'spacingAndGlyphs'); }
      e.textContent = t; g.append(e);
    }
  };
  const wrap = (text, n) => {   // break a long name into lines of about n letters
    const out = []; let cur = '';
    for (const w of text.split(' ')) { if (cur && (cur + ' ' + w).length > n) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; }
    if (cur) out.push(cur);
    return out;
  };
  for (const r of C.rooms) {
    if (r.icon) {
      g.append(sv('circle', { cx: r.cx, cy: r.cy, r: 23, fill: st.ink }));
      const t = sv('text', { x: r.cx, y: r.cy + 10, 'text-anchor': 'middle', 'font-size': 28, 'font-weight': 700, fill: '#fff' }); t.textContent = r.icon; g.append(t);
      continue;
    }
    const info = S.roomInfo[r.id] || {}, num = /^\d+$/.test(r.id);
    const lines = [];
    if (num) lines.push([r.id, 40, true]);
    if (info.name) for (const l of wrap(info.name, num ? 14 : 12)) lines.push([l, 27, false]);
    if (S.map.showTeacherNames && info.teachers) for (const t of info.teachers) lines.push([t, TEACH, false, true]);
    if (!lines.length) continue;
    const xs = r.pts.map(p => p[0]), ys = r.pts.map(p => p[1]);
    let bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
    let fw = bw, turned = false;   // how wide a teacher name may run
    if (r.pts.length === 4 && Math.abs(r.pts[0][1] - r.pts[1][1]) > 2) {   // a turned room: fit the label inside it, not its box
      const e1 = Math.hypot(r.pts[1][0] - r.pts[0][0], r.pts[1][1] - r.pts[0][1]), e2 = Math.hypot(r.pts[2][0] - r.pts[1][0], r.pts[2][1] - r.pts[1][1]);
      bw = bh = Math.min(e1, e2) * 0.8; fw = Math.min(e1, e2); turned = true;
    }
    if (r.lw) { bw = r.lw + 14; bh = r.lh + 12; fw = bw; }   // an odd-shaped room says how much room its label has
    if (num && info.name && wrap(info.name, 14).some(l => textW(l, 27) * 0.85 > bw - 14)) {   // a name that would shrink a lot on one line: one word a line
      const nl = wrap(info.name, 1).map(l => [l, 27, false]);
      lines.splice(1, lines.filter(l => !l[2] && !l[3]).length, ...nl);
    }
    const ti = lines.findIndex(l => l[3]);   // in a turned room, one teacher name sits across the middle, where the room is widest
    label(r.cx, r.cy, lines, bw - 14, bh - 12, fw - 22, turned && ti >= 0 && ti === lines.length - 1 ? ti : -1);   // teacher names keep about 11 px from each wall (squeezed sideways, never smaller)
  }
  for (const a of C.areas || []) if (a.label) {
    const t = sv('text', { x: a.lx, y: a.ly + 10, 'text-anchor': 'middle', 'font-size': 30, 'font-style': 'italic', 'font-weight': 600, fill: '#4b453e' }); t.textContent = a.label; g.append(t);
  }
  for (const m of C.marks || []) {
    if (m.kind === 'redtables') for (const [dx, dy] of [[-34, -14], [6, -14], [-14, 18]]) g.append(sv('rect', { x: m.x + dx, y: m.y + dy, width: 30, height: 22, rx: 4, fill: '#c62828', stroke: st.ink, 'stroke-width': 3 }));
    else {
      g.append(sv('rect', { x: m.x - 22, y: m.y - 20, width: 44, height: 36, rx: 5, fill: '#3d6fb6', stroke: st.ink, 'stroke-width': 3 }));
      const q = sv('text', { x: m.x, y: m.y + 9, 'text-anchor': 'middle', 'font-size': 28, 'font-weight': 700, fill: '#fff' }); q.textContent = '?'; g.append(q);
    }
    const right = m.side === 'right';
    const t = sv('text', { x: right ? m.x + 34 : m.x, y: right ? m.y + 9 : m.y + 60, 'text-anchor': right ? 'start' : 'middle', 'font-size': 26, 'font-style': 'italic', 'font-weight': 600, fill: '#4b453e' }); t.textContent = m.label; g.append(t);
  }
  const box = (all) => [[Math.min(...all.map(p => p[0])) - 40, Math.min(...all.map(p => p[1])) - 40], [Math.max(...all.map(p => p[0])) + 40, Math.max(...all.map(p => p[1])) + 80]];
  const SPORTS = ['field', 'track', 'blacktop', 'courtpad', 'court', 'bcourt'];
  S.campusBox = box([...C.buildings, ...(C.areas || [])].flatMap(b => b.pts));   // the whole campus, sports areas too (the ⤢ button)
  S.schoolBox = box([...C.buildings, ...(C.areas || []).filter(a => !SPORTS.includes(a.kind))].flatMap(b => b.pts));   // the opening view: just the school
  return g;
}

/* ---------- Map view ---------- */
const MapView = {
  built: false, from: null, to: null, spot: null, vb: null,
  build() {
    if (this.built) return; this.built = true;
    const v = $('#view-map'), m = S.map, W = m.image.width, H = m.image.height;
    this.ohbar = el('div', { class: 'ohbar', hidden: true });
    const input = el('input', { type: 'search', placeholder: S.map.showTeacherNames ? 'Teacher last name, room, or place' : 'Room number or place', 'aria-label': 'Search the map', autocomplete: 'off', enterkeyhint: 'search' });
    const results = el('ul', { class: 'results', hidden: true });
    const pick = (ep) => { results.hidden = true; input.value = ''; input.blur(); this.go(ep); };
    input.addEventListener('input', () => {
      const hits = search(input.value);
      results.replaceChildren(...hits.map(h => el('li', {}, el('button', { onclick: () => pick(h.ep) }, h.text))));
      if (!hits.length && input.value.trim()) results.append(el('li', {}, el('button', { disabled: true }, 'No match. Try a room number or a last name.')));
      results.hidden = !input.value.trim();
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const h = search(input.value)[0]; if (h) pick(h.ep); } if (e.key === 'Escape') { results.hidden = true; } });
    const chips = [['Counselors', 'place:counselors'], ['Library', 'place:library'], ['Nurse', 'place:nurse'], ['Front Office', 'place:office'], ['Restroom', 'restroom'], ['Gym', 'place:gym'], ['MPR', 'place:mpr'], ['Cafeteria', 'place:cafeteria'], ['ASB', 'place:asb']];
    const chipRow = el('div', { class: 'chips', role: 'group', 'aria-label': 'Quick find' }, chips.map(([label, ep]) => el('button', { onclick: () => this.go(ep) }, label)));
    /* From and To: type to search, with one suggestion list under both boxes */
    const ftList = el('ul', { class: 'results', id: 'ft-list', role: 'listbox', hidden: true });
    let active = null;
    const defaults = () => ['place:front', ...S.map.places.filter(p => p.id !== 'front' && p.kind !== 'restroom').map(p => 'place:' + p.id)].map(ep => ({ ep, text: endpoint(ep).name }));
    const hide = () => { ftList.hidden = true; for (const c of [this.fromIn, this.toIn]) c.setAttribute('aria-expanded', 'false'); };
    const pickFT = (which, ep) => { hide(); active = null; this[which].blur(); this.route(which === 'fromIn' ? ep : this.from, which === 'toIn' ? ep : this.to); };
    const list = (which) => {
      const inp = this[which], q = inp.value.trim(), cur = which === 'fromIn' ? this.from : this.to;
      const hits = !q || (cur && q === epLabel(cur)) ? defaults() : search(q);
      ftList.replaceChildren(
        ...(!q ? [el('li', { class: 'hint', text: S.map.showTeacherNames ? 'Type a last name, room, or place' : 'Type a room number or place' })] : []),
        ...hits.map(h => el('li', {}, el('button', { type: 'button', role: 'option', onmousedown: (e) => e.preventDefault(), onclick: () => pickFT(which, h.ep) }, h.text))));
      if (!hits.length) ftList.append(el('li', {}, el('button', { disabled: true }, 'No match. Try a room number or a last name.')));
      ftList.hidden = false; inp.setAttribute('aria-expanded', 'true');
    };
    const combo = (which, label) => {
      const inp = el('input', { type: 'text', placeholder: S.map.showTeacherNames ? 'Teacher, room, or place' : 'Room or place', 'aria-label': `${label} (type to search)`, role: 'combobox', 'aria-autocomplete': 'list', 'aria-controls': 'ft-list', 'aria-expanded': 'false', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'go' });
      this[which] = inp;
      inp.addEventListener('focus', () => { active = which; results.hidden = true; inp.select(); list(which); });
      inp.addEventListener('input', () => list(which));
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); const q = inp.value.trim(); if (!q) { pickFT(which, null); return; } const h = search(q)[0]; if (h) pickFT(which, h.ep); }
        if (e.key === 'Escape') { hide(); inp.blur(); }
      });
      inp.addEventListener('blur', () => setTimeout(() => {
        if (document.activeElement === inp || active !== which) return;
        active = null; hide();
        if (!inp.value.trim() && (which === 'fromIn' ? this.from : this.to)) pickFT(which, null);   // emptied the box: clear that end
        else this.sync();
      }, 150));
      return el('label', { class: 'ft' }, el('span', { class: 'ft-tag', 'aria-hidden': 'true' }, label), inp);
    };
    const swap = el('button', { class: 'swap', type: 'button', 'aria-label': 'Swap start and end', onclick: () => this.route(this.to, this.from) }, '⇅');
    const bar = el('div', { class: 'mapbar' }, el('div', { class: 'search' }, input, results), chipRow,
      el('div', { class: 'fromto' }, el('div', { class: 'ft-fields' }, combo('fromIn', 'From'), combo('toIn', 'To')), swap, ftList));

    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Campus map' });
    svg.append(sv('rect', { x: -5000, y: -5000, width: W + 10000, height: H + 10000, fill: '#fff' }));
    if (S.campus) svg.append(drawCampus(S.campus));
    else svg.append(sv('image', { href: m.image.src, x: 0, y: 0, width: W, height: H }));   // old picture, only if campus.json failed
    this.dbg = sv('g'); this.layer = sv('g'); svg.append(this.dbg, this.layer);
    this.svg = svg;
    this.info = el('div', { class: 'infobar', hidden: true, 'aria-live': 'polite' });
    const zoom = el('div', { class: 'zoom' },
      el('button', { 'aria-label': 'Zoom in', onclick: () => this.zoomBy(0.7) }, '+'),
      el('button', { 'aria-label': 'Zoom out', onclick: () => this.zoomBy(1 / 0.7) }, '−'),
      el('button', { 'aria-label': 'Show whole campus', onclick: () => this.whole() }, '⤢'));
    this.wrap = el('div', { class: 'mapwrap' }, svg, zoom, this.info);
    v.append(this.ohbar, bar, this.wrap);
    this.vb = { x: 0, y: 0, w: W, h: H };
    this.panzoom();
    if (isLocalDev && params.get('debug') === 'graph') this.drawDebug();
    document.addEventListener('click', (e) => { if (!bar.contains(e.target)) results.hidden = true; });
  },
  whole() { this.fit(S.campusBox || [[0, 0], [S.map.image.width, S.map.image.height]], 0, 4); },
  setVB() { const b = this.vb; this.svg.setAttribute('viewBox', `${b.x} ${b.y} ${b.w} ${b.h}`); },
  scale() { const r = this.svg.getBoundingClientRect(); return Math.max(this.vb.w / r.width, this.vb.h / r.height) || 1; },
  toSvg(cx, cy) { const p = new DOMPoint(cx, cy).matrixTransform(this.svg.getScreenCTM().inverse()); return [p.x, p.y]; },
  zoomAt(f, cx, cy) {
    const W = S.map.image.width, nw = Math.min(Math.max(this.vb.w * f, 350), W * 1.6), k = nw / this.vb.w;
    const [px, py] = this.toSvg(cx, cy);
    this.vb = { x: px - (px - this.vb.x) * k, y: py - (py - this.vb.y) * k, w: this.vb.w * k, h: this.vb.h * k };
    this.setVB();
  },
  zoomBy(f) { const r = this.svg.getBoundingClientRect(); this.zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); },
  /* show pts in the part of the map not covered by the zoom buttons or the info card;
     minSpan is the narrowest stretch of map (in map pixels) to show, so one room is not blown up */
  fit(pts, minSpan = 700, edge = null) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const r = this.svg.getBoundingClientRect(), W = r.width || 1, H = r.height || 1;
    if (edge === null) edge = Math.round(Math.max(28, Math.min(64, W * 0.065)));   // wider margin on wide screens so the room around a pin shows
    const insL = edge, insT = edge, insR = edge + (W > 420 ? 50 : 54);
    const insB = edge + (this.info.hidden ? 0 : this.info.getBoundingClientRect().height + 10);
    const fw = Math.max(W - insL - insR, 80), fh = Math.max(H - insT - insB, 80);
    const s = Math.max((x1 - x0) / fw, (y1 - y0) / fh, minSpan / Math.min(fw, fh * 1.4));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    this.vb = { x: cx - (insL + fw / 2) * s, y: cy - (insT + fh / 2) * s, w: W * s, h: H * s };
    this.setVB();
  },
  panzoom() {
    const svg = this.svg, pts = new Map();
    let last = null, moved = 0;
    svg.addEventListener('pointerdown', (e) => { try { svg.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ } pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; last = null; });
    svg.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size === 1) {
        const s = this.scale(), dx = e.clientX - prev[0], dy = e.clientY - prev[1];
        moved += Math.abs(dx) + Math.abs(dy);
        this.vb.x -= dx * s; this.vb.y -= dy * s; this.setVB();
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
        if (last) {
          this.zoomAt(last.d / d, mx, my);
          const s = this.scale(); this.vb.x -= (mx - last.mx) * s; this.vb.y -= (my - last.my) * s; this.setVB();
        }
        last = { d, mx, my }; moved += 99;
      }
    });
    const up = (e) => {
      if (pts.size === 1 && moved < 8 && e.type === 'pointerup') this.tap(e.clientX, e.clientY);
      pts.delete(e.pointerId); if (pts.size < 2) last = null;
    };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(Math.exp(e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
  },
  tap(cx, cy) {
    const [x, y] = this.toSvg(cx, cy), lim = 34 * this.scale();
    let best = null;
    for (const r of S.map.rooms) { const d = Math.hypot(r.x - x, r.y - y); if (d < lim && (!best || d < best.d)) best = { d, ep: 'room:' + r.id }; }
    for (const p of S.map.places) { const d = Math.hypot(p.x - x, p.y - y); if (d < lim && (!best || d < best.d)) best = { d, ep: 'place:' + p.id }; }
    if (best) this.locate(best.ep);
  },
  /* search, chip, or map tap: highlight it only; the From and To boxes stay as they are */
  locate(ep) {
    const E = endpoint(ep); if (!E) return;
    this.spot = ep;
    this.draw(null, E);
    this.info.hidden = false;
    const from = this.from && this.from !== ep ? this.from : (currentSpot() === ep ? 'place:front' : currentSpot());
    this.info.replaceChildren(el('div', { class: 'title', text: E.name }), E.detail ? el('div', { class: 'small muted', text: E.detail }) : '',
      el('div', { class: 'row' },
        el('button', { class: 'btn small', onclick: () => this.route(from, ep) }, `Directions from ${endpoint(from).name === 'Front of campus' ? 'the front of campus' : endpoint(from).name}`),
        el('button', { class: 'btn secondary small', onclick: () => this.route(ep, this.to && this.to !== ep ? this.to : null) }, 'Start here')));
    this.fit([[E.x, E.y]], 1000);
  },
  go(ep) {
    if (ep === 'restroom') ep = nearestRestroom(this.from || currentSpot());
    this.locate(ep);
  },
  sync() { this.fromIn.value = epLabel(this.from); this.toIn.value = epLabel(this.to); },
  route(a, b, extra) {
    this.build();
    this.from = a || null; this.to = b || null; this.spot = null; this.sync();
    if (!a || !b) {
      this.layer.replaceChildren();
      if (a) {   // only a start: show it and say what to do next
        const E = endpoint(a); this.draw(null, null, E); this.info.hidden = false;
        this.info.replaceChildren(el('div', { class: 'title', text: `Start: ${E.name}` }), el('div', { class: 'small muted', text: 'Now type where to go in the To box, or tap a room.' }));
        this.fit([[E.x, E.y]], 1000);
      } else if (b) { this.locate(b); this.spot = null; }
      else this.info.hidden = true;
      return;
    }
    const R = computeRoute(a, b);
    if (!R) { this.info.hidden = false; this.info.textContent = 'No route found.'; return; }
    this.draw(R, R.B, R.A);
    this.info.hidden = false;
    this.info.replaceChildren(
      el('div', { class: 'title', text: a === b ? `You're already at ${R.B.name}` : `${R.A.name} → ${R.B.name}` }),
      el('div', { class: 'small muted', text: [R.B.detail, a === b ? '' : `About ${R.mins} min walk`].filter(Boolean).join(' · ') }),
      ...(extra ? [extra] : []));
    this.fit(R.pts);
  },
  draw(R, end, start) {
    const L = this.layer; L.replaceChildren();
    if (R && R.pts.length > 1) {
      const d = R.pts.map(p => p.join(',')).join(' ');
      L.append(sv('polyline', { points: d, class: 'route-casing' }), sv('polyline', { points: d, class: 'route-solid' }), sv('polyline', { points: d, class: 'route-line' }));
    }
    if (start && (!end || start.ep !== end.ep)) L.append(sv('circle', { cx: start.x, cy: start.y, r: 24, class: 'pin-start' }));
    if (end) L.append(sv('circle', { cx: end.x, cy: end.y, r: 40, class: 'pulse' }), sv('circle', { cx: end.x, cy: end.y, r: 26, class: 'pin-end' }));
  },
  clear() { this.from = this.to = this.spot = null; this.layer && this.layer.replaceChildren(); this.info && (this.info.hidden = true); this.fromIn && this.sync(); },
  drawDebug() {
    const m = S.map, g = this.dbg;
    for (const [a, b] of m.edges) g.append(sv('line', { x1: m.nodes[a][0], y1: m.nodes[a][1], x2: m.nodes[b][0], y2: m.nodes[b][1], class: 'dbg-edge' }));
    for (const r of [...m.rooms, ...m.places]) g.append(sv('line', { x1: r.x, y1: r.y, x2: m.nodes[r.node][0], y2: m.nodes[r.node][1], class: 'dbg-link' }));
    for (const id in m.nodes) g.append(sv('circle', { cx: m.nodes[id][0], cy: m.nodes[id][1], r: 9, class: 'dbg-node' }));
  },
  /* default view when the Map tab opens with nothing picked: today's next leg */
  autoShow() {
    if (this.to || this.from || this.spot || OpenHouse.on) return;
    const n = now(), st = status(n);
    let leg = null;
    if (st.state === 'before' || st.state === 'passing') leg = legFor(st.info.rows, st.nextIdx);
    else if (st.state === 'in' && st.nextIdx >= 0) leg = legFor(st.info.rows, st.nextIdx);
    if (leg && (leg.place || findRoom(leg.to))) this.route(endpointOfRoom(leg.from), endpointOfRoom(leg.to));
    else this.fit(S.schoolBox || S.campusBox || [[0, 0], [S.map.image.width, S.map.image.height]], 0, 4);
  },
};

/* ---------- Open House mode: front of campus, then Period 1 to 6 ---------- */
const OpenHouse = {
  on: false, stops: [], i: 0,
  start(c) {
    const stops = [{ ep: 'place:front', title: 'Start', what: 'Front of campus' }];
    c.p.forEach((x, k) => { if (x.room && findRoom(x.room)) stops.push({ ep: 'room:' + x.room.trim(), title: `Period ${k + 1}`, what: [x.name, 'Room ' + x.room, x.teacher].filter(Boolean).join(' · ') }); });
    this.stops = stops; this.i = stops.length > 1 ? 1 : 0; this.on = true;
    showTab('map'); this.show(); showSharedBanner();
  },
  show() {
    const bar = MapView.ohbar, s = this.stops[this.i];
    bar.hidden = false;
    bar.replaceChildren(
      el('button', { 'aria-label': 'Previous stop', disabled: this.i === 0, onclick: () => { this.i--; this.show(); } }, '‹'),
      el('div', { class: 'grow' }, el('div', { class: 'step', text: `Open House · ${s.title}` }), el('div', { class: 'what', text: s.what })),
      el('button', { 'aria-label': 'Next stop', disabled: this.i === this.stops.length - 1, onclick: () => { this.i++; this.show(); } }, '›'),
      el('button', { 'aria-label': 'Exit Open House mode', onclick: () => this.stop() }, '✕'));
    const prev = this.i > 0 ? this.stops[this.i - 1].ep : null;
    const missing = this.stops.length === 1 ? el('div', { class: 'small', text: 'No rooms in this schedule match the map yet.' }) : null;
    if (prev) MapView.route(prev, s.ep, el('div', { class: 'small', text: `Stop ${this.i} of ${this.stops.length - 1}${this.i < this.stops.length - 1 ? ' · tap › for the next class' : ' · last class'}` }));
    else { MapView.route(null, s.ep); if (missing) MapView.info.append(missing); }
  },
  stop() { this.on = false; MapView.ohbar.hidden = true; MapView.clear(); MapView.autoShow(); showSharedBanner(); },
};

/* ---------- projector countdown (teacher mode trial): a full-screen clock for the classroom screen ---------- */
const Projector = {
  box: null, lock: null,
  open() {
    if (!this.box) {
      this.box = el('div', { class: 'proj', role: 'dialog', 'aria-label': 'Projector countdown' });
      document.body.append(this.box);
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.box && !this.box.hidden) this.close(); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden && this.box && !this.box.hidden) this.wake(); });
      /* in full screen the browser keeps Esc for itself and only leaves full screen, so leaving full screen closes the projector too */
      for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { if (!(document.fullscreenElement || document.webkitFullscreenElement) && this.box && !this.box.hidden) this.close(); });
    }
    this.box.hidden = false; document.body.classList.add('proj-on');
    this.key = ''; this.render();
    const fs = this.box.requestFullscreen || this.box.webkitRequestFullscreen;
    if (fs) try { const p = fs.call(this.box); if (p && p.catch) p.catch(() => {}); } catch (e) { /* not allowed: the overlay still fills the window */ }
    this.wake();
  },
  async wake() { try { if ('wakeLock' in navigator) this.lock = await navigator.wakeLock.request('screen'); } catch (e) { /* the screen may still dim */ } },
  close() {
    this.box.hidden = true; document.body.classList.remove('proj-on');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    if (this.lock) { this.lock.release().catch(() => {}); this.lock = null; }
  },
  render() {
    if (!this.box || this.box.hidden) return;
    const n = now(), st = status(n), info = st.info;
    let top = '', big = '', count = null, label = '', frac = null, next = '';
    const cname = (r) => { const c = r && classFor(r); return c && c.name ? ' · ' + c.name : ''; };
    if (st.state === 'in') {
      top = (info.rainy ? '☂ Rainy ' : '') + (info.rotation ? `${info.code} Block Day` : SCHED_SHORT[info.key]);
      big = st.row.label + cname(st.row); count = st.left; label = `left · ends at ${fmtTime(st.row.end)}`; frac = st.frac;
      if (st.nextRow) next = `Next: ${st.nextRow.label}${cname(st.nextRow)} at ${fmtTime(st.nextRow.start)}`;
      else next = `School ends at ${fmtTime(st.row.end)}`;
    } else if (st.state === 'passing' || st.state === 'before') {
      top = st.state === 'before' ? 'Before school' : 'Passing period';
      big = `${st.nextRow.label}${cname(st.nextRow)}`; count = st.until; label = `starts at ${fmtTime(st.nextRow.start)}`; frac = st.state === 'passing' ? st.frac : null;
    } else {
      top = st.state === 'off' ? fmtDate(n.date) : 'School is out'; big = st.state === 'off' ? st.info.reason : 'See you next school day!';
    }
    const key = [top, big, label, next].join('|');
    if (key !== this.key) {
      this.key = key;
      this.box.replaceChildren(...[
        el('button', { class: 'proj-x', 'aria-label': 'Close projector countdown', onclick: () => this.close() }, '✕ Close'),
        el('div', { class: 'proj-top', text: top }),
        el('div', { class: 'proj-big', text: big }),
        count != null ? el('div', { class: 'proj-count', 'data-bind': 'pc' }) : el('div', { class: 'proj-count', 'data-bind': 'clock' }),
        el('div', { class: 'proj-label', text: count != null ? label : 'Current time' }),
        frac != null ? el('div', { class: 'bar proj-bar' }, el('div', { 'data-bind': 'pbar' })) : null,
        next ? el('div', { class: 'proj-next', text: next }) : null,
        el('div', { class: 'proj-clock', 'data-bind': 'now' })].filter(Boolean));
    }
    const pc = $('[data-bind=pc]', this.box), clk = $('[data-bind=clock]', this.box), bar = $('[data-bind=pbar]', this.box);
    if (pc) pc.textContent = fmtClock(count);
    if (clk) clk.textContent = fmtTime(n.secs);
    if (bar) bar.style.width = (frac * 100).toFixed(1) + '%';
    $('[data-bind=now]', this.box).textContent = count != null ? 'Now ' + fmtTime(n.secs) : '';
  },
};

/* iPhone: when the keyboard closes, Safari can leave the map screen pushed up
   (top under the status bar, tab bar floating above the bottom), so put it back */
let lastTouch = Date.now();
for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, () => { lastTouch = Date.now(); }, { passive: true, capture: true });
function unshift() {
  const a = document.activeElement;
  if (S.tab === 'map' && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && (window.scrollY || document.documentElement.scrollTop)) window.scrollTo(0, 0);
}
document.addEventListener('focusout', () => setTimeout(unshift, 120));
if (window.visualViewport) visualViewport.addEventListener('resize', () => setTimeout(unshift, 120));

/* ---------- tabs ---------- */
function showTab(tab) {
  S.tab = tab;
  for (const b of document.querySelectorAll('.tabs button')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  for (const t of ['now', 'bells', 'classes', 'map']) $('#view-' + t).hidden = t !== tab;
  document.body.classList.toggle('on-map', tab === 'map');
  if (tab === 'now') renderNow(true);
  if (tab === 'bells') renderBells();
  if (tab === 'classes') renderClasses();
  if (tab === 'map') { MapView.build(); setTimeout(() => MapView.autoShow(), 0); }
  if (tab !== 'map') window.scrollTo(0, 0);
}
function refresh() { renderHeader(); if (S.tab === 'now') renderNow(true); if (S.tab === 'bells') renderBells(); showSharedBanner(); }

/* ---------- start ---------- */
async function init() {
  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => { if (b.dataset.tab !== 'map' && OpenHouse.on) OpenHouse.on = false, MapView.ohbar.hidden = true, MapView.clear(), showSharedBanner(); showTab(b.dataset.tab); });
  $('#homeBtn').addEventListener('click', () => document.querySelector('.tabs button[data-tab="now"]').click());
  try {
    const opt = (u) => getText(u).catch(() => null);   // the map drawing and room list are extras: the app runs without them
    const [bells, cal, map, campus, rooms] = await Promise.all([getText('data/bells.json'), getText('data/calendar.txt'), getText('data/map.json'), opt('data/campus.json'), opt('data/rooms.txt')]);
    S.bells = JSON.parse(bells); S.cal = parseCalendar(cal); S.map = JSON.parse(map);
    try { S.campus = campus && JSON.parse(campus); } catch (e) { S.campus = null; }
    S.roomInfo = rooms ? parseRooms(rooms) : {};
    for (const r of S.map.rooms) { const i = S.roomInfo[r.id]; if (i) { r.name = i.name; r.teachers = i.teachers; } }
  } catch (e) {
    $('#view-now').replaceChildren(el('div', { class: 'card' }, el('p', { text: 'Could not load the schedule. Check your connection and try again.' }), el('pre', { class: 'small muted', text: String(e) })));
    return;
  }
  Graph.build(S.map);
  S.shared = readShared();
  showSharedBanner();
  renderHeader();
  const start = params.get('tab');
  showTab(['now', 'bells', 'classes', 'map'].includes(start) ? start : 'now');
  if (S.shared && params.get('tab') !== 'classes') OpenHouse.start(S.shared);
  setInterval(() => { renderHeader(); if (S.tab === 'now') renderNow(); Projector.render(); }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  window.addEventListener('hashchange', () => { const sh = readShared(); if (sh) { S.shared = sh; showSharedBanner(); OpenHouse.start(sh); } });
}
if ('serviceWorker' in navigator && !(isLocalDev && params.has('nosw'))) {
  window.addEventListener('load', async () => {
    let reg;
    try { reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); } catch (e) { return; }
    /* an installed app can stay open for days: look for a new version when it comes back to the front
       and every 30 minutes; a failed check changes nothing, and the app keeps the version it has */
    const check = () => { if (navigator.onLine !== false) reg.update().catch(() => {}); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    window.addEventListener('online', check);
    setInterval(check, 30 * 60 * 1000);
  });
  /* a new version finished downloading: reload into it, but never while someone is typing or on a tour */
  let pending = false;
  const busy = () => { const a = document.activeElement; return OpenHouse.on || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
  const apply = () => { if (pending && !busy()) { pending = false; location.reload(); } };
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { pending = true; if (document.hidden) apply(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) apply(); });
  setInterval(() => { if (pending && Date.now() - lastTouch > 5 * 60000) apply(); }, 15000);
}
init();
