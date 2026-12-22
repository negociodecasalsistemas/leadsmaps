import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';

const $ = id => document.getElementById(id);
const STATUS = ['novo', 'contatado', 'interessado', 'cliente', 'descartado'];
let auth, quota, report, filter = 'all', busy = false, savedContacts = [];

// Tema claro (padrão) ou escuro, lembrado neste navegador
const isDark = () => document.documentElement.dataset.theme === 'dark';
const themeLabel = () => { $('theme').textContent = isDark() ? 'Tema claro' : 'Tema escuro'; };
$('theme').onclick = () => {
  document.documentElement.dataset.theme = isDark() ? 'light' : 'dark';
  try { localStorage.setItem('theme', document.documentElement.dataset.theme); } catch {}
  themeLabel();
};
themeLabel();

// Planilha que abre no Excel. Só OpenStreetMap: os termos do Google não permitem guardar os dados.
function downloadCsv(list) {
  if (!list.length) return say('Nada para exportar. A planilha só inclui contatos do OpenStreetMap.', 'warn');
  const cell = v => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // impede que um texto vire fórmula
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const rows = [['Nome', 'Telefone', 'Endereço', 'Bairro', 'Site', 'Andamento', 'Anotação'],
    ...list.map(c => [c.name, String(c.phone || '').replace(/^\+/, ''), c.address, c.hood, c.website, c.status, c.note])];
  const blob = new Blob(['\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `relatorio-${new Date().toLocaleDateString('sv')}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// Cria elementos sempre com textContent (dados externos nunca viram HTML)
function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter(Boolean));
  return node;
}
const link = (href, text, className = '') => el('a', { href, textContent: text, className, target: '_blank', rel: 'noopener' });
function say(text, kind = '') { $('msg').textContent = text; $('msg').className = kind; }

async function api(path, body) {
  const token = await auth.currentUser.getIdToken();
  const res = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Falha no servidor (' + res.status + ').');
  return data;
}

function meter(id, used, total) {
  const r = total ? Math.min(1, used / total) : 1;
  $(id).style.width = r * 100 + '%';
  $(id).className = r >= 1 ? 'bad' : r >= .8 ? 'warn' : '';
}

function renderQuota() {
  if (!quota) return;
  $('dUsed').textContent = quota.today; $('dLeft').textContent = quota.left;
  $('mUsed').textContent = quota.month; $('mLeft').textContent = quota.monthLeft;
  meter('dBar', quota.today, quota.today + quota.left);
  meter('mBar', quota.month, quota.monthMax);
  const osm = $('source').value === 'osm';
  const sel = $('pages'), old = +sel.value || 1;
  sel.replaceChildren(...[1, 2, 3].map(n => new Option(`até ${n * 20} contatos · ${n} busca${n > 1 ? 's' : ''}`, n, false, false)));
  [...sel.options].forEach(o => { o.disabled = +o.value > quota.left; });
  sel.value = Math.max(1, Math.min(old, quota.left));
  sel.hidden = osm;
  const blocked = !osm && !quota.left;
  $('go').disabled = busy || blocked;
  $('go').textContent = busy ? 'Buscando…' : blocked ? 'Cota de hoje usada' : 'Buscar';
}

async function patch(contact, data) {
  try { await api('contact', { id: contact.id, ...data }); Object.assign(contact, data); say('Salvo.'); }
  catch (e) { say(e.message, 'bad'); }
}

function crm(c) {
  const status = el('select', { ariaLabel: 'Andamento' }, ...STATUS.map(s => new Option(s, s)));
  status.value = c.status;
  status.onchange = () => patch(c, { status: status.value });
  const note = el('input', { value: c.note, placeholder: 'Sua anotação (salva sozinha)', ariaLabel: 'Anotação', maxLength: 500 });
  note.onchange = () => patch(c, { note: note.value });
  return el('div', { className: 'crm' }, status, note);
}

const digits = c => (c.intl || '').replace(/\D/g, '');
const isCell = c => /^55\d{2}9\d{8}$/.test(digits(c)); // 55 + DDD + 9 + 8 dígitos

function card(c) {
  const tel = el('a', { className: 'tel', textContent: c.phone, href: 'tel:' + (digits(c) ? '+' + digits(c) : c.phone.replace(/\D/g, '')) });
  return el('article', { className: 'card' },
    el('div', { className: 'top' }, el('strong', { textContent: c.name }), tel),
    el('div', { className: 'info' },
      c.address && el('span', { textContent: c.address }),
      c.rating && el('span', { textContent: `★ ${c.rating} (${c.reviews})` }),
      isCell(c) && link('https://wa.me/' + digits(c), 'WhatsApp'),
      /^https?:\/\//i.test(c.website) ? link(c.website, 'Site') : el('span', { textContent: 'Sem site informado' }),
      c.seen && el('span', { textContent: 'Já estava salvo' })),
    crm(c));
}

const FILTERS = {
  all: ['Todos', () => true],
  nosite: ['Sem site', c => !c.website],
  cell: ['Com celular', isCell],
  fresh: ['Só novos', c => !c.seen]
};

function renderReport() {
  const all = report.results;
  const count = k => all.filter(FILTERS[k][1]).length;
  $('report').hidden = false;
  $('tiles').replaceChildren(...[['all', 'contatos'], ['cell', 'com celular'], ['nosite', 'sem site'], ['fresh', 'novos']]
    .map(([k, label]) => el('div', { className: 'tile' }, el('b', { textContent: count(k) }), el('small', { textContent: label }))));
  $('chips').replaceChildren(...Object.entries(FILTERS).map(([k, [label]]) =>
    el('button', { type: 'button', textContent: label, className: k === filter ? 'on' : '', onclick: () => { filter = k; renderReport(); } })));

  const groups = {};
  for (const c of all.filter(FILTERS[filter][1])) (groups[c.hood || 'Bairro não informado'] ||= []).push(c);
  $('list').replaceChildren(...Object.entries(groups).sort((a, b) => b[1].length - a[1].length).flatMap(([hood, items]) =>
    [el('h3', { textContent: `${hood} · ${items.length}` }), ...items.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map(card)]));
  $('attr').textContent = report.source === 'osm' ? '© colaboradores do OpenStreetMap' : 'Google Maps';
}

async function loadSaved() {
  say('Carregando salvos…');
  try {
    const { contacts, history } = await api('saved');
    savedContacts = contacts;
    $('savedList').replaceChildren(el('h2', { textContent: `${contacts.length} contatos salvos` }), ...contacts.map(c => {
      if (c.source === 'osm') return card({ ...c, seen: false });
      // Google: só o identificador fica guardado; os dados abrem no Maps, sem custo
      return el('article', { className: 'card' },
        el('div', { className: 'top' },
          el('strong', { textContent: `${c.lastQuery}${c.lastRegion ? ' · ' + c.lastRegion : ''}` }),
          link('https://www.google.com/maps/place/?q=place_id:' + encodeURIComponent(c.placeId), 'Abrir no Google Maps')),
        crm(c));
    }));
    $('history').replaceChildren(...history.map(h => el('li', {},
      el('span', {}, `${h.q}${h.region ? ' em ' + h.region : ''} `,
        el('small', { textContent: `· ${h.count} contatos · ${h.at ? new Date(h.at).toLocaleDateString('pt-BR') : ''}` })),
      el('button', { type: 'button', className: 'ghost', textContent: 'Usar de novo', onclick: () => {
        $('q').value = h.q; $('region').value = h.region; $('source').value = h.source; show('search'); renderQuota();
      } }))));
    say('');
  } catch (e) { say(e.message, 'bad'); }
}

function show(view) {
  $('search').hidden = view !== 'search';
  $('saved').hidden = view !== 'saved';
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.view === view));
}
$('nav').onclick = e => {
  const view = e.target.dataset.view;
  if (!view) return;
  show(view);
  if (view === 'saved') loadSaved(); else say('');
};

