'use strict';
/* =========================================================
   Agenda & Cassa — appuntamenti, clienti, entrate e uscite
   Dati salvati solo sul telefono (localStorage) + backup JSON
   ========================================================= */

const KEY = 'agenda-cassa-v1';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
const today = () => ymd(new Date());
const toMin = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const toHM = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const eur = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(+n || 0);
const fmtDate = (s, o) => parse(s).toLocaleDateString('it-IT', o || { weekday: 'short', day: 'numeric', month: 'short' });
const fmtLong = s => fmtDate(s, { weekday: 'long', day: 'numeric', month: 'long' });
const parseNum = v => { let s = String(v ?? '').trim().replace(/\s|€/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const n = parseFloat(s); return isNaN(n) ? 0 : Math.round(n * 100) / 100; };
const MESI = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto', 'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const GIORNI = ['Dom', 'Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab'];
const STATI = { proposto: 'Da confermare', confermato: 'Confermato', completato: 'Fatto', annullato: 'Annullato' };
// Liste personalizzabili dalle Impostazioni
const LISTE = {
  catEntrata: { titolo: 'Categorie entrate', campo: 'categoria', tipo: 'entrata', def: ['Trattamento', 'Vendita prodotti'] },
  catUscita: { titolo: 'Categorie uscite', campo: 'categoria', tipo: 'uscita', def: ['Prodotti', 'Affitto', 'Utenze', 'Attrezzatura', 'Tasse e contributi'] },
  metodi: { titolo: 'Metodi di pagamento', campo: 'metodo', tipo: null, def: ['Contanti', 'Carta', 'Bonifico', 'Satispay', 'Altro'] },
};
const lista = k => (S && Array.isArray(S.settings[k])) ? S.settings[k] : LISTE[k].def;

/* ---------- Dati ---------- */
function defaults() {
  return {
    clients: [],
    treatments: [
      { id: uid(), nome: 'Manicure', durata: 45, prezzo: 20 },
      { id: uid(), nome: 'Pedicure', durata: 60, prezzo: 30 },
      { id: uid(), nome: 'Trattamento viso', durata: 60, prezzo: 45 },
    ],
    appointments: [],
    movements: [],
    accounts: defaultAccounts(),
    settings: { autoProposte: true, minVisite: 2, orizzonte: 45, apertura: '09:00', chiusura: '19:00', passo: 30, giorniChiusi: [0], ultimoBackup: null, inserimento: 'rapido', migrAltro: true,
      catEntrata: [...LISTE.catEntrata.def], catUscita: [...LISTE.catUscita.def], metodi: [...LISTE.metodi.def] },
  };
}
function defaultAccounts() {
  return [
    { id: uid(), nome: 'Lavoro', saldoIniziale: 0, colore: '#8e3b5f' },
    { id: uid(), nome: 'Personale', saldoIniziale: 0, colore: '#2f6f9e' },
    { id: uid(), nome: 'Risparmi', saldoIniziale: 0, colore: '#2f7d5b' },
  ];
}
function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
  return normalize(d);
}
function normalize(d) {
  const def = defaults();
  if (!d || typeof d !== 'object') return def;
  const giaMigrato = !!(d.settings && d.settings.migrAltro);
  d.settings = Object.assign(def.settings, d.settings || {});
  for (const k of ['clients', 'treatments', 'appointments', 'movements']) if (!Array.isArray(d[k])) d[k] = [];
  if (!Array.isArray(d.accounts) || !d.accounts.length) d.accounts = defaultAccounts();
  const ids = new Set(d.accounts.map(a => a.id));
  d.movements.forEach(m => { if (!ids.has(m.accountId)) m.accountId = d.accounts[0].id; });
  if (!ids.has(d.settings.contoIncassi)) d.settings.contoIncassi = d.accounts[0].id;
  if (!giaMigrato) {
    for (const k of ['catEntrata', 'catUscita']) if (Array.isArray(d.settings[k])) d.settings[k] = d.settings[k].filter(v => v !== 'Altro');
    d.settings.migrAltro = true;
  }
  return d;
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('Errore nel salvataggio!'); }
}

let S = load();
const ui = { tab: 'calendario', sub: null, calMonth: today().slice(0, 7), selDay: today(), listFilter: 'prossimi', q: '', cq: '', cassaFilter: 'tutti', conto: '', statTipo: 'uscita', per: 'mese', perRef: today(), perDa: '', perA: '', catSel: '' };

/* ---------- Helper ---------- */
const cById = id => S.clients.find(c => c.id === id);
const tById = id => S.treatments.find(t => t.id === id);
const aById = id => S.appointments.find(a => a.id === id);
const mById = id => S.movements.find(m => m.id === id);
const accById = id => S.accounts.find(a => a.id === id);
const accName = id => accById(id)?.nome || '—';
const COLORI = ['#8e3b5f', '#2f6f9e', '#2f7d5b', '#a86b12', '#6b4fa0', '#b5473a', '#4a5560'];
// Effetto di un movimento sul saldo di un conto
function movDelta(m, accId) {
  const v = +m.importo || 0;
  if (m.tipo === 'trasferimento') return (m.toAccountId === accId ? v : 0) - (m.accountId === accId ? v : 0);
  if (m.accountId !== accId) return 0;
  return m.tipo === 'entrata' ? v : -v;
}
function accBalance(accId, until) {
  const a = accById(accId);
  return (+a?.saldoIniziale || 0) + S.movements.filter(m => !until || m.data <= until).reduce((s, m) => s + movDelta(m, accId), 0);
}
const fullName = c => [c.nome, c.cognome].filter(Boolean).join(' ') || 'Senza nome';
const apptTitle = a => { const c = cById(a.clientId); return c ? fullName(c) : (a.titolo || 'Appuntamento'); };
const apptTreat = a => { const t = tById(a.treatmentId); return t ? t.nome : (a.trattamento || ''); };
const byDT = (a, b) => (a.data + a.ora).localeCompare(b.data + b.ora);
const nameSort = (a, b) => fullName(a).localeCompare(fullName(b), 'it');
const initials = c => (((c.nome || '?')[0] || '') + ((c.cognome || '')[0] || '')).toUpperCase();
const isClosed = ds => S.settings.giorniChiusi.includes(parse(ds).getDay());

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}
function waNumber(tel) {
  let n = String(tel || '').replace(/[^\d+]/g, '');
  if (n.startsWith('+')) n = n.slice(1); else if (n.startsWith('00')) n = n.slice(2);
  else if (n.length <= 10) n = '39' + n;
  return n;
}

/* ---------- Appuntamenti ricorrenti automatici ---------- */
// visite "reali" = appuntamenti fatti o confermati
function realVisits(cid) {
  return S.appointments.filter(a => a.clientId === cid && (a.stato === 'completato' || a.stato === 'confermato')).sort(byDT);
}
// Ogni quanti giorni viene la cliente: manuale se impostato, altrimenti calcolato (mediana degli ultimi intervalli)
function clientInterval(c) {
  if (+c.intervallo > 0) return { giorni: +c.intervallo, fonte: 'manuale' };
  const t = today();
  const dates = [...new Set(realVisits(c.id).filter(a => a.stato === 'completato' || a.data < t).map(a => a.data))];
  if (dates.length < Math.max(2, +S.settings.minVisite || 2)) return null;
  const iv = [];
  for (let i = 1; i < dates.length; i++) { const d = diffDays(dates[i - 1], dates[i]); if (d >= 3) iv.push(d); }
  const last = iv.slice(-5).sort((a, b) => a - b);
  if (!last.length) return null;
  const mid = Math.floor(last.length / 2);
  const med = last.length % 2 ? last[mid] : Math.round((last[mid - 1] + last[mid]) / 2);
  return { giorni: med, fonte: 'auto' };
}
function overlaps(data, start, dur, excludeId) {
  return S.appointments.some(a => a.id !== excludeId && a.data === data && a.stato !== 'annullato' &&
    start < toMin(a.ora) + (+a.durata || 0) && toMin(a.ora) < start + dur);
}
// Cerca uno spazio libero vicino al giorno/ora preferiti
function findSlot(data, ora, dur) {
  const st = S.settings, open = toMin(st.apertura), close = toMin(st.chiusura), step = +st.passo || 30;
  const pref = toMin(ora || st.apertura);
  for (let d = 0; d < 14; d++) {
    const day = addDays(data, d);
    if (isClosed(day)) continue;
    const cands = [pref];
    for (let k = 1; k < 48; k++) cands.push(pref + k * step, pref - k * step);
    for (const m of cands) {
      if (m < open || m + dur > close) continue;
      if (!overlaps(day, m, dur)) return { data: day, ora: toHM(m) };
    }
  }
  return null;
}
function runRecurrence() {
  if (!S.settings.autoProposte) return 0;
  const t = today(); let n = 0;
  for (const c of S.clients) {
    if (c.autoProponi === false) continue;
    const iv = clientInterval(c); if (!iv) continue;
    const hasFuture = S.appointments.some(a => a.clientId === c.id && a.data >= t && (a.stato === 'proposto' || a.stato === 'confermato'));
    if (hasFuture) continue;
    const v = realVisits(c.id); if (!v.length) continue;
    const lastV = v[v.length - 1];
    let base = lastV.data;
    const rej = S.appointments.filter(a => a.clientId === c.id && a.auto && a.stato === 'annullato').map(a => a.data).sort().pop();
    if (rej && rej > base) base = rej;
    let cand = addDays(base, iv.giorni);
    if (cand <= t) cand = addDays(t, 1); // in ritardo: proponi da domani
    if (diffDays(t, cand) > (+S.settings.orizzonte || 45)) continue; // troppo lontano, lo propone più avanti
    const dur = +lastV.durata || 30;
    const slot = findSlot(cand, lastV.ora, dur); if (!slot) continue;
    S.appointments.push({
      id: uid(), clientId: c.id, data: slot.data, ora: slot.ora, durata: dur, treatmentId: lastV.treatmentId || '',
      trattamento: lastV.trattamento || '', prezzo: lastV.prezzo || 0, stato: 'proposto', auto: true,
      note: `Proposto in automatico (viene ogni ~${iv.giorni} giorni)`, creato: Date.now(),
    });
    n++;
  }
  if (n) save();
  return n;
}

/* ---------- Sheet ---------- */
function openSheet(html, bind) {
  const c = $('#sheetContent'); c.onclick = null; c.innerHTML = html;
  const s = $('#sheet'); s.classList.remove('hidden');
  requestAnimationFrame(() => requestAnimationFrame(() => s.classList.add('open')));
  $('.sheet-panel').scrollTop = 0;
  if (bind) bind(c);
}
function closeSheet() {
  const s = $('#sheet'); s.classList.remove('open');
  setTimeout(() => s.classList.add('hidden'), 220);
}
$('.sheet-backdrop').addEventListener('click', closeSheet);

