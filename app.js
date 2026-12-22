/* CarryBee Express delivery dashboard. Plain JavaScript, no libraries. Data comes from data.js (CB). */
'use strict';
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CITIES = CB.cities, REASONS = CB.reasons;
const STATUS = [
  { key: 'Delivered', fill: 'var(--s-del)' },
  { key: 'Returned', fill: 'var(--s-ret)' },
  { key: 'Lost', fill: 'var(--s-lost)' }
];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------- data preparation ----------
// Times are read as plain clock times (no time zone), so hours never shift with the viewer's location.
const utc = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16), +s.slice(17, 19));
const ORD = CB.orders.map(o => {
  const hrs = (utc(o[7]) - utc(o[6])) / 3.6e6, same = o[4] === o[5], allowed = same ? 24 : 48;
  return { id: o[0], st: o[1], cust: o[2], dm: o[3], pc: o[4], dc: o[5], day: o[7].slice(0, 10), hrs, same, allowed, breach: hrs > allowed, reason: o[8], mismatch: CB.cust[o[2]] !== o[5] };
});
const addDays = (d, n) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * 864e5).toISOString().slice(0, 10);
const dayDiff = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 864e5);
const DAYS = ORD.map(o => o.day).sort();
const FIRST = DAYS[0], LATEST = DAYS[DAYS.length - 1];
const fmtDay = d => MON[+d.slice(5, 7) - 1] + ' ' + (+d.slice(8, 10));
const pct = (x, d = 1) => isFinite(x) ? (100 * x).toFixed(d) + '%' : '—';
const num = x => x.toLocaleString('en-US');
const manName = id => CB.men[id] ? CB.men[id][0] : '#' + id;

// ---------- metrics (same rules as the SQL queries) ----------
function summary(list) {
  const n = list.length, c = [0, 0, 0];
  let breach = 0;
  for (const o of list) { c[o.st]++; if (o.breach) breach++; }
  const byDay = {};
  for (const o of list) { const d = byDay[o.day] || (byDay[o.day] = [0, 0]); d[0]++; if (o.st === 1) d[1]++; }
  const ratios = Object.values(byDay).map(d => d[1] / d[0]);
  const hrs = list.map(o => o.hrs).sort((a, b) => a - b);
  const med = n ? (n % 2 ? hrs[(n - 1) / 2] : (hrs[n / 2 - 1] + hrs[n / 2]) / 2) : NaN;
  return { n, del: c[0], ret: c[1], lost: c[2], breach, breachDel: list.filter(o => o.breach && o.st === 0).length,
    avgDailyRet: ratios.length ? ratios.reduce((a, b) => a + b, 0) / ratios.length : NaN, days: ratios.length,
    med, avg: n ? hrs.reduce((a, b) => a + b, 0) / n : NaN };
}
function repeatCustomers(list, end) {
  const start = addDays(end, -6), m = {};
  for (const o of list) if (o.day >= start && o.day <= end) { const r = m[o.cust] || (m[o.cust] = [0, 0, 0]); r[o.st]++; }
  return { start, end, rows: Object.entries(m).map(([id, c]) => ({ id: +id, n: c[0] + c[1] + c[2], del: c[0], ret: c[1] }))
    .filter(r => r.n > 1).sort((a, b) => b.n - a.n || a.id - b.id) };
}
function topMen(list) {
  const m = {};
  for (const o of list) if (o.st === 0) { const k = o.dc + '|' + o.dm; m[k] = (m[k] || 0) + 1; }
  const byCity = {};
  for (const [k, v] of Object.entries(m)) { const [c, d] = k.split('|').map(Number); (byCity[c] || (byCity[c] = [])).push({ dm: d, n: v }); }
  const out = [];
  for (const c of Object.keys(byCity).map(Number).sort((a, b) => CITIES[a].localeCompare(CITIES[b]))) {
    const arr = byCity[c].sort((a, b) => b.n - a.n || a.dm - b.dm);
    arr.forEach(r => { r.rank = 1 + arr.filter(x => x.n > r.n).length; });
    arr.filter(r => r.rank <= 3).forEach(r => out.push({ city: c, ...r }));
  }
  return out;
}
function riskMen(list) {
  const m = {};
  for (const o of list) { const r = m[o.dm] || (m[o.dm] = [0, 0]); r[0]++; if (o.st === 1) r[1]++; }
  return Object.entries(m).map(([id, [n, ret]]) => {
    const man = CB.men[id];
    return { id: +id, name: man[0], area: CITIES[man[1]], tenure: dayDiff(man[2], LATEST), n, ret, rr: ret / n };
  }).filter(r => r.tenure > 30 && r.rr > 0.2).sort((a, b) => b.rr - a.rr || a.id - b.id);
}
const mismatchCustomers = list => new Set(list.filter(o => o.mismatch).map(o => o.cust)).size;

