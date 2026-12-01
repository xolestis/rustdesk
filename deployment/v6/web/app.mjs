const $ = selector => document.querySelector(selector);
const content = $('#content');
const notification = $('#notification');
let user;
let page = 'dashboard';
let search = '';
let devicePage = 0;
const routes = [['dashboard','Supervision'],['devices','Appareils'],['groups','Groupes'],['books','Carnets'],
  ['events','Journaux'],['users','Comptes']];

function el(name, attributes = {}, ...items) {
  const node = document.createElement(name);
  for (const [key, value] of Object.entries(attributes)) {
    if (key === 'click') node.addEventListener('click', value);
    else node.setAttribute(key, value);
  }
  for (const item of items.flat(Infinity)) {
    if (item !== null && item !== undefined) node.append(item);
  }
  return node;
}

async function api(path, method = 'GET', data) {
  const response = await fetch('/api' + path, { method, headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined, credentials: 'same-origin' });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== '/login') showLogin();
    throw Error(result.error ?? 'Requête impossible');
  }
  return result;
}

function notify(message, error = false) {
  notification.textContent = message;
  notification.className = error ? 'error' : '';
  notification.hidden = !message;
}
const date = value => value ? new Date(value).toLocaleString('fr-FR') : '—';
const state = (value, yes = 'En ligne', no = 'Hors ligne') => el('span',
  { class: 'status ' + (value === true ? 'up' : value === false ? 'down' : 'unknown') },
  value === true ? yes : value === false ? no : 'Inconnu');
const select = (name, options, value) => el('select', { name },
  options.map(([key,label]) => el('option', { value: key, ...(key === value ? { selected: 'selected' } : {}) }, label)));
const input = (name, placeholder, type = 'text', options = {}) => el('input', { name, placeholder, type, ...options });
const button = (label, click, attrs = {}) => el('button', { type: 'button', click, ...attrs }, label);
const title = (name, help) => [el('h1',{},name), help && el('p',{ class: 'muted' },help)];
const launch = id => el('a', { class: 'button', href: 'rustdesk://connect/' + encodeURIComponent(id) }, 'Ouvrir RustDesk');

function table(headers, rows, empty) {
  if (!rows.length) return el('p', { class: 'muted' }, empty);
  return el('div', { class: 'table-wrap' }, el('table', {},
    el('thead',{},el('tr',{},headers.map(label => el('th',{scope:'col'},label)))),
    el('tbody',{},rows.map(row => el('tr',{},row.map(value => el('td',{},value)))))));
}

function form(fields, label, action) {
  const node = el('form',{ class: 'inline-form' }, fields, el('button',{ type: 'submit' },label));
  node.addEventListener('submit', event => {
    event.preventDefault();
    run(() => action(Object.fromEntries(new FormData(node))));
  });
  return node;
}
const label = (name, control) => el('label',{},name,control);
async function run(action) {
  try {
    await action();
    notify('');
    await render();
  } catch (error) { notify(error.message, true); }
}

function showLogin() {
  user = undefined;
  $('#navigation').hidden = true;
  $('#account').replaceChildren();
  content.replaceChildren();
  $('#login').hidden = false;
}

function showApp() {
  $('#login').hidden = true;
  $('#account').replaceChildren(el('small',{},user.login + ' · ' + (user.role === 'admin' ? 'Administrateur' : 'Technicien')),
    button('Se déconnecter', () => run(async () => { await api('/logout','POST'); showLogin(); })));
  $('#navigation').hidden = false;
}