/* ---------- Render ---------- */
function render() {
  const v = $('#view');
  $$('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
  let title;
  if (ui.sub?.type === 'cliente') { title = 'Scheda cliente'; v.innerHTML = viewCliente(ui.sub.id); }
  else if (ui.sub?.type === 'impostazioni') { title = 'Impostazioni'; v.innerHTML = viewImpostazioni(); }
  else {
    title = { calendario: 'Calendario', elenco: 'Appuntamenti', clienti: 'Clienti', cassa: 'Cassa' }[ui.tab];
    v.innerHTML = { calendario: viewCalendario, elenco: viewElenco, clienti: viewClienti, cassa: viewCassa }[ui.tab]();
  }
  $('#title').textContent = title;
  $('#btnBack').hidden = !ui.sub;
  $('#btnSettings').hidden = !!ui.sub;
  $('#fab').hidden = ui.sub?.type === 'impostazioni';
  bindView();
}

function backupBanner() {
  const has = S.appointments.length + S.movements.length + S.clients.length > 0;
  const last = S.settings.ultimoBackup, on = tgOn();
  if (!has || (last && diffDays(last, today()) < (on ? 3 : 14))) return '';
  const txt = on ? `Backup su Telegram non riuscito ${last ? 'da ' + diffDays(last, today()) + ' giorni' : ''}` :
    (last ? 'Ultimo backup ' + diffDays(last, today()) + ' giorni fa' : 'Backup automatico non attivo');
  return `<button class="banner warn" data-act="impostazioni">💾 ${txt}. <b>Controlla ›</b></button>`;
}
function pendingBanner() {
  const n = S.appointments.filter(a => a.stato === 'proposto').length;
  if (!n) return '';
  return `<button class="banner prop" data-act="vai-daconf">🔔 ${n === 1 ? '1 appuntamento proposto' : n + ' appuntamenti proposti'} da confermare <b>›</b></button>`;
}

function apptCard(a, showDate) {
  const tr = apptTreat(a);
  return `<button class="appt st-${a.stato}" data-appt="${a.id}">
    <div class="appt-time">${showDate ? `<small>${esc(fmtDate(a.data))}</small>` : ''}<b>${esc(a.ora)}</b><small>${+a.durata || 0} min</small></div>
    <div class="appt-body"><div class="appt-name">${esc(apptTitle(a))}</div><div class="appt-sub">${esc(tr || '—')}${+a.prezzo ? ' · ' + eur(a.prezzo) : ''}</div></div>
    <span class="badge b-${a.stato}">${STATI[a.stato]}</span></button>` +
    (a.stato === 'proposto' ? `<div class="prop-actions"><button class="ok" data-act="conferma" data-id="${a.id}">Conferma</button><button data-act="sposta" data-id="${a.id}">Sposta</button><button class="no" data-act="rifiuta" data-id="${a.id}">Rifiuta</button></div>` : '');
}

/* ----- Calendario ----- */
function viewCalendario() {
  const [y, m] = ui.calMonth.split('-').map(Number);
  const first = new Date(y, m - 1, 1), lead = (first.getDay() + 6) % 7, nd = new Date(y, m, 0).getDate();
  const st = S.settings, openMin = Math.max(60, toMin(st.chiusura) - toMin(st.apertura));
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<div class="cal-cell empty"></div>';
  for (let d = 1; d <= nd; d++) {
    const ds = `${y}-${pad(m)}-${pad(d)}`;
    const aps = S.appointments.filter(a => a.data === ds && a.stato !== 'annullato');
    const occ = aps.reduce((s, a) => s + (+a.durata || 0), 0) / openMin;
    const lvl = aps.length ? (occ >= .75 ? 3 : occ >= .4 ? 2 : 1) : 0;
    const prop = aps.some(a => a.stato === 'proposto');
    cells += `<button class="cal-cell lvl${lvl}${ds === today() ? ' today' : ''}${ds === ui.selDay ? ' sel' : ''}${isClosed(ds) ? ' closed' : ''}" data-day="${ds}">
      <span class="num">${d}</span>${aps.length ? `<span class="cnt">${aps.length} app.</span>` : ''}${prop ? '<i class="dot-prop"></i>' : ''}</button>`;
  }
  return `${pendingBanner()}${backupBanner()}
  <div class="card">
    <div class="cal-head">
      <button class="icon-btn" data-act="mese" data-d="-1"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
      <b>${MESI[m - 1]} ${y}</b>
      <button class="chip" data-act="oggi">Oggi</button>
      <button class="icon-btn" data-act="mese" data-d="1"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
    </div>
    <div class="cal-dow">${['L', 'M', 'M', 'G', 'V', 'S', 'D'].map(x => `<span>${x}</span>`).join('')}</div>
    <div class="cal-grid">${cells}</div>
    <div class="cal-legend"><span><i class="lg lvl1"></i>Poco</span><span><i class="lg lvl2"></i>Medio</span><span><i class="lg lvl3"></i>Pieno</span><span><i class="dot-prop"></i>Da confermare</span></div>
  </div>
  ${viewDay(ui.selDay)}`;
}
function viewDay(ds) {
  const st = S.settings, closed = isClosed(ds);
  const aps = S.appointments.filter(a => a.data === ds && a.stato !== 'annullato').sort(byDT);
  const incasso = S.movements.filter(x => x.data === ds && x.tipo === 'entrata').reduce((s, x) => s + (+x.importo || 0), 0);
  const free = (a, b) => `<button class="free" data-act="nuovo-app" data-day="${ds}" data-ora="${toHM(a)}">Libero ${toHM(a)} – ${toHM(b)}<span>+ prenota</span></button>`;
  let rows = '', cur = toMin(st.apertura); const end = toMin(st.chiusura);
  for (const a of aps) {
    const s = toMin(a.ora);
    if (!closed && s - cur >= 15) rows += free(cur, s);
    rows += apptCard(a);
    cur = Math.max(cur, s + (+a.durata || 0));
  }
  if (!closed && end - cur >= 15) rows += free(cur, end);
  if (closed && !aps.length) rows = `<div class="empty-state">Giorno di chiusura</div>`;
  return `<div class="day-head"><h2>${esc(fmtLong(ds))}</h2>${incasso ? `<span class="small" style="color:var(--green);font-weight:600">Incassato ${eur(incasso)}</span>` : ''}</div>${rows}`;
}

/* ----- Elenco ----- */
function viewElenco() {
  const n = S.appointments.filter(a => a.stato === 'proposto').length;
  const tabs = [['daconf', 'Da confermare' + (n ? ` (${n})` : '')], ['prossimi', 'Prossimi'], ['passati', 'Passati']];
  return `<div class="seg">${tabs.map(([k, l]) => `<button data-act="filtro" data-f="${k}" class="${ui.listFilter === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <input class="search" id="q" type="search" placeholder="Cerca cliente o trattamento" value="${esc(ui.q)}">
  <div id="elencoList">${elencoList()}</div>`;
}
function elencoList() {
  const t = today(); let L = S.appointments.slice();
  if (ui.listFilter === 'daconf') L = L.filter(a => a.stato === 'proposto').sort(byDT);
  else if (ui.listFilter === 'prossimi') L = L.filter(a => a.data >= t && a.stato !== 'annullato').sort(byDT);
  else L = L.filter(a => a.data < t).sort((a, b) => byDT(b, a));
  const q = ui.q.trim().toLowerCase();
  if (q) L = L.filter(a => (apptTitle(a) + ' ' + apptTreat(a)).toLowerCase().includes(q));
  if (!L.length) return `<div class="empty-state">${ui.listFilter === 'daconf' ? 'Nessun appuntamento da confermare 👌' : 'Nessun appuntamento'}</div>`;
  let html = '', last = '';
  for (const a of L) {
    if (a.data !== last) { html += `<div class="group-h">${esc(fmtDate(a.data, { weekday: 'long', day: 'numeric', month: 'long', year: a.data.slice(0, 4) !== t.slice(0, 4) ? 'numeric' : undefined }))}</div>`; last = a.data; }
    html += apptCard(a);
  }
  return html;
}

/* ----- Clienti ----- */
function viewClienti() {
  return `<input class="search" id="cq" type="search" placeholder="Cerca per nome o telefono" value="${esc(ui.cq)}">
  <div id="clientList">${clientList()}</div>`;
}
function clientList() {
  const q = ui.cq.trim().toLowerCase(), t = today();
  let L = S.clients.slice().sort(nameSort);
  if (q) L = L.filter(c => (fullName(c) + ' ' + (c.telefono || '')).toLowerCase().includes(q));
  if (!S.clients.length) return `<div class="empty-state">Nessuna cliente ancora.<br>Tocca <b>+</b> per aggiungerne una.</div>`;
  if (!L.length) return `<div class="empty-state">Nessun risultato</div>`;
  return L.map(c => {
    const next = S.appointments.filter(a => a.clientId === c.id && a.data >= t && a.stato !== 'annullato').sort(byDT)[0];
    const iv = clientInterval(c);
    const sub = next ? `Prossimo: ${fmtDate(next.data)} ${next.ora}${next.stato === 'proposto' ? ' (da confermare)' : ''}` : (c.telefono || 'Nessun appuntamento');
    return `<button class="row" data-client="${c.id}"><div class="avatar">${esc(initials(c))}</div>
      <div class="grow"><div class="t">${esc(fullName(c))}</div><div class="s">${esc(sub)}</div></div>
      ${iv ? `<span class="badge b-confermato">ogni ${iv.giorni} gg</span>` : ''}</button>`;
  }).join('');
}
function viewCliente(id) {
  const c = cById(id);
  if (!c) { ui.sub = null; return viewClienti(); }
  const t = today();
  const aps = S.appointments.filter(a => a.clientId === id).sort((a, b) => byDT(b, a));
  const done = aps.filter(a => a.stato === 'completato');
  const speso = S.movements.filter(m => m.clientId === id && m.tipo === 'entrata').reduce((s, m) => s + (+m.importo || 0), 0);
  const next = aps.filter(a => a.data >= t && a.stato !== 'annullato').sort(byDT)[0];
  const iv = clientInterval(c);
  const tAb = tById(c.trattamentoAbituale);
  const kv = (k, v) => v ? `<div class="kv"><span>${k}</span><span>${esc(v)}</span></div>` : '';
  const tel = c.telefono ? `<a class="btn sm" href="tel:${esc(c.telefono.replace(/\s/g, ''))}">📞 Chiama</a><a class="btn sm" href="https://wa.me/${waNumber(c.telefono)}" target="_blank" rel="noopener">💬 WhatsApp</a>` : '';
  return `<div class="card">
    <div class="profile"><div class="avatar big">${esc(initials(c))}</div><div><h2>${esc(fullName(c))}</h2><div class="muted small">${esc(c.telefono || '')}</div></div></div>
    <div class="actions">${tel}<button class="btn sm" data-act="modifica-cliente" data-id="${id}">✏️ Modifica</button></div>
  </div>
  <div class="card stats">
    <div class="stat"><div class="k">Visite fatte</div><div class="v">${done.length}</div></div>
    <div class="stat"><div class="k">Totale speso</div><div class="v">${eur(speso)}</div></div>
    <div class="stat"><div class="k">Frequenza</div><div class="v">${iv ? 'ogni ' + iv.giorni + ' gg' : '—'}</div><div class="k">${iv ? (iv.fonte === 'manuale' ? 'impostata a mano' : 'calcolata') : 'serve almeno 2 visite'}</div></div>
    <div class="stat"><div class="k">Prossimo</div><div class="v" style="font-size:15px">${next ? esc(fmtDate(next.data)) + ' ' + next.ora : '—'}</div><div class="k">${next?.stato === 'proposto' ? 'da confermare' : ''}</div></div>
  </div>
  <button class="btn primary block" data-act="nuovo-app" data-client="${id}" style="margin-bottom:12px">+ Nuovo appuntamento</button>
  <h3>Informazioni</h3>
  <div class="card">
    ${kv('Telefono', c.telefono)}${kv('Email', c.email)}${kv('Data di nascita', c.nascita ? fmtDate(c.nascita, { day: 'numeric', month: 'long', year: 'numeric' }) : '')}
    ${kv('Indirizzo', c.indirizzo)}${kv('Trattamento abituale', tAb?.nome)}${kv('Allergie / attenzioni', c.allergie)}${kv('Note', c.note)}
    <div class="kv"><span>Proposte automatiche</span><span>${c.autoProponi === false ? 'Disattivate' : 'Attive'}</span></div>
  </div>
  <h3>Storico appuntamenti (${aps.length})</h3>
  ${aps.length ? aps.map(a => apptCard(a, true)).join('') : '<div class="empty-state">Nessun appuntamento</div>'}`;
}

/* ----- Cassa ----- */
/* ----- Cassa: statistiche per periodo ----- */
function perRange() {
  const r = ui.perRef || today(), d = parse(r);
  switch (ui.per) {
    case 'giorno': return [r, r];
    case 'settimana': { const st = addDays(r, -((d.getDay() + 6) % 7)); return [st, addDays(st, 6)]; }
    case 'anno': return [`${d.getFullYear()}-01-01`, `${d.getFullYear()}-12-31`];
    case 'periodo': { const a = ui.perDa || r.slice(0, 8) + '01', b = ui.perA || r; return a <= b ? [a, b] : [b, a]; }
    default: return [ymd(new Date(d.getFullYear(), d.getMonth(), 1)), ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0))];
  }
}
function perLabel([a, b]) {
  const d = parse(a);
  switch (ui.per) {
    case 'giorno': return fmtDate(a, { weekday: 'long', day: 'numeric', month: 'long', year: a.slice(0, 4) !== today().slice(0, 4) ? 'numeric' : undefined });
    case 'settimana': { const o = { day: 'numeric', month: 'short' }; return `${fmtDate(a, o)} – ${fmtDate(b, o)}${a.slice(0, 4) !== today().slice(0, 4) ? ' ' + a.slice(0, 4) : ''}`; }
    case 'anno': return String(d.getFullYear());
    default: return `${MESI[d.getMonth()]} ${d.getFullYear()}`;
  }
}
function perShift(n) {
  const r = ui.perRef || today(), d = parse(r);
  if (ui.per === 'giorno') ui.perRef = addDays(r, n);
  else if (ui.per === 'settimana') ui.perRef = addDays(r, 7 * n);
  else if (ui.per === 'anno') ui.perRef = ymd(new Date(d.getFullYear() + n, d.getMonth(), 1));
  else ui.perRef = ymd(new Date(d.getFullYear(), d.getMonth() + n, 1));
}
function donut(segs, total, tipo) {
  const R = 70, C = 2 * Math.PI * R, gap = segs.length > 1 ? 2.5 : 0;
  let off = 0, arcs = '';
  for (const sg of segs) {
    const len = total ? sg.v / total * C : 0;
    if (len <= 0) continue;
    const vis = Math.max(len - gap, 0.8);
    arcs += `<circle class="dn-seg${ui.catSel && ui.catSel !== sg.k ? ' dim' : ''}" data-act="stat-cat" data-c="${esc(sg.k)}" cx="90" cy="90" r="${R}" stroke="${sg.col}"
      stroke-dasharray="${vis} ${C - vis}" stroke-dashoffset="${-off}" />`;
    off += len;
  }
  const centro = ui.catSel ? segs.find(x => x.k === ui.catSel) : null;
  return `<svg class="donut" viewBox="0 0 180 180">
    <circle cx="90" cy="90" r="${R}" class="dn-bg"/>
    <g transform="rotate(-90 90 90)">${arcs}</g>
    <circle cx="90" cy="90" r="52" class="dn-in"/>
    <text x="90" y="${centro ? 86 : 96}" class="dn-tot ${tipo}">${esc(eur(centro ? centro.v : total))}</text>
    ${centro ? `<text x="90" y="106" class="dn-sub">${esc(centro.k)}</text>` : ''}
  </svg>`;
}
function viewCassa() {
  if (ui.conto && !accById(ui.conto)) ui.conto = '';
  const acc = ui.conto, tipo = ui.statTipo;
  const [da, a] = perRange();
  const rel = x => !acc || x.accountId === acc || x.toAccountId === acc;
  const L = S.movements.filter(x => x.data >= da && x.data <= a && rel(x));
  const sumT = t => L.filter(x => x.tipo === t).reduce((s, x) => s + (+x.importo || 0), 0);
  const ent = sumT('entrata'), usc = sumT('uscita');
  const trIn = acc ? L.filter(x => x.tipo === 'trasferimento' && x.toAccountId === acc).reduce((s, x) => s + (+x.importo || 0), 0) : 0;
  const trOut = acc ? L.filter(x => x.tipo === 'trasferimento' && x.accountId === acc).reduce((s, x) => s + (+x.importo || 0), 0) : 0;
  // categorie del tipo scelto
  const byCat = {};
  L.filter(x => x.tipo === tipo).forEach(x => { const k = x.categoria || 'Senza categoria'; byCat[k] = (byCat[k] || 0) + (+x.importo || 0); });
  const tot = tipo === 'uscita' ? usc : ent;
  const segs = Object.entries(byCat).sort((p, q) => q[1] - p[1]).map(([k, v]) => ({ k, v, col: k === 'Senza categoria' ? '#b9adb3' : catColor(k) }));
  if (ui.catSel && !byCat[ui.catSel]) ui.catSel = '';
  const pct = v => tot ? (v / tot * 100 < 1 && v > 0 ? '<1' : Math.round(v / tot * 100)) + '%' : '';
  const catRows = segs.map(sg => `<button class="crow ${ui.catSel === sg.k ? 'on' : ''}" data-act="stat-cat" data-c="${esc(sg.k)}">
      <span class="crow-ic" style="background:${sg.col}">${sg.k === 'Senza categoria' ? '?' : esc(catIcon(sg.k))}</span>
      <span class="crow-n">${esc(sg.k)}</span><span class="crow-p">${pct(sg.v)}</span><span class="crow-v">${eur(sg.v)}</span></button>`).join('');

  // saldi conti
  const totAll = S.accounts.reduce((s, x) => s + accBalance(x.id), 0);
  const chips = `<div class="acc-strip">
    <button class="acc ${!acc ? 'on' : ''}" data-act="conto" data-id=""><span class="acc-n">Tutti i conti</span><b style="${totAll < 0 ? 'color:var(--red)' : ''}">${eur(totAll)}</b></button>
    ${S.accounts.map(x => { const b = accBalance(x.id); return `<button class="acc ${acc === x.id ? 'on' : ''}" data-act="conto" data-id="${x.id}" style="--c:${esc(x.colore || '#8e3b5f')}"><span class="acc-n"><i class="acc-dot"></i>${esc(x.nome)}</span><b style="${b < 0 ? 'color:var(--red)' : ''}">${eur(b)}</b></button>`; }).join('')}
    <button class="acc add" data-act="conto-nuovo"><span class="acc-n">+ Nuovo conto</span><b>&nbsp;</b></button>
  </div>`;

  // elenco movimenti del periodo
  let shown = L.slice();
  if (ui.catSel) shown = shown.filter(x => x.tipo === tipo && (x.categoria || 'Senza categoria') === ui.catSel);
  else {
    if (ui.cassaFilter === 'entrate') shown = shown.filter(x => x.tipo === 'entrata' || (acc && x.tipo === 'trasferimento' && x.toAccountId === acc));
    if (ui.cassaFilter === 'uscite') shown = shown.filter(x => x.tipo === 'uscita' || (acc && x.tipo === 'trasferimento' && x.accountId === acc));
    if (ui.cassaFilter === 'trasf') shown = shown.filter(x => x.tipo === 'trasferimento');
  }
  shown.sort((p, q) => q.data.localeCompare(p.data) || (q.creato || 0) - (p.creato || 0));
  let list = '', last = '';
  for (const x of shown) {
    if (x.data !== last) { list += `<div class="group-h">${esc(fmtLong(x.data))}</div>`; last = x.data; }
    const c = cById(x.clientId);
    if (x.tipo === 'trasferimento') {
      const sign = !acc ? 0 : (x.toAccountId === acc ? 1 : -1);
      list += `<button class="mov" data-mov="${x.id}"><div class="ic tr"><svg viewBox="0 0 24 24"><path d="M4 8h14l-3-3M20 16H6l3 3"/></svg></div>
        <div class="grow" style="flex:1;min-width:0"><div class="appt-name">${esc(x.descrizione || 'Trasferimento')}</div><div class="appt-sub">${esc(accName(x.accountId))} → ${esc(accName(x.toAccountId))}</div></div>
        <div class="amt ${sign > 0 ? 'in' : sign < 0 ? 'out' : ''}">${sign > 0 ? '+' : sign < 0 ? '−' : ''}${eur(x.importo)}</div></button>`;
      continue;
    }
    const inn = x.tipo === 'entrata';
    const sub = [!acc ? accName(x.accountId) : '', x.categoria, x.metodo, c ? fullName(c) : ''].filter(Boolean).join(' · ');
    const ico = x.categoria ? `<div class="ic cat" style="background:${catColor(x.categoria)}">${esc(catIcon(x.categoria))}</div>` : `<div class="ic ${inn ? 'in' : 'out'}"><svg viewBox="0 0 24 24"><path d="${inn ? 'M12 19V5M5 12l7 7 7-7' : 'M12 5v14M5 12l7-7 7 7'}"/></svg></div>`;
    list += `<button class="mov" data-mov="${x.id}">${ico}
      <div class="grow" style="flex:1;min-width:0"><div class="appt-name">${esc(x.descrizione || x.categoria || (inn ? 'Entrata' : 'Uscita'))}</div><div class="appt-sub">${esc(sub)}</div></div>
      <div class="amt ${inn ? 'in' : 'out'}">${inn ? '+' : '−'}${eur(x.importo)}</div></button>`;
  }
  const saldo = ent - usc + trIn - trOut;
  const pers = [['giorno', 'Giorno'], ['settimana', 'Settimana'], ['mese', 'Mese'], ['anno', 'Anno'], ['periodo', 'Periodo']];
  const nav = ui.per === 'periodo'
    ? `<div class="per-range"><input type="date" id="perDa" value="${da}"><span>→</span><input type="date" id="perA" value="${a}"></div>`
    : `<div class="cal-head" style="margin:4px 0 0">
        <button class="icon-btn" data-act="per-nav" data-d="-1"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
        <b class="per-lab" data-act="per-oggi">${esc(perLabel([da, a]))}</b>
        <button class="icon-btn" data-act="per-nav" data-d="1"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button></div>`;
  return `${chips}
  <div class="card stat">
    <div class="stat-tipo">
      <button data-act="stat-tipo" data-f="uscita" class="${tipo === 'uscita' ? 'on' : ''}">Spese<small>${eur(usc)}</small></button>
      <button data-act="stat-tipo" data-f="entrata" class="${tipo === 'entrata' ? 'on' : ''}">Entrate<small>${eur(ent)}</small></button>
    </div>
    <div class="per-tabs">${pers.map(([k, l]) => `<button data-act="per" data-f="${k}" class="${ui.per === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    ${nav}
    <div class="donut-wrap">${donut(segs, tot, tipo)}
      ${!segs.length ? `<div class="donut-empty">Nessuna ${tipo === 'uscita' ? 'spesa' : 'entrata'} in questo periodo</div>` : ''}</div>
    <div class="stat-bal">Saldo del periodo${acc && (trIn || trOut) ? ' (con trasferimenti)' : ''}: <b style="color:${saldo >= 0 ? 'var(--green)' : 'var(--red)'}">${saldo >= 0 ? '+' : ''}${eur(saldo)}</b></div>
  </div>
  <div class="actions three" style="margin:0 0 12px"><button class="btn green" data-act="nuova-entrata">+ Entrata</button><button class="btn danger" data-act="nuova-uscita">− Uscita</button><button class="btn" data-act="nuovo-trasf">⇄ Trasferisci</button></div>
  ${catRows ? `<div class="crows">${catRows}</div>` : ''}
  <h3 style="display:flex;align-items:center;justify-content:space-between">Movimenti ${ui.catSel ? `· ${esc(ui.catSel)} <button class="chip" data-act="stat-cat" data-c="${esc(ui.catSel)}" style="text-transform:none;letter-spacing:0">✕ Tutte</button>` : ''}</h3>
  ${ui.catSel ? '' : `<div class="seg">${[['tutti', 'Tutti'], ['entrate', 'Entrate'], ['uscite', 'Uscite'], ['trasf', 'Trasf.']].map(([k, l]) => `<button data-act="cassa-filtro" data-f="${k}" class="${ui.cassaFilter === k ? 'on' : ''}">${l}</button>`).join('')}</div>`}
  ${list || '<div class="empty-state">Nessun movimento in questo periodo</div>'}`;
}

/* ----- Impostazioni ----- */
function viewImpostazioni() {
  const st = S.settings;
  return `<h3>Inserimento entrate e uscite</h3>
  <div class="card f">
    <div class="seg" style="margin:0">
      <button data-act="ins-modo" data-f="rapido" class="${st.inserimento !== 'classico' ? 'on' : ''}">⚡ Rapido (icone)</button>
      <button data-act="ins-modo" data-f="classico" class="${st.inserimento === 'classico' ? 'on' : ''}">📝 Classico (modulo)</button>
    </div>
    <p class="hint">Scegli quale schermata usare per aggiungere entrate, uscite e trasferimenti.</p>
  </div>

  <h3>Conti</h3>
  <div class="card">${S.accounts.map(a => `<button class="list-btn" data-act="conto-modifica" data-id="${a.id}"><span><i class="acc-dot" style="--c:${esc(a.colore || '#8e3b5f')}"></i> <b>${esc(a.nome)}</b>${a.id === st.contoIncassi ? '<br><span class="small muted">Qui vanno gli incassi dei trattamenti</span>' : ''}</span><span>${eur(accBalance(a.id))} ›</span></button>`).join('')}
    <button class="btn sm" data-act="conto-nuovo" style="margin-top:10px">+ Aggiungi conto</button></div>

  ${Object.keys(LISTE).map(k => `<h3>${LISTE[k].titolo}</h3>
  <div class="card">${lista(k).map((v, i) => `<div class="li-row">${k !== 'metodi' ? `<i class="li-ic" style="background:${catColor(v)}">${esc(catIcon(v))}</i>` : ''}<span>${esc(v)}</span>
      <button class="li-b" data-act="li-su" data-k="${k}" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Sposta su">↑</button>
      <button class="li-b" data-act="li-ren" data-k="${k}" data-i="${i}" aria-label="Rinomina">✎</button>
      <button class="li-b del" data-act="li-del" data-k="${k}" data-i="${i}" aria-label="Elimina">✕</button></div>`).join('') || '<div class="muted small">Nessuna voce</div>'}
    <button class="btn sm" data-act="li-add" data-k="${k}" style="margin-top:10px">+ Aggiungi</button></div>`).join('')}

  <h3>Trattamenti e prezzi</h3>
  <div class="card">${S.treatments.map(t => `<button class="list-btn" data-act="tratt" data-id="${t.id}"><span><b>${esc(t.nome)}</b><br><span class="small muted">${t.durata} min</span></span><span>${eur(t.prezzo)} ›</span></button>`).join('') || '<div class="muted">Nessun trattamento</div>'}
    <button class="btn sm" data-act="tratt" style="margin-top:10px">+ Aggiungi trattamento</button></div>

  <h3>Orari</h3>
  <div class="card f">
    <div class="two"><div><label>Apertura</label><input type="time" data-set="apertura" value="${st.apertura}"></div><div><label>Chiusura</label><input type="time" data-set="chiusura" value="${st.chiusura}"></div></div>
    <label>Giorni di chiusura</label>
    <div class="days-pick">${[1, 2, 3, 4, 5, 6, 0].map(d => `<label><input type="checkbox" data-closed="${d}" ${st.giorniChiusi.includes(d) ? 'checked' : ''}><span>${GIORNI[d]}</span></label>`).join('')}</div>
  </div>

  <h3>Appuntamenti automatici</h3>
  <div class="card f">
    <label class="check"><input type="checkbox" data-set="autoProposte" ${st.autoProposte ? 'checked' : ''}> Proponi in automatico il prossimo appuntamento</label>
    <p class="hint">Dopo qualche visita l'app capisce ogni quanto viene la cliente e le propone il prossimo appuntamento (stesso giorno e ora, se liberi). Tu devi solo confermarlo.</p>
    <div class="two">
      <div><label>Visite minime per capirlo</label><select data-set="minVisite">${[2, 3, 4, 5].map(n => `<option ${+st.minVisite === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label>Proponi con anticipo max (giorni)</label><input type="number" inputmode="numeric" min="7" max="180" data-set="orizzonte" value="${st.orizzonte}"></div>
    </div>
  </div>

  ${viewBackupSettings()}
  <h3>Zona pericolosa</h3>
  <div class="card"><button class="btn danger block" data-act="reset">Cancella tutti i dati</button></div>
  <p class="hint" style="text-align:center">Agenda &amp; Cassa · v1.6</p>`;
}

/* ---------- Binding dei campi della vista ---------- */
function bindView() {
  for (const [id, k] of [['perDa', 'perDa'], ['perA', 'perA']]) { const el = $('#' + id); if (el) el.addEventListener('change', () => { if (el.value) { ui[k] = el.value; ui.catSel = ''; render(); } }); }
  const accOn = $('.acc-strip .acc.on');
  if (accOn && ui.conto) { const st = accOn.parentElement; st.scrollLeft = accOn.offsetLeft - (st.clientWidth - accOn.offsetWidth) / 2; }
  const q = $('#q');
  if (q) q.addEventListener('input', () => { ui.q = q.value; $('#elencoList').innerHTML = elencoList(); });
  const cq = $('#cq');
  if (cq) cq.addEventListener('input', () => { ui.cq = cq.value; $('#clientList').innerHTML = clientList(); });
  $$('[data-set]').forEach(el => el.addEventListener('change', () => {
    const k = el.dataset.set;
    S.settings[k] = el.type === 'checkbox' ? el.checked : (el.type === 'number' || k === 'minVisite' ? +el.value : el.value);
    save(); if (runRecurrence()) toast('Nuove proposte di appuntamento create'); else toast('Salvato');
  }));
  $$('[data-closed]').forEach(el => el.addEventListener('change', () => {
    const d = +el.dataset.closed, g = new Set(S.settings.giorniChiusi);
    el.checked ? g.add(d) : g.delete(d);
    S.settings.giorniChiusi = [...g]; save(); toast('Salvato');
  }));
}

/* ---------- Form: appuntamento ---------- */
function nextRoundTime() {
  const d = new Date(); let m = d.getHours() * 60 + d.getMinutes();
  m = Math.ceil(m / 30) * 30;
  const open = toMin(S.settings.apertura), close = toMin(S.settings.chiusura);
  if (m < open || m >= close) m = open;
  return toHM(m);
}
function apptForm(a, pre = {}) {
  const isNew = !a;
  const x = a ? { ...a } : { data: pre.data || ui.selDay || today(), ora: pre.ora || nextRoundTime(), durata: 30, clientId: pre.clientId || '', treatmentId: '', prezzo: '', stato: 'confermato', note: '' };
  if (isNew && x.clientId) { const c = cById(x.clientId); const t = c && tById(c.trattamentoAbituale); if (t) { x.treatmentId = t.id; x.durata = t.durata; x.prezzo = t.prezzo; } }
  if (pre.stato) x.stato = pre.stato;
  const opts = S.clients.slice().sort(nameSort).map(c => `<option value="${c.id}" ${c.id === x.clientId ? 'selected' : ''}>${esc(fullName(c))}</option>`).join('');
  const tOpts = S.treatments.map(t => `<option value="${t.id}" ${t.id === x.treatmentId ? 'selected' : ''}>${esc(t.nome)}</option>`).join('');
  openSheet(`<h2>${isNew ? 'Nuovo appuntamento' : 'Modifica appuntamento'}</h2>
  <form class="f" id="fa">
    <label>Cliente</label>
    <select name="clientId"><option value="">— Seleziona —</option><option value="__new">+ Nuova cliente…</option>${opts}</select>
    <div id="newClient" hidden><input name="nuovoNome" placeholder="Nome e cognome" style="margin-top:8px"><input name="nuovoTel" type="tel" placeholder="Telefono (facoltativo)" style="margin-top:8px"></div>
    <label>Trattamento</label>
    <select name="treatmentId"><option value="">— Altro (scrivi sotto) —</option>${tOpts}</select>
    <input name="trattamento" placeholder="Descrizione trattamento" value="${esc(x.trattamento || '')}" style="margin-top:8px" ${x.treatmentId ? 'hidden' : ''}>
    <div class="two"><div><label>Giorno</label><input type="date" name="data" value="${x.data}" required></div><div><label>Ora</label><input type="time" name="ora" value="${x.ora}" step="300" required></div></div>
    <div class="two"><div><label>Durata (min)</label><input type="number" inputmode="numeric" name="durata" value="${+x.durata || 30}" min="5" step="5"></div><div><label>Prezzo €</label><input name="prezzo" inputmode="decimal" value="${x.prezzo !== '' && x.prezzo != null ? String(x.prezzo).replace('.', ',') : ''}" placeholder="0,00"></div></div>
    <label>Stato</label>
    <select name="stato">${Object.entries(STATI).map(([k, l]) => `<option value="${k}" ${k === x.stato ? 'selected' : ''}>${l}</option>`).join('')}</select>
    <label>Note</label><textarea name="note" placeholder="Note sull'appuntamento">${esc(x.note || '')}</textarea>
    <div class="btns"><button type="button" class="btn" data-close>Annulla</button><button class="btn primary">Salva</button></div>
  </form>`, root => {
    const f = $('#fa', root);
    $('[data-close]', root).onclick = closeSheet;
    f.clientId.onchange = () => {
      $('#newClient', root).hidden = f.clientId.value !== '__new';
      const c = cById(f.clientId.value), t = c && tById(c.trattamentoAbituale);
      if (t && !f.treatmentId.value) { f.treatmentId.value = t.id; f.treatmentId.onchange(); }
    };
    f.treatmentId.onchange = () => {
      const t = tById(f.treatmentId.value);
      f.trattamento.hidden = !!t;
      if (t) { f.durata.value = t.durata; f.prezzo.value = String(t.prezzo).replace('.', ','); }
    };
    f.onsubmit = e => {
      e.preventDefault();
      let cid = f.clientId.value;
      if (cid === '__new') {
        const nm = f.nuovoNome.value.trim();
        if (!nm) { toast('Scrivi il nome della nuova cliente'); return; }
        const parts = nm.split(/\s+/);
        const c = { id: uid(), nome: parts.shift(), cognome: parts.join(' '), telefono: f.nuovoTel.value.trim(), creato: Date.now() };
        S.clients.push(c); cid = c.id;
      }
      const t = tById(f.treatmentId.value);
      const obj = {
        clientId: cid, treatmentId: t ? t.id : '', trattamento: t ? '' : f.trattamento.value.trim(),
        data: f.data.value, ora: f.ora.value, durata: +f.durata.value || 30, prezzo: parseNum(f.prezzo.value),
        stato: f.stato.value, note: f.note.value.trim(),
      };
      if (!obj.data || !obj.ora) { toast('Inserisci giorno e ora'); return; }
      if (!cid && !obj.trattamento && !t) { toast('Scegli una cliente o scrivi una descrizione'); return; }
      if (obj.stato !== 'annullato' && overlaps(obj.data, toMin(obj.ora), obj.durata, a?.id) &&
        !confirm('Attenzione: questo orario si sovrappone a un altro appuntamento. Salvare comunque?')) return;
      if (isNew) S.appointments.push({ id: uid(), ...obj, creato: Date.now() });
      else Object.assign(aById(a.id), obj);
      save(); runRecurrence(); closeSheet();
      ui.selDay = obj.data; ui.calMonth = obj.data.slice(0, 7);
      render(); toast('Appuntamento salvato');
    };
  });
}

/* ---------- Dettaglio appuntamento ---------- */
function apptDetail(id) {
  const a = aById(id); if (!a) return;
  const c = cById(a.clientId);
  const kv = (k, v) => v ? `<div class="kv"><span>${k}</span><span>${esc(v)}</span></div>` : '';
  const msg = c ? `Ciao ${c.nome || ''}, ti ricordo l'appuntamento di ${fmtLong(a.data)} alle ${a.ora}${apptTreat(a) ? ' (' + apptTreat(a) + ')' : ''}. Fammi sapere se confermi, grazie! 😊` : '';
  const mov = a.movementId && mById(a.movementId);
  let btns = '';
  if (a.stato === 'proposto') btns += `<button class="btn green block" data-a="conferma">✓ Conferma appuntamento</button>`;
  if (a.stato === 'confermato' || a.stato === 'proposto') btns += `<button class="btn primary block" data-a="fatto">✓ Fatto + registra incasso</button>`;
  if (a.stato === 'completato') btns += mov ? `<button class="btn block" data-a="incasso">💶 Vedi incasso (${eur(mov.importo)})</button>` : `<button class="btn primary block" data-a="incasso">💶 Registra incasso</button>`;
  if (c?.telefono && a.stato !== 'annullato' && a.stato !== 'completato') btns += `<a class="btn block" href="https://wa.me/${waNumber(c.telefono)}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">💬 Manda promemoria WhatsApp</a>`;
  openSheet(`<h2>${esc(apptTitle(a))}</h2>
    <div class="card">
      ${kv('Quando', fmtLong(a.data) + ' alle ' + a.ora)}${kv('Durata', (+a.durata || 0) + ' min')}${kv('Trattamento', apptTreat(a))}
      ${kv('Prezzo', +a.prezzo ? eur(a.prezzo) : '')}<div class="kv"><span>Stato</span><span><span class="badge b-${a.stato}">${STATI[a.stato]}</span></span></div>${kv('Note', a.note)}
    </div>
    <div style="display:grid;gap:8px">${btns}</div>
    <div class="actions">
      <button class="btn" data-a="modifica">✏️ Modifica</button>
      ${c ? `<button class="btn" data-a="cliente">👤 Scheda</button>` : ''}
    </div>
    <div class="actions">
      ${a.stato !== 'annullato' ? `<button class="btn danger" data-a="annulla">Annulla app.</button>` : ''}
      <button class="btn danger" data-a="elimina">Elimina</button>
    </div>`, root => {
    root.onclick = e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const act = b.dataset.a;
      if (act === 'conferma') { a.stato = 'confermato'; save(); closeSheet(); render(); toast('Confermato ✓'); }
      if (act === 'fatto') { a.stato = 'completato'; save(); runRecurrence(); render(); openIncasso(a); }
      if (act === 'incasso') openIncasso(a);
      if (act === 'modifica') apptForm(a, a.stato === 'proposto' ? { stato: 'confermato' } : {});
      if (act === 'cliente') { closeSheet(); ui.tab = 'clienti'; ui.sub = { type: 'cliente', id: c.id }; render(); }
      if (act === 'annulla') { a.stato = 'annullato'; save(); runRecurrence(); closeSheet(); render(); toast('Appuntamento annullato'); }
      if (act === 'elimina' && confirm('Eliminare definitivamente questo appuntamento?')) {
        S.appointments = S.appointments.filter(z => z.id !== a.id); save(); closeSheet(); render(); toast('Eliminato');
      }
    };
  });
}
function openIncasso(a) {
  const m = a.movementId && mById(a.movementId);
  if (m) movForm(m);
  else movForm(null, { tipo: 'entrata', importo: a.prezzo, clientId: a.clientId, descrizione: apptTreat(a) || 'Trattamento', categoria: 'Trattamento', data: a.data, appointmentId: a.id, accountId: S.settings.contoIncassi });
}

/* ---------- Form: movimento (entrata/uscita/trasferimento) ---------- */
function movForm(m, pre = {}) {
  if (S.settings.inserimento !== 'classico' && !pre.classico) return movFormRapido(m, pre);
  return movFormClassico(m, pre);
}
function movFormClassico(m, pre = {}) {
  const isNew = !m;
  const defAcc = ui.conto || S.settings.contoIncassi || S.accounts[0].id;
  const x = m ? { ...m } : Object.assign({ tipo: 'entrata', importo: '', data: today(), categoria: '', metodo: 'Contanti', clientId: '', descrizione: '', appointmentId: '', accountId: defAcc, toAccountId: '' }, pre);
  if (x.tipo === 'trasferimento' && !x.toAccountId) x.toAccountId = (S.accounts.find(a => a.id !== x.accountId) || {}).id || '';
  // opzioni dalle liste personalizzate; se il movimento ha una voce non più in lista, la mantiene
  const optList = (arr, sel, keep) => {
    const L = arr.slice(); if (keep && sel && !L.includes(sel)) L.push(sel);
    if (!L.length) return '<option value="">—</option>';
    return L.map(k => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(k)}</option>`).join('');
  };
  const NEWOPT = '<option value="__new">+ Nuova categoria…</option>';
  const catOpts = tipo => optList(lista(tipo === 'uscita' ? 'catUscita' : 'catEntrata'), x.categoria, !isNew && tipo === m?.tipo).replace('<option value="">—</option>', '') + NEWOPT;
  const cOpts = S.clients.slice().sort(nameSort).map(c => `<option value="${c.id}" ${c.id === x.clientId ? 'selected' : ''}>${esc(fullName(c))}</option>`).join('');
  const aOpts = sel => S.accounts.map(a => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.nome)}</option>`).join('');
  const titolo = t => isNew ? ({ entrata: 'Nuova entrata', uscita: 'Nuova uscita', trasferimento: 'Trasferimento' }[t]) : (t === 'trasferimento' ? 'Trasferimento' : 'Movimento');
  openSheet(`<h2>${titolo(x.tipo)}</h2>
  <form class="f" id="fm">
    <div class="seg" style="margin-top:4px"><button type="button" data-t="entrata" class="${x.tipo === 'entrata' ? 'on' : ''}">↓ Entrata</button><button type="button" data-t="uscita" class="${x.tipo === 'uscita' ? 'on' : ''}">↑ Uscita</button><button type="button" data-t="trasferimento" class="${x.tipo === 'trasferimento' ? 'on' : ''}">⇄ Trasf.</button></div>
    <label>Importo €</label><input name="importo" inputmode="decimal" placeholder="0,00" value="${x.importo !== '' && x.importo != null ? String(x.importo).replace('.', ',') : ''}" style="font-size:22px;font-weight:700" required>
    <div class="nt" ${x.tipo === 'trasferimento' ? 'hidden' : ''}><label>Conto</label><select name="accountId">${aOpts(x.accountId)}</select></div>
    <div class="tr two" ${x.tipo === 'trasferimento' ? '' : 'hidden'}><div><label>Dal conto</label><select name="daConto">${aOpts(x.accountId)}</select></div><div><label>Al conto</label><select name="aConto">${aOpts(x.toAccountId)}</select></div></div>
    <div class="two"><div><label>Data</label><input type="date" name="data" value="${x.data}" required></div><div class="nt" ${x.tipo === 'trasferimento' ? 'hidden' : ''}><label>Pagamento</label><select name="metodo">${optList(lista('metodi'), x.metodo, !isNew)}</select></div></div>
    <div class="nt" ${x.tipo === 'trasferimento' ? 'hidden' : ''}><label>Categoria</label><select name="categoria">${catOpts(x.tipo === 'trasferimento' ? 'entrata' : x.tipo)}</select></div>
    <label>Descrizione</label><input name="descrizione" value="${esc(x.descrizione || '')}" placeholder="${x.tipo === 'trasferimento' ? 'Es. accantono per le tasse' : 'Es. manicure, ordine prodotti…'}">
    <div id="cliWrap" ${x.tipo !== 'entrata' ? 'hidden' : ''}><label>Cliente (facoltativo)</label><select name="clientId"><option value="">—</option>${cOpts}</select></div>
    <div class="btns">${isNew ? '<button type="button" class="btn" data-close>Annulla</button>' : '<button type="button" class="btn danger" data-del>Elimina</button>'}<button class="btn primary">Salva</button></div>
  </form>`, root => {
    const f = $('#fm', root); let tipo = x.tipo;
    $$('[data-t]', root).forEach(b => b.onclick = () => {
      const prev = tipo; tipo = b.dataset.t; $$('[data-t]', root).forEach(z => z.classList.toggle('on', z === b));
      const tr = tipo === 'trasferimento';
      $$('.nt', root).forEach(el => el.hidden = tr); $('.tr', root).hidden = !tr;
      if (tr) {
        f.daConto.value = f.accountId.value;
        if (f.aConto.value === f.daConto.value) { const o = S.accounts.find(a => a.id !== f.daConto.value); if (o) f.aConto.value = o.id; }
      } else if (prev === 'trasferimento') f.accountId.value = f.daConto.value;
      if (!tr && (prev !== tipo)) { x.categoria = ''; f.categoria.innerHTML = catOpts(tipo); }
      $('#cliWrap', root).hidden = tipo !== 'entrata';
      $('h2', root).textContent = titolo(tipo);
    });
    let lastCat = f.categoria.value;
    f.categoria.onchange = () => {
      if (f.categoria.value !== '__new') { lastCat = f.categoria.value; return; }
      const n = nuovaCategoria(tipo);
      x.categoria = n || lastCat; f.categoria.innerHTML = catOpts(tipo); lastCat = f.categoria.value;
    };
    const cl = $('[data-close]', root); if (cl) cl.onclick = closeSheet;
    const del = $('[data-del]', root);
    if (del) del.onclick = () => {
      if (!confirm('Eliminare questo movimento?')) return;
      S.movements = S.movements.filter(z => z.id !== m.id);
      S.appointments.forEach(a => { if (a.movementId === m.id) a.movementId = ''; });
      save(); closeSheet(); render(); toast('Eliminato');
    };
    setTimeout(() => { if (isNew && !f.importo.value) f.importo.focus(); }, 250);
    f.onsubmit = e => {
      e.preventDefault();
      const imp = parseNum(f.importo.value);
      if (!(imp > 0)) { toast('Inserisci un importo'); return; }
      let obj;
      if (tipo === 'trasferimento') {
        if (f.daConto.value === f.aConto.value) { toast('Scegli due conti diversi'); return; }
        obj = { tipo, importo: imp, data: f.data.value, accountId: f.daConto.value, toAccountId: f.aConto.value, descrizione: f.descrizione.value.trim(), categoria: '', metodo: '', clientId: '' };
      } else {
        obj = { tipo, importo: imp, data: f.data.value, accountId: f.accountId.value, toAccountId: '', metodo: f.metodo.value, categoria: f.categoria.value === '__new' ? '' : f.categoria.value, descrizione: f.descrizione.value.trim(), clientId: tipo === 'entrata' ? f.clientId.value : '' };
      }
      if (isNew) {
        const nm = { id: uid(), ...obj, appointmentId: tipo === 'entrata' ? (x.appointmentId || '') : '', creato: Date.now() };
        S.movements.push(nm);
        if (nm.appointmentId) { const a = aById(nm.appointmentId); if (a) a.movementId = nm.id; }
      } else Object.assign(mById(m.id), obj);
      save(); closeSheet(); render();
      toast({ entrata: 'Entrata registrata', uscita: 'Uscita registrata', trasferimento: 'Trasferimento registrato' }[tipo]);
    };
  });
}

/* ---------- Nuova categoria al volo ---------- */
function nuovaCategoria(tipo) {
  const k = tipo === 'uscita' ? 'catUscita' : 'catEntrata';
  const n = (prompt(`Nuova categoria ${tipo === 'uscita' ? 'di uscita' : 'di entrata'}:`) || '').trim();
  if (!n) return '';
  const L = S.settings[k] = lista(k).slice();
  const ex = L.find(v => v.toLowerCase() === n.toLowerCase());
  if (ex) return ex;
  L.push(n); save(); toast(`Categoria "${n}" aggiunta`);
  return n;
}

/* ---------- Inserimento rapido (icone) ---------- */
const ICONE = [['tratt', '💅'], ['manicure', '💅'], ['unghie', '💅'], ['pedicure', '🦶'], ['viso', '🧖‍♀️'], ['massagg', '💆‍♀️'], ['capell', '💇‍♀️'], ['ceret', '🪒'],
  ['vendit', '🛍️'], ['prodott', '🧴'], ['affitt', '🏠'], ['utenz', '💡'], ['luce', '💡'], ['gas', '🔥'], ['acqua', '🚰'], ['attrezz', '🧰'],
  ['tass', '🧾'], ['contribut', '🧾'], ['stipend', '💼'], ['ricaric', '🔋'], ['spesa', '🛒'], ['aliment', '🛒'], ['benzin', '⛽'], ['carbur', '⛽'],
  ['auto', '🚗'], ['salute', '💊'], ['farmac', '💊'], ['sport', '💪'], ['palestr', '💪'], ['abbonam', '📺'], ['telefon', '📱'], ['internet', '📶'],
  ['regal', '🎁'], ['ristor', '🍽️'], ['bar', '☕'], ['viagg', '✈️'], ['vacanz', '🏖️'], ['formaz', '🎓'], ['corso', '🎓'], ['pubblic', '📣'],
  ['marketing', '📣'], ['banca', '🏦'], ['commission', '🏦'], ['finanz', '💸'], ['prestit', '💸'], ['mutuo', '🏦'], ['risparm', '🐷'], ['mancia', '🪙'],
  ['contant', '💶'], ['carta', '💳'], ['bonific', '🏦'], ['satispay', '📲'], ['paypal', '📲'], ['pulizi', '🧽'], ['casa', '🏠'], ['figli', '🧸'],
  ['animal', '🐾'], ['vestit', '👗'], ['abbigl', '👗'], ['svago', '🎉'], ['uscit', '🍸'], ['altro', '•••']];
const CAT_COL = ['#e5484d', '#f76b15', '#e6a01f', '#30a46c', '#12a594', '#0091ff', '#6e56cf', '#d6409f', '#8e3b5f', '#5b6b78'];
function catIcon(n) { const l = n.toLowerCase(); const f = ICONE.find(([k]) => l.includes(k)); return f ? f[1] : (n.trim()[0] || '?').toUpperCase(); }
function catColor(n) {
  for (const [k, off] of [['catUscita', 0], ['catEntrata', 3]]) { const i = lista(k).indexOf(n); if (i >= 0) return CAT_COL[(i + off) % CAT_COL.length]; }
  let h = 0; for (const ch of n.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) | 0; return CAT_COL[Math.abs(h) % CAT_COL.length]; }

function movFormRapido(m, pre = {}) {
  const isNew = !m;
  const defAcc = ui.conto || S.settings.contoIncassi || S.accounts[0].id;
  const x = m ? { ...m } : Object.assign({ tipo: 'uscita', importo: '', data: today(), categoria: '', metodo: '', clientId: '', descrizione: '', appointmentId: '', accountId: defAcc, toAccountId: '' }, pre);
  if (isNew && !pre.appointmentId) x.categoria = ''; // nuovo movimento: la categoria si sceglie toccando l'icona
  const st = { tipo: x.tipo, acc: x.accountId || defAcc, to: x.toAccountId || (S.accounts.find(a => a.id !== (x.accountId || defAcc)) || {}).id || '', cat: x.categoria || '', data: x.data, met: x.metodo || '' };
  if (st.tipo === 'entrata' && !st.cat && x.appointmentId) st.cat = lista('catEntrata')[0] || '';
  const d0 = today(), d1 = addDays(d0, -1), d2 = addDays(d0, -2);
  const ddmm = ds => `${+ds.slice(8)}/${+ds.slice(5, 7)}`;
  const accChips = (sel, g) => S.accounts.map(a => `<button type="button" class="qchip ${a.id === sel ? 'on' : ''}" data-g="${g}" data-v="${a.id}" style="--c:${esc(a.colore || '#8e3b5f')}"><i class="acc-dot"></i>${esc(a.nome)}</button>`).join('');
  const catGrid = () => {
    const L = lista(st.tipo === 'entrata' ? 'catEntrata' : 'catUscita').slice();
    if (st.cat && !L.includes(st.cat)) L.push(st.cat);
    return L.map(c => `<button type="button" class="qcat ${c === st.cat ? 'on' : ''}" data-g="cat" data-v="${esc(c)}"><span class="qcat-ic" style="background:${catColor(c)}">${esc(catIcon(c))}</span><span class="qcat-l">${esc(c)}</span></button>`).join('') +
      `<button type="button" class="qcat" data-g="newcat"><span class="qcat-ic new">+</span><span class="qcat-l">Nuova</span></button>`;
  };
  const metChips = () => { const L = lista('metodi').slice(); if (st.met && !L.includes(st.met)) L.push(st.met); return L.map(k => `<button type="button" class="qchip sm ${k === st.met ? 'on' : ''}" data-g="met" data-v="${esc(k)}">${esc(k)}</button>`).join(''); };
  const custom = ![d0, d1, d2].includes(st.data);
  const cOpts = S.clients.slice().sort(nameSort).map(c => `<option value="${c.id}" ${c.id === x.clientId ? 'selected' : ''}>${esc(fullName(c))}</option>`).join('');
  openSheet(`<div class="q" id="q">
    <div class="q-tipo">
      <button type="button" data-tipo="uscita" class="${st.tipo === 'uscita' ? 'on' : ''}">Uscita</button>
      <button type="button" data-tipo="entrata" class="${st.tipo === 'entrata' ? 'on' : ''}">Entrata</button>
      <button type="button" data-tipo="trasferimento" class="${st.tipo === 'trasferimento' ? 'on' : ''}">Trasferimento</button>
    </div>
    <label class="q-amount t-${st.tipo}"><span class="q-sign">${st.tipo === 'entrata' ? '+' : st.tipo === 'uscita' ? '−' : '⇄'}</span>
      <input id="qImp" inputmode="decimal" placeholder="0" value="${x.importo !== '' && x.importo != null ? String(x.importo).replace('.', ',') : ''}" autocomplete="off"><span class="q-eur">€</span></label>

    <div class="q-lab" id="qAccLab">${st.tipo === 'trasferimento' ? 'Dal conto' : 'Conto'}</div>
    <div class="q-row">${accChips(st.acc, 'acc')}</div>
    <div id="qTo" ${st.tipo === 'trasferimento' ? '' : 'hidden'}><div class="q-lab">Al conto</div><div class="q-row">${accChips(st.to, 'to')}</div></div>

    <div id="qCatWrap" ${st.tipo === 'trasferimento' ? 'hidden' : ''}><div class="q-lab">Categoria</div><div class="q-grid" id="qCat">${catGrid()}</div></div>

    <div class="q-lab">Quando</div>
    <div class="q-row">
      <button type="button" class="qchip date ${st.data === d0 ? 'on' : ''}" data-g="data" data-v="${d0}"><b>${ddmm(d0)}</b>oggi</button>
      <button type="button" class="qchip date ${st.data === d1 ? 'on' : ''}" data-g="data" data-v="${d1}"><b>${ddmm(d1)}</b>ieri</button>
      <button type="button" class="qchip date ${st.data === d2 ? 'on' : ''}" data-g="data" data-v="${d2}"><b>${ddmm(d2)}</b>2 giorni fa</button>
      <label class="qchip date pick ${custom ? 'on' : ''}" id="qPick"><b id="qPickTxt">${custom ? ddmm(st.data) : '📅'}</b>${custom ? esc(fmtDate(st.data, { weekday: 'short' })) : 'altro giorno'}<input type="date" id="qDate" value="${st.data}"></label>
    </div>

    <div id="qMetWrap" ${st.tipo === 'trasferimento' ? 'hidden' : ''}><div class="q-lab">Pagamento</div><div class="q-row">${metChips()}</div></div>
    <div id="qCli" ${st.tipo === 'entrata' ? '' : 'hidden'}><div class="q-lab">Cliente (facoltativo)</div><select id="qClient" class="q-input"><option value="">—</option>${cOpts}</select></div>
    <div class="q-lab">Commento</div>
    <input id="qDesc" class="q-input" value="${esc(x.descrizione || '')}" placeholder="Aggiungi un commento">

    <div class="q-foot">
      ${isNew ? '' : '<button type="button" class="btn danger" id="qDel">Elimina</button>'}
      <button type="button" class="btn primary q-add" id="qAdd">${isNew ? 'Aggiungi' : 'Salva'}</button>
    </div>
    <button type="button" class="q-alt" id="qAlt">Usa il modulo classico</button>
  </div>`, root => {
    const imp = $('#qImp', root), addBtn = $('#qAdd', root), amt = $('.q-amount', root);
    const refresh = () => {
      const v = parseNum(imp.value);
      addBtn.disabled = !(v > 0) || (st.tipo === 'trasferimento' && st.acc === st.to);
      addBtn.textContent = isNew ? (v > 0 ? `Aggiungi ${eur(v)}` : 'Aggiungi') : 'Salva';
    };
    imp.addEventListener('input', refresh); refresh();
    if (isNew && !imp.value) setTimeout(() => imp.focus(), 280);
    const pickRow = (g, v) => $$(`[data-g="${g}"]`, root).forEach(b => b.classList.toggle('on', b.dataset.v === v));
    root.onclick = e => {
      const tb = e.target.closest('[data-tipo]');
      if (tb) {
        st.tipo = tb.dataset.tipo; st.cat = '';
        $$('[data-tipo]', root).forEach(b => b.classList.toggle('on', b === tb));
        const tr = st.tipo === 'trasferimento';
        amt.className = 'q-amount t-' + st.tipo; $('.q-sign', root).textContent = st.tipo === 'entrata' ? '+' : st.tipo === 'uscita' ? '−' : '⇄';
        $('#qAccLab', root).textContent = tr ? 'Dal conto' : 'Conto';
        $('#qTo', root).hidden = !tr; $('#qCatWrap', root).hidden = tr; $('#qMetWrap', root).hidden = tr; $('#qCli', root).hidden = st.tipo !== 'entrata';
        if (tr && st.to === st.acc) { const o = S.accounts.find(a => a.id !== st.acc); if (o) { st.to = o.id; pickRow('to', st.to); } }
        $('#qCat', root).innerHTML = catGrid(); refresh(); return;
      }
      const b = e.target.closest('[data-g]'); if (!b) return;
      const g = b.dataset.g, v = b.dataset.v;
      if (g === 'newcat') { const n = nuovaCategoria(st.tipo); if (n) { st.cat = n; $('#qCat', root).innerHTML = catGrid(); } return; }
      if (g === 'acc') st.acc = v;
      if (g === 'to') st.to = v;
      if (g === 'cat') st.cat = st.cat === v ? '' : v;
      if (g === 'met') st.met = st.met === v ? '' : v;
      if (g === 'data') { st.data = v; $('#qPick', root).classList.remove('on'); $('#qPickTxt', root).textContent = '📅'; }
      if (g === 'cat' || g === 'met') pickRow(g, g === 'cat' ? st.cat : st.met); else pickRow(g, v);
      refresh();
    };
    $('#qDate', root).addEventListener('change', e => {
      if (!e.target.value) return;
      st.data = e.target.value; pickRow('data', '__');
      $('#qPick', root).classList.add('on'); $('#qPickTxt', root).textContent = ddmm(st.data);
    });
    $('#qAlt', root).onclick = () => movFormClassico(m, { ...pre, tipo: st.tipo, accountId: st.acc, importo: parseNum(imp.value) || '', data: st.data, descrizione: $('#qDesc', root).value });
    const del = $('#qDel', root);
    if (del) del.onclick = () => {
      if (!confirm('Eliminare questo movimento?')) return;
      S.movements = S.movements.filter(z => z.id !== m.id);
      S.appointments.forEach(a => { if (a.movementId === m.id) a.movementId = ''; });
      save(); closeSheet(); render(); toast('Eliminato');
    };
    addBtn.onclick = () => {
      const v = parseNum(imp.value); if (!(v > 0)) return;
      const tr = st.tipo === 'trasferimento';
      if (tr && st.acc === st.to) { toast('Scegli due conti diversi'); return; }
      const obj = {
        tipo: st.tipo, importo: v, data: st.data, accountId: st.acc, toAccountId: tr ? st.to : '',
        categoria: tr ? '' : st.cat, metodo: tr ? '' : st.met, descrizione: $('#qDesc', root).value.trim(),
        clientId: st.tipo === 'entrata' ? $('#qClient', root).value : '',
      };
      if (isNew) {
        const nm = { id: uid(), ...obj, appointmentId: st.tipo === 'entrata' ? (x.appointmentId || '') : '', creato: Date.now() };
        S.movements.push(nm);
        if (nm.appointmentId) { const a = aById(nm.appointmentId); if (a) a.movementId = nm.id; }
      } else Object.assign(mById(m.id), obj);
      save(); closeSheet(); render();
      toast({ entrata: 'Entrata registrata', uscita: 'Uscita registrata', trasferimento: 'Trasferimento registrato' }[st.tipo]);
    };
  });
}

/* ---------- Form: conto ---------- */
function contoForm(a) {
  const isNew = !a;
  const x = a || { nome: '', saldoIniziale: 0, colore: COLORI[S.accounts.length % COLORI.length] };
  const nMov = a ? S.movements.filter(m => m.accountId === a.id || m.toAccountId === a.id).length : 0;
  openSheet(`<h2>${isNew ? 'Nuovo conto' : 'Modifica conto'}</h2>
  <form class="f" id="fco">
    <label>Nome del conto</label><input name="nome" value="${esc(x.nome)}" placeholder="Es. Lavoro, Personale, Risparmi, Contanti…" required>
    <label>Saldo iniziale €</label><input name="saldo" inputmode="decimal" value="${String(+x.saldoIniziale || 0).replace('.', ',')}">
    <p class="hint">Quanto c'era sul conto quando hai iniziato a usare l'app. Il saldo attuale si calcola da qui più entrate, meno uscite e trasferimenti.</p>
    <label>Colore</label>
    <div class="days-pick">${COLORI.map(c => `<label><input type="radio" name="colore" value="${c}" ${c === x.colore ? 'checked' : ''}><span class="swatch" style="background:${c}"></span></label>`).join('')}</div>
    <label class="check" style="margin-top:14px"><input type="checkbox" name="incassi" ${!isNew && S.settings.contoIncassi === a.id ? 'checked' : ''}> Usa per gli incassi dei trattamenti</label>
    ${!isNew ? `<p class="hint">${nMov} movimenti su questo conto · saldo attuale ${eur(accBalance(a.id))}</p>` : ''}
    <div class="btns">${isNew ? '<button type="button" class="btn" data-close>Annulla</button>' : '<button type="button" class="btn danger" data-del>Elimina</button>'}<button class="btn primary">Salva</button></div>
  </form>`, root => {
    const f = $('#fco', root);
    const cl = $('[data-close]', root); if (cl) cl.onclick = closeSheet;
    const del = $('[data-del]', root);
    if (del) del.onclick = () => {
      if (S.accounts.length <= 1) { alert('Deve esserci almeno un conto.'); return; }
      if (nMov) { alert(`Questo conto ha ${nMov} movimenti: non si può eliminare.\nPuoi rinominarlo, oppure spostare prima i soldi con un trasferimento.`); return; }
      if (!confirm(`Eliminare il conto "${a.nome}"?`)) return;
      S.accounts = S.accounts.filter(z => z.id !== a.id);
      if (S.settings.contoIncassi === a.id) S.settings.contoIncassi = S.accounts[0].id;
      if (ui.conto === a.id) ui.conto = '';
      save(); closeSheet(); render(); toast('Conto eliminato');
    };
    f.onsubmit = e => {
      e.preventDefault();
      const obj = { nome: f.nome.value.trim(), saldoIniziale: parseNum(f.saldo.value), colore: (f.querySelector('[name=colore]:checked') || {}).value || x.colore };
      if (!obj.nome) return;
      let id;
      if (isNew) { id = uid(); S.accounts.push({ id, ...obj }); } else { id = a.id; Object.assign(accById(id), obj); }
      if (f.incassi.checked) S.settings.contoIncassi = id;
      else if (S.settings.contoIncassi === id) S.settings.contoIncassi = S.accounts.find(z => z.id !== id)?.id || id;
      save(); closeSheet(); render(); toast('Conto salvato');
    };
  });
}

/* ---------- Form: cliente ---------- */
function clientForm(c) {
  const isNew = !c; const x = c ? { ...c } : { autoProponi: true };
  const tOpts = S.treatments.map(t => `<option value="${t.id}" ${t.id === x.trattamentoAbituale ? 'selected' : ''}>${esc(t.nome)}</option>`).join('');
  const v = k => esc(x[k] || '');
  openSheet(`<h2>${isNew ? 'Nuova cliente' : 'Modifica scheda'}</h2>
  <form class="f" id="fc">
    <div class="two"><div><label>Nome</label><input name="nome" value="${v('nome')}" required autocapitalize="words"></div><div><label>Cognome</label><input name="cognome" value="${v('cognome')}" autocapitalize="words"></div></div>
    <label>Telefono</label><input name="telefono" type="tel" value="${v('telefono')}">
    <label>Email</label><input name="email" type="email" value="${v('email')}" autocapitalize="off">
    <div class="two"><div><label>Data di nascita</label><input name="nascita" type="date" value="${v('nascita')}"></div><div><label>Trattamento abituale</label><select name="trattamentoAbituale"><option value="">—</option>${tOpts}</select></div></div>
    <label>Indirizzo</label><input name="indirizzo" value="${v('indirizzo')}">
    <label>Allergie / attenzioni</label><textarea name="allergie" placeholder="Es. allergia al nichel, pelle sensibile…">${v('allergie')}</textarea>
    <label>Note</label><textarea name="note" placeholder="Preferenze, colori usati, cosa ha fatto…">${v('note')}</textarea>
    <h3 style="margin-left:2px">Appuntamenti automatici</h3>
    <label class="check"><input type="checkbox" name="autoProponi" ${x.autoProponi !== false ? 'checked' : ''}> Proponi in automatico il prossimo appuntamento</label>
    <label>Ogni quanti giorni viene (lascia vuoto = lo capisce l'app)</label>
    <input name="intervallo" type="number" inputmode="numeric" min="0" value="${+x.intervallo || ''}" placeholder="Es. 21">
    <div class="btns">${isNew ? '<button type="button" class="btn" data-close>Annulla</button>' : '<button type="button" class="btn danger" data-del>Elimina</button>'}<button class="btn primary">Salva</button></div>
  </form>`, root => {
    const f = $('#fc', root);
    const cl = $('[data-close]', root); if (cl) cl.onclick = closeSheet;
    const del = $('[data-del]', root);
    if (del) del.onclick = () => {
      if (!confirm(`Eliminare la scheda di ${fullName(c)}? Lo storico di appuntamenti e incassi resta, ma senza scheda.`)) return;
      const name = fullName(c);
      S.appointments = S.appointments.filter(a => !(a.clientId === c.id && a.stato === 'proposto'));
      S.appointments.forEach(a => { if (a.clientId === c.id) { a.clientId = ''; a.titolo = name; } });
      S.movements.forEach(m => { if (m.clientId === c.id) { m.clientId = ''; m.descrizione = (m.descrizione ? m.descrizione + ' — ' : '') + name; } });
      S.clients = S.clients.filter(z => z.id !== c.id);
      save(); closeSheet(); ui.sub = null; render(); toast('Scheda eliminata');
    };
    f.onsubmit = e => {
      e.preventDefault();
      const obj = {};
      ['nome', 'cognome', 'telefono', 'email', 'nascita', 'indirizzo', 'allergie', 'note', 'trattamentoAbituale'].forEach(k => obj[k] = f[k].value.trim());
      obj.autoProponi = f.autoProponi.checked;
      obj.intervallo = +f.intervallo.value || 0;
      let id;
      if (isNew) { id = uid(); S.clients.push({ id, ...obj, creato: Date.now() }); }
      else { id = c.id; Object.assign(cById(id), obj); }
      save(); runRecurrence(); closeSheet();
      ui.tab = 'clienti'; ui.sub = { type: 'cliente', id }; render(); toast('Scheda salvata');
    };
  });
}

/* ---------- Form: trattamento ---------- */
function trattForm(t) {
  const isNew = !t; const x = t || { nome: '', durata: 30, prezzo: '' };
  openSheet(`<h2>${isNew ? 'Nuovo trattamento' : 'Modifica trattamento'}</h2>
  <form class="f" id="ft">
    <label>Nome</label><input name="nome" value="${esc(x.nome)}" required>
    <div class="two"><div><label>Durata (min)</label><input name="durata" type="number" inputmode="numeric" min="5" step="5" value="${x.durata}"></div><div><label>Prezzo €</label><input name="prezzo" inputmode="decimal" value="${x.prezzo !== '' ? String(x.prezzo).replace('.', ',') : ''}"></div></div>
    <div class="btns">${isNew ? '<button type="button" class="btn" data-close>Annulla</button>' : '<button type="button" class="btn danger" data-del>Elimina</button>'}<button class="btn primary">Salva</button></div>
  </form>`, root => {
    const f = $('#ft', root);
    const cl = $('[data-close]', root); if (cl) cl.onclick = closeSheet;
    const del = $('[data-del]', root);
    if (del) del.onclick = () => {
      if (!confirm('Eliminare questo trattamento?')) return;
      S.appointments.forEach(a => { if (a.treatmentId === t.id) { a.treatmentId = ''; a.trattamento = t.nome; } });
      S.treatments = S.treatments.filter(z => z.id !== t.id); save(); closeSheet(); render();
    };
    f.onsubmit = e => {
      e.preventDefault();
      const obj = { nome: f.nome.value.trim(), durata: +f.durata.value || 30, prezzo: parseNum(f.prezzo.value) };
      if (isNew) S.treatments.push({ id: uid(), ...obj }); else Object.assign(tById(t.id), obj);
      save(); closeSheet(); render(); toast('Salvato');
    };
  });
}

/* ---------- Backup ---------- */
async function exportBackup() {
  const name = `backup-agenda-${today()}.json`;
  const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
  const mark = () => { S.settings.ultimoBackup = today(); save(); render(); toast('Backup pronto'); };
  try {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); mark(); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000); mark();
}
$('#importFile').addEventListener('change', async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!d || !Array.isArray(d.appointments) || !Array.isArray(d.clients)) throw new Error('formato');
    if (!confirm(`Ripristinare il backup? (${d.clients.length} clienti, ${d.appointments.length} appuntamenti, ${(d.movements || []).length} movimenti)\nI dati attuali verranno sostituiti.`)) return;
    S = normalize(d); save(); ui.sub = null; ui.tab = 'calendario'; render(); toast('Backup ripristinato ✓');
  } catch (err) { alert('File non valido: non è un backup di questa app.'); }
});