// ---------- state & filters ----------
const state = { from: FIRST, to: LATEST, preset: 'all', city: '', route: '' };
$('city').innerHTML = '<option value="">All cities</option>' + CITIES.map((c, i) => `<option value="${i}">${esc(c)}</option>`).join('');
['from', 'to'].forEach(id => { $(id).min = FIRST; $(id).max = LATEST; });
function filtered(ignoreCity) {
  return ORD.filter(o => o.day >= state.from && o.day <= state.to
    && (ignoreCity || state.city === '' || o.dc === +state.city)
    && (state.route === '' || (state.route === 'same') === o.same));
}
function setPreset(p) {
  state.preset = p;
  state.to = LATEST;
  state.from = p === 'all' ? FIRST : addDays(LATEST, -(+p - 1));
  render();
}
$('presets').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) setPreset(b.dataset.p); });
$('from').addEventListener('change', e => { if (e.target.value) { state.from = e.target.value < FIRST ? FIRST : e.target.value; if (state.from > state.to) state.to = state.from; state.preset = ''; render(); } });
$('to').addEventListener('change', e => { if (e.target.value) { state.to = e.target.value > LATEST ? LATEST : e.target.value; if (state.to < state.from) state.from = state.to; state.preset = ''; render(); } });
$('city').addEventListener('change', e => { state.city = e.target.value; render(); });
$('route').addEventListener('change', e => { state.route = e.target.value; render(); });
$('reset').addEventListener('click', () => { state.city = ''; state.route = ''; setPreset('all'); });

// ---------- theme ----------
const root = document.documentElement;
try { const t = localStorage.getItem('cb.theme'); if (t) root.dataset.theme = t; } catch (e) {}
$('theme').addEventListener('click', () => {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('cb.theme', root.dataset.theme); } catch (e) {}
});

// ---------- tooltip ----------
const tip = $('tip');
function showTip(html, e) {
  tip.innerHTML = html; tip.style.opacity = 1;
  const r = tip.getBoundingClientRect();
  let x = e.clientX + 14, y = e.clientY + 14;
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14;
  tip.style.left = Math.max(8, x) + 'px'; tip.style.top = Math.max(8, y) + 'px';
}
const hideTip = () => { tip.style.opacity = 0; };
const tipRow = (label, value, fill) => `<div class="r"><span>${fill ? `<i class="dot" style="background:${fill}"></i>` : ''}${esc(label)}</span><span>${value}</span></div>`;
function hover(viz, onEnter) {
  viz.addEventListener('pointermove', e => {
    const t = e.target.closest('[data-t]');
    if (!t || !viz._tips) { hideTip(); onEnter && onEnter(viz, null); return; }
    showTip(viz._tips[+t.dataset.t], e); onEnter && onEnter(viz, t);
  });
  viz.addEventListener('pointerleave', () => { hideTip(); onEnter && onEnter(viz, null); });
}

// ---------- svg helpers ----------
function niceMax(v, ticks = 4) {
  if (v <= 0) return { max: 1, step: 1 };
  const raw = v / ticks, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  return { max: Math.ceil(v / step) * step, step };
}
// rectangle with rounded corners only on the data end (top for columns, right for bars)
function topRound(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h));
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function rightRound(x, y, w, h, r) {
  r = Math.max(0, Math.min(r, h / 2, w));
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}
function mount(viz, h, label, build) {
  const w = Math.max(280, viz.clientWidth || 600), tips = [];
  const body = build(w, tips);
  viz.innerHTML = body === null ? '<p class="empty">No orders match these filters.</p>'
    : `<svg viewBox="0 0 ${w} ${h}" height="${h}" role="img" aria-label="${esc(label)}">${body}</svg>`;
  viz._tips = tips;
}