function metric(value, caption) {
  return el('div',{ class: 'metric' },el('strong',{},String(value)),el('span',{},caption));
}
function dashboard(snapshot) {
  const peers = snapshot.peers;
  return [
    ...title('Supervision', 'Dernière collecte · ' + date(snapshot.generatedAt)),
    el('div',{ class: 'metrics' },
      metric(snapshot.registry.total ?? '—','Identifiants dans le registre OSS'),
      metric(peers.filter(p => p.online === true).length,'En ligne'),
      metric(peers.filter(p => p.online === false).length,'Hors ligne'),
      metric(peers.filter(p => p.online == null).length,'Présence inconnue')),
    el('p',{ class: 'muted' },'Source des identifiants · SQLite OSS, ' + (snapshot.registry.fresh ? 'relevé du ' + date(snapshot.registry.sampledAt) :
      'source indisponible ou périmée · dernier relevé ' + date(snapshot.registry.sampledAt))),
    snapshot.registry.total > peers.length ? el('p', { class:'muted' }, 'Inventaire affiché · ' + peers.length +
      ' identifiants utilisables, ' + snapshot.registry.excluded + ' hors format.') : null,
    el('h2',{},'Disponibilité TCP'),
    table(['Service','Port','État','Dernière mesure'], snapshot.services.map(s => [
      s.name.toUpperCase() + ' · ' + s.label,String(s.port),state(s.up,'Accessible','Inaccessible'),date(s.checkedAt),
    ]), 'En attente des sondes TCP.'),
    el('small',{},'La présence est mesurée par la réponse OnlineRequest de HBBS. La disponibilité UDP et la prise en main se vérifient en recette.'),
  ];
}

function devices(snapshot) {
  const widget = el('form',{ class: 'toolbar' },label('Rechercher un identifiant',input('id','Identifiant RustDesk','search',{ value: search })),
    el('button',{ type:'submit' },'Rechercher'));
  widget.addEventListener('submit', event => {
    event.preventDefault();
    search = new FormData(widget).get('id').trim().toLowerCase();
    devicePage = 0;
    run(async () => {});
  });
  const filtered = snapshot.peers.filter(p => p.id.toLowerCase().includes(search));
  const size = 100;
  const max = Math.max(0, Math.ceil(filtered.length / size) - 1);
  devicePage = Math.min(max, devicePage);
  const rows = filtered.slice(devicePage * size, (devicePage + 1) * size)
    .map(p => [p.id,state(p.online),date(p.checkedAt),launch(p.id)]);
  const pager = max ? el('div',{ class:'actions' },
    button('Précédent',() => { if (devicePage > 0) { devicePage--; run(async () => {}); } }, devicePage === 0 ? {disabled:''} : {}),
    el('small',{},`Page ${devicePage + 1} / ${max + 1}`),
    button('Suivant',() => { if (devicePage < max) { devicePage++; run(async () => {}); } }, devicePage === max ? {disabled:''} : {})) : null;
  return [
    ...title('Appareils', 'Registre SQLite OSS et présence HBBS. Export du ' + date(snapshot.registry.sampledAt) +
      (snapshot.registry.fresh ? '' : ' · données indisponibles ou périmées')),
    widget, table(['Identifiant','Présence','Observation','Prise en main'],rows,'Aucun appareil dans cette vue.'), pager,
    el('small',{},'Le lien ouvre le client RustDesk associé sur le poste technicien avec sa configuration actuelle.'),
  ];
}

function collections(data, kind) {
  const name = kind === 'group' ? 'Groupes' : 'Carnets d’adresses';
  const admin = user.role === 'admin';
  return [
    ...title(name, 'Données propres à la console.'),
    admin ? form(label('Nom',input('name','Nom','text',{ required:'', maxlength:'80' })), 'Créer',
      data => api('/collections','POST',{ ...data,kind })) : null,
    data.filter(item => item.kind === kind).map(item => el('details',{ class:'panel', open:'' },
      el('summary',{},item.name + ' · ' + item.entries.length),
      table(['Identifiant','Libellé','Prise en main',''],item.entries.map(entry => [
        entry.device,entry.label || '—',launch(entry.device),admin ? button('Retirer',() =>
          run(() => api('/collections/' + item.id + '/' + encodeURIComponent(entry.device),'DELETE'))) : '',
      ]),'Aucune entrée.'),
      admin ? form([label('Identifiant RustDesk',input('device','Identifiant','text',{required:'',maxlength:'100'})),
        label('Libellé',input('label','Libellé','text',{maxlength:'100'}))],'Enregistrer',
        data => api('/collections/' + item.id + '/entries','POST',data)) : null,
      admin ? form(label('Renommer',input('name','Nom','text',{ value:item.name, required:'',maxlength:'80' })),
        'Renommer', data => api('/collections/' + item.id,'PATCH',data)) : null,
      admin ? button('Supprimer',() => {
        if (window.confirm('Supprimer « ' + item.name + ' » et ses entrées dans la console ?'))
          run(() => api('/collections/' + item.id,'DELETE'));
      }) : null)),
  ];
}

