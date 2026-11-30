// Apply after brand.mjs on the pinned upstream tree. OSS-only UI and ingress policy.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.argv[2] || '');
function edit(file, fn) {
  const p = path.join(root,file);
  const old = fs.readFileSync(p,'utf8');
  const next = fn(old);
  if (next === old) throw Error('Expected change missing: '+file);
  fs.writeFileSync(p,next);
}
function exact(s,a,b) {
  if (!s.includes(a)) throw Error('Missing anchor: '+a);
  return s.replace(a,b);
}
edit('config/routes.ts', s => {
  for (const route of ['/servers','/web-client','/settings/web-client','/settings/server-management']) {
    const lines=s.split('\n');
    const i=lines.findIndex(l=>l.trim()===("path: '"+route+"',"));
    if(i<0) throw Error('Missing route: '+route);
    // Settings entries put name/icon before path.
    let start=i;
    while(start>=0 && lines[start].trim()!=='{') start--;
    const indent=lines[start].match(/^\s*/)[0];
    const end=lines.findIndex((l,j)=>j>i && l===indent+'},');
    if(end<0) throw Error('Missing route end: '+route);
    lines.splice(start,end-start+1);
    s=lines.join('\n');
  }
  return s;
});
edit('src/access.ts',s=>{
  for(const name of ['canServersView','canServersControl','canServersConfig','canServersDisconnect','canServersBan','canWebClientConnect']){
    const re=new RegExp(name+": hasPermission\\('[^']+'\\),");
    if(!re.test(s)) throw Error('Missing access: '+name);
    s=s.replace(re,name+': false,');
  }
  return exact(s,"canWebClientFileTransfer:\n      hasPermission('web_client.connect') &&\n      hasPermission('web_client.file_transfer'),",'canWebClientFileTransfer: false,');
});
edit('src/models/webClient.ts',s=>exact(s,'if (!owner) {','if (!owner || !canConnect) {'));
edit('src/app.tsx',s=>exact(exact(s,'  HeaderUpdateEntry,\n',''),'      <HeaderUpdateEntry key="HeaderUpdateEntry" />,\n',''));
edit('nginx.conf.template',s=>{
  // Server-level return also covers the exact WebSocket location and case variants.
  // Nginx normalizes $uri before matching; no proxy request for these namespaces.
  const deny='    if ($uri ~* "^/api/(custom-client|nexus|servers|web-client|system-update|settings/(server-management|web-client))(/|$)") { return 403; }\n';
  const page='    if ($uri ~* "^/(servers|web-client|settings/(server-management|web-client))(/|$)") { return 404; }\n';
  return exact(s,'    index index.html;','    index index.html;\n'+deny+page);
});

// OSS mode has no browser remote-control route or worker. Keep the PWA
// service worker's content identity and release metadata, not the remote worker.
edit('package.json', s => exact(s,
  'max build && node scripts/write-web-client-manifest.cjs && node scripts/write-build-info.mjs',
  'max build && node scripts/finalize-oss.cjs && node scripts/write-build-info.mjs'));
fs.writeFileSync(path.join(root,'scripts/finalize-oss.cjs'), `const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const { buildIdentity } = require('./build-identity.cjs');
const { writeServiceWorkerIdentity, sourceNotice } = require('./write-web-client-manifest.cjs');
if (!fs.existsSync(path.join(dist, 'index.html'))) throw Error('Missing page build');
if (fs.readdirSync(dist).some(n => /-worker(?:\\.[a-f0-9]+)?\\.js$/.test(n) || n === 'web-client-worker.json')) throw Error('Unexpected remote-control worker; clean output and review imports');
writeServiceWorkerIdentity(dist, buildIdentity(root));
const notices = ['vendor/rustdesk-protocol/NOTICE.md','vendor/rustdesk-protocol/source.json','vendor/rustdesk-protocol/LICENCE.upstream','docs/web-client/THIRD-PARTY-NOTICES.txt'].map(p => fs.readFileSync(path.join(root,p),'utf8'));
fs.writeFileSync(path.join(dist,'web-client-licenses.txt'), [sourceNotice(), ...notices].join('\\n\\n'));
console.log('OSS postbuild: PWA identity and notices written; no remote-control worker');
`);

console.log('OSS ingress and UI policy applied');