// ---------- table view for each chart ----------
function tableHTML(t) {
  return `<table><thead><tr>${t.head.map((h, i) => `<th class="${t.num && t.num[i] ? 'n' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${
    t.rows.length ? t.rows.map(r => `<tr>${r.map((c, i) => `<td class="${t.num && t.num[i] ? 'n' : ''}">${c}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${t.head.length}">No orders match these filters.</td></tr>`}</tbody></table>`;
}
document.querySelectorAll('[data-chart]').forEach(card => {
  const btn = card.querySelector('.tbtn');
  const tw = document.createElement('div'); tw.className = 'tablewrap'; tw.hidden = true; card.appendChild(tw);
  card._tw = tw;
  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', on); btn.textContent = on ? 'Chart' : 'Table';
    card.querySelectorAll('.viz,.legend').forEach(v => { v.hidden = on; });
    tw.hidden = !on; if (on && card._table) tw.innerHTML = tableHTML(card._table);
  });
});
function setTable(name, t) {
  const card = document.querySelector(`[data-chart="${name}"]`); card._table = t;
  if (!card._tw.hidden) card._tw.innerHTML = tableHTML(t);
}

// ---------- KPI tiles ----------
function renderKpis(s) {
  const tile = (lab, val, det, fill) => `<div class="kpi"><div class="lab">${fill ? `<i class="dot" style="background:${fill}"></i>` : ''}${lab}</div><div class="val">${val}</div><div class="det">${det}</div></div>`;
  $('kpis').innerHTML = [
    tile('Total orders', num(s.n), `${s.days} delivery days`),
    tile('Delivery success rate', pct(s.del / s.n), `${num(s.del)} delivered`, STATUS[0].fill),
    tile('Return rate', pct(s.ret / s.n), `${num(s.ret)} returned · avg daily ${pct(s.avgDailyRet)}`, STATUS[1].fill),
    tile('Lost orders', num(s.lost), `${pct(s.lost / s.n)} of orders`, STATUS[2].fill),
    tile('SLA breached', num(s.breach), `${pct(s.breach / s.n)} of orders over the time limit`),
    tile('Median delivery time', isFinite(s.med) ? s.med.toFixed(1) + ' h' : '—', isFinite(s.avg) ? `average ${s.avg.toFixed(1)} h` : '')
  ].join('');
}