function accounts(data) {
  const roles = [['technician','Technicien'],['admin','Administrateur']];
  return [
    ...title('Comptes'),
    form([label('Identifiant',input('login','Identifiant','text',{required:'',maxlength:'48'})),
      label('Mot de passe', input('password','14 caractères minimum','password',{required:'',minlength:'14',maxlength:'128',autocomplete:'new-password'})),
      label('Rôle',select('role',roles,'technician'))],
    'Créer le compte', data => api('/users','POST',data)),
    data.map(account => el('details',{ class:'panel' },
      el('summary',{},account.login + ' · ' + (account.role === 'admin' ? 'Administrateur' : 'Technicien') +
        (account.enabled ? '' : ' · désactivé')),
      form([label('Rôle',select('role',roles,account.role)),
        label('État',select('enabled',[['1','Actif'],['0','Désactivé']],String(account.enabled))),
        label('Remplacer le mot de passe',input('password','Facultatif','password',{minlength:'14',maxlength:'128',autocomplete:'new-password'}))],
      'Enregistrer', update => api('/users/' + account.id,'PATCH',{ role:update.role,enabled:update.enabled === '1',
        ...(update.password ? { password:update.password } : {}) })))),
  ];
}

function logs(snapshot, history) {
  const sources = ['hbbs','hbbr'].map(id => {
    const source = snapshot.logSources[id];
    return el('p',{ class:'muted' },id.toUpperCase() + ' · ' + (source?.fresh ? 'dernière capture ' + date(source.observedAt) :
      'source indisponible ou périmée · dernière capture ' + date(source?.observedAt)));
  });
  return [
    ...title('Journaux et historique','Événements observés par les services ou enregistrés par la console.'),
    sources,
    el('h2',{},'Événements OSS'),
    table(['Date','Source','Observation','Identifiant'],history.observed.map(e =>
      [date(e.at),e.source,e.label,e.device || '—']),'Aucun événement observé.'),
    el('h2',{},'Historique administratif'),
    table(['Date','Compte','Action','Cible'],history.administrative.map(e =>
      [date(e.at),e.actor,({ login:'Connexion',login_rejected:'Connexion refusée',user_created:'Compte créé',user_modified:'Compte modifié',
        collection_created:'Collection créée',collection_renamed:'Collection renommée',collection_removed:'Collection supprimée',
        entry_saved:'Entrée enregistrée',entry_removed:'Entrée retirée' })[e.action] ?? e.action,e.target || '—']),
    'Aucune action enregistrée.'),
  ];
}

let revision = 0;
async function render() {
  if (!user) return;
  const current = ++revision;
  const selected = page;
  $('#navigation').replaceChildren(...routes.filter(([id]) => !['events','users'].includes(id) || user.role === 'admin')
    .map(([id,name]) => button(name,() => { page = id; run(async () => {}); },selected === id ? { 'aria-current':'page' } : {})));
  let view;
  if (selected === 'groups' || selected === 'books') view = collections(await api('/collections'), selected === 'groups' ? 'group' : 'book');
  else if (selected === 'users') view = accounts(await api('/users'));
  else if (selected === 'events') view = logs(...await Promise.all([api('/snapshot'), api('/events')]));
  else view = (selected === 'devices' ? devices : dashboard)(await api('/snapshot'));
  if (current === revision && user) content.replaceChildren(...view.flat(Infinity).filter(Boolean));
}

$('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    user = await api('/login','POST',Object.fromEntries(new FormData(event.currentTarget)));
    event.target.reset();
    page = 'dashboard';
    showApp();
    notify('');
    await render();
  } catch (error) { notify(error.message, true); }
});
try { user = await api('/me'); showApp(); await render(); }
catch (error) { showLogin(); if (error.message !== 'Connecte-toi') notify(error.message,true); }
setInterval(() => {
  if (user && ['dashboard','devices'].includes(page) && !['INPUT','SELECT'].includes(document.activeElement?.tagName))
    render().catch(error => notify(error.message, true));
}, 25000);
