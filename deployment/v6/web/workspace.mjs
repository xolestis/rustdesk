export function createWorkspace({ el,button,input,label,form,select,title,table,state,date,api,run,navigate,getUser }) {
  const multiline = (name,value = '',limit = 4000) => el('textarea',{ name,maxlength:String(limit),rows:'3' },value);
  const admin = () => getUser()?.role === 'admin';
  const empty = name => el('p',{ class:'muted' },name);
  const card = (...children) => el('section',{ class:'panel' },children);
  const action = (name,method,path,data) => button(name,()=>run(()=>api(path,method,data)));
  const companyOptions = companies => [['','Sans affectation'],...companies.filter(c=>!c.archived).map(c=>[String(c.id),c.name])];
  const start = id => button('Ouvrir RustDesk',()=>run(async()=>{
    const result = await api('/devices/'+id+'/launch','POST');
    window.location.href = result.uri;
  }));
  function companyForm(item) {
    return form([
      label('Entreprise',input('name','Nom','text',{ required:'',maxlength:'100',value:item?.name ?? '' })),
      label('Notes',multiline('notes',item?.notes,2000)),
    ],item ? 'Enregistrer' : 'Créer une entreprise',data=>api('/companies'+(item?'/'+item.id:''),item?'PATCH':'POST',data));
  }
  async function companies() {
    const data = await api('/companies');
    return [
      ...title('Clients','Organise le parc par entreprise et règle les accès depuis Utilisateurs.'),
      admin() ? card(companyForm()) : null,
      data.map(item=>el('details',{ class:'panel' },el('summary',{},item.name+' · '+item.devices+' équipement(s)'+(item.archived?' · Archivée':'')),
        el('div',{ class:'actions' },
          button('Voir les équipements',()=>navigate('devices',{ company:String(item.id),archived:item.archived===1 })),
          button('Voir l’historique',()=>navigate('history',{ company:String(item.id) })),
          admin() ? action(item.archived?'Réactiver':'Archiver','PATCH','/companies/'+item.id,{ archived:!item.archived }) : null),
        item.notes ? el('p',{ class:'preserve' },item.notes) : null,
        admin()?companyForm(item):null)),
      !data.length ? empty('Aucune entreprise accessible.') : null,
    ];
  }
  function deviceFilter(filters,companies) {
    return form([
      label('Identifiant, alias ou entreprise',input('q','Rechercher','search',{ value:filters.q ?? '' })),
      label('Affectation',select('company',[['','Toutes'],['none','Sans affectation'],...companies.map(c=>[String(c.id),c.name])],filters.company ?? '')),
      label('Afficher les archives',select('archived',[['0','Non'],['1','Oui']],filters.archived?'1':'0')),
    ],'Filtrer',data=>navigate('devices',{ q:data.q,company:data.company,archived:data.archived==='1' }));
  }
  async function devices(filters) {
    const [data,clients] = await Promise.all([api('/devices?archived='+(filters.archived?'1':'0')),api('/companies')]);
    const q = filters.q?.trim().toLowerCase() ?? '';
    const filtered = data.filter(peer=>(!filters.company || String(peer.company_id??'none')===filters.company) &&
      [peer.id,peer.alias,peer.company].some(value=>(value??'').toLowerCase().includes(q)));
    const offset = filters.offset ?? 0;
    const visible = filtered.slice(offset,offset+100);
    const choices = new Set();
    return [...title('Équipements','Registre SQLite et présence native HBBS. Les informations système sont déclarées par le client.'),
      card(deviceFilter(filters,clients)),
      admin() && visible.length ? form(label('Entreprise pour la sélection',select('company_id',companyOptions(clients),'')),
        'Affecter la sélection',data=>choices.size ? api('/devices','PATCH',{ ids:[...choices],company_id:data.company_id?Number(data.company_id):null })
          : Promise.reject(Error('Sélectionne au moins un équipement.'))) : null,
      table(admin() ? ['Sélection','ID','Alias','Entreprise','Présence','Dernière mesure',''] : ['ID','Alias','Entreprise','Présence','Dernière mesure',''],
        visible.map(item=>[
          ...(admin()?[el('input',{ type:'checkbox','aria-label':'Sélectionner '+item.id,
            change:event=>event.target.checked?choices.add(item.id):choices.delete(item.id) })]:[]),
          item.id,item.alias||'—',item.company||'Sans affectation',state(item.online),date(item.checkedAt),
          button('Fiche équipement',()=>navigate('device',{ id:item.id })) ]),'Aucun équipement dans cette vue.'),
      el('div',{ class:'actions' },offset?button('Précédent',()=>navigate('devices',{ ...filters,offset:offset-100 })):null,
        offset+100<filtered.length?button('Suivant',()=>navigate('devices',{ ...filters,offset:offset+100 })):null),
    ];
  }
  async function device(filters) {
    const [item,clients,recent] = await Promise.all([api('/devices/'+filters.id),api('/companies'),
      api('/history?device='+encodeURIComponent(filters.id))]);
    const info = item.system;
    return [
      ...title(item.alias||item.id,'RustDesk '+item.id+' · '+(item.company??'Sans affectation')),
      el('div',{ class:'actions' },button('Retour aux équipements',()=>navigate('devices')),item.archived||item.company_archived?null:start(item.id)),
      card(el('h2',{},'Présence OSS'),state(item.online),el('p',{},'Dernière mesure · '+date(item.checkedAt))),
      card(el('h2',{},'Informations déclaratives'),info ? table(['Machine','Système','Version RustDesk','Information reçue','Heartbeat reçu'],
        [[info.hostname??'—',info.os??'—',info.version??'—',date(info.sys_at),date(info.heartbeat)]],'') : empty('Aucune télémétrie reçue.')),
      item.notes?card(el('h2',{},'Notes techniques'),el('p',{ class:'preserve' },item.notes)):null,
      admin()?card(form([
        label('Alias',input('alias','Alias','text',{ value:item.alias,maxlength:'100' })),
        label('Entreprise',select('company_id',companyOptions(clients),String(item.company_id??''))),
        label('Notes techniques',multiline('notes',item.notes)),
        label('État',select('archived',[['0','Actif'],['1','Archivé']],String(item.archived))),
      ],'Enregistrer la fiche',data=>api('/devices','PATCH',{ ...data,ids:[item.id],company_id:data.company_id?Number(data.company_id):null,archived:data.archived==='1' }))):null,
      el('h2',{},'Historique récent'),eventTable(recent.items.slice(0,10),false),button('Historique complet',()=>navigate('history',{ device:item.id })),
    ];
  }
  const sources = [['','Toutes'],['console','Console'],['rustdesk-client','Client RustDesk'],['hbbs','HBBS'],['hbbr','HBBR'],['online-request','OnlineRequest']];
  const categories = [['','Toutes'],['session','Sessions'],['transfer','Transferts'],['native','OSS'],['client','API cliente'],
    ['auth','Authentifications'],['administration','Administration'],['security','Sécurité']];
  const types = ['Contrôle à distance','Transfert','Tunnel','Caméra','Terminal'];
  function eventTable(items,details) {
    return table(['Reçu ou observé','Événement','Provenance','Équipement','Entreprise','Technicien','Détails'],
      items.map(item=>{
        const info = item.payload;
        const text = [
          info.sourcePeer ? info.sourcePeer+' → '+(info.destination??'—') : null,
          info.type !== null && info.type !== undefined && item.category==='session' ? types[info.type] : null,
          info.transport==='relay' ? 'Relais OSS' : null,
          info.target,info.result,item.declaredEnd ? 'Fin déclarée reçue '+date(item.declaredEnd) : null,
          info.direction,info.count!=null?'Déclarés : '+info.count:null,info.mode,
          info.files?.map(file=>(file.name??'Nom indisponible')+(file.size==null?'':' ('+file.size+' octets)')).join(', '),
          item.category==='transfer'?'Résultat indisponible':null,
        ].filter(Boolean).join(' · ');
        return [
          date(item.at),item.label,el('div',{},item.source,el('small',{ class:'muted provenance' },item.reliability)),
          item.device??'—',item.company??'—',item.actor??'—',
          el('div',{},text||'—',details&&item.category==='session' ? el('details',{},el('summary',{},'Notes d’intervention'),
            item.notes?.map(entry=>el('p',{ class:'preserve' },date(entry.at)+' · '+entry.actor+' · '+entry.note)),
            form(label('Nouvelle note',multiline('note','',1000)),
              'Ajouter',data=>api('/history/'+item.id+'/notes','POST',data))) : null),
        ];
      }),'Aucun événement pour ces filtres.');
  }
  async function history(filters,mode) {
    const fixed = mode==='history'?'session':mode==='transfers'?'transfer':null;
    const parameters = new URLSearchParams(Object.entries({ ...filters,...(fixed?{ category:fixed }:{} ) })
      .filter(([,v])=>v!==undefined && v!==''));
    const [result,clients] = await Promise.all([api('/history?'+parameters),api('/companies')]);
    const exportParams = new URLSearchParams(parameters);
    exportParams.delete('offset');
    return [
      ...title(mode==='history'?'Historique des prises en main':mode==='transfers'?'Transferts de fichiers':'Journaux',
        mode==='history'?'Les tentatives, les déclarations et les observations de relais ont des statuts distincts.' :
        mode==='transfers'?'Métadonnées déclarées par le poste contrôlé. Les événements ne contiennent aucun fichier.' : undefined),
      card(form([
        label('Recherche',input('q','Recherche','search',{ value:filters.q??'' })),
        fixed?null:label('Catégorie',select('category',categories,filters.category??'')),
        label('Source',select('source',sources,filters.source??'')),
        label('Entreprise',select('company',[['','Toutes'],...clients.map(c=>[String(c.id),c.name])],filters.company??'')),
        label('ID RustDesk',input('device','ID','text',{ value:filters.device??'' })),
        label('Du',input('from','','date',{ value:filters.from??'' })),
        label('Au',input('to','','date',{ value:filters.to??'' })),
      ],'Filtrer',data=>navigate(mode,data))),
      el('p',{},el('a',{ class:'button secondary',href:'/api/journal.csv?'+exportParams },'Exporter CSV (5 000 lignes par page)')),
      eventTable(result.items,true),
      el('div',{ class:'actions' },Number(filters.offset)>0 ? button('Précédent',()=>navigate(mode,{ ...filters,offset:Math.max(0,Number(filters.offset)-50) })):null,
        result.next!==null ? button('Suivant',()=>navigate(mode,{ ...filters,offset:result.next })):null),
    ];
  }
  const profileFields = item => [
    label('Prénom',input('given_name','Prénom','text',{ value:item?.given_name??'',maxlength:'120' })),
    label('Nom',input('family_name','Nom','text',{ value:item?.family_name??'',maxlength:'120' })),
    label('Adresse mail',input('email','Adresse mail','email',{ value:item?.email??'',maxlength:'120' })),
  ];
  async function users() {
    const [items,clients] = await Promise.all([api('/users'),api('/companies')]);
    const roles = [['technician','Technicien'],['admin','Administrateur']];
    return [
      ...title('Utilisateurs','Un technicien voit uniquement les entreprises qui lui sont affectées.'),
      card(form([
        label('Identifiant',input('login','Identifiant','text',{ required:'',maxlength:'48' })),
        ...profileFields(),
        label('Mot de passe',input('password','14 caractères minimum','password',{ required:'',minlength:'14',maxlength:'128',autocomplete:'new-password' })),
        label('Rôle',select('role',roles,'technician')),
      ],'Créer un compte',data=>api('/users','POST',data))),
      items.map(item=>{
        const ids = new Set(item.companies);
        return el('details',{ class:'panel' },el('summary',{},(item.given_name||item.family_name ? (item.given_name+' '+item.family_name).trim()+' · ' : '')+
            item.login+' · '+(item.role==='admin'?'Administrateur':'Technicien')+(item.enabled?'':' · Désactivé')),
          form([...profileFields(item),label('Rôle',select('role',roles,item.role)),
            label('État',select('enabled',[['1','Actif'],['0','Désactivé']],String(item.enabled))),
            label('Nouveau mot de passe',input('password','Facultatif','password',{ minlength:'14',maxlength:'128',autocomplete:'new-password' })),
          ],'Enregistrer le compte',data=>{
            if (!data.password) delete data.password;
            return api('/users/'+item.id,'PATCH',{ ...data,enabled:data.enabled==='1' });
          }),
          item.role==='technician'?form(el('fieldset',{},el('legend',{},'Entreprises autorisées'),
            clients.map(client=>label(client.name,el('input',{ type:'checkbox',...(ids.has(client.id)?{ checked:'' }:{}),
              change:event=>event.target.checked?ids.add(client.id):ids.delete(client.id) })))),
            'Enregistrer les accès',()=>api('/users/'+item.id+'/grants','PUT',{ companies:[...ids] })):null,
          item.mfa && item.login!==getUser().login ? form(label('Code MFA administrateur',input('code','Code','password',{ required:'',autocomplete:'one-time-code' })),
            'Réinitialiser le MFA',data=>api('/mfa/reset/'+item.id,'POST',data)):null);
      }),
    ];
  }
  let enrollment;
  let recovery;
  function reset() { enrollment=undefined;recovery=undefined; }
  async function preferences() {
    const mfa = await api('/mfa');
    const config = admin() && (!mfa.required||mfa.active) ? await api('/settings') : null;
    return [
      ...title('Paramètres'),
      card(el('h2',{},'Authentification multifacteur'),el('p',{},mfa.active?'MFA activé.':mfa.required?'Enrôlement requis.':'MFA désactivé.'),
        mfa.available&&!mfa.active&&!enrollment?button('Activer le MFA',()=>run(async()=>{enrollment=await api('/mfa/enroll','POST');})):null,
        !mfa.available?empty('Clé de chiffrement MFA absente.'):null,
        enrollment&&!mfa.active?el('div',{},el('img',{ src:enrollment.image,alt:'QR code TOTP',width:'224',height:'224' }),
          el('p',{},'Clé de saisie manuelle · ',el('code',{},enrollment.secret)),
          form(label('Premier code à six chiffres',input('code','Code','text',{ required:'',maxlength:'6',inputmode:'numeric',autocomplete:'one-time-code' })),
            'Confirmer',async data=>{ recovery=(await api('/mfa/confirm','POST',data)).codes; enrollment=undefined;await refreshUser(); })):null,
        recovery?el('div',{ class:'recovery' },el('h3',{},'Codes de récupération'),
          el('p',{},'Conserve ces codes hors de la console. Chacun ne sert qu’une fois.'),
          el('ul',{},recovery.map(code=>el('li',{},el('code',{},code)))),
          button('Masquer les codes',()=>run(async()=>{recovery=undefined;}))):null),
      config?card(el('h2',{},'Politique de la console'),form([
        label('Rétention des journaux (jours)',input('retention','','number',{ min:'1',max:'365',value:String(config.retention),required:'' })),
        label('MFA obligatoire',select('require_mfa',[['0','Non'],['1','Oui']],String(config.require_mfa))),
      ],'Enregistrer',async data=>{
        const result = await api('/settings','PATCH',{ retention:Number(data.retention),require_mfa:data.require_mfa==='1' });
        if (result.reauthenticate) await refreshUser();
      })):null,
    ];
  }
  const refreshUser = async()=>navigate('settings',{ reloadUser:true });
  return { companies,devices,device,history,users,preferences,reset };
}