// ---------- chart 1: daily stacked columns ----------
function renderDaily(list) {
  const viz = document.querySelector('[data-chart="daily"] .viz');
  $('lg-daily').innerHTML = STATUS.map(s => `<span><i class="dot" style="background:${s.fill}"></i>${s.key}</span>`).join('');
  const days = []; for (let d = state.from; d <= state.to; d = addDays(d, 1)) days.push(d);
  const m = {}; days.forEach(d => { m[d] = [0, 0, 0]; });
  list.forEach(o => { if (m[o.day]) m[o.day][o.st]++; });
  setTable('daily', { head: ['Date', 'Delivered', 'Returned', 'Lost', 'Total'], num: [0, 1, 1, 1, 1],
    rows: days.filter(d => m[d][0] + m[d][1] + m[d][2]).map(d => [fmtDay(d), ...m[d], m[d][0] + m[d][1] + m[d][2]]) });
  mount(viz, 280, 'Daily orders by outcome', (w, tips) => {
    if (!list.length) return null;
    const L = 34, R = 6, T = 10, B = 26, pw = w - L - R, ph = 280 - T - B;
    const { max, step } = niceMax(Math.max(...days.map(d => m[d][0] + m[d][1] + m[d][2])));
    const Y = v => T + ph - v / max * ph, bw = pw / days.length, cw = Math.max(2, Math.min(24, bw * 0.72));
    let s = '';
    for (let v = 0; v <= max + 1e-9; v += step) s += `<line x1="${L}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:${v ? 'var(--grid)' : 'var(--axis)'}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    s += `<rect class="hl" x="0" y="${T}" width="${bw}" height="${ph}" style="fill:var(--wash);opacity:0"/>`;
    const every = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(pw / 64))));
    days.forEach((d, i) => {
      const x = L + i * bw + (bw - cw) / 2; let cum = 0; const v = m[d], tot = v[0] + v[1] + v[2];
      const top = [2, 1, 0].find(k => v[k] > 0);
      for (let k = 0; k < 3; k++) {
        if (!v[k]) continue;
        const y1 = Y(cum + v[k]), y0 = Y(cum) - (cum > 0 ? 2 : 0); cum += v[k];
        if (y0 - y1 < 0.5) continue;
        s += k === top ? `<path d="${topRound(x, y1, cw, y0 - y1, 4)}" style="fill:${STATUS[k].fill}"/>` : `<rect x="${x}" y="${y1}" width="${cw}" height="${y0 - y1}" style="fill:${STATUS[k].fill}"/>`;
      }
      if (i % every === 0) s += `<text x="${L + i * bw + bw / 2}" y="${280 - 8}" text-anchor="middle">${fmtDay(d)}</text>`;
      tips.push(`<b>${fmtDay(d)}, 2026</b>${STATUS.map((st, k) => tipRow(st.key, v[k], st.fill)).join('')}${tipRow('Total', tot)}`);
      s += `<rect data-t="${i}" data-x="${L + i * bw}" x="${L + i * bw}" y="${T}" width="${bw}" height="${ph}" fill="transparent"/>`;
    });
    return s;
  });
}

// ---------- chart 2: success rate by city ----------
function renderCity(list) {
  const viz = document.querySelector('[data-chart="city"] .viz');
  const rows = CITIES.map((c, i) => {
    const l = list.filter(o => o.dc === i), s = summary(l);
    return { i, c, n: s.n, del: s.del, ret: s.ret, lost: s.lost, rate: s.n ? s.del / s.n : NaN, br: s.n ? s.breach / s.n : NaN };
  }).filter(r => r.n).sort((a, b) => b.rate - a.rate || b.n - a.n);
  setTable('city', { head: ['City', 'Orders', 'Delivered', 'Returned', 'Lost', 'Success rate', 'SLA breached'], num: [0, 1, 1, 1, 1, 1, 1],
    rows: rows.map(r => [esc(r.c), r.n, r.del, r.ret, r.lost, pct(r.rate), pct(r.br)]) });
  const rh = 26, h = rows.length * rh + 28;
  mount(viz, h, 'Success rate by delivery city', (w, tips) => {
    if (!rows.length) return null;
    const L = 92, R = 70, T = 4, pw = w - L - R, X = v => L + v * pw;
    let s = '';
    [0, 0.25, 0.5, 0.75, 1].forEach(v => { s += `<line x1="${X(v)}" x2="${X(v)}" y1="${T}" y2="${T + rows.length * rh}" style="stroke:${v ? 'var(--grid)' : 'var(--axis)'}"/><text x="${X(v)}" y="${h - 6}" text-anchor="middle">${v * 100}%</text>`; });
    rows.forEach((r, k) => {
      const y = T + k * rh, sel = state.city !== '' && +state.city === r.i, dim = state.city !== '' && !sel;
      s += `<g data-t="${k}" data-city="${r.i}" style="cursor:pointer;opacity:${dim ? 0.35 : 1}">
        <rect x="0" y="${y}" width="${w}" height="${rh}" fill="transparent"/>
        <text x="${L - 8}" y="${y + rh / 2 + 4}" text-anchor="end" class="ink" style="font-weight:${sel ? 700 : 400}">${esc(r.c)}</text>
        <path d="${rightRound(L, y + 6, Math.max(1, X(r.rate) - L), rh - 12, 4)}" style="fill:var(--series)"/>
        <text x="${X(r.rate) + 6}" y="${y + rh / 2 + 4}" class="ink">${pct(r.rate, 0)}</text>
        <text x="${X(r.rate) + 40}" y="${y + rh / 2 + 4}">n=${r.n}</text></g>`;
      tips.push(`<b>${esc(r.c)}</b>${tipRow('Orders', r.n)}${tipRow('Delivered', r.del, STATUS[0].fill)}${tipRow('Returned', r.ret, STATUS[1].fill)}${tipRow('Lost', r.lost, STATUS[2].fill)}${tipRow('Success rate', pct(r.rate))}${tipRow('SLA breached', pct(r.br))}<div class="note" style="margin-top:4px">Click to filter</div>`);
    });
    return s;
  });
}

// ---------- chart 3: delivery-time histogram + SLA by route ----------
function renderHist(list) {
  const card = document.querySelector('[data-chart="hist"]'), viz = card.querySelector('.viz'), rviz = $('route-viz');
  const BIN = 6, CAP = 120, nb = CAP / BIN + 1, bins = new Array(nb).fill(0);
  list.forEach(o => { bins[Math.min(nb - 1, Math.floor(o.hrs / BIN))]++; });
  const label = i => i === nb - 1 ? `${CAP}+ h` : `${i * BIN}–${(i + 1) * BIN} h`;
  const routes = [['Same city', true, 24], ['Different city', false, 48]].map(([name, same, lim]) => {
    const l = list.filter(o => o.same === same); const b = l.filter(o => o.breach).length;
    return { name, lim, n: l.length, b, r: l.length ? b / l.length : NaN };
  });
  setTable('hist', { head: ['Delivery time', 'Orders'], num: [0, 1], rows: bins.map((v, i) => [label(i), v])
    .concat(routes.map(r => [`${r.name} (${r.lim} h SLA): breached`, `${r.b} of ${r.n} (${pct(r.r)})`])) });
  mount(viz, 210, 'Distribution of delivery time in hours', (w, tips) => {
    if (!list.length) return null;
    const L = 34, R = 6, T = 14, B = 26, pw = w - L - R, ph = 210 - T - B;
    const { max, step } = niceMax(Math.max(...bins)); const Y = v => T + ph - v / max * ph, bw = pw / nb;
    let s = '';
    for (let v = 0; v <= max + 1e-9; v += step) s += `<line x1="${L}" x2="${w - R}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:${v ? 'var(--grid)' : 'var(--axis)'}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    bins.forEach((v, i) => {
      const x = L + i * bw + 1, cw = bw - 2;
      if (v) s += `<path d="${topRound(x, Y(v), cw, Y(0) - Y(v), 4)}" style="fill:var(--series)"/>`;
      s += `<rect data-t="${i}" x="${L + i * bw}" y="${T}" width="${bw}" height="${ph}" fill="transparent"/>`;
      tips.push(`<b>${label(i)}</b>${tipRow('Orders', v)}${tipRow('Share', pct(list.length ? v / list.length : NaN))}`);
      if (i % 4 === 0) s += `<text x="${L + i * bw}" y="${210 - 8}" text-anchor="middle">${i === nb - 1 ? CAP + '+' : i * BIN}</text>`;
    });
    [24, 48].forEach(hh => { const x = L + hh / BIN * bw; s += `<line x1="${x}" x2="${x}" y1="${T - 4}" y2="${T + ph}" style="stroke:var(--ink);stroke-dasharray:4 3;pointer-events:none"/><text x="${x + 4}" y="${T + 6}" class="ink" style="pointer-events:none">${hh} h</text>`; });
    return s;
  });
  mount(rviz, 84, 'SLA breach rate by route type', (w, tips) => {
    if (!list.length) return null;
    const L = 0, rh = 40, pw = w - 2, X = v => L + v * pw;
    let s = '';
    routes.forEach((r, k) => {
      const y = 2 + k * rh;
      s += `<g data-t="${k}"><rect x="0" y="${y}" width="${w}" height="${rh}" fill="transparent"/>
        <text x="${L}" y="${y + 12}" class="ink">${r.name} · ${r.lim} h limit</text>
        <text x="${w - 2}" y="${y + 12}" text-anchor="end" class="ink">${r.n ? pct(r.r, 0) + ' breached (' + r.b + ' of ' + r.n + ')' : 'no orders'}</text>
        <rect x="${L}" y="${y + 18}" width="${pw}" height="12" rx="4" style="fill:var(--grid)"/>
        ${r.n ? `<path d="${rightRound(L, y + 18, Math.max(1, X(r.r) - L), 12, 4)}" style="fill:var(--s-lost)"/>` : ''}</g>`;
      tips.push(`<b>${r.name} (limit ${r.lim} h)</b>${tipRow('Orders', r.n)}${tipRow('Breached', r.b, 'var(--s-lost)')}${tipRow('Breach rate', pct(r.r))}`);
    });
    return s;
  });
}