/* ---------- Backup automatico: copie interne + Telegram ---------- */
const TGKEY = 'agenda-tg', SNAPKEY = 'agenda-snap-';
function tgCfg() { try { return JSON.parse(localStorage.getItem(TGKEY)) || {}; } catch (e) { return {}; } }
function tgSave(c) { try { localStorage.setItem(TGKEY, JSON.stringify(c)); } catch (e) { } }
function tgOn() { const c = tgCfg(); return !!(c.token && c.chat); }
const hasData = () => S.clients.length + S.appointments.length + S.movements.length > 0;
function dataHash() {
  const str = JSON.stringify({ ...S, settings: { ...S.settings, ultimoBackup: null } });
  let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return h + ':' + str.length;
}
// Copia interna: una al giorno (stato all'inizio della giornata), tiene le ultime 10
function snapshot() {
  if (!hasData()) return;
  const k = SNAPKEY + today();
  if (localStorage.getItem(k) === null) {
    const json = JSON.stringify(S);
    for (let i = 0; i < 10; i++) {
      try { localStorage.setItem(k, json); break; }
      catch (e) { const old = snapKeys(); if (old.length <= 2) break; localStorage.removeItem(old[0]); }
    }
  }
  const keys = snapKeys();
  while (keys.length > 10) localStorage.removeItem(keys.shift());
}
function snapKeys() { return Object.keys(localStorage).filter(x => x.startsWith(SNAPKEY)).sort(); }

