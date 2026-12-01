import { createWorkspace } from './workspace.mjs';
const $ = selector => document.querySelector(selector);
const content = $('#content');
const notification = $('#notification');
let user;
let page = 'dashboard';
let filters = {};
const routes = [['dashboard','Supervision'],['companies','Clients'],['devices','Équipements'],
  ['history','Prises en main'],['transfers','Transferts de fichiers'],['books','Carnets d’adresses'],['groups','Groupes'],
  ['users','Utilisateurs'],['events','Journaux'],['settings','Paramètres']];


function el(name, attributes = {}, ...items) {
  const node = document.createElement(name);
  for (const [key, value] of Object.entries(attributes)) {
    if (typeof value === 'function') node.addEventListener(key, value);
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
const launch = id => button('Fiche équipement',()=>navigate('device',{ id }));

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
  workspace.reset();
  $('#navigation').hidden = true;
  $('#account').replaceChildren();
  content.replaceChildren();
  $('#main').classList.remove('signed-in');
  $('#login').hidden = false;
}

function showApp() {
  $('#main').classList.add('signed-in');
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

let revision = 0;
async function render() {
  if (!user) return;
  const current = ++revision;
  const restricted = user.mfa?.required && !user.mfa.active;
  const selected = restricted?'settings':page;
  $('#navigation').replaceChildren(...routes.filter(([id])=>restricted?id==='settings':id!=='users'||user.role==='admin')
    .map(([id,name])=>button(name,()=>navigate(id),selected===id?{ 'aria-current':'page' }:{})));
  let view;
  if (['groups','books'].includes(selected)) view=collections(await api('/collections'),selected==='groups'?'group':'book');
  else if (['events','history','transfers'].includes(selected)) view=await workspace.history(filters,selected);
  else if (selected==='settings') view=await workspace.preferences();
  else if (['companies','devices','device','users'].includes(selected)) view=await workspace[selected](filters);
  else view=dashboard(await api('/snapshot'));
  if (current===revision && user) content.replaceChildren(...view.flat(Infinity).filter(Boolean));
}

function navigate(target,options = {}) {
  page=target;
  filters=options;
  return run(async()=>{ if(options.reloadUser) user=await api('/me'); });
}
const workspace = createWorkspace({ el,button,input,label,form,select,title,table,state,date,api,run,navigate,getUser:()=>user });

$('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    user = await api('/login','POST',Object.fromEntries(new FormData(event.currentTarget)));
    event.target.reset();
    page = 'dashboard';
    filters = {};
    showApp();
    notify('');
    await render();
  } catch (error) { notify(error.message, true); }
});
try { user = await api('/me'); showApp(); await render(); }
catch (error) { showLogin(); if (error.message !== 'Connecte-toi') notify(error.message,true); }
setInterval(() => {
  if (user && page==='dashboard' && !['INPUT','SELECT'].includes(document.activeElement?.tagName))
    render().catch(error => notify(error.message, true));
}, 25000);