// ---------- chart 4: city change reasons ----------
function renderReason(list) {
  const viz = document.querySelector('[data-chart="reason"] .viz');
  const cc = list.filter(o => o.reason >= 0), s = summary(list), sc = summary(cc);
  $('cc-note').textContent = cc.length
    ? `${cc.length} orders (${pct(cc.length / list.length)}) had a city change. ${pct(sc.ret / sc.n)} of them were returned (all orders: ${pct(s.ret / s.n)}), and ${pct(sc.breach / sc.n)} broke the SLA (all orders: ${pct(s.breach / s.n)}).`
    : 'No city-change orders in this selection.';
  const rows = REASONS.map((r, i) => { const l = cc.filter(o => o.reason === i), t = summary(l); return { r, n: t.n, ret: t.ret, br: t.breach, del: t.del }; })
    .filter(r => r.n).sort((a, b) => b.n - a.n);
  setTable('reason', { head: ['Reason', 'Orders', 'Delivered', 'Returned', 'SLA breached'], num: [0, 1, 1, 1, 1], rows: rows.map(r => [esc(r.r), r.n, r.del, r.ret, r.br]) });
  const rh = 34, h = Math.max(1, rows.length) * rh + 8;
  mount(viz, h, 'City-change orders by reason', (w, tips) => {
    if (!rows.length) return null;
    const max = Math.max(...rows.map(r => r.n)), L = 8, R = 44, pw = w - L - R;
    let s = '';
    rows.forEach((r, k) => {
      const y = 4 + k * rh, bw = Math.max(2, r.n / max * pw);
      s += `<g data-t="${k}"><rect x="0" y="${y}" width="${w}" height="${rh}" fill="transparent"/>
        <text x="${L}" y="${y + 11}" class="ink">${esc(r.r.charAt(0).toUpperCase() + r.r.slice(1))}</text>
        <path d="${rightRound(L, y + 16, bw, 12, 4)}" style="fill:var(--series)"/>
        <text x="${L + bw + 6}" y="${y + 26}" class="ink">${r.n}</text></g>`;
      tips.push(`<b>${esc(r.r)}</b>${tipRow('Orders', r.n)}${tipRow('Delivered', r.del, STATUS[0].fill)}${tipRow('Returned', r.ret, STATUS[1].fill)}${tipRow('Return rate', pct(r.ret / r.n))}${tipRow('SLA breached', r.br)}`);
    });
    return s;
  });
}