$('form').onsubmit = async e => {
  e.preventDefault();
  if (busy) return;
  busy = true; renderQuota();
  // Barra animada e contador, para mostrar que a busca continua
  const start = Date.now();
  const slow = $('source').value === 'osm' ? ' O OpenStreetMap pode demorar.' : '';
  const progress = () => {
    say(`Buscando há ${Math.round((Date.now() - start) / 1000)}s. Aguarde.${slow}`);
    $('msg').append(el('br'), el('progress', { ariaLabel: 'Buscando' }));
  };
  progress();
  const bar = $('msg').querySelector('progress');
  const timer = setInterval(() => { progress(); $('msg').querySelector('progress').replaceWith(bar); }, 1000);
  try {
    const q = $('q').value.trim(), region = $('region').value.trim();
    report = await api('search', { q, region, source: $('source').value, pages: +$('pages').value });
    clearInterval(timer);
    quota = report.quota; filter = 'all';
    $('title').textContent = q;
    $('subtitle').textContent = `${report.regionName || 'Sem região definida'} · ${new Date().toLocaleString('pt-BR')}`;
    renderReport();
    say(report.warning || (report.results.length ? 'Busca salva.' : 'Nenhum contato com telefone. Tente outro termo ou região.'), report.warning ? 'warn' : '');
  } catch (err) {
    clearInterval(timer);
    say(err.message, 'bad');
    api('status').then(d => { quota = d.quota; renderQuota(); }).catch(() => {});
  }
  busy = false; renderQuota();
};
function showKey(saved) {
  $('keyLabel').textContent = saved ? 'Chave do Google: salva (trocar)' : 'Chave do Google: falta salvar';
  $('keyBox').open = !saved;
}
$('keyForm').onsubmit = async e => {
  e.preventDefault();
  try {
    await api('key', { key: $('key').value.trim() });
    $('key').value = ''; showKey(true); say('Chave salva.');
  } catch (err) { say(err.message, 'bad'); }
};
$('source').onchange = renderQuota;
$('print').onclick = $('printSaved').onclick = () => print();
$('csv').onclick = () => downloadCsv(report.source === 'osm' ? report.results.filter(FILTERS[filter][1]) : []);
$('csvSaved').onclick = () => downloadCsv(savedContacts.filter(c => c.source === 'osm'));

const config = await fetch('/api/config').then(r => r.json()).catch(() => ({ error: 'Sem conexão com o servidor.' }));
if (config.error) say(config.error, 'bad');
else {
  auth = getAuth(initializeApp(config));
  $('login').onclick = () => signInWithPopup(auth, new GoogleAuthProvider()).catch(e => say('Não foi possível entrar: ' + e.code, 'bad'));
  $('auth').onclick = () => signOut(auth).then(() => location.reload());
  onAuthStateChanged(auth, async user => {
    $('login').hidden = !!user; $('auth').hidden = !user;
    if (!user) return say('Entre para usar.');
    try {
      const status = await api('status');
      quota = status.quota; showKey(status.hasKey);
      $('nav').hidden = false; show('search'); say(''); renderQuota();
    } catch (e) { say(e.message, 'bad'); }
  });
  // A cota vira à meia-noite do Pacífico: atualiza sozinho
  setInterval(() => auth.currentUser && !busy && api('status').then(d => { quota = d.quota; renderQuota(); }).catch(() => {}), 300000);
}
