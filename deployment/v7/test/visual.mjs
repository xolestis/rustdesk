import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { join,resolve,extname,sep } from 'node:path';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const original = resolve(process.env.V7_ORIGINAL_DIST);
const output = resolve(process.env.V7_VISUAL_DIR);
const web = process.env.V7_TEST_WEB ?? 'http://127.0.0.1:21114';
const reference = 'http://127.0.0.1:28114';
const password = process.env.V7_TEST_PASSWORD;
const types = { '.js':'application/javascript','.css':'text/css','.json':'application/json','.html':'text/html',
  '.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ico':'image/x-icon' };
await mkdir(output,{ recursive:true });

// The visual fixture serves the unmodified Databk build, with the same LAB API
// and fixtures for both frontends. It runs only on localhost with test data.
const server = createServer(async (req,res)=>{
  try {
    const url = new URL(req.url,reference);
    if (url.pathname.startsWith('/api/')) {
      const headers = { ...req.headers,host:new URL(web).host };
      if (headers.origin) headers.origin=web;
      const upstream = await fetch(web+req.url,{ method:req.method,headers,
        ...(['GET','HEAD'].includes(req.method)?{}:{ body:req,duplex:'half' }) });
      for (const [name,value] of upstream.headers) if (!['content-encoding','content-length','transfer-encoding'].includes(name))
        res.setHeader(name,value);
      res.statusCode=upstream.status;
      res.end(Buffer.from(await upstream.arrayBuffer()));
      return;
    }
    const file = extname(url.pathname) ? resolve(original,'.'+url.pathname) : join(original,'index.html');
    if (!file.startsWith(original+sep)) { res.writeHead(404).end(); return; }
    res.setHeader('content-type',types[extname(file)]??'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok,reject)=>server.once('error',reject).listen(28114,'127.0.0.1',ok));
const browser = await chromium.launch({ executablePath:process.env.V7_CHROME,args:['--no-sandbox','--disable-dev-shm-usage'] });
const routes = [
  ['dashboard','/dashboard'],['equipements','/devices'],['groupes','/groups/device'],
  ['utilisateurs','/users'],['carnets','/address-book/personal'],['connexions','/audits/conn'],
  ['transferts','/audits/file'],['journaux','/audits/console'],['parametres','/settings/general'],
];
const results = {};
try {
  for (const [version,origin] of [['Databk',reference],['Sindora',web]]) {
    const page = await browser.newPage({ viewport:{ width:1440,height:1000 },locale:'fr-FR',serviceWorkers:'block' });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    const observations = {};
    async function capture(name) {
      await page.evaluate(()=>document.fonts.ready);
      await page.screenshot({path:join(output,version.toLowerCase()+'-'+name+'.png'),animations:'disabled'});
      const layout = await page.evaluate(()=>({
        title:document.title,
        horizontalOverflow:document.documentElement.scrollWidth>innerWidth,
        menu:document.querySelectorAll('.ant-menu-item, .ant-menu-submenu').length,
        fields:document.querySelectorAll('input:not([type=hidden]), textarea').length,
        tables:document.querySelectorAll('table').length,
        dialog:document.querySelectorAll('[role=dialog]').length,
      }));
      assert.equal(layout.horizontalOverflow,false,version+' '+name);
      observations[name]=layout;
    }
    await page.goto(origin+'/user/login',{ waitUntil:'domcontentloaded' });
    await page.locator('input[id$="username"]').waitFor();
    await capture('connexion');
    await page.locator('input[id$="username"]').fill('databk');
    await page.locator('input[type=password]').fill(password);
    await page.locator('input[type=password]').press('Enter');
    await page.waitForURL(url=>!url.pathname.startsWith('/user/login'));
    for (const [name,route] of routes) {
      await page.goto(origin+route,{ waitUntil:'domcontentloaded' });
      await page.locator('.ant-pro-page-container, .ant-pro-layout-content').first().waitFor();
      await page.waitForLoadState('networkidle',{ timeout:4000 }).catch(()=>{});
      assert.equal(new URL(page.url()).pathname,route);
      await capture(name);
      if (name==='utilisateurs') {
        await page.getByRole('button',{name:/nouvel|nouveau|créer|ajouter|create|add|new/i}).first().click();
        await page.getByRole('dialog').waitFor();
        await capture('creation-utilisateur');
      }
    }
    if (version==='Sindora') {
      assert.ok(observations.connexion.title.includes('Sindora'));
      assert.equal(await page.getByText('OpenAPI',{ exact:true }).count(),0);
      assert.equal(await page.getByText('Tableau de bord',{ exact:true }).count(),1);
      for (const path of ['/servers','/web-client','/custom-client','/settings/web-client'])
        assert.equal((await page.request.get(web+path)).status(),404);
    }
    assert.deepEqual(errors,[],version);
    results[version]=observations;
    await page.close();
  }
  for (const [name] of routes) {
    const a=results.Databk[name], b=results.Sindora[name];
    assert.ok(a.menu>0 && b.menu>0,name);
    assert.ok(a.tables===0 || b.tables>0,name);
  }
  assert.equal(results.Databk['creation-utilisateur'].fields,results.Sindora['creation-utilisateur'].fields);
  await writeFile(join(output,'comparaison.json'),JSON.stringify(results,null,2)+'\n');
  console.log('PASS | 22 captures Chromium, mêmes tableaux et même nombre de champs dans la création utilisateur');
} finally {
  await browser.close();
  server.close();
}