// ---------- tables ----------
function renderTables(list) {
  const top = topMen(list);
  $('top-men').innerHTML = tableHTML({ head: ['City', 'Rank', 'Delivery man', 'Delivered'], num: [0, 1, 0, 1],
    rows: top.map(r => [esc(CITIES[r.city]), r.rank, `${esc(manName(r.dm))} <span class="note">#${r.dm}</span>`, r.n]) });
  const risk = riskMen(list);
  $('risk-men').innerHTML = tableHTML({ head: ['Delivery man', 'Area', 'Tenure', 'Orders', 'Returned', 'Return ratio'], num: [0, 0, 1, 1, 1, 1],
    rows: risk.map(r => [`${esc(r.name)} <span class="note">#${r.id}</span>`, esc(r.area), r.tenure + ' days', r.n, r.ret, pct(r.rr)]) });
  const end = list.length ? list.reduce((a, o) => o.day > a ? o.day : a, list[0].day) : state.to;
  const rep = repeatCustomers(list, end);
  $('rep-sub').textContent = `Customers with more than one order between ${fmtDay(rep.start)} and ${fmtDay(rep.end)}, the last 7 days of the selection (SQL Q2): ${rep.rows.length} customers.`;
  $('repeat').innerHTML = tableHTML({ head: ['Customer', 'Registered city', 'Orders', 'Delivered', 'Returned'], num: [0, 0, 1, 1, 1],
    rows: rep.rows.map(r => ['#' + r.id, esc(CITIES[CB.cust[r.id]]), r.n, r.del, r.ret]) });
}

