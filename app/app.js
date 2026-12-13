/* Subscription Audit PWA. All data stays in localStorage. No network requests with user data. */
(function () {
  'use strict';
  var KEY = 'subscription-audit-v1';
  var CATS = ["AI chat assistant","AI image / video","AI writing","AI coding","AI audio / voice","Design","Productivity & notes",
    "Cloud storage","Video streaming","Music & audio streaming","Email & marketing","Website & hosting",
    "Accounting & finance","Project management","VPN & security","Education & courses","Fitness & health","News & reading","Other"];
  var CYCLES = ["Weekly","Monthly","Quarterly","Every 6 months","Yearly"];
  var DECISIONS = ["Keep","Downgrade","Cancel","Undecided"];
  var EXAMPLES = [
    ["AI chat assistant A","AI chat assistant",20,"Monthly",6,5,"Keep",null],
    ["AI chat assistant B","AI chat assistant",18,"Monthly",13,3,"Undecided",null],
    ["AI chat assistant C","AI chat assistant",20,"Monthly",21,1,"Cancel",null],
    ["AI image generator","AI image / video",12,"Monthly",3,2,"Downgrade",6],
    ["Design tool","Design",11.99,"Monthly",17,4,"Keep",null],
    ["Cloud storage","Cloud storage",99.99,"Yearly",40,3,"Keep",null],
    ["Video streaming","Video streaming",13.99,"Monthly",9,4,"Keep",null],
    ["Music streaming","Music & audio streaming",10.99,"Monthly",26,5,"Keep",null],
    ["Note-taking app","Productivity & notes",9.99,"Monthly",33,1,"Cancel",null],
    ["Project management tool","Project management",72,"Quarterly",48,2,"Downgrade",12],
    ["VPN","VPN & security",59.88,"Yearly",75,2,"Undecided",null],
    ["Online course platform","Education & courses",29,"Every 6 months",60,1,"Cancel",null]
  ];

  var state = load();

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var s = JSON.parse(raw); if (s && Array.isArray(s.items)) { s.currency = s.currency || '€'; return s; } }
    } catch (e) { /* ignore corrupt data */ }
    return { currency: '€', items: [] };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Could not save: browser storage is full or blocked.'); } }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(function () { t.classList.remove('show'); }, 2600); }

  // ---------- dates (local, no timezone shifts) ----------
  function parseISO(s) { if (!s) return null; var p = String(s).split('-').map(Number); if (p.length !== 3 || !p[0]) return null; return new Date(p[0], p[1] - 1, p[2]); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today() { var n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function addMonths(d, n) {
    var y = d.getFullYear(), m = d.getMonth() + n, day = d.getDate();
    var last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(day, last));
  }
  function monthStart(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  function monthDiff(a, b) { return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth(); }
  function fmtDate(d) { return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function fmtMonth(d) { return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }); }
  function daysBetween(a, b) { return Math.round((b - a) / 86400000); }

  // ---------- calculations (same rules as the spreadsheet) ----------
  function monthly(it) {
    var c = Number(it.cost); if (it.cost === '' || it.cost == null || isNaN(c)) return null;
    switch (it.cycle) {
      case 'Weekly': return c * 52 / 12;
      case 'Monthly': return c;
      case 'Quarterly': return c / 3;
      case 'Every 6 months': return c / 6;
      case 'Yearly': return c / 12;
    }
    return null;
  }
  function saving(it) {
    var m = monthly(it) || 0;
    if (it.decision === 'Cancel') return m;
    if (it.decision === 'Downgrade') { if (it.down === '' || it.down == null) return 0; return Math.max(0, m - Number(it.down)); }
    return 0;
  }
  function stepMonths(cycle) { return { 'Monthly': 1, 'Quarterly': 3, 'Every 6 months': 6, 'Yearly': 12 }[cycle] || 0; }
  function rolledForward(it, start) {
    var d = parseISO(it.renewal); if (!d) return null;
    if (d >= start) return d;
    if (it.cycle === 'Weekly') return addDays(d, 7 * Math.ceil(daysBetween(d, start) / 7));
    var st = stepMonths(it.cycle); if (!st) return d;
    return addMonths(d, st * Math.ceil(monthDiff(d, start) / st));
  }
  function chargesInMonth(it, ms) {
    var a = rolledForward(it, monthStart(today())); var cost = Number(it.cost);
    if (!a || it.cost === '' || it.cost == null) return 0;
    var me = addDays(addMonths(ms, 1), -1);
    if (it.cycle === 'Weekly') { if (a > me) return 0; return (Math.floor(daysBetween(a > ms ? a : ms, me) / 7) + 1) * cost; }
    var st = stepMonths(it.cycle); if (!st) return 0;
    if (a > me) return 0;
    var diff = monthDiff(a, ms); if (diff < 0) return 0;
    return diff % st === 0 ? cost : 0;
  }
  function nextOccurrences(it, from, until) {
    var out = []; var a = rolledForward(it, from); if (!a) return out;
    if (it.cycle === 'Weekly') { for (var d = a; d <= until; d = addDays(d, 7)) out.push(d); return out; }
    var st = stepMonths(it.cycle); if (!st) { if (a >= from && a <= until) out.push(a); return out; }
    for (var k = 0; k < 400; k++) { var o = addMonths(a, st * k); if (o > until) break; if (o >= from) out.push(o); }
    return out;
  }
  function catCounts() { var m = {}; state.items.forEach(function (it) { if (it.category) m[it.category] = (m[it.category] || 0) + 1; }); return m; }
  function money(n) { if (n == null || isNaN(n)) return '–'; return state.currency + Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  // ---------- render ----------
  function renderList() {
    var list = $('list'); var counts = catCounts();
    $('empty').hidden = state.items.length > 0;
    list.innerHTML = state.items.map(function (it) {
      var m = monthly(it); var d = parseISO(it.renewal); var days = d ? daysBetween(today(), d) : null;
      var n = counts[it.category] || 0;
      var overlap = n >= 3 ? '<span class="tag bad">High overlap: ' + n + ' in ' + esc(it.category) + '</span>' : n === 2 ? '<span class="tag warn">Possible overlap: 2 in ' + esc(it.category) + '</span>' : '';
      var ren = d ? (days < 0 ? '<span class="late">renewal date passed (' + fmtDate(d) + ')</span>' : 'renews ' + fmtDate(d) + ' (' + days + ' d)') : 'no renewal date';
      var sv = saving(it);
      return '<article class="item" data-id="' + esc(it.id) + '">' +
        '<div class="item-main"><div class="item-title">' + esc(it.name) + ' <span class="pill d-' + esc((it.decision || 'none').toLowerCase()) + '">' + esc(it.decision || 'No decision') + '</span></div>' +
        '<div class="muted">' + esc(it.category || 'No category') + ' · ' + money(it.cost) + ' ' + esc((it.cycle || '').toLowerCase()) + ' · ' + ren + '</div>' +
        '<div class="muted">Usage: ' + (it.usage ? esc(it.usage) + '/5' : '–') + (it.notes ? ' · ' + esc(it.notes) : '') + '</div>' +
        (overlap ? '<div>' + overlap + '</div>' : '') + '</div>' +
        '<div class="item-side"><div class="big">' + money(m) + '<small>/month</small></div><div class="muted">' + money(m == null ? null : m * 12) + '/year</div>' +
        (sv > 0 ? '<div class="save">save ' + money(sv) + '/month</div>' : '') +
        '<div class="actions"><button data-edit="' + esc(it.id) + '">Edit</button><button data-del="' + esc(it.id) + '" class="danger-text">Delete</button></div></div>' +
        '</article>';
    }).join('');
  }

  function renderDash() {
    var items = state.items; var counts = catCounts();
    var tot = 0, sav = 0, r7 = 0, r30 = 0, past = 0, rare = 0, rareCost = 0;
    items.forEach(function (it) {
      var m = monthly(it) || 0; tot += m; sav += saving(it);
      var d = parseISO(it.renewal);
      if (d) { var dd = daysBetween(today(), d); if (dd < 0) past++; if (dd >= 0 && dd <= 7) r7++; if (dd >= 0 && dd <= 30) r30++; }
      var u = Number(it.usage); if (u >= 1 && u <= 2) { rare++; rareCost += m; }
    });
    var k = [
      ['Subscriptions listed', items.length],
      ['Monthly cost now', money(tot)],
      ['Yearly cost now', money(tot * 12)],
      ['Monthly cost after your decisions', money(tot - sav)],
      ['Monthly savings if you act', money(sav), true],
      ['Yearly savings if you act', money(sav * 12), true],
      ['Savings as % of monthly cost', tot ? Math.round(sav / tot * 100) + '%' : '–'],
      ['Renewals in the next 7 days', r7],
      ['Renewals in the next 30 days', r30],
      ['Renewal dates in the past', past],
      ['Rarely used (usage 1–2)', rare + ' · ' + money(rareCost) + '/month']
    ];
    $('kpis').innerHTML = k.map(function (x) { return '<div class="kpi' + (x[2] ? ' good' : '') + '"><span>' + x[0] + '</span><strong>' + x[1] + '</strong></div>'; }).join('');
    var rows = DECISIONS.concat(['']);
    var html = '<thead><tr><th>Decision</th><th>Count</th><th>Monthly cost</th><th>Monthly saving</th></tr></thead><tbody>';
    rows.forEach(function (dec) {
      var sub = items.filter(function (it) { return (it.decision || '') === dec; });
      if (dec === '' && !sub.length) return;
      var c = 0, s = 0; sub.forEach(function (it) { c += monthly(it) || 0; s += saving(it); });
      html += '<tr><td>' + esc(dec || '(no decision yet)') + '</td><td>' + sub.length + '</td><td>' + money(c) + '</td><td>' + money(s) + '</td></tr>';
    });
    $('decTable').innerHTML = html + '</tbody>';
    var cats = {};
    items.forEach(function (it) { var c = it.category || '(no category)'; cats[c] = cats[c] || { n: 0, m: 0 }; cats[c].n++; cats[c].m += monthly(it) || 0; });
    var names = Object.keys(cats).sort(function (a, b) { return cats[b].m - cats[a].m; });
    html = '<thead><tr><th>Category</th><th>Count</th><th>Monthly cost</th><th>Share</th><th>Overlap</th></tr></thead><tbody>';
    if (!names.length) html += '<tr><td colspan="5" class="muted">Nothing yet.</td></tr>';
    names.forEach(function (c) {
      var o = cats[c]; var flag = o.n >= 3 ? '<span class="tag bad">High overlap</span>' : o.n === 2 ? '<span class="tag warn">Possible overlap</span>' : '';
      html += '<tr class="' + (o.n >= 3 ? 'row-bad' : o.n === 2 ? 'row-warn' : '') + '"><td>' + esc(c) + '</td><td>' + o.n + '</td><td>' + money(o.m) + '</td><td>' + (tot ? Math.round(o.m / tot * 100) + '%' : '–') + '</td><td>' + flag + '</td></tr>';
    });
    $('catTable').innerHTML = html + '</tbody>';
  }

  function renderCal() {
    var start = monthStart(today()); var html = '';
    for (var m = 0; m < 12; m++) {
      var ms = addMonths(start, m); var total = 0; var lines = [];
      state.items.forEach(function (it) { var c = chargesInMonth(it, ms); if (c > 0) { total += c; lines.push('<li><span>' + esc(it.name) + '</span><span>' + money(c) + '</span></li>'); } });
      html += '<details class="month"' + (m === 0 ? ' open' : '') + '><summary><span>' + fmtMonth(ms) + '</span><span class="muted">' + lines.length + ' charge' + (lines.length === 1 ? '' : 's') + '</span><strong>' + money(total) + '</strong></summary>' +
        (lines.length ? '<ul>' + lines.join('') + '</ul>' : '<p class="muted pad">No charges.</p>') + '</details>';
    }
    $('calendar').innerHTML = html;
    var from = today(), until = addDays(from, 60); var up = [];
    state.items.forEach(function (it) { nextOccurrences(it, from, until).forEach(function (d) { up.push({ d: d, it: it }); }); });
    up.sort(function (a, b) { return a.d - b.d; });
    var t = '<thead><tr><th>Date</th><th>Subscription</th><th>Charge</th><th>Decision</th></tr></thead><tbody>';
    if (!up.length) t += '<tr><td colspan="4" class="muted">No renewals in the next 60 days (or no renewal dates entered).</td></tr>';
    up.forEach(function (x) { t += '<tr><td>' + fmtDate(x.d) + '</td><td>' + esc(x.it.name) + '</td><td>' + money(x.it.cost) + '</td><td>' + esc(x.it.decision || '') + '</td></tr>'; });
    $('upcoming').innerHTML = t + '</tbody>';
  }

  function renderAll() { $('currency').value = state.currency; renderList(); renderDash(); renderCal(); }

  // ---------- form ----------
  function fillSelect(el, arr, blank) { el.innerHTML = (blank ? '<option value="">–</option>' : '') + arr.map(function (v) { return '<option>' + esc(v) + '</option>'; }).join(''); }
  function openForm(it) {
    $('form').hidden = false;
    $('formTitle').textContent = it ? 'Edit subscription' : 'Add subscription';
    $('f-id').value = it ? it.id : '';
    $('f-name').value = it ? it.name : '';
    $('f-cat').value = it ? (it.category || '') : CATS[0];
    $('f-cost').value = it && it.cost != null ? it.cost : '';
    $('f-cycle').value = it ? (it.cycle || 'Monthly') : 'Monthly';
    $('f-date').value = it ? (it.renewal || '') : '';
    $('f-usage').value = it ? (it.usage || '') : '';
    $('f-decision').value = it ? (it.decision || 'Undecided') : 'Undecided';
    $('f-down').value = it && it.down != null ? it.down : '';
    $('f-notes').value = it ? (it.notes || '') : '';
    $('f-name').focus();
    $('form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function closeForm() { $('form').hidden = true; }

  // ---------- export ----------
  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  }
  function csvCell(v) { v = v == null ? '' : String(v); if (/^[=+\-@]/.test(v) && isNaN(Number(v))) v = "'" + v; return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function r2(n) { return n == null ? '' : (Math.round(n * 100) / 100).toFixed(2); }
  function exportCSV() {
    var counts = catCounts();
    var head = ['Subscription', 'Category', 'Cost per billing cycle', 'Billing cycle', 'Next renewal date', 'Usage score (1-5)', 'Decision', 'Monthly cost after downgrade', 'Monthly cost', 'Yearly cost', 'Monthly saving', 'Yearly saving', 'Overlap flag', 'Notes', 'Currency'];
    var lines = [head.map(csvCell).join(',')];
    state.items.forEach(function (it) {
      var m = monthly(it); var s = saving(it); var n = counts[it.category] || 0;
      lines.push([it.name, it.category, it.cost, it.cycle, it.renewal, it.usage, it.decision, it.down, r2(m), r2(m == null ? null : m * 12), r2(s), r2(s * 12),
        n >= 3 ? 'High overlap' : n === 2 ? 'Possible overlap' : '', it.notes, state.currency].map(csvCell).join(','));
    });
    download('subscription-audit.csv', '\ufeff' + lines.join('\r\n') + '\r\n', 'text/csv;charset=utf-8');
    toast('CSV exported');
  }
  function icsEsc(s) { return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function fold(line) { // RFC 5545: lines longer than 75 octets are folded
    var out = '', bytes = 0, enc = new TextEncoder();
    for (var i = 0; i < line.length; i++) {
      var ch = line[i]; var b = enc.encode(ch).length;
      if (bytes + b > 74) { out += '\r\n '; bytes = 1; }
      out += ch; bytes += b;
    }
    return out;
  }
  function exportICS() {
    var skip = $('skipCancel').checked; var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Subscription Audit//Pedro Carvalho//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Subscription renewals'];
    var n = 0;
    state.items.forEach(function (it) {
      var d = parseISO(it.renewal); if (!d) return;
      if (skip && it.decision === 'Cancel') return;
      var rule = { 'Weekly': 'FREQ=WEEKLY', 'Monthly': 'FREQ=MONTHLY', 'Quarterly': 'FREQ=MONTHLY;INTERVAL=3', 'Every 6 months': 'FREQ=MONTHLY;INTERVAL=6', 'Yearly': 'FREQ=YEARLY' }[it.cycle];
      var day = iso(d).replace(/-/g, '');
      L.push('BEGIN:VEVENT');
      L.push('UID:' + it.id + '@subscription-audit');
      L.push('DTSTAMP:' + stamp);
      L.push('DTSTART;VALUE=DATE:' + day);
      L.push('DTEND;VALUE=DATE:' + iso(addDays(d, 1)).replace(/-/g, ''));
      if (rule) L.push('RRULE:' + rule);
      L.push('SUMMARY:' + icsEsc('Renewal: ' + it.name + ' (' + state.currency + Number(it.cost || 0).toFixed(2) + (it.cycle ? ' ' + it.cycle.toLowerCase() : '') + ')'));
      L.push('DESCRIPTION:' + icsEsc('Subscription renewal reminder from Subscription Audit.' + (it.decision ? ' Your decision: ' + it.decision + '.' : '') + ' Check whether you still use it before it renews.'));
      L.push('TRANSP:TRANSPARENT');
      L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc('Renewal soon: ' + it.name), 'TRIGGER:-P3D', 'END:VALARM');
      L.push('END:VEVENT');
      n++;
    });
    L.push('END:VCALENDAR');
    if (!n) { toast('No subscriptions with a renewal date to export'); return; }
    download('subscription-renewals.ics', L.map(fold).join('\r\n') + '\r\n', 'text/calendar;charset=utf-8');
    toast(n + ' renewal reminder' + (n === 1 ? '' : 's') + ' exported');
  }

  // ---------- events ----------
  function init() {
    fillSelect($('f-cat'), CATS, true); fillSelect($('f-cycle'), CYCLES); fillSelect($('f-decision'), DECISIONS);
    document.querySelectorAll('.tabs button').forEach(function (b) {
      b.addEventListener('click', function () {
        document.querySelectorAll('.tabs button').forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
        document.querySelectorAll('.panel').forEach(function (p) { p.hidden = p.id !== 'tab-' + b.dataset.tab; });
        window.scrollTo(0, 0);
      });
    });
    $('currency').addEventListener('change', function () { state.currency = this.value; save(); renderAll(); });
    $('addBtn').addEventListener('click', function () { openForm(null); });
    $('cancelBtn').addEventListener('click', closeForm);
    $('form').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = $('f-name').value.trim(); var cost = $('f-cost').value;
      if (!name) { toast('Please enter a name'); return; }
      if (cost === '' || isNaN(Number(cost)) || Number(cost) < 0) { toast('Please enter a cost of 0 or more'); return; }
      var id = $('f-id').value;
      var it = { id: id || uid(), name: name, category: $('f-cat').value, cost: Number(cost), cycle: $('f-cycle').value, renewal: $('f-date').value,
        usage: $('f-usage').value, decision: $('f-decision').value, down: $('f-down').value === '' ? null : Number($('f-down').value), notes: $('f-notes').value.trim() };
      if (id) { state.items = state.items.map(function (x) { return x.id === id ? it : x; }); } else { state.items.push(it); }
      save(); closeForm(); renderAll(); toast('Saved');
    });
    $('list').addEventListener('click', function (e) {
      var ed = e.target.closest('[data-edit]'); var del = e.target.closest('[data-del]');
      if (ed) { var it = state.items.find(function (x) { return x.id === ed.dataset.edit; }); if (it) openForm(it); }
      if (del) { var d = state.items.find(function (x) { return x.id === del.dataset.del; }); if (d && confirm('Delete "' + d.name + '"?')) { state.items = state.items.filter(function (x) { return x.id !== d.id; }); save(); renderAll(); toast('Deleted'); } }
    });
    $('exampleBtn').addEventListener('click', function () {
      if (state.items.length && !confirm('Replace your current list with the example data?')) return;
      var t = today();
      state.items = EXAMPLES.map(function (x) { return { id: uid(), name: x[0], category: x[1], cost: x[2], cycle: x[3], renewal: iso(addDays(t, x[4])), usage: String(x[5]), decision: x[6], down: x[7], notes: 'Example' }; });
      save(); renderAll(); toast('Example data loaded');
    });
    $('csvBtn').addEventListener('click', exportCSV);
    $('icsBtn').addEventListener('click', exportICS);
    $('jsonBtn').addEventListener('click', function () { download('subscription-audit-backup.json', JSON.stringify(state, null, 2), 'application/json'); toast('Backup exported'); });
    $('importFile').addEventListener('change', function () {
      var f = this.files && this.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        try {
          var s = JSON.parse(rd.result);
          if (!s || !Array.isArray(s.items)) throw new Error('bad');
          if (state.items.length && !confirm('Replace your current list with this backup?')) return;
          state = { currency: s.currency || '€', items: s.items.filter(function (x) { return x && typeof x.name === 'string'; }).map(function (x) { x.id = x.id || uid(); return x; }) };
          save(); renderAll(); toast('Backup imported');
        } catch (e) { toast('This file is not a Subscription Audit backup'); }
      };
      rd.readAsText(f); this.value = '';
    });
    $('clearBtn').addEventListener('click', function () {
      if (confirm('Delete all subscriptions from this browser? This cannot be undone.')) { state = { currency: state.currency, items: [] }; save(); renderAll(); toast('All data deleted'); }
    });
    renderAll();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