async function tgCall(method, body, token) {
  const r = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/${method}`, { method: 'POST', body });
  const j = await r.json().catch(() => ({ ok: false, description: 'Risposta non valida (' + r.status + ')' }));
  if (!j.ok) throw new Error(j.description || 'Errore ' + r.status);
  return j.result;
}
async function tgSendBackup(manual) {
  const c = tgCfg();
  if (!c.token || !c.chat) { if (manual) toast('Inserisci prima codice del bot e ID chat'); return false; }
  const now = new Date();
  const name = `backup-agenda-${today()}_${pad(now.getHours())}${pad(now.getMinutes())}.json`;
  const fd = new FormData();
  fd.append('chat_id', c.chat);
  fd.append('document', new Blob([JSON.stringify(S)], { type: 'application/json' }), name);
  fd.append('caption', `💾 Backup Agenda & Cassa — ${now.toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}\n${S.clients.length} clienti · ${S.appointments.length} appuntamenti · ${S.movements.length} movimenti`);
  fd.append('disable_notification', 'true');
  const h = dataHash();
  try {
    if (manual) toast('Invio in corso…');
    await tgCall('sendDocument', fd, c.token);
    Object.assign(c, { lastHash: h, lastOk: today(), lastOkTs: Date.now(), lastError: '' }); tgSave(c);
    S.settings.ultimoBackup = today(); save();
    if (manual) toast('Backup inviato su Telegram ✓');
    return true;
  } catch (e) {
    c.lastError = String(e.message || e); tgSave(c);
    if (manual) alert('Invio non riuscito: ' + c.lastError + '\n\nControlla la connessione, il codice del bot e l\'ID chat.');
    return false;
  }
}
// All'apertura: copia interna + invio su Telegram se i dati sono cambiati
// (al massimo un invio ogni 3 ore, oppure il primo del giorno)
let tgBusy = false;
async function autoBackup() {
  snapshot();
  if (!tgOn() || tgBusy || !hasData() || navigator.onLine === false) return;
  const c = tgCfg();
  if (c.lastHash === dataHash()) return;
  if (c.lastOk === today() && Date.now() - (c.lastOkTs || 0) < 3 * 3600e3) return;
  tgBusy = true;
  try { await tgSendBackup(false); } finally { tgBusy = false; }
  if (ui.sub?.type === 'impostazioni' && !$('#tgToken:focus,#tgChat:focus')) render();
}
async function tgFindChat() {
  const token = $('#tgToken').value.trim();
  if (!token) { toast('Incolla prima il codice del bot'); return; }
  try {
    const ups = await tgCall('getUpdates', new FormData(), token);
    const chats = ups.map(u => (u.message || u.channel_post || u.my_chat_member || {}).chat).filter(Boolean);
    const chat = chats[chats.length - 1];
    if (!chat) { alert('Nessun messaggio trovato.\n\nApri il bot su Telegram, premi AVVIA (o scrivi "ciao") e poi riprova.'); return; }
    $('#tgChat').value = chat.id;
    toast('ID trovato: ' + (chat.first_name || chat.title || chat.id) + ' — ora tocca Salva');
  } catch (e) { alert('Errore: ' + (e.message || e) + '\n\nControlla di aver copiato bene il codice del bot.'); }
}
function viewBackupSettings() {
  const c = tgCfg(), on = tgOn();
  const snaps = snapKeys().map(k => k.slice(SNAPKEY.length)).reverse();
  const stato = !on ? '<span class="badge b-annullato">Non collegato</span>'
    : c.lastError && c.lastOk !== today() ? `<span class="badge" style="background:var(--red-soft);color:var(--red)">Errore</span>`
    : '<span class="badge b-completato">Attivo</span>';
  const ultimo = c.lastOkTs ? new Date(c.lastOkTs).toLocaleString('it-IT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'mai';
  return `<h3>Backup automatico su Telegram</h3>
  <div class="card f">
    <div class="kv" style="border:0;padding-top:0"><span>Stato</span><span>${stato}</span></div>
    ${on ? `<div class="kv"><span>Ultimo backup inviato</span><span>${esc(ultimo)}</span></div>` : ''}
    ${on && c.lastError ? `<p class="hint" style="color:var(--red)">Ultimo errore: ${esc(c.lastError)}</p>` : ''}
    <p class="hint">Ogni volta che apri l'app, se ci sono modifiche, il backup viene mandato in automatico nella chat del tuo bot Telegram (al massimo ogni 3 ore).</p>
    <label>Codice del bot (token)</label>
    <input id="tgToken" value="${esc(c.token || '')}" placeholder="123456789:ABC..." autocapitalize="off" autocomplete="off" spellcheck="false">
    <label>ID chat</label>
    <div style="display:flex;gap:8px"><input id="tgChat" value="${esc(c.chat || '')}" placeholder="Es. 123456789" inputmode="numeric" style="flex:1"><button class="btn sm" data-act="tg-trova" type="button">Trova</button></div>
    <div class="actions"><button class="btn primary" data-act="tg-salva" type="button">Salva</button>${on ? '<button class="btn" data-act="tg-invia" type="button">📤 Invia ora</button>' : ''}</div>
    ${on ? '<button class="btn sm" data-act="tg-scollega" type="button" style="margin-top:8px;background:none;color:var(--muted)">Scollega Telegram</button>' : ''}
  </div>

  <h3>Copie automatiche sul telefono</h3>
  <div class="card">
    <p class="small muted" style="margin-top:0">Ogni giorno l'app tiene una copia dei dati com'erano alla prima apertura (ultimi 10 giorni). Serve per tornare indietro se cancelli qualcosa per sbaglio.</p>
    ${snaps.length ? snaps.map(d => `<button class="list-btn" data-act="snap-ripristina" data-day="${d}"><span>${esc(fmtLong(d))}${d === today() ? ' (oggi)' : ''}</span><span class="small" style="color:var(--accent)">Ripristina ›</span></button>`).join('') : '<div class="muted small">Nessuna copia ancora.</div>'}
  </div>

  <h3>Backup manuale / ripristino da file</h3>
  <div class="card">
    <p class="small muted" style="margin-top:0">Per ripristinare un backup di Telegram: aprilo nella chat, tocca Condividi → Salva su File, poi qui tocca "Ripristina da file".</p>
    <div class="actions"><button class="btn" data-act="esporta">💾 Esporta file</button><button class="btn" data-act="importa">📂 Ripristina da file</button></div>
  </div>`;
}

/* ---------- Gestione liste personalizzate ---------- */
function listaAzione(az, k, i) {
  const L = S.settings[k] = lista(k).slice(), cfg = LISTE[k];
  const ok = n => n && !L.some((v, j) => j !== i && v.toLowerCase() === n.toLowerCase());
  if (az === 'li-add') {
    const n = (prompt(`Nuova voce per "${cfg.titolo}":`) || '').trim();
    if (!n) return; if (!ok(n)) { alert('Questa voce esiste già.'); return; }
    L.push(n);
  } else if (az === 'li-ren') {
    const old = L[i], n = (prompt('Nuovo nome:', old) || '').trim();
    if (!n || n === old) return; if (!ok(n)) { alert('Questa voce esiste già.'); return; }
    L[i] = n;
    // aggiorna anche i movimenti già registrati
    S.movements.forEach(m => { if (m[cfg.campo] === old && (!cfg.tipo || m.tipo === cfg.tipo)) m[cfg.campo] = n; });
  } else if (az === 'li-del') {
    const n = S.movements.filter(m => m[cfg.campo] === L[i] && (!cfg.tipo || m.tipo === cfg.tipo)).length;
    if (!confirm(`Togliere "${L[i]}" dalla lista?` + (n ? `\n${n} movimenti già registrati la mantengono.` : ''))) return;
    L.splice(i, 1);
  } else if (az === 'li-su' && i > 0) { [L[i - 1], L[i]] = [L[i], L[i - 1]]; }
  save(); render();
}

/* ---------- Click globali ---------- */
document.addEventListener('click', e => {
  if (e.target.closest('#sheet')) return;
  const t = e.target.closest('[data-tab]');
  if (t) { ui.tab = t.dataset.tab; ui.sub = null; render(); window.scrollTo(0, 0); return; }
  const act = e.target.closest('[data-act]');
  if (act) {
    const k = act.dataset.act, id = act.dataset.id;
    switch (k) {
      case 'mese': { const [y, m] = ui.calMonth.split('-').map(Number); const d = new Date(y, m - 1 + +act.dataset.d, 1); ui.calMonth = ymd(d).slice(0, 7); render(); break; }
      case 'oggi': ui.calMonth = today().slice(0, 7); ui.selDay = today(); render(); break;
      case 'nuovo-app': apptForm(null, { data: act.dataset.day, ora: act.dataset.ora, clientId: act.dataset.client }); break;
      case 'conferma': { const a = aById(id); a.stato = 'confermato'; save(); render(); toast('Confermato ✓'); break; }
      case 'sposta': apptForm(aById(id), { stato: 'confermato' }); break;
      case 'rifiuta': { const a = aById(id); a.stato = 'annullato'; save(); render(); toast('Proposta rifiutata'); break; }
      case 'vai-daconf': ui.tab = 'elenco'; ui.listFilter = 'daconf'; ui.sub = null; render(); break;
      case 'filtro': ui.listFilter = act.dataset.f; render(); break;
      case 'modifica-cliente': clientForm(cById(id)); break;
      case 'per': if (act.dataset.f === 'periodo' && ui.per !== 'periodo') { const [pa, pb] = perRange(); ui.perDa = pa; ui.perA = pb; } ui.per = act.dataset.f; ui.catSel = ''; render(); break;
      case 'per-nav': perShift(+act.dataset.d); ui.catSel = ''; render(); break;
      case 'per-oggi': ui.perRef = today(); render(); break;
      case 'stat-tipo': ui.statTipo = act.dataset.f; ui.catSel = ''; render(); break;
      case 'stat-cat': ui.catSel = ui.catSel === act.dataset.c ? '' : act.dataset.c; render(); break;
      case 'cassa-filtro': ui.cassaFilter = act.dataset.f; render(); break;
      case 'nuova-entrata': movForm(null, { tipo: 'entrata', categoria: 'Trattamento' }); break;
      case 'nuovo-trasf': movForm(null, { tipo: 'trasferimento' }); break;
      case 'conto': ui.conto = id || ''; render(); break;
      case 'conto-nuovo': contoForm(null); break;
      case 'ins-modo': S.settings.inserimento = act.dataset.f; save(); render(); toast(act.dataset.f === 'classico' ? 'Modulo classico attivo' : 'Inserimento rapido attivo'); break;
      case 'li-add': case 'li-ren': case 'li-del': case 'li-su': listaAzione(k, act.dataset.k, +act.dataset.i); break;
      case 'conto-modifica': contoForm(accById(id)); break;
      case 'nuova-uscita': movForm(null, { tipo: 'uscita', categoria: 'Prodotti' }); break;
      case 'impostazioni': ui.sub = { type: 'impostazioni' }; render(); window.scrollTo(0, 0); break;
      case 'tratt': trattForm(id ? tById(id) : null); break;
      case 'esporta': exportBackup(); break;
      case 'importa': $('#importFile').click(); break;
      case 'tg-salva': {
        const c = tgCfg(); c.token = $('#tgToken').value.trim(); c.chat = $('#tgChat').value.trim(); c.lastHash = ''; tgSave(c);
        toast(c.token && c.chat ? 'Telegram collegato' : 'Impostazioni Telegram salvate'); render(); break;
      }
      case 'tg-trova': tgFindChat(); break;
      case 'tg-invia': tgSendBackup(true).then(() => render()); break;
      case 'tg-scollega':
        if (confirm('Scollegare Telegram? I backup già inviati restano nella chat.')) { localStorage.removeItem(TGKEY); render(); }
        break;
      case 'snap-ripristina': {
        let d; try { d = JSON.parse(localStorage.getItem(SNAPKEY + act.dataset.day)); } catch (e) { }
        if (!d) { alert('Copia non trovata'); break; }
        if (confirm(`Tornare ai dati di ${fmtLong(act.dataset.day)} (inizio giornata)?\nLe modifiche fatte dopo andranno perse.`)) {
          S = normalize(d); save(); ui.sub = null; ui.tab = 'calendario'; render(); toast('Dati ripristinati ✓');
        }
        break;
      }
      case 'reset':
        if (confirm('Cancellare TUTTI i dati (clienti, appuntamenti, cassa)?') && confirm('Sicura? Non si può tornare indietro.')) {
          S = defaults(); save(); ui.sub = null; render(); toast('Dati cancellati');
        }
        break;
    }
    return;
  }
  const day = e.target.closest('[data-day]');
  if (day) { ui.selDay = day.dataset.day; render(); setTimeout(() => $('.day-head')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); return; }
  const ap = e.target.closest('[data-appt]');
  if (ap) { apptDetail(ap.dataset.appt); return; }
  const cl = e.target.closest('[data-client]');
  if (cl) { ui.sub = { type: 'cliente', id: cl.dataset.client }; render(); window.scrollTo(0, 0); return; }
  const mv = e.target.closest('[data-mov]');
  if (mv) { movForm(mById(mv.dataset.mov)); return; }
});

$('#btnBack').onclick = () => { ui.sub = null; render(); };
$('#btnSettings').onclick = () => { ui.sub = { type: 'impostazioni' }; render(); window.scrollTo(0, 0); };
$('#fab').onclick = () => {
  if (ui.sub?.type === 'cliente') return apptForm(null, { clientId: ui.sub.id });
  if (ui.tab === 'clienti') return clientForm(null);
  if (ui.tab === 'cassa') return movForm(null, { tipo: 'entrata', categoria: 'Trattamento' });
  apptForm(null, { data: ui.tab === 'calendario' ? ui.selDay : today() });
};

/* ---------- Avvio ---------- */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (runRecurrence()) { render(); toast('Nuove proposte di appuntamento'); }
  autoBackup();
});
window.addEventListener('online', () => autoBackup());
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => { });
runRecurrence();
render();
setTimeout(autoBackup, 1500);