// ---------- static sections: insights and SQL answers (full dataset) ----------
function renderStatic() {
  const s = summary(ORD), rep = repeatCustomers(ORD, LATEST), top = topMen(ORD), risk = riskMen(ORD), cc = ORD.filter(o => o.reason >= 0), sc = summary(cc);
  const same = summary(ORD.filter(o => o.same)), diff = summary(ORD.filter(o => !o.same));
  const cities = CITIES.map((c, i) => { const t = summary(ORD.filter(o => o.dc === i)); return { c, r: t.del / t.n, n: t.n }; }).filter(x => x.n).sort((a, b) => b.r - a.r);
  const best = top.slice().sort((a, b) => b.n - a.n)[0];
  const reasons = REASONS.map((r, i) => ({ r, n: cc.filter(o => o.reason === i).length })).sort((a, b) => b.n - a.n);
  $('insights').innerHTML = [
    `Only <b>${pct(s.del / s.n)}</b> of orders were delivered; ${pct(s.ret / s.n)} came back as returns and ${s.lost} orders (${pct(s.lost / s.n)}) were lost.`,
    `<b>${s.breach}</b> orders (${pct(s.breach / s.n)}) took longer than the SLA. Same-city orders break the 24 h limit ${pct(same.breach / same.n, 0)} of the time, against ${pct(diff.breach / diff.n, 0)} for 48 h inter-city orders.`,
    `${esc(cities[0].c)} has the best success rate (${pct(cities[0].r, 0)}); ${esc(cities[cities.length - 1].c)} has the lowest (${pct(cities[cities.length - 1].r, 0)}).`,
    `${cc.length} orders had their city changed, most often because the customer gave a wrong address (${reasons[0].n}). These orders breach the SLA ${pct(sc.breach / sc.n, 0)} of the time.`,
    `${mismatchCustomers(ORD)} customers received orders outside their registered city, so address data needs checking at booking.`,
    `${risk.length} experienced delivery men return more than 20% of their orders and should be reviewed or retrained.`
  ].map(t => `<li>${t}</li>`).join('');
  const q = (n, title, big, text) => `<div class="q"><div class="qn">QUESTION ${n}</div><h3>${title}</h3><div class="big">${big}</div><p>${text}</p></div>`;
  $('qa').innerHTML = [
    q(1, 'Delivery performance', pct(s.del / s.n, 2), `Success rate (${s.del} of ${s.n}). Average daily return ratio ${pct(s.avgDailyRet, 2)} over ${s.days} days. ${s.breach} orders exceeded the SLA, ${s.breachDel} of them delivered.`),
    q(2, 'Repeat customers, last 7 days', rep.rows.length, `Customers with more than one order from ${fmtDay(rep.start)} to ${fmtDay(rep.end)}. Customer #${rep.rows[0].id} placed ${rep.rows[0].n} orders.`),
    q(3, 'Customer location mismatch', mismatchCustomers(ORD), 'Customers with at least one order delivered outside the city in their registered address.'),
    q(4, 'Top three delivery men per city', top.length + ' rows', `Listed in the table above; ties at third place are kept. Highest: ${esc(manName(best.dm))} (#${best.dm}) with ${best.n} deliveries in ${esc(CITIES[best.city])}.`),
    q(5, 'Tenure over 30 days, returns over 20%', risk.length, `Delivery men flagged. Highest return ratio: ${esc(risk[0].name)} (#${risk[0].id}, ${esc(risk[0].area)}) at ${pct(risk[0].rr, 2)}.`),
    q(6, 'City change and SLA', cc.length, `Orders with a City Change log: ${sc.ret} returned and ${sc.breach} breached the SLA.`)
  ].join('');
}

// ---------- render ----------
function render() {
  document.querySelectorAll('#presets [data-p]').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === state.preset));
  $('from').value = state.from; $('to').value = state.to; $('city').value = state.city; $('route').value = state.route;
  const list = filtered(false), noCity = filtered(true);
  $('shown').textContent = `${fmtDay(state.from)} – ${fmtDay(state.to)} 2026 · ${num(list.length)} of ${num(ORD.length)} orders`;
  renderKpis(summary(list));
  renderDaily(list); renderCity(noCity); renderHist(list); renderReason(list); renderTables(list);
}
$('period').textContent = `${num(ORD.length)} orders · ${CITIES.length} cities · ${Object.keys(CB.men).length} delivery men · ${fmtDay(FIRST)} – ${fmtDay(LATEST)}, 2026`;

// hover behaviour
hover(document.querySelector('[data-chart="daily"] .viz'), (viz, t) => {
  const hl = viz.querySelector('.hl'); if (!hl) return;
  if (t) { hl.setAttribute('x', t.dataset.x); hl.style.opacity = 1; } else hl.style.opacity = 0;
});
hover(document.querySelector('[data-chart="city"] .viz'));
hover(document.querySelector('[data-chart="hist"] .viz'));
hover($('route-viz'));
hover(document.querySelector('[data-chart="reason"] .viz'));
document.querySelector('[data-chart="city"] .viz').addEventListener('click', e => {
  const g = e.target.closest('[data-city]'); if (!g) return;
  state.city = state.city === g.dataset.city ? '' : g.dataset.city; hideTip(); render();
});

renderStatic();
render();
let raf = 0, lastW = 0;
new ResizeObserver(() => { const w = document.querySelector('main').clientWidth; if (w === lastW) return; lastW = w; cancelAnimationFrame(raf); raf = requestAnimationFrame(render); }).observe(document.querySelector('main'));
})();
